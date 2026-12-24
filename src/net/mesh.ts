import type { LinkData } from './link';

/**
 * Diffusion fiable entre quelques joueurs. Chacun reçoit tous les messages de chaque
 * autre, dans l'ordre, même s'ils n'ont pas de liaison directe : un tiers fait passer.
 * Après une coupure, ce qui manque est renvoyé.
 */

/** Ce qu'il faut pour écrire à un voisin. Link le fournit ; les tests en simulent un. */
export interface Wire {
  send(data: LinkData, to: string): void;
}

export interface MeshEvents {
  join(member: string): void;
  /** Plus aucun chemin vers lui. `bye` : il l'a annoncé. */
  leave(member: string, bye: boolean): void;
  message(member: string, data: LinkData): void;
}

type Packet =
  | { k: 'm'; o: string; n: number; d: LinkData }
  /** État d'un voisin : qui il est, qui il voit, ce qu'il a déjà reçu de chacun, qui est parti. */
  | { k: 's'; me: string; topo: Record<string, [version: number, links: string[]]>; have: Record<string, number>; gone: string[] };
type StatePacket = Extract<Packet, { k: 's' }>;

interface Log {
  /** Numéro du premier message gardé. */
  base: number;
  list: { d: LinkData; at: number }[];
  /** Arrivés avant leur tour. */
  early: Map<number, LinkData>;
  /** Depuis quand le message suivant manque, ou null. */
  stuck: number | null;
}

/** Plusieurs minutes de jeu : de quoi rattraper une absence. */
const KEEP = 6000;
const STATE_EVERY = 400;
/** Un message est renvoyé s'il aurait dû arriver depuis ce temps-là. */
const LATE = 700;
/** Temps laissé à une liaison pour se rétablir avant d'annoncer un départ. */
const GRACE = 4000;
const BATCH = 500;
/** Passé ce temps, plus personne ne peut redonner un message perdu : on reprend au suivant. */
const HOPELESS = 15_000;

const newLog = (base: number): Log => ({ base, list: [], early: new Map(), stuck: null });
const last = (l: Log): number => l.base + l.list.length - 1;

export class Mesh {
  /** Voisins directs : adresse de la liaison, puis joueur. */
  private wires = new Map<string, string | null>();
  private topo = new Map<string, { version: number; links: Set<string> }>();
  private logs = new Map<string, Log>();
  private members = new Set<string>();
  private lost = new Map<string, number>();
  private gone = new Set<string>();
  private stated = -Infinity;

  constructor(
    readonly me: string,
    private wire: Wire,
    private on: MeshEvents,
    private now: () => number,
  ) {
    this.topo.set(me, { version: 1, links: new Set() });
    this.logs.set(me, newLog(1));
  }

  /** Les joueurs que l'on peut joindre, directement ou non. */
  get others(): string[] {
    return [...this.members];
  }

  /** Adresse de la liaison directe avec ce joueur, s'il y en a une. */
  address(member: string): string | null {
    return [...this.wires].find(([, m]) => m === member)?.[0] ?? null;
  }

  /** Joignable en ce moment, directement ou non. */
  sees(member: string): boolean {
    return this.members.has(member);
  }

  /** Dernier message entendu de chacun. */
  heard(): Record<string, number> {
    return Object.fromEntries([...this.logs].filter(([m]) => m !== this.me).map(([m, l]) => [m, last(l)]));
  }

  /** Avons-nous entendu au moins tout cela ? */
  covers(heard: Record<string, number>): boolean {
    return Object.entries(heard).every(([m, n]) => m === this.me || !this.logs.has(m) || last(this.logs.get(m)!) >= n);
  }

  // ------------------------------------------------------------------ envoi

  /** À tous les autres. */
  send(d: LinkData): void {
    const log = this.logs.get(this.me)!;
    this.store(log, d);
    for (const w of this.wires.keys()) this.post(w, { k: 'm', o: this.me, n: last(log), d });
  }

  private store(log: Log, d: LinkData): void {
    log.list.push({ d, at: this.now() });
    if (log.list.length <= KEEP) return;
    log.list.splice(0, 500);
    log.base += 500;
  }

  private post(to: string, p: Packet): void {
    this.wire.send(p as unknown as LinkData, to);
  }

  private state(to?: string): void {
    const p: StatePacket = { k: 's', me: this.me, topo: {}, have: {}, gone: [...this.gone] };
    for (const [m, t] of this.topo) p.topo[m] = [t.version, [...t.links]];
    for (const [m, l] of this.logs) p.have[m] = last(l);
    if (to) return this.post(to, p);
    this.stated = this.now();
    for (const w of this.wires.keys()) this.post(w, p);
  }

  // ------------------------------------------------------------------ liaisons

  linked(wire: string): void {
    this.wires.set(wire, null);
    this.state(wire);
  }

  unlinked(wire: string): void {
    const m = this.wires.get(wire);
    this.wires.delete(wire);
    if (m && !this.address(m)) this.relink();
  }

  /** Nos liaisons directes ont changé : tout le monde doit le savoir. */
  private relink(): void {
    const mine = this.topo.get(this.me)!;
    mine.links = new Set([...this.wires.values()].filter((m) => m !== null));
    mine.version++;
    this.state();
    this.review();
  }

  /** Qui peut-on joindre, de proche en proche ? Une liaison compte si les deux bouts la voient. */
  private reachable(): Set<string> {
    const seen = new Set([this.me]);
    const todo = [this.me];
    for (let m = todo.pop(); m !== undefined; m = todo.pop()) {
      for (const next of this.topo.get(m)?.links ?? []) {
        if (seen.has(next) || this.gone.has(next) || !this.topo.get(next)?.links.has(m)) continue;
        seen.add(next);
        todo.push(next);
      }
    }
    seen.delete(this.me);
    return seen;
  }

  private review(): void {
    const near = this.reachable();
    for (const m of near) {
      this.lost.delete(m);
      if (this.members.has(m) || !this.logs.has(m)) continue;
      this.members.add(m);
      this.on.join(m);
    }
    for (const m of [...this.members]) {
      if (near.has(m)) continue;
      const bye = this.gone.has(m);
      const since = this.lost.get(m) ?? this.now();
      this.lost.set(m, since);
      if (this.now() - since < GRACE && !bye) continue;
      this.lost.delete(m);
      this.members.delete(m);
      this.on.leave(m, bye);
    }
  }

  // ------------------------------------------------------------------ réception

  receive(wire: string, data: LinkData): void {
    const p = data as unknown as Packet | null;
    if (!p || typeof p !== 'object' || !this.wires.has(wire)) return;
    if (p.k === 's' && typeof p.me === 'string' && p.topo && p.have && Array.isArray(p.gone)) this.hearState(wire, p);
    else if (p.k === 'm' && typeof p.o === 'string' && Number.isInteger(p.n)) this.hearMessage(wire, p);
  }

  private hearState(wire: string, p: StatePacket): void {
    if (p.me === this.me) return;
    for (const m of p.gone) if (m !== this.me) this.gone.add(m);
    for (const [m, [version, links]] of Object.entries(p.topo)) {
      const known = this.topo.get(m);
      if (m === this.me || (known && known.version >= version)) continue;
      this.topo.set(m, { version, links: new Set(links) });
    }
    // Au premier contact, on ne réclame pas ce qui s'est dit avant nous.
    for (const [m, n] of Object.entries(p.have)) if (!this.logs.has(m)) this.logs.set(m, newLog(n + 1));
    const fresh = this.wires.get(wire) !== p.me;
    if (fresh) {
      this.wires.set(wire, p.me);
      this.relink();
    } else this.review();
    // Trop récent pour être perdu, un message est sans doute en route, sauf si la liaison vient de naître.
    this.resend(wire, p, fresh ? Infinity : this.now() - LATE);
  }

  /** Ce voisin a manqué des messages : on lui repasse les nôtres et ceux des autres. */
  private resend(wire: string, p: StatePacket, before: number): void {
    let room = BATCH;
    for (const [o, log] of this.logs) {
      const have = p.have[o];
      if (o === p.me || have === undefined) continue;
      for (let n = Math.max(have + 1, log.base); n <= last(log) && room > 0; n++) {
        const { d, at } = log.list[n - log.base];
        if (at > before) break;
        this.post(wire, { k: 'm', o, n, d });
        room--;
      }
    }
  }

  private hearMessage(from: string, p: Extract<Packet, { k: 'm' }>): void {
    const log = this.logs.get(p.o);
    if (!log || p.o === this.me || this.gone.has(p.o) || p.n <= last(log) || log.early.has(p.n)) return;
    // À passer tout de suite à ceux qui n'ont pas de liaison avec lui.
    const origin = this.topo.get(p.o)?.links;
    for (const [w, m] of this.wires) if (w !== from && m && m !== p.o && !origin?.has(m)) this.post(w, p);
    if (log.early.size < BATCH * 2) log.early.set(p.n, p.d);
    this.flush(p.o, log);
  }

  /** Livre ce qui est arrivé dans l'ordre. */
  private flush(member: string, log: Log): void {
    const before = last(log);
    for (let n = before + 1; log.early.has(n); n++) {
      const d = log.early.get(n)!;
      log.early.delete(n);
      this.store(log, d);
      this.on.message(member, d);
    }
    if (log.early.size === 0) log.stuck = null;
    else if (last(log) > before || log.stuck === null) log.stuck = this.now();
  }

  /** Un voisin arrivé après nous ne peut pas nous redonner ce qui s'est dit avant lui. */
  private skip(): void {
    for (const [m, log] of this.logs) {
      if (log.stuck === null || this.now() - log.stuck < HOPELESS) continue;
      log.base = Math.min(...log.early.keys());
      log.list = [];
      this.flush(m, log);
    }
  }

  /** À appeler souvent : états échangés, départs constatés. */
  update(): void {
    if (this.now() - this.stated >= STATE_EVERY) {
      this.state();
      this.skip();
    }
    if (this.lost.size > 0) this.review();
  }

  /** Départ volontaire : les autres n'attendront pas notre retour. */
  bye(): void {
    this.gone.add(this.me);
    this.state();
  }
}

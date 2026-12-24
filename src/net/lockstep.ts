import type { Command, PlayerCommand, PlayerId } from '../sim/types';
import type { LinkData } from './link';

/**
 * Tours verrouillés : chacun calcule toute la partie, et un tour n'est joué qu'une fois
 * reçus les ordres de tous. Un joueur parti est remplacé par une IA, au même tour partout.
 */

/** Tics par tour : un dixième de seconde. */
export const TURN_TICKS = 2;
export const TURN_MS = 100;
/** Une empreinte de la partie toutes les cinq secondes. */
export const HASH_EVERY = 50;
/** Nos ordres partent au plus tôt deux tours avant d'être joués, au plus tard douze. */
const DELAY_MIN = 2;
const DELAY_MAX = 12;
/** Tours gardés pour les redonner à ceux qui ne les ont pas reçus d'un joueur parti. */
const TAIL = 60;

/** Ordres de tous pour un tour. */
export interface Turn {
  n: number;
  cmds: PlayerCommand[];
  /** Partie en pause : le tour passe sans rien calculer. */
  idle: boolean;
  /** Camps dont le joueur est parti : une IA les prend en main. */
  relief: PlayerId[];
}

/** Ordres d'un joueur pour le tour n. */
interface TurnMsg {
  t: 'turn';
  g: string;
  n: number;
  /** Dernier tour qu'il a joué. */
  x: number;
  c?: Command[];
  pause?: boolean;
  /** Empreinte de sa partie à la fin d'un tour. */
  h?: [turn: number, hash: number];
  /** Avance avec laquelle il reçoit nos ordres, en ms. */
  slack?: Record<string, number>;
}

/** Ce que l'on a reçu d'un joueur parti. `done` : tout le monde est déjà d'accord là-dessus. */
interface Trace {
  have: number;
  done?: true;
  tail: [turn: number, TurnMsg][];
}
type Msg = TurnMsg | { t: 'drop'; g: string; out: Record<string, Trace> };

interface Seat {
  member: string;
  player: PlayerId;
  /** Tours reçus, gardés un moment après avoir été joués. */
  got: Map<number, TurnMsg>;
  last: number;
  /** Heure d'arrivée des tours pas encore joués. */
  arrived: Map<number, number>;
  /** Dernier tour qu'il a joué, à notre connaissance. */
  played: number;
  slack: number;
  /** Parti : ce que l'on avait reçu de lui à ce moment-là. On ne l'écoute plus. */
  trace: Trace | null;
  /** Dernier tour où ses ordres comptent, une fois tous d'accord. */
  end: number;
  split: boolean;
}

export interface LockstepEvents {
  /** Un tour est complet : au moteur de le jouer. */
  turn(t: Turn): void;
  /** Rythme demandé au moteur, pour rattraper les autres. */
  speed(v: number): void;
  /** Un joueur est parti, une IA prend son camp. */
  relief(player: PlayerId): void;
  pause(on: boolean, by: PlayerId): void;
  /** Trop longtemps absents, nous avons été remplacés chez les autres. */
  apart(): void;
  /** Ce joueur ne calcule plus la même partie que nous. */
  split(turn: number, player: PlayerId): void;
}

export class Lockstep {
  private seats: Seat[];
  private mine: Seat;
  /** Prochain tour à compléter. */
  private next = 1;
  private played = 0;
  private outbox: Command[] = [];
  private wish: boolean | null = null;
  private hashes = new Map<number, number>();
  private pending: [number, number] | null = null;
  /** Dernière liste des partants annoncée par chacun. */
  private reports = new Map<string, Record<string, Trace>>();
  private stalled = 0;
  private raised = -Infinity;
  private eased = 0;
  private over = false;
  paused = false;

  constructor(
    readonly game: string,
    /** Joueur de chaque camp, ou null pour une IA. */
    members: (string | null)[],
    private me: string,
    private send: (d: LinkData) => void,
    private on: LockstepEvents,
    private now: () => number,
    private delay = 3,
  ) {
    // Les premiers tours sont vides pour tous : ils laissent aux ordres le temps d'arriver.
    this.seats = members.flatMap((member, player) =>
      member === null ? [] : [{ member, player, got: new Map(), last: DELAY_MIN, arrived: new Map(), played: 0, slack: Infinity, trace: null, end: Infinity, split: false }],
    );
    this.mine = this.seats.find((s) => s.member === me)!;
    this.eased = now();
  }

  /** Le moteur est prêt. */
  begin(): void {
    this.release();
    this.fill();
  }

  /** La partie est jouée : plus rien à attendre de personne. */
  finish(): void {
    this.over = true;
  }

  // ------------------------------------------------------------------ nos ordres

  order(cmd: Command): void {
    // Passer par le même texte que les autres : aucun chiffre ne doit différer.
    this.outbox.push(JSON.parse(JSON.stringify(cmd)) as Command);
  }

  setPaused(on: boolean): void {
    this.wish = on;
  }

  /** Nos ordres, envoyés assez tôt pour que personne ne les attende. */
  private fill(): void {
    if (this.over) return;
    while (this.mine.last < this.played + this.delay) {
      const n = this.mine.last + 1;
      const m: TurnMsg = { t: 'turn', g: this.game, n, x: this.played };
      if (this.outbox.length > 0) m.c = this.outbox.splice(0);
      if (this.wish !== null) m.pause = this.wish;
      if (this.pending) m.h = this.pending;
      if (n % 5 === 0) m.slack = this.report();
      this.wish = this.pending = null;
      this.keep(this.mine, m);
      this.send(m as unknown as LinkData);
    }
    this.release();
  }

  // ------------------------------------------------------------------ réception

  receive(from: string, data: LinkData): void {
    const m = data as unknown as Msg | null;
    if (!m || typeof m !== 'object' || m.g !== this.game || this.over) return;
    const s = this.seats.find((x) => x.member === from);
    if (!s || s === this.mine || s.trace) return;
    if (m.t === 'drop') return this.hearDrop(s, m.out);
    if (m.t !== 'turn' || m.n !== s.last + 1) return;
    this.keep(s, m);
    s.played = Math.max(s.played, m.x);
    if (m.h) this.compare(s, m.h);
    if (typeof m.slack?.[this.me] === 'number') this.adjust(m.slack[this.me]);
    this.release();
  }

  private keep(s: Seat, m: TurnMsg): void {
    s.got.set(m.n, m);
    s.last = m.n;
    s.arrived.set(m.n, this.now());
  }

  /** Transmet au moteur les tours complets. */
  private release(): void {
    while (!this.over && this.seats.every((s) => s.last >= this.next || s.end < this.next)) {
      const n = this.next++;
      this.stalled = 0;
      const cmds: PlayerCommand[] = [];
      const relief: PlayerId[] = [];
      let pause = this.paused;
      let by = -1;
      for (const s of this.seats) {
        if (n > s.end) {
          if (n === s.end + 1) relief.push(s.player);
          continue;
        }
        const m = s.got.get(n);
        s.got.delete(n - TAIL);
        for (const cmd of m?.c ?? []) cmds.push({ player: s.player, cmd });
        if (m?.pause === undefined || m.pause === pause) continue;
        pause = m.pause;
        by = s.player;
      }
      for (const p of relief) this.on.relief(p);
      if (pause !== this.paused) {
        this.paused = pause;
        this.on.pause(pause, by);
      }
      this.on.turn({ n, cmds, idle: pause, relief });
    }
  }

  // ------------------------------------------------------------------ rythme

  /** Le moteur commence ce tour, après l'avoir attendu `wait` ms. */
  began(n: number, wait: number): void {
    const now = this.now();
    this.played = n;
    let lead = 0;
    for (const s of this.seats) {
      if (s === this.mine) continue;
      const at = s.arrived.get(n);
      s.arrived.delete(n);
      if (at !== undefined) s.slack = Math.min(s.slack, now - at - wait);
      if (!s.trace) lead = Math.max(lead, s.played - n);
    }
    // Celui qui est en retard sur les autres accélère, sinon tous l'attendraient.
    this.on.speed(lead < 2 ? 1 : Math.min(2, 1 + lead * 0.08));
    this.fill();
  }

  /** Avance avec laquelle les ordres de chacun nous arrivent. Négative : on les a attendus. */
  private report(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const s of this.seats) {
      if (s === this.mine || s.slack === Infinity) continue;
      out[s.member] = Math.round(s.slack);
      s.slack = Infinity;
    }
    return out;
  }

  /** Un autre nous dit si nos ordres lui arrivent à temps : on les envoie plus ou moins tôt. */
  private adjust(slack: number): void {
    const now = this.now();
    if (slack < 25) {
      this.eased = now;
      if (now - this.raised < 600) return;
      this.raised = now;
      this.delay = Math.min(DELAY_MAX, this.delay + (slack < -150 ? 2 : 1));
    } else if (slack < TURN_MS + 60) this.eased = now;
    else if (now - this.eased > 8000) {
      this.eased = now;
      this.delay = Math.max(DELAY_MIN, this.delay - 1);
    }
  }

  /** Temps entre un ordre et son exécution, en ms. */
  get lag(): number {
    return this.delay * TURN_MS;
  }

  /** Joueurs que l'on attend pour continuer. */
  waiting(): PlayerId[] {
    if (this.over || this.played < this.next - 1) return [];
    const list = this.leaving() ? this.seats.filter((s) => s !== this.mine && !s.trace && !this.agrees(s)) : this.seats.filter((s) => s !== this.mine && s.last < this.next && s.end >= this.next);
    return list.map((s) => s.player);
  }

  /** Temps passé à attendre, en ms. À appeler régulièrement, avec le temps écoulé depuis la dernière fois. */
  stall(dt: number): number {
    // Un téléphone qui se réveille ne doit pas croire que les autres dorment depuis longtemps.
    this.stalled = this.waiting().length > 0 ? this.stalled + Math.min(dt, 1000) : 0;
    return this.stalled;
  }

  // ------------------------------------------------------------------ vérification

  /** Empreinte de notre partie à la fin de ce tour. */
  sign(n: number, hash: number): void {
    this.hashes.set(n, hash);
    this.hashes.delete(n - HASH_EVERY * 20);
    this.pending = [n, hash];
    for (const s of this.seats) for (const m of s.got.values()) if (s !== this.mine && m.h?.[0] === n) this.compare(s, m.h);
  }

  private compare(s: Seat, [n, hash]: [number, number]): void {
    const ours = this.hashes.get(n);
    if (ours === undefined || ours === hash || s.split) return;
    s.split = true;
    this.on.split(n, s.player);
  }

  // ------------------------------------------------------------------ départs

  /**
   * Ces joueurs sont partis, ou ne répondent plus. Tous les présents doivent les
   * remplacer au même tour : chacun annonce ce qu'il a reçu d'eux, le plus avancé fait foi.
   */
  drop(players: PlayerId[]): void {
    const list = this.seats.filter((s) => players.includes(s.player) && s !== this.mine && !s.trace);
    if (list.length === 0 || this.over) return;
    for (const s of list) s.trace = { have: s.last, tail: this.tail(s) };
    this.stalled = 0;
    const out: Record<string, Trace> = {};
    for (const s of this.seats) if (s.trace) out[s.member] = s.end < Infinity ? { have: s.end, done: true, tail: this.tail(s) } : s.trace;
    this.send({ t: 'drop', g: this.game, out } as unknown as LinkData);
    this.settle();
  }

  /** Les derniers tours reçus de lui, sauf ceux où il n'a rien ordonné. */
  private tail(s: Seat): [number, TurnMsg][] {
    return [...s.got].filter(([, m]) => m.c || m.pause !== undefined);
  }

  private hearDrop(from: Seat, out: Record<string, Trace>): void {
    if (!out || typeof out !== 'object') return;
    // Il nous croit parti et continue de son côté : on continue du nôtre.
    if (out[this.me]) {
      this.on.apart();
      return this.drop([from.player]);
    }
    this.reports.set(from.member, out);
    this.drop(this.seats.filter((s) => out[s.member]).map((s) => s.player));
    this.settle();
  }

  /** Des partants dont le dernier tour n'est pas encore convenu. */
  private leaving(): boolean {
    return this.seats.some((s) => s.trace && s.end === Infinity);
  }

  /** Ce joueur a-t-il annoncé les mêmes départs que nous ? */
  private agrees(s: Seat): boolean {
    const r = this.reports.get(s.member);
    return r !== undefined && this.seats.every((x) => (x.trace !== null) === (r[x.member] !== undefined));
  }

  private settle(): void {
    const voters = this.seats.filter((s) => s !== this.mine && !s.trace);
    if (!this.leaving() || !voters.every((s) => this.agrees(s))) return;
    for (const s of this.seats) {
      if (!s.trace || s.end < Infinity) continue;
      const views = [s.trace, ...voters.map((v) => this.reports.get(v.member)![s.member])];
      s.end = views.find((v) => v.done)?.have ?? Math.max(...views.map((v) => v.have));
      for (const v of views) for (const [n, m] of v.tail) if (n > s.last && n <= s.end) s.got.set(n, m);
      s.last = Math.max(s.last, s.end);
    }
    this.release();
  }
}

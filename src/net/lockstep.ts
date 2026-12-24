import type { Command, PlayerCommand, PlayerId } from '../sim/types';
import type { LinkData } from './link';

/**
 * Tours verrouillés : chacun calcule toute la partie, et un tour n'est joué qu'une fois
 * reçus les ordres de tous. Un joueur parti est remplacé par une IA, au même tour partout.
 * Il peut revenir : on lui donne l'état de la partie, il la suit jusqu'à être à jour, puis
 * l'ordre d'un présent lui rend son camp, là encore au même tour partout.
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
/**
 * Tours entre l'ordre qui fait entrer un joueur et le premier où ses ordres comptent. Jamais
 * moins que le plus long délai d'envoi : il connaît alors tous les ordres qui le concernent.
 */
const ENTRY = DELAY_MAX;
/** Vitesse d'un nouveau venu qui rattrape la partie. */
const CHASE = 8;
/** Temps sans attente avant de raccourcir le délai : court, puis de plus en plus long si la liaison est instable. */
const CALM_MIN = 2000;
const CALM_MAX = 16_000;
/** Enregistrement que personne n'a demandé. */
export const AUTO = -1;

/** Ordres de tous pour un tour. */
export interface Turn {
  n: number;
  cmds: PlayerCommand[];
  /** Partie en pause : le tour passe sans rien calculer. */
  idle: boolean;
  /** Camps dont le joueur est parti : une IA les prend en main. */
  relief: PlayerId[];
  /** Camps dont le joueur revient : l'IA les lui rend. */
  back: PlayerId[];
  /** À la fin de ce tour, chacun enregistre la partie : qui l'a demandé, AUTO, ou null. */
  save: PlayerId | null;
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
  /** Enregistrer la partie : demandé par ce joueur, ou d'office. */
  s?: 'me' | 'auto';
  /** Fait entrer ce joueur dans la partie. */
  b?: Entry;
}
type Entry = [player: PlayerId, member: string, name: string];

/** Ce que l'on a reçu d'un joueur parti. `done` : tout le monde est déjà d'accord là-dessus. */
interface Trace {
  have: number;
  done?: true;
  tail: [turn: number, TurnMsg][];
  /** Son camp et son entrée, pour ceux qui ne l'auraient pas encore vu entrer. */
  p: PlayerId;
  f: number;
  b: Stint['by'];
}
type Msg = TurnMsg | { t: 'drop'; g: string; out: Record<string, Trace> };

/** Passage d'un joueur à la tête d'un camp. Un même camp peut en connaître plusieurs, l'un après l'autre. */
interface Stint {
  member: string;
  player: PlayerId;
  name: string;
  /** Premier tour où ses ordres comptent. */
  from: number;
  /** L'ordre qui l'a fait entrer, ou null s'il est là depuis le début. */
  by: [member: string, n: number] | null;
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
}

/** De quoi suivre une partie commencée sans nous, à partir de l'état enregistré à la fin d'un tour. */
export interface Late {
  /** Tour à la fin duquel l'état a été pris. */
  at: number;
  next: number;
  pausedBy: PlayerId | null;
  /** Tours déjà complets depuis. */
  turns: Turn[];
  stints: { member: string; player: PlayerId; name: string; from: number; by: Stint['by']; last: number; end: number | null; got: [number, TurnMsg][] }[];
}

export interface LockstepEvents {
  /** Un tour est complet : au moteur de le jouer. */
  turn(t: Turn): void;
  /** Rythme demandé au moteur, pour rattraper les autres. */
  speed(v: number): void;
  /** Un joueur est parti, une IA prend son camp. */
  relief(player: PlayerId): void;
  /** Un joueur est revenu, ou un autre a pris sa place. */
  back(player: PlayerId, name: string): void;
  pause(on: boolean, by: PlayerId): void;
  /** Trop longtemps absents, nous avons été remplacés chez les autres. */
  apart(): void;
  /** Ces joueurs ne calculent plus la même partie que les autres : on les remplace, ils reviendront avec le bon état. */
  split(players: PlayerId[]): void;
  /** C'est nous qui ne calculons plus la même partie que les autres. */
  astray(): void;
}

const stint = (member: string, player: PlayerId, name: string, from: number, last: number, by: Stint['by'] = null): Stint => ({
  member,
  player,
  name,
  from,
  by,
  got: new Map(),
  last,
  arrived: new Map(),
  played: 0,
  slack: Infinity,
  trace: null,
  end: Infinity,
});

export class Lockstep {
  private stints: Stint[];
  /** Notre passage, ou null tant que l'on suit la partie sans y tenir de camp. */
  private mine: Stint | null;
  /** Prochain tour à compléter. */
  private next = 1;
  private played = 0;
  private outbox: Command[] = [];
  private wish: boolean | null = null;
  private save: TurnMsg['s'] | null = null;
  private guest: Entry | null = null;
  /** Empreintes annoncées par chacun, par tour. */
  private votes = new Map<number, Map<string, number>>();
  /** Nous sommes en minorité : plus rien à dire aux autres avant de les avoir rejoints. */
  private stray = false;
  private pending: [number, number] | null = null;
  /** Derniers tours complets, pour un nouveau venu. */
  private recent: Turn[] = [];
  /** Dernière liste des partants annoncée par chacun. */
  private reports = new Map<string, Record<string, Trace>>();
  /** Messages de joueurs que l'on n'a pas encore vus entrer. */
  private strangers = new Map<string, Msg[]>();
  /** Tous les autres savent que nous sommes entrés. */
  private known = false;
  /** Tours de retard sur le plus avancé. */
  private lead = 0;
  private stalled = 0;
  /** Avances annoncées depuis le dernier changement de délai. */
  private slacks: [at: number, slack: number][] = [];
  private raised = -Infinity;
  private eased = -Infinity;
  /** Temps de calme demandé avant d'envoyer nos ordres plus tard. */
  private calm = CALM_MIN;
  private over = false;
  private pausedBy: PlayerId | null = null;

  constructor(
    readonly game: string,
    /** Joueur de chaque camp au départ, ou null pour une IA. */
    members: (string | null)[],
    private me: string,
    private send: (d: LinkData) => void,
    private on: LockstepEvents,
    private now: () => number,
    private delay = 3,
    /** Partie rejointe en cours de route. */
    private late: Late | null = null,
  ) {
    // Les premiers tours sont vides pour tous : ils laissent aux ordres le temps d'arriver.
    this.stints = members.flatMap((member, player) => (member === null ? [] : [stint(member, player, '', 1, DELAY_MIN)]));
    if (late) {
      this.stints = late.stints.map(({ member, player, name, from, by, last, end, got }) => {
        const s = stint(member, player, name, from, last, by);
        s.got = new Map(got);
        if (end !== null) {
          s.end = end;
          s.trace = this.trace(s);
        }
        return s;
      });
      this.next = late.next;
      this.played = late.at;
      this.pausedBy = late.pausedBy;
    }
    this.mine = this.find(me) ?? null;
    this.raised = now();
  }

  private find(member: string): Stint | undefined {
    return this.stints.find((s) => s.member === member);
  }

  /** Les autres joueurs encore en jeu, y compris ceux qui s'apprêtent à y entrer. */
  private live(): Stint[] {
    return this.stints.filter((s) => s !== this.mine && !s.trace);
  }

  get paused(): boolean {
    return this.pausedBy !== null;
  }

  /** Nous suivons la partie, sans y tenir encore de camp. */
  get away(): boolean {
    return !this.mine || this.mine.from >= this.next;
  }

  /** Assez à jour pour reprendre un camp. */
  get ready(): boolean {
    return !this.mine && this.played > (this.late?.next ?? 0) && this.lead <= 3 && this.live().length > 0;
  }

  /** Camps tenus par des joueurs, avec leur passage actuel. */
  get crew(): [PlayerId, string][] {
    return this.stints.filter((s) => !s.trace).map((s) => [s.player, s.member]);
  }

  /** Joueur en place dans ce camp, ou null si une IA le tient. */
  holder(player: PlayerId): string | null {
    return this.stints.find((s) => s.player === player && !s.trace)?.member ?? null;
  }

  /** Un seul joueur répond aux nouveaux venus et déclenche les sauvegardes d'office : le premier camp encore tenu. */
  get leading(): boolean {
    const first = Math.min(...this.stints.filter((s) => !s.trace && s.from <= this.next).map((s) => s.player));
    return !this.over && this.mine !== null && this.mine.player === first;
  }

  get turn(): number {
    return this.played;
  }

  /** Le moteur est prêt. */
  begin(): void {
    if (this.pausedBy !== null) this.on.pause(true, this.pausedBy);
    for (const t of this.late?.turns ?? []) this.pass(t);
    this.release();
    this.fill();
  }

  /** La partie est jouée : plus rien à attendre de personne. */
  finish(): void {
    this.over = true;
  }

  // ------------------------------------------------------------------ nos ordres

  order(cmd: Command): void {
    if (this.away) return;
    // Passer par le même texte que les autres : aucun chiffre ne doit différer.
    this.outbox.push(JSON.parse(JSON.stringify(cmd)) as Command);
  }

  setPaused(on: boolean): void {
    this.wish = on;
  }

  /** Chacun enregistrera la partie à la fin du même tour. */
  askSave(auto: boolean): void {
    if (!auto || !this.save) this.save = auto ? 'auto' : 'me';
  }

  /** Nos ordres, envoyés assez tôt pour que personne ne les attende. */
  private fill(): void {
    const { mine } = this;
    if (this.over || !mine || mine.trace) return;
    while (mine.last < this.played + this.delay) {
      const n = mine.last + 1;
      const m: TurnMsg = { t: 'turn', g: this.game, n, x: this.played };
      if (this.outbox.length > 0) m.c = this.outbox.splice(0);
      if (this.wish !== null) m.pause = this.wish;
      if (this.pending) m.h = this.pending;
      if (this.save) m.s = this.save;
      if (this.guest) m.b = this.guest;
      if (n % 5 === 0) m.slack = this.report();
      this.wish = this.pending = this.save = this.guest = null;
      this.keep(mine, m);
      this.send(m as unknown as LinkData);
    }
    this.release();
  }

  // ------------------------------------------------------------------ réception

  receive(from: string, data: LinkData): void {
    const m = data as unknown as Msg | null;
    if (!m || typeof m !== 'object' || m.g !== this.game || this.over || from === this.me) return;
    const s = this.find(from);
    if (!s) {
      // L'ordre qui le fait entrer arrive par un autre chemin que ses messages.
      const list = this.strangers.get(from) ?? [];
      if (list.length < 400) list.push(m);
      this.strangers.set(from, list);
      return;
    }
    if (s.trace) return;
    if (m.t === 'drop') return this.hearDrop(s, m.out);
    if (m.t !== 'turn' || m.n !== s.last + 1) return;
    this.keep(s, m);
    s.played = Math.max(s.played, m.x);
    if (m.h) this.vote(s.member, m.h);
    if (typeof m.slack?.[this.me] === 'number') this.adjust(m.slack[this.me]);
    this.release();
  }

  private keep(s: Stint, m: TurnMsg): void {
    s.got.set(m.n, m);
    s.last = m.n;
    s.arrived.set(m.n, this.now());
    if (m.b) this.enter(s, m.n, m.b);
  }

  /** Transmet au moteur les tours complets. */
  private release(): void {
    while (!this.over && this.stints.every((s) => this.next < s.from || this.next > s.end || s.last >= this.next) && this.next <= this.limit()) {
      const n = this.next++;
      this.stalled = 0;
      const t: Turn = { n, cmds: [], idle: false, relief: [], back: [], save: null };
      for (const s of this.stints) {
        // Parti avant d'avoir commencé : l'IA n'a jamais lâché ce camp.
        if (n < s.from || s.end < s.from) continue;
        if (n > s.end) {
          if (n === s.end + 1) t.relief.push(s.player);
          continue;
        }
        if (n === s.from && s.by) {
          t.back.push(s.player);
          this.on.back(s.player, s.name);
        }
        const m = s.got.get(n);
        s.got.delete(n - TAIL);
        for (const cmd of m?.c ?? []) t.cmds.push({ player: s.player, cmd });
        if (m?.s && (t.save === null || t.save === AUTO)) t.save = m.s === 'me' ? s.player : AUTO;
        if (m?.pause === undefined || m.pause === this.paused) continue;
        this.pausedBy = m.pause ? s.player : null;
        this.on.pause(m.pause, s.player);
      }
      t.idle = this.paused;
      for (const p of t.relief) this.on.relief(p);
      this.pass(t);
    }
  }

  private pass(t: Turn): void {
    this.recent.push(t);
    if (this.recent.length > TAIL) this.recent.shift();
    this.on.turn(t);
  }

  // ------------------------------------------------------------------ rythme

  /** Le moteur commence ce tour, après l'avoir attendu `wait` ms. */
  began(n: number, wait: number): void {
    const now = this.now();
    this.played = n;
    this.lead = 0;
    for (const s of this.stints) {
      if (s === this.mine) continue;
      const at = s.arrived.get(n);
      s.arrived.delete(n);
      if (at !== undefined) s.slack = Math.min(s.slack, now - at - wait);
      if (!s.trace) this.lead = Math.max(this.lead, s.played - n);
    }
    // Celui qui est en retard sur les autres accélère, sinon tous l'attendraient.
    if (this.away) this.on.speed(Math.min(CHASE, Math.max(1, this.next - 1 - n, this.lead * 0.6)));
    else this.on.speed(this.lead < 2 ? 1 : Math.min(2, 1 + this.lead * 0.08));
    this.fill();
  }

  /** Avance avec laquelle les ordres de chacun nous arrivent. Négative : on les a attendus. */
  private report(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const s of this.stints) {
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
      this.slacks = [];
      if (now - this.raised < 600) return;
      // Descendu trop vite la dernière fois : cette liaison demande plus de prudence.
      this.calm = now - this.eased < 10_000 ? Math.min(CALM_MAX, this.calm * 2) : CALM_MIN;
      this.raised = now;
      this.delay = Math.min(DELAY_MAX, this.delay + (slack < -150 ? 2 : 1));
      return;
    }
    this.slacks.push([now, slack]);
    if (now - Math.max(this.raised, this.eased) < this.calm) return;
    // Après un à-coup, on rend d'un coup la moitié du temps gagné en trop.
    this.slacks = this.slacks.filter(([at]) => now - at <= this.calm);
    const spare = Math.min(...this.slacks.map(([, v]) => v)) - 60;
    if (spare < TURN_MS || this.delay === DELAY_MIN) return;
    this.delay = Math.max(DELAY_MIN, this.delay - Math.ceil(spare / TURN_MS / 2));
    this.eased = now;
    this.slacks = [];
  }

  /** Temps entre un ordre et son exécution, en ms. */
  get lag(): number {
    return this.delay * TURN_MS;
  }

  /** Joueurs que l'on attend pour continuer. */
  waiting(): PlayerId[] {
    if (this.over || this.played < this.next - 1) return [];
    const n = this.next;
    return (this.leaving() ? this.voters().filter((s) => !this.agrees(s)) : this.stints.filter((s) => s !== this.mine && s.last < n && s.from <= n && s.end >= n)).map((s) => s.player);
  }

  /** Ce joueur vient d'entrer et n'a encore rien dit. */
  silent(player: PlayerId): boolean {
    return this.live().some((s) => s.player === player && s.by !== null && s.last < s.from);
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
    this.pending = [n, hash];
    this.vote(this.me, [n, hash]);
  }

  /** La même partie donne partout la même empreinte. Sinon la majorité a raison, ou à égalité le premier camp. */
  private vote(member: string, [n, hash]: [number, number]): void {
    const votes = this.votes.get(n) ?? new Map<string, number>();
    this.votes.set(n, votes.set(member, hash));
    this.votes.delete(n - HASH_EVERY * 20);
    const { mine } = this;
    if (!mine || mine.from > n || this.stray || this.over) return;
    const judges = this.stints.filter((s) => !s.trace && s.from <= n);
    if (!judges.every((s) => votes.has(s.member))) return;
    const camps = new Map<number, Stint[]>();
    for (const s of judges) camps.set(votes.get(s.member)!, [...(camps.get(votes.get(s.member)!) ?? []), s]);
    if (camps.size < 2) return;
    // Les camps sont rangés par numéro : à égalité, le premier groupe trouvé contient le plus petit.
    const right = [...camps.values()].reduce((a, b) => (b.length > a.length ? b : a));
    if (!right.includes(mine)) {
      this.stray = true;
      return this.on.astray();
    }
    const wrong = judges.filter((s) => !right.includes(s));
    this.on.split(wrong.map((s) => s.player));
    this.part(wrong);
  }

  // ------------------------------------------------------------------ arrivées

  /**
   * De quoi suivre la partie depuis la fin du tour `at`, dont l'état vient d'être enregistré.
   * Null si ce n'est pas le moment : un départ est en cours.
   */
  brief(at: number): Late | null {
    const turns = this.recent.filter((t) => t.n > at);
    if (this.leaving() || turns.length !== this.next - 1 - at) return null;
    return {
      at,
      next: this.next,
      pausedBy: this.pausedBy,
      turns,
      stints: this.stints.map(({ member, player, name, from, by, last, end, got }) => ({ member, player, name, from, by, last, end: end === Infinity ? null : end, got: [...got] })),
    };
  }

  /** Rend un camp à ce joueur, à jour et prêt. Sans effet si le camp est tenu, ou si un autre est en train d'entrer. */
  invite(player: PlayerId, member: string, name: string): void {
    if (!this.mine || this.leaving() || this.guest || this.find(member)) return;
    if (this.stints.some((s) => s.player === player && s.end >= this.next)) return;
    if (this.stints.some((s) => s.by && !s.trace && this.live().some((o) => o.played < s.by![1]))) return;
    this.guest = [player, member, name];
  }

  /** Un ordre fait entrer ce joueur. */
  private enter(host: Stint, n: number, [player, member, name]: Entry): void {
    const by: Stint['by'] = [host.member, n];
    let s = this.find(member);
    if (s) {
      // Invité deux fois : le premier ordre compte. Tous les connaissent avant le tour d'entrée.
      const old = s.by && this.find(s.by[0]);
      if (!old || s.trace || s.by![1] < n || (s.by![1] === n && old.player <= host.player)) return;
      Object.assign(s, { by, from: n + ENTRY, last: n + ENTRY - 1 });
      return;
    }
    s = stint(member, player, name, n + ENTRY, n + ENTRY - 1, by);
    this.add(s);
    if (member === this.me) this.mine = s;
    // Des présents l'ont peut-être déjà vu repartir.
    if ([...this.reports.values()].some((r) => r[member])) this.part([s]);
    const early = this.strangers.get(member) ?? [];
    this.strangers.delete(member);
    for (const m of early) this.receive(member, m as unknown as LinkData);
  }

  /** Même ordre partout : les commandes d'un tour s'exécutent camp par camp. */
  private add(s: Stint): void {
    this.stints.push(s);
    this.stints.sort((a, b) => a.player - b.player || a.from - b.from);
  }

  /**
   * Tout juste entrés, ou pas encore : certains ne savent peut-être pas qu'il faut compter avec
   * nous. On s'aligne alors sur les autres, au lieu de leur apporter ce qu'ils ignorent.
   */
  private quiet(): boolean {
    if (!this.mine) return true;
    const { by } = this.mine;
    this.known ||= !by || this.live().every((s) => s.played >= by[1]);
    return !this.known;
  }

  /** Dernier tour que l'on a le droit de compléter. */
  private limit(): number {
    if (!this.quiet()) return Infinity;
    const live = this.live();
    if (live.length > 0) return Math.max(...live.map((s) => s.played));
    // Plus personne ne joue : sans camp à nous, il n'y a plus rien à suivre.
    return this.mine ? Infinity : 0;
  }

  // ------------------------------------------------------------------ départs

  /**
   * Ces joueurs sont partis, ou ne répondent plus. Tous les présents doivent les
   * remplacer au même tour : chacun annonce ce qu'il a reçu d'eux, le plus avancé fait foi.
   */
  drop(players: PlayerId[]): void {
    this.part(this.live().filter((s) => players.includes(s.player)));
  }

  private part(list: Stint[]): void {
    list = list.filter((s) => s !== this.mine && !s.trace);
    if (list.length === 0 || this.over || this.stray) return;
    const before = this.waiting();
    for (const s of list) s.trace = this.trace(s);
    // Celui que l'on attendait déjà n'a pas droit à un nouveau délai.
    if (!this.waiting().some((p) => before.includes(p))) this.stalled = 0;
    if (!this.quiet()) this.tell();
    this.settle();
  }

  private trace(s: Stint): Trace {
    const about = { tail: this.tail(s), p: s.player, f: s.from, b: s.by };
    return s.end < Infinity ? { have: s.end, done: true, ...about } : { have: s.last, ...about };
  }

  /** Annonce tous les départs connus, anciens compris. */
  private tell(): void {
    const out: Record<string, Trace> = {};
    for (const s of this.stints) if (s.trace) out[s.member] = s.end < Infinity ? this.trace(s) : s.trace;
    this.send({ t: 'drop', g: this.game, out } as unknown as LinkData);
  }

  /** Les derniers tours reçus de lui, sauf ceux où il n'a rien ordonné. */
  private tail(s: Stint): [number, TurnMsg][] {
    return [...s.got].filter(([, m]) => m.c || m.pause !== undefined || m.s || m.b);
  }

  private hearDrop(from: Stint, out: Record<string, Trace>): void {
    if (!out || typeof out !== 'object' || this.stray) return;
    // Il nous croit parti et continue de son côté : on continue du nôtre.
    if (out[this.me]) {
      this.on.apart();
      return this.part([from]);
    }
    for (const [member, t] of Object.entries(out)) if (!this.find(member)) this.add(stint(member, t.p, '', t.f, t.f - 1, t.b));
    this.reports.set(from.member, out);
    this.part(this.stints.filter((s) => out[s.member]));
    this.settle();
  }

  /** Des partants dont le dernier tour n'est pas encore convenu. */
  private leaving(): boolean {
    return this.stints.some((s) => s.trace && s.end === Infinity);
  }

  /** Ceux dont il faut l'avis. Un nouveau venu parle en dernier, après les plus anciens que lui. */
  private voters(): Stint[] {
    const live = this.live();
    const by = this.mine?.by;
    if (!this.quiet() || !by) return live;
    return live.filter((s) => !s.by || s.by[1] < by[1] || (s.by[1] === by[1] && s.member < this.me));
  }

  /** Ce joueur a-t-il annoncé les mêmes départs que nous ? */
  private agrees(s: Stint): boolean {
    const r = this.reports.get(s.member);
    return r !== undefined && this.stints.every((x) => (x.trace !== null) === (r[x.member] !== undefined));
  }

  private settle(): void {
    const voters = this.voters();
    if (!this.leaving() || !voters.every((s) => this.agrees(s))) return;
    const quiet = this.quiet() && voters.length > 0;
    const entries: [Stint, number, Entry][] = [];
    for (const s of this.stints) {
      if (!s.trace || s.end < Infinity) continue;
      const views = voters.map((v) => this.reports.get(v.member)![s.member]);
      if (!quiet) views.push(s.trace);
      s.end = views.find((v) => v.done)?.have ?? Math.max(...views.map((v) => v.have));
      for (const v of views) {
        for (const [n, m] of v.tail) {
          if (n <= s.last || n > s.end) continue;
          s.got.set(n, m);
          if (m.b) entries.push([s, n, m.b]);
        }
      }
      s.last = Math.max(s.last, s.end);
    }
    for (const [s, n, b] of entries) this.enter(s, n, b);
    // Entrés sur un ordre que presque personne n'a reçu : l'invitation ne compte pas.
    const voided = this.stints.filter((s) => s.by && (this.find(s.by[0])?.end ?? Infinity) < s.by[1]);
    if (voided.length > 0) this.stints = this.stints.filter((s) => !voided.includes(s));
    if (this.mine && voided.includes(this.mine)) {
      this.mine = null;
      this.on.apart();
    }
    if (quiet && this.mine) this.tell();
    this.release();
  }
}

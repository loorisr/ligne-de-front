import { UNITS, sec } from './data';
import type { Command, DiploAct, OfferKind, PlayerId, Relation, SignalKind } from './types';
import type { World } from './world';

/** Une trêve est toujours limitée : la partie ne peut pas s'enliser. */
export const TRUCE_TICKS = sec(300);
/** On peut prolonger une trêve quand il en reste moins que cela. */
export const RENEW_TICKS = sec(60);
/** Délai entre la rupture d'un accord et le retour des combats. */
export const NOTICE_TICKS = sec(20);
export const OFFER_TICKS = sec(40);

export interface Offer {
  kind: OfferKind;
  until: number;
}

export interface Signal {
  kind: SignalKind;
  x: number;
  y: number;
  tick: number;
}

const square = <T>(n: number, v: T): T[][] => Array.from({ length: n }, () => new Array<T>(n).fill(v));

/** Accords entre camps. Les relations elles-mêmes sont toujours réciproques. */
export class Diplomacy {
  readonly relations: Relation[][];
  /** offers[de][à] */
  readonly offers: (Offer | null)[][];
  /** Tic de fin de trêve, 0 sans trêve. */
  readonly truceEnd: number[][];
  /** Tic où la guerre reprend après une rupture, 0 sinon. */
  readonly warAt: number[][];
  /** Alliances et trêves rompues par chacun : une réputation, connue de tous. */
  readonly betrayals: number[];
  /** Valeur cumulée des dons, gifts[de][à]. */
  readonly gifts: number[][];
  /** Dernier signal envoyé par chacun à ses alliés. */
  readonly signals: (Signal | null)[];

  constructor(private w: World) {
    const setups = w.config.players;
    const n = setups.length;
    this.relations = setups.map((a, i) =>
      setups.map((b, j) => (i === j || (a.team !== undefined && a.team === b.team) ? 'ally' : 'enemy')),
    );
    this.offers = square<Offer | null>(n, null);
    this.truceEnd = square(n, 0);
    this.warAt = square(n, 0);
    this.gifts = square(n, 0);
    this.betrayals = new Array<number>(n).fill(0);
    this.signals = new Array<Signal | null>(n).fill(null);
  }

  private alive(p: PlayerId): boolean {
    return this.w.players[p] !== undefined && !this.w.players[p].defeated;
  }

  /** Une alliance doit toujours laisser au moins un adversaire. */
  canAlly(a: PlayerId, b: PlayerId): boolean {
    if (a === b || !this.alive(a) || !this.alive(b) || this.relations[a][b] === 'ally') return false;
    for (const p of this.w.players) {
      for (const q of this.w.players) {
        if (p.id >= q.id || p.defeated || q.defeated) continue;
        if ((p.id === a && q.id === b) || (p.id === b && q.id === a)) continue;
        if (this.relations[p.id][q.id] !== 'ally') return true;
      }
    }
    return false;
  }

  canTruce(a: PlayerId, b: PlayerId): boolean {
    if (a === b || !this.alive(a) || !this.alive(b)) return false;
    if (this.relations[a][b] === 'enemy') return true;
    return this.relations[a][b] === 'neutral' && this.warAt[a][b] === 0 && this.truceEnd[a][b] - this.w.tick < RENEW_TICKS;
  }

  exec(me: PlayerId, cmd: Extract<Command, { t: 'diplo' | 'gift' | 'signal' | 'say' }>): void {
    if (cmd.t === 'signal') {
      if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
      const last = this.signals[me];
      if (last && this.w.tick - last.tick < sec(2)) return;
      this.signals[me] = { kind: cmd.kind, x: cmd.x, y: cmd.y, tick: this.w.tick };
      this.w.emit({ t: 'signal', from: me, kind: cmd.kind, x: cmd.x, y: cmd.y });
      return;
    }
    const to = cmd.to;
    if (to === me || !this.alive(to)) return;
    if (cmd.t === 'say') {
      this.w.emit({ t: 'say', from: me, to, line: cmd.line });
    } else if (cmd.t === 'gift') {
      this.gift(me, to, cmd.steel, cmd.oil);
    } else if (this.w.config.diplomacy) {
      this.act(me, to, cmd.act);
    }
  }

  private gift(me: PlayerId, to: PlayerId, steel: number, oil: number): void {
    if (!this.w.config.diplomacy && this.relations[me][to] !== 'ally') return;
    const from = this.w.players[me];
    const s = Math.min(from.steel, Math.max(0, Math.floor(steel) || 0));
    const o = Math.min(from.oil, Math.max(0, Math.floor(oil) || 0));
    if (s + o <= 0) return;
    from.steel -= s;
    from.oil -= o;
    this.w.players[to].steel += s;
    this.w.players[to].oil += o;
    this.gifts[me][to] += s + 2 * o;
    this.w.emit({ t: 'gift', from: me, to, steel: s, oil: o });
  }

  private act(me: PlayerId, to: PlayerId, act: DiploAct): void {
    const theirs = this.offers[to][me];
    switch (act) {
      case 'war':
        if (this.relations[me][to] === 'enemy' || this.warAt[me][to] > 0) return;
        this.offers[me][to] = this.offers[to][me] = null;
        this.warAt[me][to] = this.warAt[to][me] = this.w.tick + NOTICE_TICKS;
        this.betrayals[me]++;
        this.w.emit({ t: 'breach', from: me, to, was: this.relations[me][to] });
        return;
      case 'refuse':
        if (!theirs) return;
        this.offers[to][me] = null;
        this.w.emit({ t: 'refused', from: me, to, kind: theirs.kind });
        return;
      case 'withdraw':
        this.offers[me][to] = null;
        return;
      default: {
        const allowed = act === 'ally' ? this.canAlly(me, to) : this.canTruce(me, to);
        if (!allowed) return;
        if (theirs?.kind === act) {
          this.settle(me, to, act);
          return;
        }
        if (this.offers[me][to]?.kind === act) return;
        this.offers[me][to] = { kind: act, until: this.w.tick + OFFER_TICKS };
        this.w.emit({ t: 'offer', from: me, to, kind: act });
      }
    }
  }

  private settle(a: PlayerId, b: PlayerId, kind: OfferKind): void {
    this.offers[a][b] = this.offers[b][a] = null;
    this.warAt[a][b] = this.warAt[b][a] = 0;
    this.truceEnd[a][b] = this.truceEnd[b][a] = kind === 'truce' ? this.w.tick + TRUCE_TICKS : 0;
    this.set(a, b, kind === 'truce' ? 'neutral' : 'ally');
  }

  private set(a: PlayerId, b: PlayerId, now: Relation): void {
    this.relations[a][b] = this.relations[b][a] = now;
    this.w.emit({ t: 'relation', a, b, now });
  }

  update(): void {
    const { tick } = this.w;
    const n = this.relations.length;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const o = this.offers[a][b];
        if (o && (o.until <= tick || !this.alive(a) || !this.alive(b))) this.offers[a][b] = null;
        if (b <= a || this.relations[a][b] === 'enemy' || !this.alive(a) || !this.alive(b)) continue;
        const broken = this.warAt[a][b] > 0 && this.warAt[a][b] <= tick;
        const expired = this.relations[a][b] === 'neutral' && this.truceEnd[a][b] <= tick;
        if (!broken && !expired) continue;
        this.warAt[a][b] = this.warAt[b][a] = 0;
        this.truceEnd[a][b] = this.truceEnd[b][a] = 0;
        this.set(a, b, 'enemy');
      }
    }
  }
}

/** Puissance affichée à tous, IA comprise : valeur de l'armée et de la base. */
export function power(w: World): number[] {
  const out = w.players.map(() => 0);
  for (const u of w.units) {
    const c = UNITS[u.kind].cost;
    out[u.owner] += (c.steel + 2 * c.oil + 4 * c.men) / 10;
  }
  for (const b of w.solid) if (b.done) out[b.owner] += b.def.cost.steel / 20;
  return out.map((v) => Math.round(v));
}

import { UNITS, sec } from './data';
import type { Command, Mood, NoticeCode, OfferKind, PlayerId, Relation, SignalKind, Terms } from './types';
import type { World } from './world';

/** Une trêve est toujours limitée : la partie ne peut pas s'enliser. */
export const TRUCE_TICKS = sec(300);
/** On peut prolonger une trêve quand il en reste moins que cela. */
export const RENEW_TICKS = sec(60);
/** Délai entre la rupture d'un accord et le retour des combats. */
export const NOTICE_TICKS = sec(20);
export const OFFER_TICKS = sec(40);

/** Les contreparties manquent dans les offres des anciennes sauvegardes. */
export interface Offer extends Partial<Terms> {
  kind: OfferKind;
  until: number;
}

/** Plus grosse contrepartie possible dans une offre. */
const DEAL_MAX = 5000;
const amount = (v: number | undefined): number => Math.max(-DEAL_MAX, Math.min(DEAL_MAX, Math.trunc(Number(v)) || 0));
export const termsOf = (o: Partial<Terms>): Terms => ({ steel: o.steel ?? 0, oil: o.oil ?? 0, against: o.against ?? -1 });
/** Contreparties présentes dans l'ordre. */
const given = (c: Partial<Terms>): Partial<Terms> => ({ ...(c.steel === undefined ? {} : { steel: c.steel }), ...(c.oil === undefined ? {} : { oil: c.oil }), ...(c.against === undefined ? {} : { against: c.against }) });
const same = (a: Terms, b: Terms): boolean => a.steel === b.steel && a.oil === b.oil && a.against === b.against;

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
  /** Valeur cumulée des échanges entre deux camps, dans les deux sens. */
  readonly trade: number[][];
  /** Ce que chaque IA pense des autres, moods[de][à]. */
  readonly moods: Mood[][];
  /** Missiles intercontinentaux tirés, strikes[de][à], et combien de fois chacun a tiré sans avoir été visé. */
  readonly strikes: number[][];
  readonly firsts: number[];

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
    this.trade = square(n, 0);
    this.moods = square<Mood>(n, 2);
    this.strikes = square(n, 0);
    this.firsts = new Array<number>(n).fill(0);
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

  /** Échanger des réserves : seulement avec un partenaire, et pas pendant une rupture. */
  canDeal(a: PlayerId, b: PlayerId): boolean {
    return a !== b && this.alive(a) && this.alive(b) && this.relations[a][b] !== 'enemy' && this.warAt[a][b] === 0;
  }

  /** `a` peut-il demander à `b` d'entrer en guerre contre `foe` ? */
  canJoin(a: PlayerId, b: PlayerId, foe: PlayerId): boolean {
    return this.canDeal(a, b) && foe !== b && this.alive(foe) && this.relations[a][foe] === 'enemy';
  }

  private allowed(a: PlayerId, b: PlayerId, kind: OfferKind, t: Terms): boolean {
    if (kind === 'ally') return this.canAlly(a, b);
    if (kind === 'truce') return this.canTruce(a, b);
    if (kind === 'join') return this.canJoin(a, b, t.against);
    return this.canDeal(a, b) && (t.steel !== 0 || t.oil !== 0);
  }

  exec(me: PlayerId, cmd: Extract<Command, { t: 'diplo' | 'gift' | 'signal' | 'say' | 'mood' }>): void {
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
    } else if (cmd.t === 'mood') {
      this.moods[me][to] = cmd.value;
    } else if (cmd.t === 'gift') {
      this.gift(me, to, cmd.steel, cmd.oil);
    } else if (this.w.config.diplomacy) {
      this.act(me, to, cmd);
    } else if (this.relations[me][to] === 'ally' && (cmd.act === 'deal' || ((cmd.act === 'accept' || cmd.act === 'refuse' || cmd.act === 'withdraw') && this.dealing(me, to)))) {
      // Alliances définitives : il ne reste que les échanges.
      this.act(me, to, cmd);
    }
  }

  private dealing(a: PlayerId, b: PlayerId): boolean {
    return this.offers[a][b]?.kind === 'deal' || this.offers[b][a]?.kind === 'deal';
  }

  private transfer(from: PlayerId, to: PlayerId, steel: number, oil: number): void {
    const a = this.w.players[from];
    const b = this.w.players[to];
    if (!a.free) {
      a.steel -= steel;
      a.oil -= oil;
    }
    b.steel += steel;
    b.oil += oil;
  }

  private gift(me: PlayerId, to: PlayerId, steel: number, oil: number): void {
    if (!this.w.config.diplomacy && this.relations[me][to] !== 'ally') return;
    const from = this.w.players[me];
    const s = Math.min(from.steel, Math.max(0, Math.floor(steel) || 0));
    const o = Math.min(from.oil, Math.max(0, Math.floor(oil) || 0));
    if (s + o <= 0) return;
    this.transfer(me, to, s, o);
    this.gifts[me][to] += s + 2 * o;
    this.w.emit({ t: 'gift', from: me, to, steel: s, oil: o });
  }

  /** Ce que `me` ne peut pas payer dans ces conditions, vues par lui. */
  private lack(me: PlayerId, steel: number, oil: number): NoticeCode | null {
    const p = this.w.players[me];
    if (p.free) return null;
    return p.steel < steel ? 'noSteel' : p.oil < oil ? 'noOil' : null;
  }

  private act(me: PlayerId, to: PlayerId, cmd: Extract<Command, { t: 'diplo' }>): void {
    const theirs = this.offers[to][me];
    switch (cmd.act) {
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
        this.w.emit({ t: 'refused', from: me, to, kind: theirs.kind, ...termsOf(theirs) });
        return;
      case 'withdraw':
        this.offers[me][to] = null;
        return;
      case 'accept': {
        if (!theirs) return;
        const t = termsOf(theirs);
        if (same(termsOf({ ...t, ...given(cmd) }), t)) this.settle(to, me, theirs.kind, t);
        return;
      }
      default: {
        const t: Terms = { steel: amount(cmd.steel), oil: amount(cmd.oil), against: cmd.act === 'join' ? (cmd.against ?? -1) : -1 };
        if (!['truce', 'ally', 'deal', 'join'].includes(cmd.act) || !this.allowed(me, to, cmd.act, t)) return;
        const plain = t.steel === 0 && t.oil === 0;
        const mine = this.offers[me][to];
        // Chacun propose la même chose sans condition : c'est conclu.
        if (theirs?.kind === cmd.act && plain && !theirs.steel && !theirs.oil && cmd.act !== 'join') return this.settle(to, me, cmd.act, t);
        if (mine?.kind === cmd.act && same(termsOf(mine), t)) return;
        const lack = this.lack(me, t.steel, t.oil);
        if (lack) return this.w.notice(me, lack);
        const counter = theirs?.kind === cmd.act;
        if (counter) this.offers[to][me] = null;
        this.offers[me][to] = { kind: cmd.act, until: this.w.tick + OFFER_TICKS, ...t };
        this.w.emit({ t: 'offer', from: me, to, kind: cmd.act, counter, ...t });
      }
    }
  }

  /** `to` accepte l'offre de `from`. Personne ne paie sans que l'autre ait tenu sa part. */
  private settle(from: PlayerId, to: PlayerId, kind: OfferKind, t: Terms): void {
    if (!this.allowed(from, to, kind, t)) {
      this.offers[from][to] = null;
      return;
    }
    const mine = this.lack(to, -t.steel, -t.oil);
    if (mine) return this.w.notice(to, mine);
    this.offers[from][to] = this.offers[to][from] = null;
    if (this.lack(from, t.steel, t.oil)) {
      this.w.emit({ t: 'say', from, to, line: 'poor' });
      return;
    }
    if (t.steel > 0 || t.oil > 0) this.transfer(from, to, Math.max(0, t.steel), Math.max(0, t.oil));
    if (t.steel < 0 || t.oil < 0) this.transfer(to, from, Math.max(0, -t.steel), Math.max(0, -t.oil));
    this.w.emit({ t: 'sealed', from, to, kind, ...t });
    if (kind === 'deal') {
      const worth = Math.abs(t.steel) + 2 * Math.abs(t.oil);
      this.trade[from][to] += worth;
      this.trade[to][from] += worth;
    } else if (kind === 'join') {
      if (this.relations[to][t.against] !== 'enemy') this.act(to, t.against, { t: 'diplo', to: t.against, act: 'war' });
    } else {
      this.warAt[from][to] = this.warAt[to][from] = 0;
      this.truceEnd[from][to] = this.truceEnd[to][from] = kind === 'truce' ? this.w.tick + TRUCE_TICKS : 0;
      this.set(from, to, kind === 'truce' ? 'neutral' : 'ally');
    }
  }

  /**
   * Un missile intercontinental part vers ces camps. Le tirer sans que la cible
   * ait déjà tiré sur nous ou sur un allié fait perdre tous ses accords. Renvoie vrai dans ce cas.
   */
  fired(by: PlayerId, at: PlayerId[]): boolean {
    const first = at.length > 0 ? !at.every((v) => this.provoked(by, v)) : !this.w.players.some((p) => this.provoked(by, p.id));
    for (const v of at) this.strikes[by][v]++;
    if (first) this.firsts[by]++;
    if (!this.w.config.diplomacy) return first;
    let broken = false;
    for (const p of this.w.players) {
      if (p.id === by || !this.alive(p.id) || this.relations[p.id][by] === 'enemy' || !(first || at.includes(p.id))) continue;
      broken = true;
      this.offers[p.id][by] = this.offers[by][p.id] = null;
      if (this.warAt[p.id][by] > 0) continue;
      this.warAt[p.id][by] = this.warAt[by][p.id] = this.w.tick + NOTICE_TICKS;
      this.w.emit({ t: 'breach', from: p.id, to: by, was: this.relations[p.id][by] });
    }
    // La faute revient au tireur, même si ce sont les autres qui rompent.
    if (broken) this.betrayals[by]++;
    return first;
  }

  /** `v` a-t-il déjà tiré un missile intercontinental sur ce camp ou un de ses alliés ? */
  provoked(p: PlayerId, v: PlayerId): boolean {
    return this.w.players.some((s) => s.id !== v && this.relations[p][s.id] === 'ally' && this.strikes[v][s.id] > 0);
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

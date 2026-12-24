import { sec } from '../sim/data';
import { power, termsOf } from '../sim/diplomacy';
import { Rng } from '../sim/rng';
import type { Command, Mood, OfferKind, PlayerId, SayLine, Terms } from '../sim/types';
import type { World } from '../sim/world';

/** Caractère d'une IA, tiré avec la carte et montré au joueur. */
export type Temper = 'loyal' | 'shrewd' | 'fierce';

export function temperOf(seed: number, player: PlayerId): Temper {
  const all: Temper[] = ['loyal', 'shrewd', 'fierce'];
  // Décalage par joueur : une même partie réunit des caractères différents.
  return all[(new Rng(seed * 17 + 3).int(3) + player) % 3];
}

const TRAITS: Record<Temper, { mood: number; ally: number; truce: number; greed: number }> = {
  loyal: { mood: 6, ally: 8, truce: 6, greed: 1 },
  shrewd: { mood: 0, ally: 12, truce: 4, greed: 1.6 },
  fierce: { mood: -12, ally: 24, truce: -12, greed: 0.8 },
};

const PERIOD = sec(4);

/** Réponse à une offre : oui, non et pourquoi, ou d'autres conditions. */
interface Reply {
  yes: boolean;
  why: SayLine;
  counter?: Terms;
}

const FREE: Terms = { steel: 0, oil: 0, against: -1 };
const round = (v: number, step: number): number => Math.round(v / step) * step;

/** Ce que l'IA laisse voir de son opinion. */
export const moodOf = (opinion: number): Mood => (opinion < -35 ? 0 : opinion < -10 ? 1 : opinion < 18 ? 2 : opinion < 42 ? 3 : 4);

/**
 * Diplomate d'une IA. Il ne se sert que de ce que tout le monde sait : les
 * puissances affichées, les accords, les dons reçus et les coups subis.
 */
export class Diplomat {
  readonly temper: Temper;
  /** De -100 (haine) à 100 (confiance). */
  readonly opinion: number[];
  /** Adversaire visé en priorité. */
  foe: PlayerId | null = null;
  /** Appel d'un allié à honorer. */
  help: { x: number; y: number; until: number } | null = null;
  strike: { x: number; y: number; until: number } | null = null;

  private rng: Rng;
  private base: number[];
  private hurt: number[];
  private gifts: number[];
  private betrayals: number[];
  private traded: number[];
  /** Premières frappes intercontinentales de chacun, et missiles reçus de chacun, au dernier bilan. */
  private firsts: number[];
  private struck: number[];
  private heard: number[];
  /** Tic de réponse prévu à chaque offre reçue. */
  private answerAt: number[];
  private nextOffer: number[];
  private nextCounter: number[];
  private nextDeal: number[];
  /** Camp qu'un partenaire nous a demandé d'attaquer. */
  private pledge: { foe: PlayerId; until: number } | null = null;
  private nextGift = 0;
  private lastThink = -PERIOD;

  constructor(
    private me: PlayerId,
    seed: number,
    n: number,
  ) {
    this.rng = new Rng(seed * 101 + me * 6151 + 11);
    this.temper = temperOf(seed, me);
    this.base = Array.from({ length: n }, () => TRAITS[this.temper].mood + this.rng.range(-8, 8));
    this.opinion = this.base.slice();
    const zeros = (): number[] => new Array<number>(n).fill(0);
    this.hurt = zeros();
    this.gifts = zeros();
    this.betrayals = zeros();
    this.traded = zeros();
    this.firsts = zeros();
    this.struck = zeros();
    this.nextCounter = zeros();
    this.nextDeal = Array.from({ length: n }, () => sec(150) + this.rng.int(sec(90)));
    this.heard = zeros();
    this.answerAt = zeros();
    this.nextOffer = Array.from({ length: n }, () => sec(70) + this.rng.int(sec(60)));
  }

  think(w: World, armyPop: number, out: Command[]): void {
    this.listen(w, armyPop, out);
    if (this.help && this.help.until < w.tick) this.help = null;
    if (this.strike && this.strike.until < w.tick) this.strike = null;
    if (this.pledge && this.pledge.until < w.tick) this.pledge = null;
    const slow = w.tick - this.lastThink >= PERIOD;
    if (slow) this.lastThink = w.tick;
    const pow = power(w);
    if (slow) this.feel(w, pow, out);
    this.chooseFoe(w, pow);
    this.answer(w, pow, out);
    if (!slow) return;
    this.barter(w, out);
    if (w.config.diplomacy) this.initiate(w, pow, out);
  }

  private others(w: World): PlayerId[] {
    return w.players.filter((p) => p.id !== this.me && !p.defeated).map((p) => p.id);
  }

  private enemies(w: World): PlayerId[] {
    return this.others(w).filter((p) => w.isEnemy(this.me, p));
  }

  private allies(w: World): PlayerId[] {
    return this.others(w).filter((p) => w.isAlly(this.me, p));
  }

  // ------------------------------------------------------------------ alliés

  private listen(w: World, armyPop: number, out: Command[]): void {
    for (const a of this.allies(w)) {
      const s = w.diplomacy.signals[a];
      if (!s || s.tick <= this.heard[a]) continue;
      this.heard[a] = s.tick;
      if (w.tick - s.tick > sec(10)) continue;
      const p = w.players[this.me];
      let line: SayLine;
      if (s.kind === 'steel' || s.kind === 'oil') {
        const have = s.kind === 'steel' ? p.steel : p.oil;
        if (have >= 150 && w.tick >= this.nextGift) {
          this.nextGift = w.tick + sec(60);
          const n = Math.min(s.kind === 'steel' ? 200 : 100, Math.floor(have * 0.5));
          out.push({ t: 'gift', to: a, steel: s.kind === 'steel' ? n : 0, oil: s.kind === 'oil' ? n : 0 });
          line = 'sent';
        } else {
          line = 'poor';
        }
      } else if (s.kind === 'help') {
        line = armyPop >= 4 ? 'coming' : 'busy';
        if (armyPop >= 4) this.help = { x: s.x, y: s.y, until: w.tick + sec(45) };
      } else {
        line = armyPop >= 6 ? 'marching' : 'busy';
        this.strike = { x: s.x, y: s.y, until: w.tick + sec(200) };
      }
      out.push({ t: 'say', to: a, line });
    }
  }

  // ------------------------------------------------------------------ opinion

  private feel(w: World, pow: number[], out: Command[]): void {
    const d = w.diplomacy;
    const mine = w.players[this.me];
    const enemies = this.enemies(w);
    const lead = enemies.reduce<PlayerId | null>((m, e) => (m === null || pow[e] > pow[m] ? e : m), null);
    for (const b of this.others(w)) {
      let o = this.opinion[b];
      const hit = mine.hurt[b] - this.hurt[b];
      this.hurt[b] = mine.hurt[b];
      o -= Math.min(10, hit / 70);
      const gift = d.gifts[b][this.me] - this.gifts[b];
      this.gifts[b] = d.gifts[b][this.me];
      if (gift > 0) {
        o += Math.min(28, (gift / 14) * TRAITS[this.temper].greed);
        if (gift >= 40) out.push({ t: 'say', to: b, line: 'thanks' });
      }
      // Commercer ensemble rapproche, lentement.
      const trade = d.trade[b][this.me] - this.traded[b];
      this.traded[b] = d.trade[b][this.me];
      if (trade > 0) o += Math.min(5, trade / 60);
      const treason = d.betrayals[b] - this.betrayals[b];
      this.betrayals[b] = d.betrayals[b];
      if (treason > 0) o -= (d.warAt[this.me][b] > 0 ? 55 : 22) * treason;
      // Une première frappe ne s'oublie pas, même des années après.
      if (d.firsts[b] > this.firsts[b]) {
        this.firsts[b] = d.firsts[b];
        o -= 60;
        this.base[b] -= 25;
        if (d.strikes[b][this.me] > this.struck[b] || this.temper !== 'fierce') out.push({ t: 'say', to: b, line: 'horror' });
      }
      if (d.strikes[b][this.me] > this.struck[b]) {
        this.struck[b] = d.strikes[b][this.me];
        o -= 50;
      }
      // Un ennemi commun plus fort que nous rapproche.
      if (lead !== null && lead !== b && w.isEnemy(b, lead) && pow[lead] > pow[this.me] * 1.15 && o < 40) o += 1;
      if (w.isAlly(this.me, b) && o < 60) o += 0.8;
      o += (this.base[b] - o) * 0.012;
      this.opinion[b] = Math.max(-100, Math.min(100, o));
      const mood = moodOf(this.opinion[b]);
      if (mood !== d.moods[this.me][b]) out.push({ t: 'mood', to: b, value: mood });
    }
  }

  private chooseFoe(w: World, pow: number[]): void {
    const enemies = this.enemies(w);
    const mean = pow.reduce((a, b) => a + b, 0) / Math.max(1, this.others(w).length + 1);
    const allies = this.allies(w);
    const home = w.map.starts[this.me];
    const score = (e: PlayerId): number => {
      const s = w.map.starts[e];
      const dist = Math.sqrt((s.x - home.x) * (s.x - home.x) + (s.y - home.y) * (s.y - home.y));
      let v = (dist / w.map.size) * 45 + (pow[e] / Math.max(1, mean)) * 14 + this.opinion[e] * 0.5;
      if (allies.some((a) => w.isEnemy(a, e))) v -= 20;
      if (e === this.foe) v -= 14;
      if (e === this.pledge?.foe) v -= 45;
      return v;
    };
    let best: PlayerId | null = null;
    let bestS = Infinity;
    for (const e of enemies) {
      const v = score(e);
      if (v < bestS) {
        bestS = v;
        best = e;
      }
    }
    this.foe = best;
  }

  // ------------------------------------------------------------------ négociation

  private wants(w: World, pow: number[], b: PlayerId, kind: OfferKind): { score: number; why: SayLine } {
    const o = this.opinion[b];
    const t = TRAITS[this.temper];
    const enemies = this.enemies(w);
    let why: SayLine = o < -15 ? 'grudge' : 'notNow';
    if (kind === 'truce') {
      let s = o + t.truce;
      const other = enemies.filter((e) => e !== b).length;
      if (other === 0) s -= 30;
      else if (other >= 2) s += 8;
      if (pow[b] > pow[this.me] * 1.3) s += 22;
      else if (pow[b] < pow[this.me] * 0.6) {
        s -= 18;
        why = 'strong';
      }
      // Un missile pointé sur soi rend plus conciliant.
      const armed = (p: PlayerId): boolean => w.solid.some((x) => x.kind === 'icbm' && x.owner === p && x.done && x.charge < sec(60));
      if (w.config.icbm && armed(b) && !armed(this.me)) s += 16;
      if (b === this.foe) {
        s -= 14;
        if (why === 'notNow') why = 'target';
      }
      return { score: s, why };
    }
    const friends = this.allies(w);
    if (friends.some((a) => w.isEnemy(a, b))) return { score: -100, why: 'friend' };
    let s = o - t.ally;
    if (w.relation(this.me, b) === 'neutral') s += 8;
    const common = enemies.filter((e) => e !== b && w.isEnemy(b, e));
    if (common.length === 0) s -= 25;
    else if (common.some((e) => pow[e] > pow[this.me])) s += 14;
    const total = this.others(w).reduce((n, p) => n + pow[p], pow[this.me]);
    const bloc = friends.reduce((n, p) => n + pow[p], pow[this.me] + pow[b]);
    if (bloc > total * 0.72) {
      s -= 40;
      if (why === 'notNow') why = 'strong';
    }
    return { score: s - friends.length * 14, why };
  }

  private answer(w: World, pow: number[], out: Command[]): void {
    for (const b of this.others(w)) {
      const offer = w.diplomacy.offers[b][this.me];
      if (!offer) {
        this.answerAt[b] = 0;
        continue;
      }
      // Quelques secondes de réflexion, comme un humain.
      if (this.answerAt[b] === 0) {
        this.answerAt[b] = w.tick + sec(2) + this.rng.int(sec(4));
        continue;
      }
      if (w.tick < this.answerAt[b]) continue;
      this.answerAt[b] = 0;
      const t = termsOf(offer);
      const read = { steel: t.steel, oil: t.oil, against: t.against };
      const p = w.players[this.me];
      const poor = p.steel < -t.steel || p.oil < -t.oil;
      const reply = poor ? this.haggle(w, pow, b, offer.kind, t) : this.consider(w, pow, b, offer.kind, t);
      if (reply.yes) {
        out.push({ t: 'diplo', to: b, act: 'accept', ...read });
        if (offer.kind === 'join') {
          this.pledge = { foe: t.against, until: w.tick + sec(300) };
          out.push({ t: 'say', to: b, line: 'joining' });
        }
      } else if (reply.counter && w.tick >= this.nextCounter[b]) {
        this.nextCounter[b] = w.tick + sec(45);
        out.push({ t: 'diplo', to: b, act: offer.kind, ...reply.counter });
      } else {
        out.push({ t: 'diplo', to: b, act: 'refuse' }, { t: 'say', to: b, line: reply.why });
        if (offer.kind !== 'deal') this.opinion[b] -= 1.5;
      }
    }
  }

  /** Valeur, en acier, de ce que cette IA reçoit (positif) ou cède. Ce qui lui manque vaut plus. */
  private worth(w: World, steel: number, oil: number): number {
    const p = w.players[this.me];
    const s = p.steel < 150 ? 1.4 : p.steel < 500 ? 1 : p.steel < 1100 ? 0.75 : 0.5;
    const o = Math.min(3, w.oilPrice) * (p.oil < 60 ? 1.5 : p.oil < 220 ? 1.05 : p.oil < 500 ? 0.7 : 0.4);
    return steel * s + oil * o;
  }

  private consider(w: World, pow: number[], b: PlayerId, kind: OfferKind, t: Terms): Reply {
    return kind === 'deal' ? this.judge(w, b, t) : kind === 'join' ? this.enlist(w, pow, b, t) : this.weigh(w, pow, b, kind, t);
  }

  /** Elle ne peut pas payer ce qu'on lui demande : elle propose ce qu'elle peut, si l'accord l'intéresse. */
  private haggle(w: World, pow: number[], b: PlayerId, kind: OfferKind, t: Terms): Reply {
    const p = w.players[this.me];
    const no: Reply = { yes: false, why: 'poor' };
    // Plus petite part de l'offre que les réserves permettent, en gardant de quoi vivre.
    const k = Math.min(t.steel < 0 ? (p.steel * 0.7) / -t.steel : 1, t.oil < 0 ? (p.oil * 0.7) / -t.oil : 1);
    if (k < 0.25) return no;
    const part = (v: number): number => (v < 0 || kind === 'deal' ? Math.trunc((v * k) / 10) * 10 : v);
    const less: Terms = { steel: part(t.steel), oil: part(t.oil), against: t.against };
    if (less.steel === 0 && less.oil === 0) return no;
    if (!this.consider(w, pow, b, kind, less).yes) return no;
    return { ...no, counter: { ...less, steel: -less.steel, oil: -less.oil } };
  }

  /** Trêve ou alliance, avec un paiement éventuel. S'il s'en faut de peu, elle dit son prix. */
  private weigh(w: World, pow: number[], b: PlayerId, kind: OfferKind, t: Terms): Reply {
    const { score, why } = this.wants(w, pow, b, kind);
    const { greed } = TRAITS[this.temper];
    // Vu d'elle, ce que l'autre donne est reçu. Un paiement ne fait pas tout oublier.
    const paid = Math.max(-60, Math.min(32, (this.worth(w, t.steel, t.oil) / 7.5) * greed));
    const total = score + paid;
    if (total >= 0) return { yes: true, why };
    // Une alliance ne s'achète pas, une trêve oui.
    const lack = -(score + 0.5);
    if (kind === 'ally' || lack > 28 || lack <= 0) return { yes: false, why };
    return { yes: false, why, counter: { ...FREE, steel: -Math.max(50, Math.ceil(((lack * 9) / greed) / 50) * 50) } };
  }

  /** Un échange : accepté s'il est à peu près juste, corrigé s'il l'est presque. */
  private judge(w: World, b: PlayerId, t: Terms): Reply {
    const got = this.worth(w, Math.max(0, t.steel), Math.max(0, t.oil));
    const given = this.worth(w, Math.max(0, -t.steel), Math.max(0, -t.oil));
    const o = this.opinion[b];
    // Un ami obtient un meilleur prix, un marchand opportuniste garde sa marge.
    const margin = (this.temper === 'shrewd' ? 1.12 : 1.02) - Math.max(-0.1, Math.min(0.22, o / 260));
    const fair = given * margin;
    if (got >= fair) return { yes: true, why: 'thanks' };
    // Sans rien en échange, c'est un don : à un ami dans le besoin, et pas souvent.
    if (got === 0) {
      const p = w.players[this.me];
      const ok = o >= 40 && w.tick >= this.nextGift && p.steel >= -t.steel * 2.5 && p.oil >= -t.oil * 2.5;
      if (ok) this.nextGift = w.tick + sec(90);
      return { yes: ok, why: 'poor' };
    }
    const k = fair / got;
    if (k > 2.6) return { yes: false, why: 'unfair' };
    const more = (v: number, step: number): number => (v > 0 ? Math.ceil((v * k) / step) * step : v);
    // Contre-offre, de son point de vue à elle : les signes s'inversent.
    return { yes: false, why: 'unfair', counter: { ...FREE, steel: -more(t.steel, 10), oil: -more(t.oil, 5) } };
  }

  /** Entrer en guerre contre un tiers à la demande de `b`. */
  private enlist(w: World, pow: number[], b: PlayerId, t: Terms): Reply {
    const foe = t.against;
    if (w.isAlly(this.me, foe)) return { yes: false, why: 'friend' };
    const already = w.isEnemy(this.me, foe);
    let s = this.opinion[b] * 0.6 + Math.min(30, (this.worth(w, t.steel, t.oil) / 9) * TRAITS[this.temper].greed);
    if (w.isAlly(this.me, b)) s += 10;
    if (already) s += 14;
    // Rompre une trêve engage sa parole : un camp loyal y rechigne.
    else s -= (this.temper === 'loyal' ? 30 : this.temper === 'fierce' ? 6 : 16) + this.opinion[foe] * 0.5;
    if (pow[foe] > pow[this.me] * 1.5) s -= 12;
    if (this.pledge) s -= 10;
    return { yes: s >= 0, why: already ? 'busy' : this.temper === 'loyal' ? 'sworn' : 'notNow' };
  }

  /** Propose à un partenaire ce qu'elle a en trop contre ce qui lui manque, au cours du marché et sans commission. */
  private barter(w: World, out: Command[]): void {
    const p = w.players[this.me];
    const oily = p.oil > 330 && p.steel < 420;
    const rich = p.steel > 750 && p.oil < 110 && w.maxAge > 1;
    if (!oily && !rich) return;
    for (const b of this.others(w)) {
      if (w.tick < this.nextDeal[b] || !w.diplomacy.canDeal(this.me, b) || w.diplomacy.offers[this.me][b] || w.diplomacy.offers[b][this.me]) continue;
      this.nextDeal[b] = w.tick + sec(170) + this.rng.int(sec(110));
      const steel = Math.max(20, round(100 * Math.min(3, w.oilPrice), 10));
      out.push({ t: 'diplo', to: b, act: 'deal', steel: oily ? -steel : steel, oil: oily ? 100 : -100 });
      return;
    }
  }

  private initiate(w: World, pow: number[], out: Command[]): void {
    const enemies = this.enemies(w);
    const allies = this.allies(w);
    const mine = w.players[this.me];
    const propose = (b: PlayerId, kind: OfferKind, terms: Partial<Terms> = {}): void => {
      this.nextOffer[b] = w.tick + sec(100) + this.rng.int(sec(80));
      out.push({ t: 'diplo', to: b, act: kind, ...terms });
    };
    for (const b of this.others(w)) {
      if (w.tick < this.nextOffer[b] || w.diplomacy.offers[this.me][b] || w.diplomacy.offers[b][this.me]) continue;
      if (w.diplomacy.canAlly(this.me, b) && this.wants(w, pow, b, 'ally').score >= 4) return propose(b, 'ally');
      // Se battre sur plusieurs fronts coûte cher : apaiser ceux qu'on ne vise pas.
      const pressed = pow[b] > pow[this.me] * 1.8 && this.hurt[b] > 400;
      if (!w.isEnemy(this.me, b) || !w.diplomacy.canTruce(this.me, b)) continue;
      // Acculée, elle paie pour souffler.
      if (pressed) return propose(b, 'truce', mine.steel >= 200 ? { steel: Math.min(250, round(mine.steel * 0.4, 50)) } : {});
      const { score } = this.wants(w, pow, b, 'truce');
      if (b !== this.foe && enemies.length >= 2 && score >= 6) return propose(b, 'truce');
      // Plus forte, elle fait payer sa clémence.
      if (this.temper !== 'loyal' && b !== this.foe && enemies.length >= 2 && score > -22 && pow[b] < pow[this.me] * 0.9 && this.rng.float() < 0.25) return propose(b, 'truce', { steel: this.temper === 'shrewd' ? -150 : -100 });
    }
    // Entraîner un partenaire contre l'adversaire du moment.
    const { foe } = this;
    if (foe !== null) {
      for (const b of this.others(w)) {
        if (w.tick < this.nextOffer[b] || !w.diplomacy.canJoin(this.me, b, foe) || w.relation(b, foe) !== 'neutral' || w.diplomacy.offers[this.me][b]) continue;
        if (this.opinion[b] > 10 && this.rng.float() < 0.06) return propose(b, 'join', { against: foe, steel: mine.steel > 500 ? 100 : 0 });
      }
    }
    // Rejoindre la guerre d'un allié contre quelqu'un avec qui l'on n'est qu'en trêve.
    if (this.temper !== 'shrewd') {
      for (const b of this.others(w)) {
        if (w.relation(this.me, b) !== 'neutral' || w.diplomacy.warAt[this.me][b] > 0) continue;
        if (enemies.length === 0 && allies.some((a) => w.isEnemy(a, b)) && this.rng.float() < 0.08) {
          out.push({ t: 'diplo', to: b, act: 'war' });
          return;
        }
      }
      return;
    }
    // Un opportuniste lâche un allié devenu trop faible pour l'aider.
    for (const a of allies) {
      if (w.tick < sec(600) || w.diplomacy.warAt[this.me][a] > 0) continue;
      const rivals = enemies.reduce((n, e) => n + pow[e], 0);
      if (pow[a] < pow[this.me] * 0.3 && rivals < pow[this.me] * 0.7 && this.opinion[a] < 45 && this.rng.float() < 0.03) {
        out.push({ t: 'diplo', to: a, act: 'war' });
        return;
      }
    }
  }
}

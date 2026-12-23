import { sec } from '../sim/data';
import { power } from '../sim/diplomacy';
import { Rng } from '../sim/rng';
import type { Command, OfferKind, PlayerId, SayLine } from '../sim/types';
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
  private heard: number[];
  /** Tic de réponse prévu à chaque offre reçue. */
  private answerAt: number[];
  private nextOffer: number[];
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
    this.heard = zeros();
    this.answerAt = zeros();
    this.nextOffer = Array.from({ length: n }, () => sec(70) + this.rng.int(sec(60)));
  }

  think(w: World, armyPop: number, out: Command[]): void {
    this.listen(w, armyPop, out);
    if (this.help && this.help.until < w.tick) this.help = null;
    if (this.strike && this.strike.until < w.tick) this.strike = null;
    const slow = w.tick - this.lastThink >= PERIOD;
    if (slow) this.lastThink = w.tick;
    const pow = power(w);
    if (slow) this.feel(w, pow, out);
    this.chooseFoe(w, pow);
    if (!w.config.diplomacy) return;
    this.answer(w, pow, out);
    if (slow) this.initiate(w, pow, out);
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
      if (s.kind === 'steel') {
        if (p.steel >= 150 && w.tick >= this.nextGift) {
          this.nextGift = w.tick + sec(60);
          out.push({ t: 'gift', to: a, steel: Math.min(200, Math.floor(p.steel * 0.5)), oil: 0 });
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
      const treason = d.betrayals[b] - this.betrayals[b];
      this.betrayals[b] = d.betrayals[b];
      if (treason > 0) o -= (d.warAt[this.me][b] > 0 ? 55 : 22) * treason;
      // Un ennemi commun plus fort que nous rapproche.
      if (lead !== null && lead !== b && w.isEnemy(b, lead) && pow[lead] > pow[this.me] * 1.15 && o < 40) o += 1;
      if (w.isAlly(this.me, b) && o < 60) o += 0.8;
      o += (this.base[b] - o) * 0.012;
      this.opinion[b] = Math.max(-100, Math.min(100, o));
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
      const { score, why } = this.wants(w, pow, b, offer.kind);
      if (score >= 0) {
        out.push({ t: 'diplo', to: b, act: offer.kind });
      } else {
        out.push({ t: 'diplo', to: b, act: 'refuse' }, { t: 'say', to: b, line: why });
        this.opinion[b] -= 1.5;
      }
    }
  }

  private initiate(w: World, pow: number[], out: Command[]): void {
    const enemies = this.enemies(w);
    const allies = this.allies(w);
    const propose = (b: PlayerId, kind: OfferKind): void => {
      this.nextOffer[b] = w.tick + sec(100) + this.rng.int(sec(80));
      out.push({ t: 'diplo', to: b, act: kind });
    };
    for (const b of this.others(w)) {
      if (w.tick < this.nextOffer[b] || w.diplomacy.offers[this.me][b] || w.diplomacy.offers[b][this.me]) continue;
      if (w.diplomacy.canAlly(this.me, b) && this.wants(w, pow, b, 'ally').score >= 4) return propose(b, 'ally');
      // Se battre sur plusieurs fronts coûte cher : apaiser ceux qu'on ne vise pas.
      const pressed = pow[b] > pow[this.me] * 1.8 && this.hurt[b] > 400;
      if (!w.isEnemy(this.me, b) || !w.diplomacy.canTruce(this.me, b)) continue;
      if ((b !== this.foe && enemies.length >= 2 && this.wants(w, pow, b, 'truce').score >= 6) || pressed) return propose(b, 'truce');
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

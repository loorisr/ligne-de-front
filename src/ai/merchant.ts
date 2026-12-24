import { MEN_PRICE, OIL_LOT, OIL_PRICE, sec, UNITS } from '../sim/data';
import type { Building, Unit } from '../sim/entities';
import { bestRoute, purchase, wages, working } from '../sim/trade';
import type { Command, EntityId, Good, PlayerId } from '../sim/types';
import type { World } from '../sim/world';

/** Ce que l'IA met de côté et ce qui l'inquiète, au moment de commercer. */
export interface Budget {
  /** Acier et pétrole réservés au prochain bâtiment, à l'âge suivant ou à une étude. */
  steel: number;
  oil: number;
  /** Combattants, et dernière attaque subie. */
  army: number;
  attackedAt: number;
  workers: number;
}

/**
 * Commerce d'une IA : elle dépense l'acier en trop en volontaires et en pétrole,
 * vend le pétrole qui dort quand l'acier manque, et entretient des camions marchands.
 */
export class Merchant {
  private dealAt = 0;
  private trucks = 0;
  private lostAt = -9999;
  private routeAt = 0;

  constructor(
    private me: PlayerId,
    private fleet: number,
  ) {}

  think(w: World, mine: Unit[], bases: Building[], b: Budget, out: Command[]): void {
    const market = bases.find((x) => working(x));
    const convoy = mine.filter((u) => u.def.trader);
    if (convoy.length < this.trucks) this.lostAt = w.tick;
    this.trucks = convoy.length;
    if (!market) return;
    this.exchange(w, market, b, out);
    this.hire(w, market, convoy.length + bases.reduce((n, x) => n + x.queue.filter((q) => q.kind === 'trader').length, 0), b, out);
    this.steer(w, market, convoy, out);
  }

  private exchange(w: World, market: Building, b: Budget, out: Command[]): void {
    if (w.tick < this.dealAt) return;
    const p = w.players[this.me];
    const keep = Math.max(b.oil, 120);
    const deal = (want: Good, wait: number): void => {
      out.push({ t: 'exchange', building: market.id, want });
      this.dealAt = w.tick + sec(wait);
    };
    const spare = p.steel - b.steel - 220;
    // Les hommes manquent avant tout le reste, puis le pétrole des blindés.
    if (p.men < 12 && spare > wages(w.menPrice) * (w.menPrice > MEN_PRICE * 2.2 ? 3 : 1)) return deal('men', 3);
    if (p.oil < keep && spare > purchase(w.oilPrice) * (w.oilPrice > OIL_PRICE * 1.8 ? 3 : 1)) return deal('oil', 3);
    // Vendre seulement un vrai surplus. À sec, tout est bon à prendre.
    const floor = p.steel < 60 ? 0.3 : p.steel < 250 ? 1 : OIL_PRICE;
    if (p.oil - OIL_LOT >= keep + 330 && p.steel < 700 && w.oilPrice >= floor) deal('steel', 3);
  }

  private hire(w: World, market: Building, have: number, b: Budget, out: Command[]): void {
    const p = w.players[this.me];
    if (market.queue.length > 0 || b.army < 8 || b.workers < 10) return;
    // Des camions viennent de tomber, ou la base est attaquée : ce n'est pas le moment.
    if (w.tick - this.lostAt < sec(70) || w.tick - b.attackedAt < sec(30)) return;
    // Quand les gisements s'épuisent, le commerce prend le relais.
    const left = w.map.steel.reduce((n, s) => n + s.amount, 0) / Math.max(1, w.players.length);
    const want = this.fleet + (left < 6000 ? 2 : 0) + (left < 2500 ? 3 : 0);
    if (have >= Math.min(10, want) || p.steel > 1200) return;
    const c = UNITS.trader.cost;
    if (p.steel - b.steel >= c.steel + 120 && p.men >= 10) out.push({ t: 'train', building: market.id, kind: 'trader' });
  }

  /** Remet en route les camions arrêtés, et suit les accords : le marché d'un partenaire vaut mieux qu'un poste. */
  private steer(w: World, market: Building, convoy: Unit[], out: Command[]): void {
    if (w.tick < this.routeAt || convoy.length === 0) return;
    this.routeAt = w.tick + sec(12);
    const r = bestRoute(w, this.me, market);
    if (!r) return;
    const stray: EntityId[] = [];
    for (const u of convoy) {
      const o = u.orders[0];
      if (!o || (o.k === 'trade' && r.market !== 0 && o.market === 0)) stray.push(u.id);
    }
    if (stray.length > 0) out.push({ t: 'trade', units: stray });
  }
}

import { BUILDINGS, MEN_CAP, MEN_LOT, MEN_PRICE, MEN_PRICE_MAX, MEN_STEP, OIL_LOT, OIL_PRICE, OIL_PRICE_MAX, OIL_PRICE_MIN, PRICE_CALM, PRICE_STEP, STEEL_YIELD, TRADE_FEE, TRADE_GUEST, TRADE_LOAD, TRADE_PARTNER, TRADE_RATE, TRADER_LOOT, TRADER_MAX } from './data';
import { approachRect } from './combat';
import { distToRect, type Building, type Unit } from './entities';
import type { Post } from './map';
import { resetPath } from './movement';
import { running } from './supply';
import type { EntityId, Good, PlayerId } from './types';
import type { Player, World } from './world';

/**
 * Commerce. Le marché échange acier et pétrole et engage des volontaires, à des
 * prix communs à tous les camps. Ses camions marchands vont chez un partenaire, ou à un poste
 * frontière quand il n'y en a pas, et rapportent de l'acier au retour.
 */

/** Destination d'une route : le marché `market` d'un partenaire, ou le poste frontière `post`. */
export interface Route {
  market: EntityId;
  post: number;
}

export const working = (b: Building | null): b is Building => b !== null && b.kind === 'market' && b.done && b.hp > 0 && running(b);

// ------------------------------------------------------------------ cours du pétrole

/** Acier reçu pour un lot de pétrole vendu, à ce cours. */
export const sale = (price: number): number => Math.floor(OIL_LOT * price * (1 - TRADE_FEE));
/** Acier à payer pour un lot de pétrole acheté. */
export const purchase = (price: number): number => Math.ceil(OIL_LOT * price * (1 + TRADE_FEE));

/** Acier à payer pour engager des volontaires, à ce prix. */
export const wages = (price: number): number => Math.ceil(MEN_LOT * price);

/** Un échange au marché. Chacun pousse les prix, pour tout le monde. */
export function exchange(w: World, p: Player, b: Building | null, want: Good): void {
  if (!working(b) || b.owner !== p.id) return;
  const cost = want === 'oil' ? purchase(w.oilPrice) : want === 'men' ? wages(w.menPrice) : 0;
  if (!p.free) {
    if (p.steel < cost) return w.notice(p.id, 'noSteel');
    if (want === 'steel' && p.oil < OIL_LOT) return w.notice(p.id, 'noOil');
    if (want === 'men' && p.men + MEN_LOT > MEN_CAP) return w.notice(p.id, 'menFull');
    p.steel -= cost;
    if (want === 'steel') {
      p.steel += sale(w.oilPrice);
      p.oil -= OIL_LOT;
    } else if (want === 'oil') p.oil += OIL_LOT;
    else p.men += MEN_LOT;
  }
  if (want === 'men') w.menPrice = Math.min(MEN_PRICE_MAX, w.menPrice * MEN_STEP);
  else w.oilPrice = Math.min(OIL_PRICE_MAX, Math.max(OIL_PRICE_MIN, want === 'oil' ? w.oilPrice * PRICE_STEP : w.oilPrice / PRICE_STEP));
}

/** Les prix reviennent lentement à la normale. */
export function calmPrice(w: World): void {
  w.oilPrice += (OIL_PRICE - w.oilPrice) * PRICE_CALM;
  w.menPrice += (MEN_PRICE - w.menPrice) * PRICE_CALM;
}

// ------------------------------------------------------------------ routes

/** Marché d'un partenaire où ce camp peut commercer. */
export function openMarket(w: World, player: PlayerId, id: EntityId): Building | null {
  const b = id ? w.getBuilding(id) : null;
  return b && b.kind === 'market' && b.done && b.hp > 0 && b.owner !== player && !w.isEnemy(player, b.owner) ? b : null;
}

/** Acier rapporté par un aller-retour, et part laissée au partenaire. */
export function profit(w: World, player: PlayerId, home: Building, r: Route): { mine: number; theirs: number } {
  const b = openMarket(w, player, r.market);
  const post: Post | undefined = w.map.posts[r.post];
  if (!b && !post) return { mine: 0, theirs: 0 };
  const [x, y] = b ? [b.cx, b.cy] : [post!.x + 0.5, post!.y + 0.5];
  const d = Math.sqrt((x - home.cx) * (x - home.cx) + (y - home.cy) * (y - home.cy));
  const p = w.players[player];
  const mine = Math.round(d * TRADE_RATE * STEEL_YIELD[p.age] * (b ? TRADE_PARTNER : 1));
  return { mine, theirs: b ? Math.round(mine * TRADE_GUEST) : 0 };
}

/** Meilleure route au départ de ce marché : celui d'un partenaire de préférence, sinon le poste le plus proche. */
export function bestRoute(w: World, player: PlayerId, home: Building): Route | null {
  let best: Route | null = null;
  let bestGain = 0;
  for (const b of w.solid) {
    if (!openMarket(w, player, b.id)) continue;
    const gain = profit(w, player, home, { market: b.id, post: -1 }).mine;
    if (gain > bestGain) {
      bestGain = gain;
      best = { market: b.id, post: -1 };
    }
  }
  if (best) return best;
  let bestD = Infinity;
  const { posts } = w.map;
  for (let k = 0; k < posts.length; k++) {
    // À distance égale, chacun prend d'abord un poste différent.
    const i = (k + player) % posts.length;
    const d = Math.sqrt((posts[i].x - home.cx) * (posts[i].x - home.cx) + (posts[i].y - home.cy) * (posts[i].y - home.cy));
    if (d < bestD - 8) {
      bestD = d;
      best = { market: 0, post: i };
    }
  }
  return best;
}

export function nearestMarket(w: World, player: PlayerId, x: number, y: number): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    if (b.owner !== player || !working(b)) continue;
    const d = distToRect(x, y, b.tx, b.ty, b.def.w, b.def.h);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Envoie des camions marchands vers cette destination, ou sur la meilleure route si elle n'est pas précisée. */
export function cmdTrade(w: World, player: PlayerId, units: Unit[], r: Route, queue: boolean): void {
  const auto = r.market === 0 && r.post < 0;
  const ok = auto || openMarket(w, player, r.market) !== null || (r.market === 0 && w.map.posts[r.post] !== undefined);
  if (!ok) return;
  for (const u of units) {
    if (!u.def.trader) continue;
    // Ce qu'il transporte est déjà gagné : il le livre avant de repartir.
    const loaded = u.returning && u.carry > 0;
    if (auto) startTrading(w, u);
    else w.giveOrder(u, { k: 'trade', market: r.market, post: r.market ? -1 : r.post }, queue);
    if (!queue) u.returning = loaded;
  }
}

/** Un camion neuf prend de lui-même la meilleure route. */
export function startTrading(w: World, u: Unit): void {
  const home = nearestMarket(w, u.owner, u.x, u.y);
  const r = home && bestRoute(w, u.owner, home);
  if (r) w.giveOrder(u, { k: 'trade', ...r });
}

export function tradersOf(w: World, player: PlayerId): number {
  let n = 0;
  for (const u of w.units) if (u.owner === player && u.def.trader) n++;
  for (const b of w.solid) if (b.owner === player) for (const q of b.queue) if (q.kind === 'trader') n++;
  return n;
}

export const tradersFull = (w: World, player: PlayerId): boolean => tradersOf(w, player) >= TRADER_MAX;

// ------------------------------------------------------------------ marche

/** À quai : quelques secondes pour charger ou décharger. */
function docked(u: Unit): boolean {
  if (u.hasWp) resetPath(u);
  u.working = true;
  if (++u.gather < TRADE_LOAD) return false;
  u.gather = 0;
  u.working = false;
  return true;
}

export function doTrade(w: World, u: Unit, o: { k: 'trade'; market: EntityId; post: number }): void {
  const home = nearestMarket(w, u.owner, u.x, u.y);
  // Plus de marché à soi : il attend qu'on en rebâtisse un.
  if (!home) {
    if (u.hasWp) resetPath(u);
    return;
  }
  // La paix est rompue, ou le marché détruit : il change de route.
  if (o.market && !openMarket(w, u.owner, o.market)) {
    const r = bestRoute(w, u.owner, home);
    if (!r) return;
    o.market = r.market;
    o.post = r.post;
    resetPath(u);
  }
  if (u.returning) {
    if (distToRect(u.x, u.y, home.tx, home.ty, home.def.w, home.def.h) > 0.9) {
      u.gather = 0;
      return approachRect(w, u, home.tx, home.ty, home.def.w, home.def.h);
    }
    if (!docked(u)) return;
    const p = w.players[u.owner];
    const steel = Math.round(u.carry);
    p.steel += steel;
    p.traded += steel;
    u.carry = 0;
    u.returning = false;
    w.emit({ t: 'trade', owner: u.owner, steel, x: home.cx, y: home.cy });
    return;
  }
  const b = openMarket(w, u.owner, o.market);
  const [tx, ty, tw, th] = b ? [b.tx, b.ty, b.def.w, b.def.h] : [w.map.posts[o.post].x, w.map.posts[o.post].y, 1, 1];
  // Un poste frontière bouché par les camions se sert de proche en proche.
  if (distToRect(u.x, u.y, tx, ty, tw, th) > (b ? 0.9 : 1.6) && !(u.stuck >= 2 && distToRect(u.x, u.y, tx, ty, tw, th) < 3.5)) {
    u.gather = 0;
    return approachRect(w, u, tx, ty, tw, th, !b);
  }
  if (!docked(u)) return;
  const { mine, theirs } = profit(w, u.owner, home, o);
  u.carry = mine;
  u.returning = true;
  if (b) {
    const host = w.players[b.owner];
    host.steel += theirs;
    host.traded += theirs;
    w.diplomacy.trade[u.owner][b.owner] += mine + theirs;
    w.diplomacy.trade[b.owner][u.owner] += mine + theirs;
  }
}

/** Un camion marchand vient d'être détruit : le tireur ramasse une part de la marchandise. */
export function plunder(w: World, u: Unit, by: PlayerId): void {
  const steel = Math.round(TRADER_LOOT + u.carry / 2);
  w.players[by].steel += steel;
  w.emit({ t: 'plunder', by, to: u.owner, steel, x: u.x, y: u.y });
}

/** Un bâtiment ne doit pas boucher un poste frontière. */
export function blocksPost(w: World, kind: keyof typeof BUILDINGS, tx: number, ty: number): boolean {
  const def = BUILDINGS[kind];
  return w.map.posts.some((p) => p.x >= tx - 2 && p.x < tx + def.w + 2 && p.y >= ty - 2 && p.y < ty + def.h + 2);
}

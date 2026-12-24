import type { UnitKind } from './data';
import type { Order, Unit } from './entities';
import { resetPath, steer } from './movement';
import { fireAtWill, nextOrder } from './orders';
import type { EntityId, PlayerId } from './types';
import type { World } from './world';

/**
 * Transport de troupes. Un passager est hors du jeu tant qu'il est à bord : il ne
 * tire pas, ne voit rien, et rien ne le touche. Il partage le sort de son véhicule.
 */

/** Tics entre deux soldats qui descendent. */
export const DROP_TICKS = 5;
/** Part de la santé perdue quand on saute d'un véhicule en feu. */
const BAIL_HURT = 0.5;
/** Un véhicule sans passagers désignés appelle les soldats à cette distance. */
const CALL_RANGE = 9;
/** Et des soldats à pied font venir un véhicule d'aussi loin. */
const FETCH_RANGE = 48;

/** Places autour d'un véhicule, à une case de distance. */
const AROUND: [number, number][] = [[-1, 0], [-0.7, 0.7], [-0.7, -0.7], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [1, 0]];
/** Écart entre plusieurs véhicules qui déposent leurs troupes au même endroit. */
const SPREAD: [number, number][] = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]];

/** Passager : à bord d'un véhicule, et non caché dans un bâtiment comme un espion. */
export const riding = (u: Unit): boolean => u.inside !== 0 && !u.def.spy;
export const canRide = (u: Unit): boolean => u.def.armor === 'infantry' && !u.def.spy;

/** Hélicoptère au ras du sol, porte ouverte. */
export function low(u: Unit): boolean {
  const o = u.orders[0];
  return u.def.flight !== undefined && !u.landed && !u.homing && (o?.k === 'pick' || o?.k === 'unload') && (o.x - u.x) ** 2 + (o.y - u.y) ** 2 < 1;
}

/** Hélicoptère chargé et sans ordre : il attend sur place au lieu de rentrer. */
export const waiting = (u: Unit): boolean => u.def.flight !== undefined && u.cargo.length > 0 && u.orders.length === 0 && !u.landed && !u.homing && !u.hold;

const awaits = (u: Unit, id: EntityId): boolean => u.hp > 0 && u.orders.some((o) => o.k === 'board' && o.carrier === id);

/** Places libres, sans compter celles des soldats déjà en route. */
export function seatsLeft(w: World, c: Unit): number {
  return (c.def.seats ?? 0) - c.cargo.length - w.units.reduce((n, u) => n + (u.owner === c.owner && awaits(u, c.id) ? 1 : 0), 0);
}

// ------------------------------------------------------------------ ordres reçus

/**
 * Embarquement. Avec un véhicule désigné, tous y montent. Sinon les soldats et les
 * véhicules choisis se répartissent ; s'il n'y a que les uns, les autres sont appelés.
 */
export function cmdBoard(w: World, player: PlayerId, own: Unit[], carrier: EntityId | undefined, queue: boolean): void {
  const mine = w.units.filter((u) => u.owner === player && u.hp > 0 && !u.inside);
  let riders = own.filter(canRide);
  let cars = own.filter((u) => u.def.seats);
  if (carrier !== undefined) {
    const c = w.getUnit(carrier);
    if (!c || c.owner !== player || c.hp <= 0 || !c.def.seats) return;
    cars = [c];
  }
  if (riders.length === 0 && cars.length === 0) return;
  const called = riders.length === 0;
  if (cars.length === 0) {
    const x = riders.reduce((s, u) => s + u.x, 0) / riders.length;
    const y = riders.reduce((s, u) => s + u.y, 0) / riders.length;
    const far = (c: Unit): number => Math.sqrt((c.x - x) ** 2 + (c.y - y) ** 2) + (c.orders.length > 0 && c.orders[0].k !== 'pick' ? 30 : 0);
    cars = mine.filter((c) => c.def.seats && far(c) < FETCH_RANGE).sort((a, b) => far(a) - far(b) || a.id - b.id);
    if (cars.length === 0) return w.notice(player, 'noCarrier');
  }
  if (called) riders = mine.filter((u) => canRide(u) && u.kind !== 'worker');
  let placed = 0;
  let room = 0;
  const free = new Set(riders.filter((u) => !u.orders.some((o) => o.k === 'board') || !called));
  for (const c of cars) {
    if (free.size === 0) break;
    // Un soldat qui change de véhicule rend sa place.
    for (const u of free) if (!called && awaits(u, c.id)) u.orders = u.orders.filter((o) => o.k !== 'board');
    const seats = seatsLeft(w, c);
    room += Math.max(0, seats);
    const d2 = (u: Unit): number => (u.x - c.x) ** 2 + (u.y - c.y) ** 2;
    const crew = [...free]
      .filter((u) => !called || d2(u) < CALL_RANGE * CALL_RANGE)
      .sort((a, b) => d2(a) - d2(b) || a.id - b.id)
      .slice(0, Math.max(0, seats));
    if (crew.length === 0) continue;
    let mx = 0;
    let my = 0;
    for (const u of crew) {
      mx += u.x / crew.length;
      my += u.y / crew.length;
      free.delete(u);
      w.giveOrder(u, { k: 'board', carrier: c.id }, queue);
    }
    placed += crew.length;
    // Le véhicule va à leur rencontre, sauf s'ils sont déjà à côté.
    const near = !c.def.flight && (mx - c.x) ** 2 + (my - c.y) ** 2 < 25;
    const spot = near ? null : w.map.nearestFree(mx, my);
    const x = spot ? spot[0] + 0.5 : c.x;
    const y = spot ? spot[1] + 0.5 : c.y;
    w.giveOrder(c, { k: 'pick', x, y }, queue);
  }
  if (placed === 0) w.notice(player, room > 0 ? 'noRider' : 'noSeat');
}

/** Débarquement : à l'endroit indiqué, ou sur place. */
export function cmdUnload(w: World, own: Unit[], x: number | undefined, y: number | undefined, queue: boolean): void {
  const cars = own.filter((c) => c.cargo.length > 0 || c.orders.some((o) => o.k === 'pick'));
  cars.forEach((c, i) => {
    // Encore en train de charger : partir une fois tout le monde à bord.
    const wait = queue || c.orders.some((o) => o.k === 'pick');
    if (x === undefined || y === undefined) {
      if (c.landed) {
        while (dropOne(w, c));
        return;
      }
      w.giveOrder(c, { k: 'unload', x: c.x, y: c.y }, queue);
      return;
    }
    const [dx, dy] = SPREAD[i % SPREAD.length];
    const S = w.map.size;
    const spot = w.map.nearestFree(Math.min(S - 1, Math.max(0.5, x + dx)), Math.min(S - 1, Math.max(0.5, y + dy)));
    if (spot) w.giveOrder(c, { k: 'unload', x: spot[0] + 0.5, y: spot[1] + 0.5 }, wait);
  });
}

// ------------------------------------------------------------------ à chaque tic

/** Soldat qui rejoint son véhicule. */
export function doBoard(w: World, u: Unit, id: EntityId): void {
  const c = w.getUnit(id);
  const o = c?.orders.find((k): k is Extract<Order, { k: 'pick' }> => k.k === 'pick');
  if (!c || c.hp <= 0 || c.owner !== u.owner || c.cargo.length >= (c.def.seats ?? 0) || !o) {
    nextOrder(w, u);
    return;
  }
  const d2 = (c.x - u.x) ** 2 + (c.y - u.y) ** 2;
  const reach = c.def.radius + 0.75;
  if (d2 < reach * reach && (!c.def.flight || low(c))) {
    nextOrder(w, u);
    enter(w, u, c);
    return;
  }
  // En attendant l'hélicoptère, se tenir prêt autour du point de rendez-vous.
  const [x, y] = c.def.flight ? [o.x, o.y] : [c.x, c.y];
  const wait = c.def.flight && !low(c) ? 1.8 : 0;
  if ((x - u.x) ** 2 + (y - u.y) ** 2 < wait * wait) {
    if (u.hasWp) resetPath(u);
    return;
  }
  steer(w, u, x, y, Math.floor(x), Math.floor(y), 1, 1);
  if (u.unreachable || u.stuck >= 12) nextOrder(w, u);
}

function enter(w: World, u: Unit, c: Unit): void {
  w.clearOrders(u);
  u.inside = c.id;
  u.suppress = 0;
  u.hold = false;
  u.x = c.x;
  u.y = c.y;
  c.cargo.push(u.id);
}

/** Tout le monde est-il monté, ou perdu en route ? */
export function loaded(w: World, c: Unit): boolean {
  return (w.tick + c.id) % 5 === 0 && !w.units.some((u) => u.owner === c.owner && awaits(u, c.id));
}

/** Véhicule qui charge ou décharge. Il se défend, mais ne poursuit personne. */
export function doTransport(w: World, c: Unit, o: Extract<Order, { k: 'pick' | 'unload' }>): void {
  if (o.k === 'pick' ? loaded(w, c) : c.cargo.length === 0) {
    nextOrder(w, c);
    return;
  }
  if ((o.x - c.x) ** 2 + (o.y - c.y) ** 2 > 0.8) {
    if (c.stuck < 3 && !c.unreachable) {
      steer(w, c, o.x, o.y, Math.floor(o.x), Math.floor(o.y), 1, 1);
      return;
    }
    // Impossible d'aller plus loin : ce sera ici.
    o.x = c.x;
    o.y = c.y;
  }
  if (c.hasWp) resetPath(c);
  fireAtWill(w, c);
  if (o.k === 'unload' && dropping(w, c)) nextOrder(w, c);
}

/** Fait descendre un soldat. Faux si le véhicule est vide ou s'il n'y a pas la place. */
export function dropOne(w: World, c: Unit, order: Order | null = null): boolean {
  const u = w.getUnit(c.cargo[c.cargo.length - 1]);
  if (!u) {
    c.cargo.pop();
    return c.cargo.length > 0;
  }
  let at: [number, number] | null = null;
  const r = c.def.radius + 0.5;
  // Par l'arrière d'abord : les places tournent avec le véhicule.
  for (let i = 0; i < AROUND.length && !at && !c.landed; i++) {
    const [f, s] = AROUND[(i + (c.cargo.length % 3)) % AROUND.length];
    const x = c.x + (c.dx * f - c.dy * s) * r;
    const y = c.y + (c.dy * f + c.dx * s) * r;
    if (w.map.free(Math.floor(x), Math.floor(y))) at = [x, y];
  }
  if (!at) {
    const spot = w.map.nearestFree(c.x, c.y, c.landed ? 6 : 3);
    if (spot) at = [spot[0] + 0.5, spot[1] + 0.5];
  }
  if (!at) return false;
  c.cargo.pop();
  u.inside = 0;
  [u.x, u.y] = at;
  u.sx = u.x;
  u.sy = u.y;
  u.setup = u.def.weapon?.setup ?? 0;
  u.dx = u.ax = c.dx;
  u.dy = u.ay = c.dy;
  u.guardX = u.x;
  u.guardY = u.y;
  resetPath(u);
  if (order) w.giveOrder(u, { ...order });
  return true;
}

/** Descente régulière, véhicule arrêté. Vrai quand c'est fini, faute de passagers ou de place. */
export function dropping(w: World, c: Unit): boolean {
  if (c.cargo.length === 0) return true;
  if ((w.tick + c.id) % DROP_TICKS !== 0) return false;
  const before = c.cargo.length;
  dropOne(w, c);
  if (c.cargo.length === before) {
    w.notice(c.owner, 'noLanding', c.x, c.y);
    return true;
  }
  return c.cargo.length === 0;
}

/** Au contact de l'ennemi, l'infanterie portée descend et reprend l'ordre du véhicule. */
export function dismount(w: World, c: Unit): void {
  if (c.cargo.length === 0 || c.hold || (w.tick + c.id) % DROP_TICKS !== 0) return;
  const o = c.orders[0];
  dropOne(w, c, o?.k === 'move' || o?.k === 'attack' ? o : null);
}

/** Pertes à bord : on saute d'un véhicule en feu, pas d'un hélicoptère abattu en vol. */
export function wreck(w: World): void {
  for (const c of w.units) {
    if (c.hp <= 0 && c.inside && !c.def.spy) {
      const by = w.getUnit(c.inside);
      if (by) by.cargo = by.cargo.filter((id) => id !== c.id);
      continue;
    }
    if (c.hp > 0 || c.cargo.length === 0) continue;
    for (const id of [...c.cargo]) {
      const u = w.getUnit(id);
      if (!u) continue;
      u.x = c.x;
      u.y = c.y;
      if ((c.def.flight && !c.landed) || w.players[c.owner].defeated) u.hp = 0;
    }
    while (c.cargo.length > 0) {
      const u = w.getUnit(c.cargo[c.cargo.length - 1]);
      if (u && u.hp > 0 && dropOne(w, c)) u.hp -= u.def.hp * BAIL_HURT;
      else {
        if (u) u.hp = 0;
        c.cargo.pop();
      }
    }
  }
}

/** Composition des passagers, pour l'affichage. */
export function manifest(w: World, c: Unit): { id: EntityId; kind: UnitKind; hp: number }[] {
  return c.cargo.flatMap((id) => {
    const u = w.getUnit(id);
    return u ? [{ id: u.id, kind: u.kind, hp: Math.max(0, u.hp / u.def.hp) }] : [];
  });
}

import {
  BASE_POWER,
  BLAST_RADIUS,
  CLIENT_RANGE,
  FOB_RANGE,
  LOW_LOAD,
  MEND_CREWS,
  MEND_HP,
  MEND_PERIOD,
  PIPE_PERIOD,
  PIPE_RANGE,
  PUMP_PERIOD,
  PUMP_RANGE,
  RESTOCK_AT,
  STATION_FLOW,
  STATION_RANGE,
  TRUCK_BLAST,
  type UnitDef,
} from './data';
import { approachRect } from './combat';
import { distToRect, type Building, type Order, type Unit } from './entities';
import { resetPath, steer } from './movement';
import { nextOrder } from './orders';
import { burnFactor } from './tech';
import { canSee } from './visibility';
import type { World } from './world';

/**
 * Ravitaillement des véhicules, stocks des bases et réseau électrique.
 * Le carburant d'un véhicule se compte en cases qu'il peut encore parcourir.
 *
 * Quartier général, dépôt, arsenal et raffinerie puisent dans la réserve du camp.
 * Aérodrome, héliport et base avancée ont leur propre réservoir : un derrick
 * proche le remplit par tuyau, sinon des camions-citernes s'en chargent.
 */

/** Cases rendues par une unité de pétrole. */
const perOil = (u: Unit): number => u.def.engine!.range / u.def.engine!.oil;

const thirsty = (u: Unit): boolean => u.def.engine !== undefined && u.hp > 0 && u.fuel <= u.def.engine.range - perOil(u);

/** Un véhicule vient de rouler : son réservoir se vide. */
export function burn(w: World, u: Unit): void {
  if (u.fuel <= 0) return;
  u.fuel = Math.max(0, u.fuel - Math.sqrt(u.vx * u.vx + u.vy * u.vy) * burnFactor(w.players[u.owner]));
  if (u.fuel === 0) w.noteEmpty(u);
}

// ------------------------------------------------------------------ stocks

/** Chargement d'un camion : carburant ou pièces. 0 pour tout autre véhicule. */
export const loadOf = (d: UnitDef): number => d.tanker ?? d.spares ?? 0;

/** Place qui reste dans ce bâtiment pour ce que porte ce camion. */
const room = (u: Unit, b: Building): number => (u.def.tanker ? (b.def.tank ?? 0) - b.fuel : (b.def.parts ?? 0) - b.parts);
const stock = (u: Unit, b: Building): number => (u.def.tanker ? b.fuel : b.parts);

/** Ce bâtiment remplit-il ce camion sur la réserve du camp ? */
const source = (d: UnitDef, b: Building): boolean => (d.tanker ? b.def.station === true && !b.def.tank : d.spares !== undefined && b.kind === 'arsenal');

const open = (b: Building): boolean => b.done && b.hp > 0 && b.sabotage <= 0;

const reach = (u: Unit, b: Building): number => distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h);

/** Un derrick ou une raffinerie de ce camp est-il assez près pour un tuyau ? */
export function pipedFrom(w: World, b: Building): Building | null {
  let best: Building | null = null;
  let bestD = PIPE_RANGE;
  for (const d of w.solid) {
    if (d.owner !== b.owner || (d.kind !== 'derrick' && d.kind !== 'refinery') || !open(d)) continue;
    const far = distToRect(d.cx, d.cy, b.tx, b.ty, b.def.w, b.def.h);
    if (far > bestD) continue;
    bestD = far;
    best = d;
  }
  return best;
}

/** Réservoir d'un aérodrome, d'un héliport ou d'une base avancée : le tuyau le remplit goutte à goutte. */
export function updateStock(w: World, b: Building): void {
  if ((w.tick + b.id) % PIPE_PERIOD !== 0) return;
  const p = w.players[b.owner];
  b.piped = pipedFrom(w, b) !== null;
  if (p.free) {
    b.fuel = b.def.tank!;
    b.parts = b.def.parts ?? 0;
  } else if (b.piped && b.sabotage <= 0 && b.fuel < b.def.tank! && p.oil >= 1) {
    p.oil--;
    b.fuel = Math.min(b.def.tank!, b.fuel + 1);
  }
}

/** Bâtiment où l'on fait le plein : sur la réserve du camp, ou sur ses propres stocks pour une base avancée. */
export function serveStation(w: World, b: Building): void {
  if (b.sabotage > 0) return;
  if (b.def.parts && (w.tick + b.id) % MEND_PERIOD === 0) mend(w, b);
  if ((w.tick + b.id) % PUMP_PERIOD !== 0) return;
  const own = b.def.tank !== undefined;
  const range = own ? FOB_RANGE : STATION_RANGE;
  w.grid.query(w.units, b.cx, b.cy, (Math.max(b.def.w, b.def.h) / 2 + range + 1) * 1.42, (u) => {
    if (u.hp <= 0 || !w.isAlly(b.owner, u.owner)) return;
    const p = w.players[u.owner];
    if (thirsty(u)) {
      if (reach(u, b) > range) return;
      if (own) {
        if (b.fuel < 1) return w.noteStock(b, 'noFuel');
        if (!w.players[b.owner].free) b.fuel--;
      } else {
        if (p.oil < 1 && !p.free) return;
        if (!p.free) p.oil--;
      }
      u.fuel += perOil(u);
    } else if (source(u.def, b) && u.ammo < loadOf(u.def)) {
      if (reach(u, b) > STATION_RANGE) return;
      const good = u.def.tanker ? 'oil' : 'steel';
      const flow = STATION_FLOW * (b.kind === 'refinery' ? 2 : 1);
      const n = Math.min(flow, loadOf(u.def) - u.ammo, p.free ? flow : p[good]);
      if (!p.free) p[good] -= n;
      u.ammo += n;
      // À sec, inutile d'attendre avec un camion à moitié plein.
      if (u.ammo >= loadOf(u.def) || (p[good] < 1 && !p.free && u.ammo * 2 >= loadOf(u.def))) u.returning = false;
    }
  });
}

/** Les mécaniciens d'une base avancée : quelques véhicules à la fois, à l'arrêt et qui ne tirent pas. */
function mend(w: World, b: Building): void {
  let crews = MEND_CREWS;
  w.grid.query(w.units, b.cx, b.cy, (Math.max(b.def.w, b.def.h) / 2 + FOB_RANGE + 1) * 1.42, (u) => {
    if (crews <= 0 || u.hp <= 0 || u.hp >= u.def.hp || u.moving || u.cooldown > 0 || !mendable(u) || !w.isAlly(b.owner, u.owner) || reach(u, b) > FOB_RANGE) return;
    if (b.parts < 1) return w.noteStock(b, 'noParts');
    crews--;
    if (!w.players[b.owner].free) b.parts--;
    u.hp = Math.min(u.def.hp, u.hp + MEND_HP);
    u.mended = w.tick + MEND_PERIOD + 2;
  });
}

/** Véhicules et canons. Les leurres ne se réparent pas. */
export const mendable = (u: Unit): boolean => (u.def.armor === 'vehicle' || u.def.armor === 'light' || u.def.armor === 'gun') && !u.def.mask;

// ------------------------------------------------------------------ camions

/** Tuyaux branchés : jusqu'à trois véhicules à la fois, même en roulant. */
export function pump(w: World, u: Unit): void {
  if (u.gather > 0) u.gather--;
  if (u.def.tanker && (w.tick + u.id) % PUMP_PERIOD === 0 && u.ammo > 0) {
    let n = 0;
    w.grid.query(w.units, u.x, u.y, PUMP_RANGE, (e) => {
      if (n >= 3 || u.ammo <= 0 || !thirsty(e) || !w.isAlly(u.owner, e.owner)) return;
      n++;
      u.ammo--;
      e.fuel += perOil(e);
    });
    if (n > 0) u.gather = PUMP_PERIOD + 2;
  }
  u.working = u.gather > 0;
}

/** Conduit le camion au bord du bâtiment. Vrai une fois arrivé. */
function dock(w: World, u: Unit, b: Building): boolean {
  if (reach(u, b) < STATION_RANGE * 0.6) {
    if (u.hasWp) resetPath(u);
    return true;
  }
  approachRect(w, u, b.tx, b.ty, b.def.w, b.def.h);
  return false;
}

/** Une dose passe du camion au bâtiment, ou l'inverse. */
function transfer(w: World, u: Unit, b: Building, give: boolean): void {
  if ((w.tick + u.id) % PUMP_PERIOD !== 0) return;
  const n = give ? Math.min(STATION_FLOW, u.ammo, room(u, b)) : Math.min(STATION_FLOW, loadOf(u.def) - u.ammo, stock(u, b));
  if (n <= 0) return;
  const s = give ? n : -n;
  u.ammo -= s;
  if (!w.players[b.owner].free) {
    if (u.def.tanker) b.fuel += s;
    else b.parts += s;
  }
  u.gather = PUMP_PERIOD + 2;
}

/** Point de remplissage le plus proche. `bases` : une base avancée bien remplie fait aussi l'affaire. */
function nearestSource(w: World, u: Unit, bases: boolean): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    if (b.owner !== u.owner || !open(b)) continue;
    if (!source(u.def, b) && !(bases && b.kind === 'fob' && stock(u, b) >= loadOf(u.def) / 3)) continue;
    const d = reach(u, b);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Un camion posté à l'arrière fait les livraisons, un camion posté au front reste avec les troupes. */
const atRear = (w: World, u: Unit): boolean =>
  w.solid.some((b) => b.owner === u.owner && open(b) && source(u.def, b) && distToRect(u.guardX, u.guardY, b.tx, b.ty, b.def.w, b.def.h) < CLIENT_RANGE);

/** Un camion n'approche pas d'un endroit pris sous le feu. */
function exposed(w: World, u: Unit, x: number, y: number): boolean {
  let hot = false;
  w.grid.query(w.units, x, y, 7, (f) => {
    if (!hot && f.def.weapon && f.kind !== 'worker' && !f.def.flight && w.isEnemy(u.owner, f.owner) && canSee(w, u.owner, f)) hot = true;
  });
  return hot;
}

/** Véhicule à moitié vide le plus urgent, que personne d'autre ne sert déjà. */
function findClient(w: World, u: Unit): Unit | null {
  let best: Unit | null = null;
  let bestS = Infinity;
  for (const e of w.units) {
    if (!e.def.engine || e.owner !== u.owner || e.hp <= 0 || e.fuel > e.def.engine.range * 0.5) continue;
    const gx = e.x - u.guardX;
    const gy = e.y - u.guardY;
    if (gx * gx + gy * gy > CLIENT_RANGE * CLIENT_RANGE) continue;
    const s = Math.sqrt((e.x - u.x) ** 2 + (e.y - u.y) ** 2) + (e.fuel / e.def.engine.range) * 20;
    if (s >= bestS || w.units.some((t) => t !== u && t.def.tanker && t.owner === u.owner && t.target === e.id) || exposed(w, u, e.x, e.y)) continue;
    best = e;
    bestS = s;
  }
  return best;
}

/** Bâtiment qui manque le plus de ce que porte ce camion, en comptant ce que d'autres y apportent déjà. */
function findStore(w: World, u: Unit): Building | null {
  let best: Building | null = null;
  let bestS = Infinity;
  for (const b of w.solid) {
    const cap = (u.def.tanker ? b.def.tank : b.def.parts) ?? 0;
    if (cap === 0 || b.owner !== u.owner || !open(b) || (u.def.tanker && b.piped)) continue;
    let lack = room(u, b);
    for (const t of w.units) if (t !== u && t.owner === u.owner && t.def.tanker === u.def.tanker && t.def.spares === u.def.spares && t.target === b.id) lack -= t.ammo;
    if (lack < cap * RESTOCK_AT) continue;
    const s = reach(u, b) + (stock(u, b) / cap) * 40;
    if (s >= bestS || exposed(w, u, b.cx, b.cy)) continue;
    best = b;
    bestS = s;
  }
  return best;
}

/** Camion sans ordre : il se remplit, sert les véhicules alentour, livre les bases, puis revient à son poste. */
export function idleTruck(w: World, u: Unit): void {
  if (u.hold) return;
  if (u.ammo < (u.def.tanker ? LOW_LOAD : 1)) u.returning = true;
  if (u.returning) {
    u.target = 0;
    const b = nearestSource(w, u, u.def.tanker !== undefined && !atRear(w, u));
    if (!b || !dock(w, u, b) || source(u.def, b)) return;
    transfer(w, u, b, false);
    if (u.ammo >= loadOf(u.def) || (stock(u, b) < 1 && u.ammo >= LOW_LOAD)) u.returning = false;
    return;
  }
  let e = u.target ? w.getEntity(u.target) : null;
  if (e && (!worthIt(w, u, e) || u.stuck >= 6)) {
    e = null;
    resetPath(u);
  }
  if (!e && (w.tick + u.id) % 20 === 0) e = (u.def.tanker ? findClient(w, u) : null) ?? (!u.def.tanker || atRear(w, u) ? findStore(w, u) : null);
  // Pas de longue route pour un fond de citerne.
  if (e && !e.isUnit && !u.target && u.ammo * 2 < loadOf(u.def)) {
    u.returning = true;
    return;
  }
  u.target = e ? e.id : 0;
  if (e && !e.isUnit) {
    if (dock(w, u, e)) transfer(w, u, e, true);
    return;
  }
  if (e) {
    const dx = e.x - u.x;
    const dy = e.y - u.y;
    if (dx * dx + dy * dy > (PUMP_RANGE * 0.75) ** 2) steer(w, u, e.x, e.y, Math.floor(e.x), Math.floor(e.y), 1, 1);
    else if (u.hasWp) resetPath(u);
    return;
  }
  const dx = u.guardX - u.x;
  const dy = u.guardY - u.y;
  if (dx * dx + dy * dy > 4 && u.stuck < 6) steer(w, u, u.guardX, u.guardY, Math.floor(u.guardX), Math.floor(u.guardY), 1, 1);
  else if (u.hasWp) {
    resetPath(u);
    u.guardX = u.x;
    u.guardY = u.y;
  }
}

/** Faut-il continuer vers ce véhicule ou ce bâtiment ? */
function worthIt(w: World, u: Unit, e: Unit | Building): boolean {
  if (!e.isUnit) return open(e) && room(u, e) >= 1;
  return e.hp > 0 && e.def.engine !== undefined && e.fuel <= e.def.engine.range * 0.9 && (e.x - u.guardX) ** 2 + (e.y - u.guardY) ** 2 <= (CLIENT_RANGE + 6) ** 2;
}

/** Ce camion peut-il approvisionner ce bâtiment, ou s'y remplir ? */
export function canSupply(w: World, u: Unit, b: Building, give: boolean): boolean {
  if (loadOf(u.def) === 0 || b.hp <= 0 || !b.done) return false;
  const store = ((u.def.tanker ? b.def.tank : b.def.parts) ?? 0) > 0;
  return give ? store && w.isAlly(u.owner, b.owner) : b.owner === u.owner && (store || source(u.def, b));
}

/** Navette vers un bâtiment jusqu'à nouvel ordre, ou plein d'un camion à cet endroit. */
export function doSupply(w: World, u: Unit, o: Extract<Order, { k: 'supply' }>): void {
  const b = w.getBuilding(o.building);
  if (!b || !canSupply(w, u, b, o.give) || u.unreachable) return nextOrder(w, u);
  if (u.stuck >= 6) resetPath(u);
  if (!o.give) {
    if (!dock(w, u, b)) return;
    const local = !source(u.def, b);
    if (local) transfer(w, u, b, false);
    const p = w.players[u.owner];
    const empty = local ? stock(u, b) < 1 : !p.free && (u.def.tanker ? p.oil : p.steel) < 1;
    if (u.ammo >= loadOf(u.def) || empty) {
      u.returning = false;
      nextOrder(w, u);
    }
    return;
  }
  if (u.ammo <= 0) u.returning = true;
  if (u.returning) {
    // Un autre ordre attend : une seule livraison suffit.
    if (u.orders.length > 1 && u.ammo <= 0) return nextOrder(w, u);
    const s = nearestSource(w, u, false);
    if (s) dock(w, u, s);
    return;
  }
  if (!dock(w, u, b)) return;
  transfer(w, u, b, true);
  if (room(u, b) < 1 && u.orders.length > 1) nextOrder(w, u);
}

/** Une citerne pleine ou une raffinerie explose, sans choisir ses victimes. */
export function blast(w: World, owner: number, x: number, y: number, load: number): void {
  if (load <= 0) return;
  w.shells.push({ x, y, damage: TRUCK_BLAST * load, splash: BLAST_RADIUS * load, type: 'shell', owner, land: w.tick + 1, target: 0, blind: true });
}

/**
 * Répartit le courant dans l'ordre de construction. L'électronique passe avant
 * les arsenaux, à qui il ne donne qu'un coup de pouce.
 */
export function updatePower(w: World): void {
  for (const p of w.players) {
    if (p.age < 2) continue;
    let made = 0;
    let used = 0;
    const own = w.solid.filter((b) => b.owner === p.id && b.done && b.hp > 0);
    for (const b of own) if (b.sabotage <= 0 && b.hack <= 0) made += b.def.supply ?? (b.kind === 'hq' ? BASE_POWER : 0);
    for (const vital of [true, false]) {
      for (const b of own) {
        const draw = b.def.draw ?? 0;
        if (draw === 0 || (b.def.boost === undefined) !== vital) continue;
        if (b.hack > 0) {
          b.powered = false;
          continue;
        }
        const on = p.free || used + draw <= made;
        if (on) used += draw;
        else if (vital && b.powered && !own.some((x) => x.hack > 0)) w.noteDark(b);
        b.powered = on;
      }
    }
    p.power = made;
    p.load = own.reduce((n, b) => n + (b.def.boost === undefined ? (b.def.draw ?? 0) : 0), 0);
  }
}

/** Ce bâtiment fonctionne-t-il ? Vrai aussi pour ceux qui n'ont pas besoin de courant, faux après un sabotage. */
export const running = (b: Building): boolean => b.sabotage <= 0 && lit(b);
/** Reçoit-il le courant qu'il lui faut ? */
export const lit = (b: Building): boolean => b.def.draw === undefined || b.def.boost !== undefined || b.powered;

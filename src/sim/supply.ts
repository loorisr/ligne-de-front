import {
  BASE_POWER,
  CLIENT_RANGE,
  LOW_LOAD,
  PUMP_PERIOD,
  PUMP_RANGE,
  STATION_FLOW,
  STATION_RANGE,
  TRUCK_BLAST,
  BLAST_RADIUS,
} from './data';
import { approachRect } from './combat';
import { distToRect, type Building, type Unit } from './entities';
import { resetPath, steer } from './movement';
import { burnFactor } from './tech';
import { canSee } from './visibility';
import type { World } from './world';

/**
 * Ravitaillement des véhicules et réseau électrique.
 * Le carburant d'un véhicule se compte en cases qu'il peut encore parcourir.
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

/** Bâtiment où l'on fait le plein : véhicules et camions se servent sur la réserve de leur camp. */
export function serveStation(w: World, b: Building): void {
  if (b.sabotage > 0 || (w.tick + b.id) % PUMP_PERIOD !== 0) return;
  const reach = Math.max(b.def.w, b.def.h) / 2 + STATION_RANGE + 1;
  w.grid.query(w.units, b.cx, b.cy, reach * 1.42, (u) => {
    if (u.hp <= 0 || !w.isAlly(b.owner, u.owner)) return;
    const p = w.players[u.owner];
    if (thirsty(u)) {
      if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) > STATION_RANGE || (p.oil < 1 && !p.free)) return;
      if (!p.free) p.oil--;
      u.fuel += perOil(u);
    } else if (u.def.tanker && u.ammo < u.def.tanker) {
      if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) > STATION_RANGE) return;
      const flow = STATION_FLOW * (b.kind === 'refinery' ? 2 : 1);
      const n = Math.min(flow, u.def.tanker - u.ammo, p.free ? flow : p.oil);
      if (!p.free) p.oil -= n;
      u.ammo += n;
      // À sec, inutile d'attendre avec une citerne à moitié pleine.
      if (u.ammo >= u.def.tanker || (p.oil < 1 && !p.free && u.ammo * 2 >= u.def.tanker)) u.returning = false;
    }
  });
}

/** Tuyaux branchés : jusqu'à trois véhicules à la fois, même en roulant. */
export function pump(w: World, u: Unit): void {
  if (u.gather > 0) u.gather--;
  if ((w.tick + u.id) % PUMP_PERIOD === 0 && u.ammo > 0) {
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

function nearestStation(w: World, u: Unit): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    if (!b.def.station || !b.done || b.hp <= 0 || b.sabotage > 0 || b.owner !== u.owner) continue;
    const d = distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Un camion n'approche pas d'un véhicule pris sous le feu. */
function exposed(w: World, u: Unit, e: Unit): boolean {
  let hot = false;
  w.grid.query(w.units, e.x, e.y, 7, (f) => {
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
    if (s >= bestS || w.units.some((t) => t !== u && t.def.tanker && t.owner === u.owner && t.target === e.id) || exposed(w, u, e)) continue;
    best = e;
    bestS = s;
  }
  return best;
}

/** Camion sans ordre : il remplit sa citerne, sert les véhicules alentour, puis revient à son poste. */
export function idleTruck(w: World, u: Unit): void {
  if (u.hold) return;
  if (u.ammo < LOW_LOAD) u.returning = true;
  if (u.returning) {
    u.target = 0;
    const b = nearestStation(w, u);
    if (!b) return;
    if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < STATION_RANGE * 0.6) {
      if (u.hasWp) resetPath(u);
    } else approachRect(w, u, b.tx, b.ty, b.def.w, b.def.h);
    return;
  }
  let e = u.target ? w.getUnit(u.target) : null;
  if (e && (e.hp <= 0 || !e.def.engine || e.fuel > e.def.engine.range * 0.9 || (e.x - u.guardX) ** 2 + (e.y - u.guardY) ** 2 > (CLIENT_RANGE + 6) ** 2 || u.stuck >= 6)) {
    e = null;
    resetPath(u);
  }
  if (!e && (w.tick + u.id) % 20 === 0) e = findClient(w, u);
  u.target = e ? e.id : 0;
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

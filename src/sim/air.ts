import { DATA_BOOST, FIBER_SPEED, JAM_DRIFT, JAM_FALL_FPV, SCRAMBLE_RANGE, SMART_DRIFT, sec } from './data';
import { ACQUIRE_PERIOD, canHit, detonate, findTarget, fire } from './combat';
import { distToEntity, type Building, type Entity, type Unit } from './entities';
import { jamPatience, navDrift } from './orbit';
import { nextOrder } from './orders';
import { running } from './supply';
import { dropping, loaded, low, waiting } from './transport';
import { canSee } from './visibility';
import type { World } from './world';

/** Rayon de recherche de cibles pendant une patrouille. */
const PATROL_SIGHT = 9;
/** Distance au point de patrouille au-delà de laquelle on abandonne une cible. */
const PATROL_LEASH = 14;

export function standPos(b: Building, stand: number): { x: number; y: number } {
  const [dx, dy] = b.def.stands![stand];
  return { x: b.tx + dx, y: b.ty + dy };
}

/** Première place libre, ou -1. */
export function freeStand(w: World, b: Building): number {
  const taken = new Set<number>();
  for (const u of w.units) if (u.home === b.id && u.hp > 0) taken.add(u.stand);
  for (let i = 0; i < b.def.stands!.length; i++) if (!taken.has(i)) return i;
  return -1;
}

function homeOf(w: World, u: Unit): Building | null {
  const b = u.home ? w.getBuilding(u.home) : null;
  return b && b.hp > 0 ? b : null;
}

/** Base détruite : chercher une place ailleurs. */
function rebase(w: World, u: Unit): void {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    if (b.owner !== u.owner || !b.def.stands || !b.def.trains.includes(u.kind) || !b.done || b.hp <= 0) continue;
    const d = (b.cx - u.x) ** 2 + (b.cy - u.y) ** 2;
    if (d >= bestD || freeStand(w, b) < 0) continue;
    best = b;
    bestD = d;
  }
  if (best) u.stand = freeStand(w, best);
  else if (u.home) w.notice(u.owner, 'noBase', u.x, u.y);
  u.home = best ? best.id : 0;
}

/** Vire vers un point sans dépasser l'angle permis. Aucune fonction trigonométrique. */
function turnTo(u: Unit, x: number, y: number, rate: number): void {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-6) return;
  const nx = dx / d;
  const ny = dy / d;
  if (u.dx * nx + u.dy * ny > 1 - (rate * rate) / 2) {
    u.dx = nx;
    u.dy = ny;
    return;
  }
  const s = u.dx * ny - u.dy * nx >= 0 ? rate : -rate;
  const ax = u.dx - u.dy * s;
  const ay = u.dy + u.dx * s;
  const len = Math.sqrt(ax * ax + ay * ay);
  u.dx = ax / len;
  u.dy = ay / len;
}

function advance(u: Unit, factor = 1): void {
  u.vx = u.dx * u.def.speed * factor;
  u.vy = u.dy * u.def.speed * factor;
  u.ax = u.dx;
  u.ay = u.dy;
  u.moving = true;
}

function takeOff(u: Unit): void {
  u.landed = false;
  // Un drone kamikaze ne reviendra pas : sa place se libère aussitôt.
  if (u.def.flight!.oneWay) u.home = 0;
  u.homing = false;
  u.pass = 0;
}

/** Au sol : plein, munitions, réparations, puis reprise de la mission. */
function parked(w: World, u: Unit): void {
  const b = homeOf(w, u);
  if (!b) {
    u.hp = 0;
    return;
  }
  // Base sabotée : plus rien n'en décolle.
  if (b.sabotage > 0) return;
  if (u.rearm > 0) {
    // Une base de drones sans courant ne recharge plus rien.
    if (!running(b)) return;
    if (u.def.armor === 'drone' && u.rearm > 1 && w.assets[u.owner].data && (w.tick + u.id) % DATA_BOOST === 0) u.rearm--;
    if (--u.rearm === 0 && !refuel(w, u, b)) u.rearm = 1;
    return;
  }
  if (u.hp < u.def.hp) {
    if (w.tick % 4 === 0) u.hp = Math.min(u.def.hp, u.hp + 1);
    // Trop abîmé pour repartir.
    if (u.hp < u.def.hp * 0.5) return;
  }
  const o = u.orders[0];
  if (o) {
    if (o.k === 'move' || o.k === 'pick' || o.k === 'unload' || (o.k === 'attack' && strikeable(w, u, w.getEntity(o.target)))) takeOff(u);
    else nextOrder(w, u);
    return;
  }
  if (u.hold || !u.def.weapon || u.def.weapon.hits === 'ground' || (w.tick + u.id) % 10 !== 0) return;
  const raider = nearestRaider(w, u, b);
  if (raider) {
    u.target = raider.id;
    takeOff(u);
  }
}

/** Fait le plein sur le réservoir de la base, et réarme. Faux s'il est à sec : l'appareil attend au sol. */
function refuel(w: World, u: Unit, b: Building): boolean {
  const f = u.def.flight!;
  const need = Math.ceil(f.tank * (1 - u.fuel / f.fuel));
  if (need > 0 && !w.players[u.owner].free) {
    if (b.fuel < need) {
      if (!u.dry) w.noteStock(b, 'noFuel');
      u.dry = true;
      return false;
    }
    b.fuel -= need;
  }
  u.dry = false;
  u.ammo = f.ammo;
  u.fuel = f.fuel;
  return true;
}

/** Avion ennemi en vol, visible et proche de l'aérodrome. */
function nearestRaider(w: World, u: Unit, b: Building): Unit | null {
  let best: Unit | null = null;
  let bestD = SCRAMBLE_RANGE * SCRAMBLE_RANGE;
  w.grid.query(w.units, b.cx, b.cy, SCRAMBLE_RANGE, (e, d2) => {
    if (!e.def.flight || e.def.armor === 'drone' || e.landed || e.hp <= 0 || d2 >= bestD || !w.isEnemy(u.owner, e.owner) || !canSee(w, u.owner, e)) return;
    best = e;
    bestD = d2;
  });
  return best;
}

function strikeable(w: World, u: Unit, e: Entity | null): e is Entity {
  if (!e || e.hp <= 0 || !u.def.weapon || !w.isEnemy(u.owner, e.owner) || !canHit(u.def.weapon, e)) return false;
  // Un bâtiment repéré reste où il est, une unité doit rester en vue.
  return !e.isUnit || canSee(w, u.owner, e);
}

/** Hélicoptère : vole droit au but et ralentit pour s'arrêter en l'air. */
function hoverTo(u: Unit, x: number, y: number, stop: number): void {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  turnTo(u, x, y, u.def.flight!.turn);
  if (d <= stop) {
    u.vx = u.vy = 0;
    u.ax = u.dx;
    u.ay = u.dy;
    return;
  }
  // Mal orienté ou presque arrivé, il avance au pas.
  const facing = (u.dx * dx + u.dy * dy) / d;
  // Tout près, il pivote sur place : en avançant de travers, il tournerait autour du point.
  if (d < stop + 1.5 && facing < 0.7) {
    u.ax = u.dx;
    u.ay = u.dy;
    return;
  }
  advance(u, Math.max(0.2, Math.min(1, facing, (d - stop) * 0.6 + 0.15)));
}

/** Tir en vol stationnaire, chacun à sa place pour ne pas se gêner. */
function hoverStrike(w: World, u: Unit, e: Entity): void {
  const wp = u.def.weapon!;
  const tx = e.isUnit ? e.x : e.cx;
  const ty = e.isUnit ? e.y : e.cy;
  const dx = tx - u.x;
  const dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const gap = distToEntity(u, e);
  if (gap > wp.range * 0.88) {
    const side = d > wp.range ? (u.stand - 1.5) * 1.5 + ((u.id % 3) - 1) * 0.5 : 0;
    hoverTo(u, tx - (dy / d) * side, ty + (dx / d) * side, 0);
  } else hoverTo(u, tx, ty, Infinity);
  if (u.cooldown > 0 || u.ammo <= 0 || gap > wp.range || u.dx * dx + u.dy * dy < d * 0.9) return;
  fire(w, u.owner, u.x, u.y, wp, e, u.kind, u.id);
  u.cooldown = wp.reload;
  u.ammo--;
}

/** Passe d'attaque : viser, tirer ou larguer, dépasser, revenir. */
function strike(w: World, u: Unit, e: Entity): void {
  const f = u.def.flight!;
  if (f.hover) return hoverStrike(w, u, e);
  const wp = u.def.weapon!;
  const prey = e.isUnit && e.def.flight ? e : null;
  const tx = prey ? prey.x + prey.vx * 5 : e.isUnit ? e.x : e.cx;
  const ty = prey ? prey.y + prey.vy * 5 : e.isUnit ? e.y : e.cy;
  const dx = tx - u.x;
  const dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  let speed = 1;
  if (prey) {
    // Combat tournoyant : virages plus serrés, et on ralentit pour rester dans son sillage.
    turnTo(u, tx, ty, f.turn * 1.4);
    if (d < 3 && u.dx * prey.dx + u.dy * prey.dy > 0.2) speed = Math.min(1, (prey.def.speed / u.def.speed) * (d < 1.6 ? 0.8 : 1));
  } else if (u.pass > 0) {
    u.pass--;
    // Un missile se tire de loin : inutile de survoler la défense.
    if (wp.guided) turnTo(u, u.x - dx, u.y - dy, f.turn);
  } else if (wp.guided && d < wp.range * 0.55) u.pass = 34;
  else if (d < 1.1) u.pass = wp.type === 'bomb' ? 18 : 12;
  else {
    // En route, chacun garde sa place dans la formation.
    const side = d > 6 ? (u.stand - 1.5) * 1.1 : 0;
    turnTo(u, tx - (dy / d) * side, ty + (dx / d) * side, f.turn);
  }
  advance(u, speed);
  if (u.cooldown > 0 || u.ammo <= 0 || distToEntity(u, e) > wp.range) return;
  if (wp.type !== 'bomb' && u.dx * dx + u.dy * dy < d * 0.85) return;
  fire(w, u.owner, u.x, u.y, wp, e, u.kind, u.id);
  u.cooldown = wp.reload;
  u.ammo--;
}

function flyHome(w: World, u: Unit, b: Building): void {
  const f = u.def.flight!;
  const { x, y } = standPos(b, u.stand);
  const d = Math.sqrt((x - u.x) ** 2 + (y - u.y) ** 2);
  if (d < 0.6) {
    u.landed = true;
    u.x = x;
    u.y = y;
    u.dx = u.ax = 0;
    u.dy = u.ay = 1;
    u.target = 0;
    u.homing = false;
    u.moving = false;
    const used = Math.max(1 - u.ammo / f.ammo, 1 - u.fuel / f.fuel);
    u.rearm = Math.max(sec(2), Math.round(f.rearm * used));
    return;
  }
  if (f.hover) return hoverTo(u, x, y, 0.3);
  // Virages serrés et vitesse réduite à l'approche, sinon il tournerait autour de la piste.
  turnTo(u, x, y, f.turn * (d < 2 ? 10 : d < 6 ? 3 : 1));
  advance(u, d < 6 ? 0.65 : 1);
}

export function updatePlane(w: World, u: Unit): void {
  if (u.landed) {
    parked(w, u);
    return;
  }
  const f = u.def.flight!;
  if (f.oneWay) {
    updateKamikaze(w, u);
    return;
  }
  if (--u.fuel <= 0) {
    u.hp = 0;
    return;
  }
  let b = homeOf(w, u);
  if (!b && (w.tick + u.id) % 10 === 0) {
    rebase(w, u);
    b = homeOf(w, u);
  }
  if (!u.homing) {
    const d = b ? Math.sqrt((b.cx - u.x) ** 2 + (b.cy - u.y) ** 2) : 0;
    u.homing = u.ammo <= 0 || u.fuel < (d / u.def.speed) * 1.25 + sec(4);
  }
  if (!u.homing) {
    const o = u.orders[0];
    if (o?.k === 'attack') {
      const e = w.getEntity(o.target);
      if (strikeable(w, u, e)) return strike(w, u, e);
      nextOrder(w, u);
    } else if (o?.k === 'move') {
      return patrol(w, u, o.x, o.y);
    } else if (o?.k === 'pick' || o?.k === 'unload') {
      if (o.k === 'pick' ? !loaded(w, u) : u.cargo.length > 0) {
        hoverTo(u, o.x, o.y, 0.3);
        if (o.k === 'unload' && low(u) && !u.moving && dropping(w, u)) nextOrder(w, u);
        return;
      }
      nextOrder(w, u);
    } else if (o) {
      nextOrder(w, u);
    } else if (u.target) {
      const e = w.getEntity(u.target);
      if (strikeable(w, u, e)) return strike(w, u, e);
      u.target = 0;
    }
  }
  if (waiting(u)) return hoverTo(u, u.x, u.y, 1);
  if (b) return flyHome(w, u, b);
  // Plus aucune piste : tourner en rond jusqu'à la panne sèche ou un nouvel aérodrome.
  if (f.hover) return hoverTo(u, u.x, u.y, 1);
  turnTo(u, u.x - u.dy, u.y + u.dx, f.turn * 0.6);
  advance(u);
}

/** Écart à l'impact : un engin guidé par satellite dévie sous le brouillage, un FPV autonome y perd en précision. */
function strayOf(w: World, u: Unit): number {
  if (u.def.gps) return w.jammed(u) ? JAM_DRIFT * navDrift(w, u.owner) : 0;
  return u.def.auto && u.jam >= JAM_FALL_FPV * jamPatience(w, u.owner) ? SMART_DRIFT : 0;
}

/** Rayon où un drone kamikaze cherche une autre proie si la sienne disparaît. */
const RETARGET = 8;

/** Aller simple : foncer sur la cible, ou rôder autour du point en attendant d'en trouver une. */
function updateKamikaze(w: World, u: Unit): void {
  const f = u.def.flight!;
  if (--u.fuel <= 0) {
    u.spent = u.def.auto === true;
    u.hp = 0;
    return;
  }
  const o = u.orders[0];
  if (o?.k === 'strike') {
    const d = Math.sqrt((o.x - u.x) ** 2 + (o.y - u.y) ** 2);
    if (d < u.def.speed) {
      const drift = strayOf(w, u);
      detonate(w, u, o.x + w.rng.range(-drift, drift), o.y + w.rng.range(-drift, drift));
      return;
    }
    turnTo(u, o.x, o.y, f.turn * (d < 4 ? 4 : 1));
    advance(u);
    return;
  }
  let e: Entity | null = o?.k === 'attack' ? w.getEntity(o.target) : u.target ? w.getEntity(u.target) : null;
  if (!strikeable(w, u, e)) {
    e = null;
    u.target = 0;
    if (o && o.k !== 'move') u.orders.shift();
    const near = o?.k !== 'move' || (o.x - u.x) ** 2 + (o.y - u.y) ** 2 < 100;
    if (near && (w.tick + u.id) % ACQUIRE_PERIOD === 0) e = findTarget(w, u.owner, u.x, u.y, u.def.weapon!, RETARGET);
    if (e) u.target = e.id;
  }
  const speed = u.fiber ? FIBER_SPEED : 1;
  if (e) {
    const tx = e.isUnit ? e.x : e.cx;
    const ty = e.isUnit ? e.y : e.cy;
    if (distToEntity(u, e) < 0.25) {
      // Sans signal, il tombe à côté.
      const drift = strayOf(w, u);
      detonate(w, u, u.x + w.rng.range(-drift, drift), u.y + w.rng.range(-drift, drift));
      return;
    }
    // Virage plus serré tout près, sinon il tournerait autour de sa cible.
    const near = (tx - u.x) ** 2 + (ty - u.y) ** 2 < 9;
    turnTo(u, tx, ty, f.turn * (near ? 4 : 1));
  } else if (o?.k === 'move' && (o.x - u.x) ** 2 + (o.y - u.y) ** 2 > 16) {
    turnTo(u, o.x, o.y, f.turn);
  } else {
    turnTo(u, u.x - u.dy, u.y + u.dx, f.turn * 0.6);
  }
  advance(u, speed);
}

function patrol(w: World, u: Unit, x: number, y: number): void {
  const f = u.def.flight!;
  const away = Math.sqrt((x - u.x) ** 2 + (y - u.y) ** 2);
  let e = u.target ? w.getEntity(u.target) : null;
  if (!strikeable(w, u, e) || away > PATROL_LEASH) e = null;
  if (!e && u.def.weapon && away < PATROL_LEASH && (w.tick + u.id) % ACQUIRE_PERIOD === 0) {
    e = findTarget(w, u.owner, u.x, u.y, u.def.weapon, PATROL_SIGHT);
  }
  u.target = e ? e.id : 0;
  if (e) return strike(w, u, e);
  if (away < 2.5 && u.orders.length > 1) nextOrder(w, u);
  if (f.hover) {
    // Chacun sa place autour du point surveillé.
    const spread = (u.stand % 2 === 0 ? -1 : 1) * 0.9;
    return hoverTo(u, x + spread + ((u.id % 3) - 1) * 0.7, y + (u.stand < 2 ? -0.9 : 0.9), 0.35);
  }
  // Cercle autour du point : viser à côté plutôt que dessus.
  if (away > 5) turnTo(u, x, y, f.turn);
  else turnTo(u, u.x - u.dy, u.y + u.dx, f.turn * 0.55);
  advance(u);
}

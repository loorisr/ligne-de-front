import {
  BUILDINGS,
  CARRY_CAPACITY,
  GATHER_TICKS,
  JAM_FALL,
  JAM_FALL_FPV,
  REPAIR_HP_PER_STEEL,
  SABOTAGE_REPAIR,
  STEEL_YIELD,
  type BuildingKind,
} from './data';
import { updatePlane } from './air';
import { distToRect, rangeOf, type Building, type Entity, type Order, type Unit } from './entities';
import { ACQUIRE_PERIOD, approachRect, canHit, engage, findTarget } from './combat';
import { inTrench, resetPath, steer } from './movement';
import type { SteelNode } from './map';
import { dataYield, jamPatience } from './orbit';
import { doInfiltrate, updateInside } from './spy';
import { dismount, doBoard, doTransport, riding } from './transport';
import { doSupply, idleTruck, loadOf, pump } from './supply';
import { blocksPost, doTrade } from './trade';
import { yieldFactor } from './tech';
import { exposed } from './decoy';
import { canSee } from './visibility';
import type { World } from './world';

const CHASE_LEASH = 6;

export function updateUnit(w: World, u: Unit): void {
  u.moving = false;
  u.working = false;
  if (riding(u)) {
    const c = w.getUnit(u.inside);
    if (c) {
      u.x = c.x;
      u.y = c.y;
    }
    return;
  }
  if (u.cooldown > 0) u.cooldown--;
  if (u.suppress > 0) u.suppress--;
  if (u.aps > 0) u.aps--;
  if (u.def.radio) {
    electronicWar(w, u);
    if (u.hp <= 0) return;
  }
  if (u.def.flight) {
    updatePlane(w, u);
    return;
  }
  if (u.def.spy) {
    if (u.cover > 0) u.cover--;
    if (u.inside && updateInside(w, u)) return;
  }
  const o = u.orders[0];
  const hauler = loadOf(u.def) > 0;
  if (hauler) pump(w, u);
  if (!o) {
    if (hauler) idleTruck(w, u);
    else idle(w, u);
    return;
  }
  switch (o.k) {
    case 'move':
      doMove(w, u, o);
      break;
    case 'attack':
      doAttack(w, u, o);
      break;
    case 'harvest':
      doHarvest(w, u, o);
      break;
    case 'build':
      doBuild(w, u, o);
      break;
    case 'infiltrate':
      doInfiltrate(w, u, o.building);
      break;
    case 'board':
      doBoard(w, u, o.carrier);
      break;
    case 'pick':
    case 'unload':
      doTransport(w, u, o);
      break;
    case 'trade':
      doTrade(w, u, o);
      break;
    case 'supply':
      doSupply(w, u, o);
      break;
  }
}

/** Liaison radio sous un brouilleur ennemi : un drone finit par tomber, un robot tire deux fois moins vite. */
function electronicWar(w: World, u: Unit): void {
  if (u.landed || u.fiber || !w.jammed(u)) {
    if (u.jam > 0) u.jam--;
    return;
  }
  u.jam++;
  if (!u.def.flight) {
    u.jam = Math.min(u.jam, 10);
    if (u.cooldown > 0 && w.tick % 2 === 0) u.cooldown++;
    return;
  }
  if (u.jam < (u.def.auto ? JAM_FALL_FPV : JAM_FALL) * jamPatience(w, u.owner)) return;
  // Guidé par le datacenter, un FPV finit seul sa course.
  if (u.def.auto && w.assets[u.owner].data) return;
  u.hp = 0;
  w.noteJam(u);
}

/** Termine l'ordre en cours et passe au suivant. */
export function nextOrder(w: World, u: Unit): void {
  const done = u.orders.shift();
  if (done?.k === 'harvest') w.countHarvester(done.node, -1);
  u.target = 0;
  u.chasing = false;
  u.guardX = u.x;
  u.guardY = u.y;
  resetPath(u);
}

/** Cible automatique : conservée tant qu'elle reste valable et à portée. */
function autoTarget(w: World, u: Unit, range: number): Entity | null {
  const wp = u.def.weapon;
  if (!wp) return null;
  let e = u.target ? w.getEntity(u.target) : null;
  if (e && (e.hp <= 0 || !w.isEnemy(u.owner, e.owner) || !canHit(wp, e) || !canSee(w, u.owner, e) || (wp.launch && exposed(u.owner, e)))) e = null;
  if (e && distance(u, e) > range + 0.5) e = null;
  if ((w.tick + u.id) % ACQUIRE_PERIOD === 0 && (!e || wp.alert || (w.tick + u.id) % (ACQUIRE_PERIOD * 4) === 0)) {
    e = findTarget(w, u.owner, u.x, u.y, wp, range) ?? e;
  }
  u.target = e ? e.id : 0;
  return e;
}

/** Tire sur ce qui passe à portée, sans bouger. */
export function fireAtWill(w: World, u: Unit): void {
  const e = u.def.weapon ? autoTarget(w, u, u.def.weapon.range) : null;
  if (e) engage(w, u, e, false);
}

function distance(u: Unit, e: Entity): number {
  if (e.isUnit) {
    const dx = e.x - u.x;
    const dy = e.y - u.y;
    return Math.sqrt(dx * dx + dy * dy) - e.def.radius;
  }
  return distToRect(u.x, u.y, e.tx, e.ty, e.def.w, e.def.h);
}

function idle(w: World, u: Unit): void {
  const wp = u.def.weapon;
  if (u.kind === 'worker' || !wp) return;
  const pinned = u.hold || wp.setup > 0 || u.def.escort || inTrench(w, u);
  const reach = rangeOf(u);
  const e = autoTarget(w, u, pinned ? reach : reach + 3);
  if (e) {
    const gx = u.x - u.guardX;
    const gy = u.y - u.guardY;
    dismount(w, u);
    const canChase = !pinned && gx * gx + gy * gy < CHASE_LEASH * CHASE_LEASH;
    if (engage(w, u, e, canChase)) {
      if (u.moving) u.chasing = true;
      return;
    }
    u.target = 0;
  }
  if (u.setup > 0) u.setup--;
  if (u.chasing) {
    const dx = u.guardX - u.x;
    const dy = u.guardY - u.y;
    if (dx * dx + dy * dy < 1 || u.stuck > 1) {
      u.chasing = false;
      resetPath(u);
    } else {
      steer(w, u, u.guardX, u.guardY, Math.floor(u.guardX), Math.floor(u.guardY), 1, 1);
    }
  }
}

/** Un ennemi au sol est proche : les véhicules d'accompagnement laissent passer les combattants. */
function contact(w: World, u: Unit): boolean {
  if ((w.tick + u.id) % ACQUIRE_PERIOD === 0) {
    u.chasing = false;
    w.grid.query(w.units, u.x, u.y, 9, (e) => {
      if (!u.chasing && !e.def.flight && e.def.weapon && e.kind !== 'worker' && w.isEnemy(u.owner, e.owner) && canSee(w, u.owner, e)) u.chasing = true;
    });
  }
  return u.chasing;
}

function doMove(w: World, u: Unit, o: Extract<Order, { k: 'move' }>): void {
  if (o.attack && u.def.escort) {
    const e = u.def.weapon ? autoTarget(w, u, u.def.weapon.range) : null;
    if (e) engage(w, u, e, false);
    if (contact(w, u)) {
      if (u.hasWp) resetPath(u);
      return;
    }
  } else if (o.attack && u.def.weapon && u.kind !== 'worker') {
    const wp = u.def.weapon;
    // Les armes à mettre en batterie s'arrêtent dès qu'une cible est à portée.
    const reach = rangeOf(u);
    const e = autoTarget(w, u, wp.setup > 0 ? reach : reach + 2.5);
    if (e) {
      dismount(w, u);
      if (engage(w, u, e, wp.setup === 0)) return;
      u.target = 0;
    }
  }
  const dx = o.x - u.x;
  const dy = o.y - u.y;
  const d2 = dx * dx + dy * dy;
  if (d2 < 0.04 || (u.stuck >= 1 && d2 < 9) || u.stuck >= 6) {
    nextOrder(w, u);
    return;
  }
  steer(w, u, o.x, o.y, o.fx, o.fy, 1, 1);
  if (u.unreachable) nextOrder(w, u);
}

function doAttack(w: World, u: Unit, o: Extract<Order, { k: 'attack' }>): void {
  const e = w.getEntity(o.target);
  if (!e || e.hp <= 0 || !u.def.weapon || !canHit(u.def.weapon, e) || !w.isEnemy(u.owner, e.owner) || (e.isUnit && !canSee(w, u.owner, e))) {
    nextOrder(w, u);
    return;
  }
  const near = distance(u, e) <= rangeOf(u);
  if (near) dismount(w, u);
  if (near && !e.isUnit && !canSee(w, u.owner, e)) {
    // À portée sans la voir : avancer jusqu'à la voir.
    approachRect(w, u, e.tx, e.ty, e.def.w, e.def.h);
    return;
  }
  if (!engage(w, u, e, true)) nextOrder(w, u);
  else if (u.stuck >= 8) nextOrder(w, u);
}

export function nearestNode(w: World, x: number, y: number, maxDist: number, spread: boolean): SteelNode | null {
  let best: SteelNode | null = null;
  let bestScore = Infinity;
  for (const n of w.map.steel) {
    if (n.amount <= 0) continue;
    const dx = n.x + 0.5 - x;
    const dy = n.y + 0.5 - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > maxDist) continue;
    const s = d + (spread ? (w.harvesters.get(n.id) ?? 0) * 1.6 : 0);
    if (s < bestScore) {
      bestScore = s;
      best = n;
    }
  }
  return best;
}

function nearestDropoff(w: World, u: Unit): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    if (b.owner !== u.owner || !b.done || b.sabotage > 0 || (b.kind !== 'hq' && b.kind !== 'depot')) continue;
    const d = distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function doHarvest(w: World, u: Unit, o: Extract<Order, { k: 'harvest' }>): void {
  let node = w.getNode(o.node);
  u.lastNode = o.node;
  if (!u.returning && !node) {
    const next = nearestNode(w, u.x, u.y, 14, true);
    if (next) {
      w.countHarvester(o.node, -1);
      w.countHarvester(next.id, 1);
      o.node = next.id;
      node = next;
      u.gather = 0;
      resetPath(u);
    } else if (u.carry > 0) {
      u.returning = true;
    } else {
      w.notice(u.owner, 'nodeEmpty', u.x, u.y);
      nextOrder(w, u);
      return;
    }
  }
  if (u.returning) {
    const b = nearestDropoff(w, u);
    if (!b) return;
    if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < 0.6) {
      const p = w.players[u.owner];
      const steel = Math.round(u.carry * STEEL_YIELD[p.age] * yieldFactor(p) * dataYield(w, p.id));
      p.steel += steel;
      p.stats.steel += steel;
      u.carry = 0;
      u.returning = false;
      resetPath(u);
      return;
    }
    approachRect(w, u, b.tx, b.ty, b.def.w, b.def.h);
    return;
  }
  if (!node) return;
  if (distToRect(u.x, u.y, node.x, node.y, 1, 1) < 0.75) {
    if (u.hasWp) resetPath(u);
    const dx = node.x + 0.5 - u.x;
    const dy = node.y + 0.5 - u.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    u.dx = dx / len;
    u.dy = dy / len;
    u.working = true;
    if (++u.gather >= GATHER_TICKS) {
      u.gather = 0;
      u.carry++;
      w.takeSteel(node);
      if (u.carry >= CARRY_CAPACITY) {
        u.returning = true;
        resetPath(u);
      }
    }
    return;
  }
  approachRect(w, u, node.x, node.y, 1, 1);
  if (u.stuck >= 4) {
    resetPath(u);
    const alt = nearestNode(w, u.x, u.y, 14, true);
    if (alt && alt.id !== o.node) {
      w.countHarvester(o.node, -1);
      w.countHarvester(alt.id, 1);
      o.node = alt.id;
    }
  }
}

function doBuild(w: World, u: Unit, o: Extract<Order, { k: 'build' }>): void {
  const b = w.getBuilding(o.building);
  if (!b || (b.done && b.hp >= b.def.hp && b.sabotage <= 0) || !w.isAlly(u.owner, b.owner)) {
    finishBuild(w, u, b);
    return;
  }
  const reach = b.def.passable ? 0.9 : 0.7;
  if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) > reach) {
    approachRect(w, u, b.tx, b.ty, b.def.w, b.def.h, b.def.passable);
    if (u.unreachable || u.stuck >= 6) nextOrder(w, u);
    return;
  }
  if (u.hasWp) resetPath(u);
  const dx = b.cx - u.x;
  const dy = b.cy - u.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > 0.1) {
    u.dx = dx / len;
    u.dy = dy / len;
  }
  u.working = true;
  if (!b.done) {
    const rate = b.builders === 0 ? 1 : 0.5;
    b.builders++;
    b.progress += rate;
    b.hp = Math.min(b.def.hp, b.hp + (rate * b.def.hp * 0.9) / b.def.buildTime);
    if (b.progress >= b.def.buildTime) {
      b.done = true;
      w.onBuilt(b);
      finishBuild(w, u, b);
    }
    return;
  }
  // Réparation
  if (b.sabotage > 0) b.sabotage = Math.max(1, b.sabotage - SABOTAGE_REPAIR);
  if (b.hp < b.def.hp && (w.tick + u.id) % 6 === 0) {
    const p = w.players[u.owner];
    if (p.steel > 0) {
      p.steel--;
      b.hp = Math.min(b.def.hp, b.hp + REPAIR_HP_PER_STEEL);
    }
  }
}

/** Le chantier est fini : enchaîner sans laisser le sapeur inactif. */
function finishBuild(w: World, u: Unit, b: Building | null): void {
  nextOrder(w, u);
  if (u.orders.length > 0) return;
  let site: Building | null = null;
  let bestD = 10;
  for (const s of w.buildings) {
    if (s.owner !== u.owner || s.done) continue;
    const d = distToRect(u.x, u.y, s.tx, s.ty, s.def.w, s.def.h);
    if (d < bestD) {
      bestD = d;
      site = s;
    }
  }
  if (site) {
    w.giveOrder(u, { k: 'build', building: site.id });
    return;
  }
  const dropoff = b !== null && (b.kind === 'depot' || b.kind === 'hq');
  const node = dropoff
    ? nearestNode(w, u.x, u.y, 9, true)
    : u.lastNode
      ? (w.getNode(u.lastNode) ?? nearestNode(w, u.x, u.y, 14, true))
      : null;
  if (node) w.giveOrder(u, { k: 'harvest', node: node.id });
}

/** Un bâtiment peut-il être posé ici par ce joueur ? */
export function canPlace(w: World, owner: number, kind: BuildingKind, tx: number, ty: number): boolean {
  const def = BUILDINGS[kind];
  const { map } = w;
  const vis = w.players[owner].vis;
  if (blocksPost(w, kind, tx, ty)) return false;
  for (let y = ty; y < ty + def.h; y++) {
    for (let x = tx; x < tx + def.w; x++) {
      if (!map.free(x, y)) return false;
      const i = map.idx(x, y);
      if (map.overlayId[i] !== 0 || vis[i] === 0) return false;
    }
  }
  if (kind === 'derrick') return map.oil.some((o) => o.x === tx && o.y === ty);
  for (const o of map.oil) {
    if (tx < o.x + 2 && tx + def.w > o.x && ty < o.y + 2 && ty + def.h > o.y) return false;
  }
  if (!def.passable) {
    for (const u of w.units) {
      if (u.owner !== owner && !u.def.flight && !u.inside && u.x > tx && u.x < tx + def.w && u.y > ty && u.y < ty + def.h) return false;
    }
  }
  return true;
}

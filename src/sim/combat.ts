import { DAMAGE_TABLE, SUPPRESS_TICKS, TRENCH_COVER, UNITS, type BuildingKind, type DamageType, type UnitKind, type Weapon } from './data';
import { distToEntity, distToRect, rangeOf, type Building, type Entity, type Unit } from './entities';
import { inTrench, resetPath, steer } from './movement';
import type { EntityId, PlayerId } from './types';
import { plunder } from './trade';
import { burst, exposed } from './decoy';
import { navSpread } from './orbit';
import { armorFactor, damageFactor, spreadFactor } from './tech';
import { canSee } from './visibility';
import type { World } from './world';

export interface Shell {
  x: number;
  y: number;
  damage: number;
  splash: number;
  type: DamageType;
  owner: PlayerId;
  land: number;
  /** Cible suivie par un missile, 0 sinon. */
  target: EntityId;
  /** Explosion accidentelle : touche aussi les unités de son propre camp, mais pas les bâtiments. */
  blind?: boolean;
}

export const ACQUIRE_PERIOD = 8;

/** Cette arme peut-elle atteindre cette cible ? Un avion posé se détruit avec son aérodrome. */
export function canHit(wp: Weapon, e: Entity): boolean {
  if (e.isUnit && e.def.flight) return !e.landed && wp.hits !== 'ground';
  return wp.hits !== 'air';
}

/** Plus le score est bas, plus la cible est intéressante. */
function targetScore(owner: PlayerId, wp: Weapon, e: Entity, dist: number): number {
  const armor = e.isUnit ? e.def.armor : 'building';
  const mult = DAMAGE_TABLE[wp.type][armor];
  let score = dist;
  if (mult < 0.2) score += 9;
  else score -= Math.min(mult, 1.6) * 1.5;
  if (e.isUnit) {
    if (e.kind === 'worker') score += 2.5;
    else if (e.def.spy) score -= 4;
    else if (e.def.flight && (wp.type === 'auto' || wp.alert)) score -= 6;
  } else {
    score += e.def.weapon || (e.def.mask && !exposed(owner, e)) ? 1 : 5;
  }
  // Un leurre reconnu ne vaut plus une balle tant qu'il y a mieux à faire.
  if (exposed(owner, e)) score += 14;
  return score;
}

export function findTarget(w: World, owner: PlayerId, x: number, y: number, wp: Weapon, range: number): Entity | null {
  let best: Entity | null = null;
  let bestScore = Infinity;
  w.grid.query(w.units, x, y, range + 0.6, (e, d2) => {
    if (e.hp <= 0 || !w.isEnemy(owner, e.owner) || !canHit(wp, e) || (wp.launch && exposed(owner, e))) return;
    const d = Math.sqrt(d2) - e.def.radius;
    if (d > range || d < wp.minRange) return;
    const s = targetScore(owner, wp, e, d);
    if (s >= bestScore || !canSee(w, owner, e)) return;
    best = e;
    bestScore = s;
  });
  if (wp.hits === 'air') return best;
  for (const b of w.solid) {
    if (b.hp <= 0 || !w.isEnemy(owner, b.owner)) continue;
    const d = distToRect(x, y, b.tx, b.ty, b.def.w, b.def.h);
    if (d > range || d < wp.minRange) continue;
    const s = targetScore(owner, wp, b, d);
    if (s >= bestScore || !canSee(w, owner, b)) continue;
    best = b;
    bestScore = s;
  }
  return best;
}

/** Durée de chute d'une bombe. */
const BOMB_TICKS = 12;

export function fire(w: World, owner: PlayerId, sx: number, sy: number, wp: Weapon, e: Entity, kind: UnitKind | BuildingKind, id: number): void {
  let tx = e.isUnit ? e.x : Math.min(Math.max(sx, e.tx + 0.4), e.tx + e.def.w - 0.4);
  let ty = e.isUnit ? e.y : Math.min(Math.max(sy, e.ty + 0.4), e.ty + e.def.h - 0.4);
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const damage = wp.damage * damageFactor(w.players[owner], wp.type);
  if (wp.type === 'bomb') {
    tx += w.rng.range(-0.35, 0.35);
    ty += w.rng.range(-0.35, 0.35);
    w.shells.push({ x: tx, y: ty, damage, splash: wp.splash, type: 'bomb', owner, land: w.tick + BOMB_TICKS, target: 0 });
    w.emit({ t: 'bomb', x: sx, y: sy, tx, ty, ticks: BOMB_TICKS, owner });
    return;
  }
  const up = e.isUnit && e.def.flight ? 2 : 0;
  const air = up + (UNITS[kind as UnitKind]?.flight ? 1 : 0);
  if (wp.launch) {
    launch(w, wp.launch, sx, sy, dx / (dist || 1), dy / (dist || 1), e, id);
    return;
  }
  if (wp.projectileSpeed > 0) {
    const ticks = Math.max(1, Math.round(dist / wp.projectileSpeed));
    if (wp.guided) {
      w.shells.push({ x: tx, y: ty, damage, splash: wp.splash, type: wp.type, owner, land: w.tick + ticks, target: e.id });
      w.emit({ t: 'missile', from: id, kind, target: e.id, x: sx, y: sy, tx, ty, ticks, owner, air });
      return;
    }
    if (wp.spread > 0) {
      // Guidé par satellite, l'obus tombe là où sera la cible, pas là où elle était au départ du coup.
      if (w.assets[owner].nav && e.isUnit && e.moving) {
        tx += e.vx * ticks;
        ty += e.vy * ticks;
      }
      const s = wp.spread * dist * spreadFactor(w.players[owner]) * navSpread(w, owner);
      tx += w.rng.range(-s, s);
      ty += w.rng.range(-s, s);
    }
    w.shells.push({ x: tx, y: ty, damage, splash: wp.splash, type: wp.type, owner, land: w.tick + ticks, target: 0 });
    w.emit({ t: 'shell', from: id, x: sx, y: sy, tx, ty, ticks, heavy: wp.type === 'shell', rocket: wp.type === 'rocket' || wp.type === 'salvo', owner });
    w.emit({ t: 'shot', kind, from: id, x: sx, y: sy, tx, ty, owner, air });
    return;
  }
  w.emit({ t: 'shot', kind, from: id, x: sx, y: sy, tx, ty, owner, air });
  if (e.isUnit) {
    hitUnit(w, e, damage, wp.type, owner);
    if (wp.suppress && e.def.armor === 'infantry' && !inTrench(w, e)) e.suppress = SUPPRESS_TICKS;
  } else {
    w.damageBuilding(e, damage * (e.def.mask ? 1 : DAMAGE_TABLE[wp.type].building), owner);
  }
}

/** Un pilote lance un drone, qui part seul vers la cible. */
function launch(w: World, kind: UnitKind, x: number, y: number, dx: number, dy: number, e: Entity, by: EntityId): void {
  const pilot = w.getUnit(by);
  if (!pilot) return;
  const u = w.spawn(pilot.owner, kind, x + dx * 0.5, y + dy * 0.5);
  u.dx = u.ax = dx;
  u.dy = u.ay = dy;
  u.fiber = pilot.fiber;
  u.orders.push({ k: 'attack', target: e.id });
  w.emit({ t: 'launch', from: by, kind, x, y, owner: pilot.owner });
}

/** Explosion immédiate d'un drone kamikaze. */
export function detonate(w: World, u: Unit, x: number, y: number): void {
  const wp = u.def.weapon!;
  const damage = wp.damage * damageFactor(w.players[u.owner], wp.type);
  w.shells.push({ x, y, damage, splash: wp.splash, type: wp.type, owner: u.owner, land: w.tick, target: 0 });
  u.spent = true;
  u.hp = 0;
}

export function hitUnit(w: World, u: Unit, damage: number, type: DamageType, by: PlayerId): void {
  if (u.hp <= 0) return;
  // De la toile et du bois : tout la perce.
  let d = u.def.mask ? damage : damage * DAMAGE_TABLE[type][u.def.armor] * armorFactor(w.players[u.owner], u.def.armor);
  if (inTrench(w, u)) d *= TRENCH_COVER[type];
  wound(w, u, d, by, false);
}

/** Retire ces points de vie et en tire les conséquences. `quiet` : sans alerte d'attaque. */
export function wound(w: World, u: Unit, d: number, by: PlayerId, quiet: boolean): void {
  u.hp -= d;
  // Un drone kamikaze est fait pour être perdu : ni alerte, ni victoire au compteur.
  if (u.def.flight?.oneWay) return;
  w.players[u.owner].hurt[by] += d;
  if (!quiet) w.noteAttack(u.owner, u.x, u.y, false);
  if (u.hp > 0 || by === u.owner) return;
  if (u.def.mask) burst(w, u, by);
  else w.players[by].stats.kills++;
  if (u.def.trader) plunder(w, u, by);
}

/** Protection active : le blindé visé détruit la roquette ou le missile avant l'impact. */
function intercepted(w: World, s: Shell): boolean {
  if (s.type !== 'missile' && s.type !== 'rocket') return false;
  let by: Unit | null = null;
  w.grid.query(w.units, s.x, s.y, s.splash + 0.8, (u, d2) => {
    if (by || !u.def.aps || u.aps > 0 || u.hp <= 0 || !w.isEnemy(s.owner, u.owner)) return;
    if (Math.sqrt(d2) - u.def.radius <= s.splash) by = u;
  });
  const tank = by as Unit | null;
  if (!tank) return false;
  tank.aps = tank.def.aps!;
  w.emit({ t: 'intercept', by: tank.id, x: s.x, y: s.y });
  return true;
}

export function landShells(w: World): void {
  let kept = 0;
  for (const s of w.shells) {
    if (s.land > w.tick) {
      w.shells[kept++] = s;
      continue;
    }
    if (s.target) {
      const e = w.getEntity(s.target);
      if (e?.isUnit) {
        s.x = e.x;
        s.y = e.y;
        if (e.def.flight) {
          if (e.landed || e.hp <= 0) continue;
          hitUnit(w, e, s.damage, s.type, s.owner);
          w.emit({ t: 'boom', x: s.x, y: s.y, r: s.splash, heavy: false, air: true });
          continue;
        }
      }
    }
    if (intercepted(w, s)) continue;
    w.emit({ t: 'boom', x: s.x, y: s.y, r: s.splash, heavy: s.type === 'shell' || s.type === 'bomb' || s.damage > 200 });
    w.grid.query(w.units, s.x, s.y, s.splash + 0.6, (u, d2) => {
      if (u.def.flight || !(w.isEnemy(s.owner, u.owner) || (s.blind && u.owner === s.owner))) return;
      const d = Math.max(0, Math.sqrt(d2) - u.def.radius);
      if (d > s.splash) return;
      hitUnit(w, u, s.damage * (1 - 0.55 * (d / s.splash)), s.type, s.owner);
    });
    if (s.blind) continue;
    for (const b of w.buildings) {
      if (!w.isEnemy(s.owner, b.owner)) continue;
      const d = distToRect(s.x, s.y, b.tx, b.ty, b.def.w, b.def.h);
      if (d > s.splash * 0.6) continue;
      const mult = b.def.mask ? 1 : b.def.passable ? 0.8 : DAMAGE_TABLE[s.type].building;
      w.damageBuilding(b, s.damage * mult, s.owner);
    }
  }
  w.shells.length = kept;
}

/**
 * Attaque ou approche la cible. Renvoie false si la cible n'est plus valable.
 */
export function engage(w: World, u: Unit, e: Entity, chase: boolean): boolean {
  const wp = u.def.weapon!;
  const d = distToEntity(u, e);
  if (d <= rangeOf(u)) {
    if (d < wp.minRange) return false;
    if (u.hasWp) resetPath(u);
    const tx = e.isUnit ? e.x : e.cx;
    const ty = e.isUnit ? e.y : e.cy;
    const dx = tx - u.x;
    const dy = ty - u.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    u.ax = dx / len;
    u.ay = dy / len;
    // Un char garde sa caisse, seule la tourelle pivote.
    if (!u.def.turret) {
      u.dx = u.ax;
      u.dy = u.ay;
    }
    if (u.setup > 0) {
      u.setup--;
    } else if (u.cooldown <= 0) {
      fire(w, u.owner, u.x, u.y, wp, e, u.kind, u.id);
      u.cooldown = wp.reload;
      if (wp.burst && ++u.shots >= wp.burst.n) {
        u.shots = 0;
        u.cooldown = wp.burst.pause;
      }
    }
    return true;
  }
  if (!chase) return false;
  approach(w, u, e);
  return true;
}

/** Marche vers le bord d'une entité. */
export function approach(w: World, u: Unit, e: Entity): void {
  if (e.isUnit) {
    steer(w, u, e.x, e.y, Math.floor(e.x), Math.floor(e.y), 1, 1);
  } else {
    approachRect(w, u, e.tx, e.ty, e.def.w, e.def.h, e.def.passable);
  }
}

export function approachRect(w: World, u: Unit, tx: number, ty: number, tw: number, th: number, enter = false): void {
  if (enter) {
    steer(w, u, tx + tw / 2, ty + th / 2, tx, ty, tw, th);
    return;
  }
  const m = 0.35;
  const px = Math.min(Math.max(u.x, tx - m), tx + tw + m);
  const py = Math.min(Math.max(u.y, ty - m), ty + th + m);
  steer(w, u, px, py, tx, ty, tw, th);
}

/** Bâtiments armés : casemate, batterie antiaérienne. */
export function updatePillbox(w: World, b: Building): void {
  const wp = b.def.weapon!;
  if (b.cooldown > 0) b.cooldown--;
  let e = b.target ? w.getEntity(b.target) : null;
  const valid =
    e !== null &&
    e.hp > 0 &&
    w.isEnemy(b.owner, e.owner) &&
    canHit(wp, e) &&
    rangeFrom(b.cx, b.cy, e) <= wp.range + 0.5 &&
    canSee(w, b.owner, e);
  if (!valid || (w.tick + b.id) % 20 === 0) {
    if ((w.tick + b.id) % ACQUIRE_PERIOD !== 0 && !valid) {
      b.target = 0;
      return;
    }
    e = findTarget(w, b.owner, b.cx, b.cy, wp, wp.range + 0.5);
    b.target = e ? e.id : 0;
  }
  if (!e) return;
  const tx = e.isUnit ? e.x : e.cx;
  const ty = e.isUnit ? e.y : e.cy;
  const dx = tx - b.cx;
  const dy = ty - b.cy;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  b.ax = dx / len;
  b.ay = dy / len;
  if (b.cooldown <= 0) {
    fire(w, b.owner, b.cx + b.ax * 0.9, b.cy + b.ay * 0.9, wp, e, b.kind, b.id);
    b.cooldown = wp.reload;
  }
}

function rangeFrom(x: number, y: number, e: Entity): number {
  if (!e.isUnit) return distToRect(x, y, e.tx, e.ty, e.def.w, e.def.h);
  const dx = e.x - x;
  const dy = e.y - y;
  return Math.sqrt(dx * dx + dy * dy) - e.def.radius;
}

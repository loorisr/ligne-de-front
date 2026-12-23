import { DAMAGE_TABLE, SUPPRESS_TICKS, TRENCH_COVER, type BuildingKind, type DamageType, type UnitKind, type Weapon } from './data';
import { distToEntity, distToRect, type Building, type Entity, type Unit } from './entities';
import { inTrench, resetPath, steer } from './movement';
import type { PlayerId } from './types';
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
}

export const ACQUIRE_PERIOD = 8;

/** Cette arme peut-elle atteindre cette cible ? Un avion posé se détruit avec son aérodrome. */
export function canHit(wp: Weapon, e: Entity): boolean {
  if (e.isUnit && e.def.flight) return !e.landed && wp.hits !== 'ground';
  return wp.hits !== 'air';
}

/** Plus le score est bas, plus la cible est intéressante. */
function targetScore(wp: Weapon, e: Entity, dist: number): number {
  const armor = e.isUnit ? e.def.armor : 'building';
  const mult = DAMAGE_TABLE[wp.type][armor];
  let score = dist;
  if (mult < 0.2) score += 9;
  else score -= Math.min(mult, 1.6) * 1.5;
  if (e.isUnit) {
    if (e.kind === 'worker') score += 2.5;
    else if (e.def.flight && wp.type === 'auto') score -= 6;
  } else {
    score += e.def.weapon ? 1 : 5;
  }
  return score;
}

export function findTarget(w: World, owner: PlayerId, x: number, y: number, wp: Weapon, range: number): Entity | null {
  let best: Entity | null = null;
  let bestScore = Infinity;
  w.grid.query(w.units, x, y, range + 0.6, (e, d2) => {
    if (e.hp <= 0 || !w.isEnemy(owner, e.owner) || !canHit(wp, e)) return;
    const d = Math.sqrt(d2) - e.def.radius;
    if (d > range || d < wp.minRange) return;
    const s = targetScore(wp, e, d);
    if (s >= bestScore || !canSee(w, owner, e)) return;
    best = e;
    bestScore = s;
  });
  for (const b of w.solid) {
    if (b.hp <= 0 || !w.isEnemy(owner, b.owner)) continue;
    const d = distToRect(x, y, b.tx, b.ty, b.def.w, b.def.h);
    if (d > range || d < wp.minRange) continue;
    const s = targetScore(wp, b, d);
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
  if (wp.type === 'bomb') {
    tx += w.rng.range(-0.35, 0.35);
    ty += w.rng.range(-0.35, 0.35);
    w.shells.push({ x: tx, y: ty, damage: wp.damage, splash: wp.splash, type: 'bomb', owner, land: w.tick + BOMB_TICKS });
    w.emit({ t: 'bomb', x: sx, y: sy, tx, ty, ticks: BOMB_TICKS, owner });
    return;
  }
  const up = e.isUnit && e.def.flight ? 2 : 0;
  const air = up + (kind === 'fighter' ? 1 : 0);
  if (wp.projectileSpeed > 0) {
    const ticks = Math.max(1, Math.round(dist / wp.projectileSpeed));
    if (wp.spread > 0) {
      const s = wp.spread * dist;
      tx += w.rng.range(-s, s);
      ty += w.rng.range(-s, s);
    }
    w.shells.push({ x: tx, y: ty, damage: wp.damage, splash: wp.splash, type: wp.type, owner, land: w.tick + ticks });
    w.emit({ t: 'shell', x: sx, y: sy, tx, ty, ticks, heavy: wp.type === 'shell', rocket: wp.type === 'rocket', owner });
    w.emit({ t: 'shot', kind, from: id, x: sx, y: sy, tx, ty, owner, air });
    return;
  }
  w.emit({ t: 'shot', kind, from: id, x: sx, y: sy, tx, ty, owner, air });
  if (e.isUnit) {
    hitUnit(w, e, wp.damage, wp.type, owner);
    if (wp.suppress && e.def.armor === 'infantry' && !inTrench(w, e)) e.suppress = SUPPRESS_TICKS;
  } else {
    w.damageBuilding(e, wp.damage * DAMAGE_TABLE[wp.type].building, owner);
  }
}

export function hitUnit(w: World, u: Unit, damage: number, type: DamageType, by: PlayerId): void {
  if (u.hp <= 0) return;
  let d = damage * DAMAGE_TABLE[type][u.def.armor];
  if (inTrench(w, u)) d *= TRENCH_COVER[type];
  u.hp -= d;
  w.players[u.owner].hurt[by] += d;
  w.noteAttack(u.owner, u.x, u.y, false);
  if (u.hp <= 0) w.players[by].stats.kills++;
}

export function landShells(w: World): void {
  let kept = 0;
  for (const s of w.shells) {
    if (s.land > w.tick) {
      w.shells[kept++] = s;
      continue;
    }
    w.emit({ t: 'boom', x: s.x, y: s.y, r: s.splash, heavy: s.type === 'shell' || s.type === 'bomb' });
    w.grid.query(w.units, s.x, s.y, s.splash + 0.6, (u, d2) => {
      if (u.def.flight || !w.isEnemy(s.owner, u.owner)) return;
      const d = Math.max(0, Math.sqrt(d2) - u.def.radius);
      if (d > s.splash) return;
      hitUnit(w, u, s.damage * (1 - 0.55 * (d / s.splash)), s.type, s.owner);
    });
    for (const b of w.buildings) {
      if (!w.isEnemy(s.owner, b.owner)) continue;
      const d = distToRect(s.x, s.y, b.tx, b.ty, b.def.w, b.def.h);
      if (d > s.splash * 0.6) continue;
      const mult = b.def.passable ? 0.8 : DAMAGE_TABLE[s.type].building;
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
  if (d <= wp.range) {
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

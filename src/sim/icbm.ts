import {
  ABM_LEAD,
  ABM_MAX,
  ABM_RELOAD,
  BUILDINGS,
  FALLOUT_HURT,
  FALLOUT_TICKS,
  ICBM_BUILDING,
  ICBM_EDGE,
  ICBM_FLIGHT,
  ICBM_GLOW,
  ICBM_TRENCH,
  ICBM_UNIT,
  type BuildingKind,
} from './data';
import { wound } from './combat';
import { distToRect, type Building } from './entities';
import { inTrench } from './movement';
import { running } from './supply';
import type { EntityId, GameConfig, NoticeCode, PlayerId } from './types';
import type { World } from './world';

/**
 * Missile intercontinental, si la partie l'autorise. Rien n'y est secret : tout
 * le monde sait qui a un silo, où il est et s'il est armé, puis où le missile va
 * tomber et dans combien de temps.
 */

/** Missile en vol. */
export interface Strike {
  id: EntityId;
  owner: PlayerId;
  from: EntityId;
  /** Départ, puis point visé. */
  sx: number;
  sy: number;
  x: number;
  y: number;
  start: number;
  land: number;
  /** Batterie antimissile qui va l'arrêter, 0 sinon. */
  by: EntityId;
  /** Tir sans avoir été visé d'abord. */
  first: boolean;
}

/** Retombées : la zone reste dangereuse pour les hommes jusqu'à `until`. */
export interface Fallout {
  owner: PlayerId;
  x: number;
  y: number;
  r: number;
  since: number;
  until: number;
}

export const ICBM_RADIUS = BUILDINGS.icbm.power!.radius;

/** Ce bâtiment existe-t-il dans cette partie ? */
export const allowed = (c: GameConfig, kind: BuildingKind): boolean => !BUILDINGS[kind].doom || c.icbm === true;

/** Refus d'un chantier de plus, ou null. */
export function doomLimit(w: World, player: PlayerId, kind: BuildingKind): NoticeCode | null {
  const n = w.solid.filter((b) => b.owner === player && b.kind === kind).length;
  return kind === 'icbm' && n >= 1 ? 'siloLimit' : kind === 'abm' && n >= ABM_MAX ? 'abmLimit' : null;
}

/** Camps dont quelque chose se trouve dans la zone : leurs bâtiments, sinon leurs troupes. */
export function victims(w: World, by: PlayerId, x: number, y: number): PlayerId[] {
  const hit = new Set<PlayerId>();
  for (const b of w.solid) if (b.owner !== by && b.hp > 0 && distToRect(x, y, b.tx, b.ty, b.def.w, b.def.h) <= ICBM_RADIUS) hit.add(b.owner);
  if (hit.size === 0) {
    for (const u of w.units) if (u.owner !== by && u.hp > 0 && !u.def.flight && !u.def.spy && (u.x - x) ** 2 + (u.y - y) ** 2 <= ICBM_RADIUS ** 2) hit.add(u.owner);
  }
  return [...hit].sort((a, b) => a - b);
}

export function launch(w: World, b: Building, x: number, y: number): void {
  const first = w.diplomacy.fired(b.owner, victims(w, b.owner, x, y));
  w.strikes.push({ id: w.nextId++, owner: b.owner, from: b.id, sx: b.cx, sy: b.cy, x, y, start: w.tick, land: w.tick + ICBM_FLIGHT, by: 0, first });
  w.emit({ t: 'icbm', stage: 'launch', owner: b.owner, x, y, sx: b.cx, sy: b.cy, first });
}

/** Batterie prête à arrêter ce missile : la plus proche du point visé. */
function shield(w: World, s: Strike): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of w.solid) {
    const r = b.def.shield;
    if (!r || !b.done || b.hp <= 0 || b.charge > 0 || !running(b) || w.isAlly(b.owner, s.owner)) continue;
    const d = (b.cx - s.x) ** 2 + (b.cy - s.y) ** 2;
    if (d <= r * r && d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function updateStrikes(w: World): void {
  if (w.strikes.length > 0) {
    // Sur une copie : une explosion peut finir la partie, pas la liste en cours de lecture.
    for (const s of [...w.strikes]) {
      if (s.land - ABM_LEAD === w.tick) {
        const b = shield(w, s);
        if (!b) continue;
        s.by = b.id;
        b.charge = w.players[b.owner].free ? 20 : ABM_RELOAD;
        w.emit({ t: 'abm', owner: b.owner, x: b.cx, y: b.cy, tx: s.x, ty: s.y, ticks: ABM_LEAD });
      } else if (s.land <= w.tick) {
        if (s.by) w.emit({ t: 'icbm', stage: 'stopped', owner: s.owner, x: s.x, y: s.y, sx: s.sx, sy: s.sy, first: s.first });
        else explode(w, s);
      }
    }
    w.strikes = w.strikes.filter((s) => s.land > w.tick);
  }
  if (w.fallout.length === 0) return;
  w.fallout = w.fallout.filter((f) => f.until > w.tick);
  if (w.tick % 20 !== 0) return;
  for (const f of w.fallout) {
    w.grid.query(w.units, f.x, f.y, f.r, (u) => {
      const d = FALLOUT_HURT[u.def.armor];
      // Un robot ne craint rien, un avion passe au-dessus.
      if (!d || u.hp <= 0 || u.def.flight || u.def.radio || u.inside) return;
      wound(w, u, d, f.owner, true);
      const p = w.players[u.owner];
      if (w.tick - (p.lastNotice.fallout ?? -9999) < 300) return;
      p.lastNotice.fallout = w.tick;
      w.notice(u.owner, 'fallout', u.x, u.y);
    });
  }
}

/** Part des dégâts à cette distance du centre. */
const share = (d: number): number => 1 - (1 - ICBM_EDGE) * Math.min(1, d / ICBM_RADIUS);

/**
 * Point où se réfugier hors d'une zone, tout droit si possible, sinon de plus en
 * plus de côté. `hot` dit si un point est lui aussi dangereux.
 */
export function wayOut(map: World['map'], zone: { x: number; y: number }, x: number, y: number, r: number, hot: (x: number, y: number) => boolean): { x: number; y: number } | null {
  const d = Math.sqrt((x - zone.x) ** 2 + (y - zone.y) ** 2);
  const dx = d > 0.1 ? (x - zone.x) / d : 1;
  const dy = d > 0.1 ? (y - zone.y) / d : 0;
  for (const k of [0, 0.6, -0.6, 1.4, -1.4, 4, -4]) {
    let vx = dx - dy * k;
    let vy = dy + dx * k;
    const v = Math.sqrt(vx * vx + vy * vy);
    vx /= v;
    vy /= v;
    const ex = zone.x + vx * r;
    const ey = zone.y + vy * r;
    if (ex < 1 || ey < 1 || ex > map.size - 1 || ey > map.size - 1) continue;
    const spot = map.nearestFree(ex, ey, 4);
    if (spot && !hot(spot[0] + 0.5, spot[1] + 0.5)) return { x: spot[0] + 0.5, y: spot[1] + 0.5 };
  }
  return null;
}

/** Tout est touché, quel que soit le camp. Les hommes enterrés s'en tirent mieux. */
function explode(w: World, s: Strike): void {
  w.emit({ t: 'icbm', stage: 'hit', owner: s.owner, x: s.x, y: s.y, sx: s.sx, sy: s.sy, first: s.first });
  for (const u of w.units) {
    if (u.hp <= 0 || u.inside || u.landed) continue;
    const d = Math.sqrt((u.x - s.x) ** 2 + (u.y - s.y) ** 2);
    if (d <= ICBM_RADIUS) wound(w, u, ICBM_UNIT * share(d) * (inTrench(w, u) ? ICBM_TRENCH : 1), s.owner, false);
  }
  for (const b of [...w.buildings]) {
    const d = distToRect(s.x, s.y, b.tx, b.ty, b.def.w, b.def.h);
    // Une tranchée est un trou : elle résiste mieux que ce qui dépasse.
    if (d <= ICBM_RADIUS) w.damageBuilding(b, ICBM_BUILDING * share(d) * (b.kind === 'trench' ? ICBM_TRENCH : 1), s.owner);
  }
  w.fallout.push({ owner: s.owner, x: s.x, y: s.y, r: ICBM_RADIUS, since: w.tick, until: w.tick + FALLOUT_TICKS });
}

/** L'explosion se voit de partout pendant quelques secondes. */
export const glowing = (w: World, f: Fallout): boolean => w.tick - f.since < ICBM_GLOW;

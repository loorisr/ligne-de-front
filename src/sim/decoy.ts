import { DECOY_HUNTERS, DECOY_MAX, DECOY_SPOT, DECOY_SPOT_GAIN, MASKS, type BuildingKind, type UnitKind } from './data';
import { distToRect, type Building, type Entity, type Unit } from './entities';
import { filming } from './orbit';
import { levelOf } from './tech';
import type { NoticeCode, PlayerId } from './types';
import type { World } from './world';

/**
 * Leurres. L'ennemi les voit comme de vrais engins : armes, drones, missiles et
 * ordinateur s'y trompent, tant qu'aucune de ses troupes au sol ne s'est approchée.
 * Chaque camp retient dans `spotted` les leurres qu'il a reconnus.
 */

const isDecoy = (e: Entity): boolean => e.def.mask !== undefined;

/** Ce camp a-t-il reconnu ce leurre ? */
export const exposed = (viewer: PlayerId, e: Entity): boolean => isDecoy(e) && ((e.spotted >> viewer) & 1) !== 0;

/** Ce camp prend-il ce leurre pour un vrai ? */
export const fooled = (w: World, viewer: PlayerId, e: Entity): boolean => isDecoy(e) && viewer !== e.owner && !exposed(viewer, e) && !w.isAlly(viewer, e.owner);

/** Ce que ce camp croit voir. */
export function guiseOf(w: World, viewer: PlayerId, u: Unit): UnitKind {
  return fooled(w, viewer, u) ? MASKS[w.players[u.owner].age] : u.kind;
}

export function facadeOf(w: World, viewer: PlayerId, b: Building): BuildingKind {
  return b.def.mask && fooled(w, viewer, b) ? b.def.mask : b.kind;
}

/** Leurres de cette sorte en jeu, en chantier ou en file. */
export function decoysOf(w: World, player: PlayerId, kind: UnitKind | BuildingKind): number {
  const units = w.units.reduce((n, u) => n + (u.owner === player && u.kind === kind ? 1 : 0), 0);
  return w.solid.reduce((n, b) => n + (b.owner !== player ? 0 : (b.kind === kind ? 1 : 0) + b.queue.filter((q) => q.kind === kind).length), units);
}

export const decoyCap = (kind: UnitKind | BuildingKind): number => DECOY_MAX[kind] ?? Infinity;

/** Qui a vu les leurres d'assez près ? `share` : pour chaque camp, les bits de ceux qui profitent de ce qu'il voit. */
export function expose(w: World, share: number[]): void {
  const reach = w.players.map((p) => levelOf(p, 'optics') * DECOY_SPOT_GAIN);
  const widest = Math.max(...Object.values(DECOY_HUNTERS)) + Math.max(...reach);
  const look = (e: Entity, x: number, y: number, size: number, distance: (u: Unit) => number): void => {
    let bits = share[e.owner];
    // D'en haut, seul un datacenter sait distinguer la toile de l'acier.
    for (const s of w.scans) if (w.assets[s.owner].data && filming(w, s) && (s.x - x) ** 2 + (s.y - y) ** 2 < s.r * s.r) bits |= share[s.owner];
    w.grid.query(w.units, x, y, widest + size, (u) => {
      if (u.owner === e.owner || u.hp <= 0 || u.def.flight || u.inside) return;
      if (distance(u) < (DECOY_HUNTERS[u.kind] ?? DECOY_SPOT) + reach[u.owner]) bits |= share[u.owner];
    });
    const fresh = bits & ~e.spotted;
    if (fresh === 0) return;
    e.spotted |= fresh;
    for (const p of w.players) {
      if (!((fresh >> p.id) & 1) || !w.isEnemy(p.id, e.owner)) continue;
      say(w, p.id, 'decoyFound', x, y);
      say(w, e.owner, 'decoySeen', x, y);
    }
  };
  for (const u of w.units) if (u.def.mask && u.hp > 0) look(u, u.x, u.y, 0, (e) => Math.sqrt((e.x - u.x) ** 2 + (e.y - u.y) ** 2));
  for (const b of w.solid) if (b.def.mask && b.hp > 0) look(b, b.cx, b.cy, 2, (e) => distToRect(e.x, e.y, b.tx, b.ty, b.def.w, b.def.h));
}

/** Un leurre vient d'être détruit : son propriétaire se réjouit, le tireur apprend son erreur. */
export function burst(w: World, e: Entity, by: PlayerId): void {
  if (!fooled(w, by, e)) return;
  const [x, y] = e.isUnit ? [e.x, e.y] : [e.cx, e.cy];
  say(w, by, 'decoyFooled', x, y);
  say(w, e.owner, 'decoyLost', x, y);
}

function say(w: World, id: PlayerId, code: NoticeCode, x: number, y: number): void {
  const p = w.players[id];
  if (w.tick - (p.lastNotice[code] ?? -9999) < 160) return;
  p.lastNotice[code] = w.tick;
  w.notice(id, code, x, y);
}

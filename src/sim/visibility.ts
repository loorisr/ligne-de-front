import { DARK_SIGHT, MINE_SPOT, STEALTH_RADAR, STEALTH_SPOT } from './data';
import { distToRect, type Entity } from './entities';
import { running } from './supply';
import type { PlayerId } from './types';
import type { World } from './world';

export const UNEXPLORED = 0;
export const EXPLORED = 1;
export const VISIBLE = 2;

/** Demi-largeurs de disque, précalculées par rayon. */
const DISKS: number[][] = [];
function disk(r: number): number[] {
  if (!DISKS[r]) {
    const half: number[] = [];
    for (let dy = -r; dy <= r; dy++) half.push(Math.floor(Math.sqrt((r + 0.4) * (r + 0.4) - dy * dy)));
    DISKS[r] = half;
  }
  return DISKS[r];
}

export function updateVisibility(w: World): void {
  const S = w.map.size;
  for (const p of w.players) {
    const vis = p.vis;
    for (let i = 0; i < vis.length; i++) if (vis[i] === VISIBLE) vis[i] = EXPLORED;
  }
  const mark = (owner: PlayerId, x: number, y: number, r: number): void => {
    if (r <= 0) return;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const half = disk(r);
    for (const p of w.players) {
      if (p.id !== owner && w.relation(owner, p.id) !== 'ally') continue;
      const vis = p.vis;
      for (let dy = -r; dy <= r; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= S) continue;
        const hw = half[dy + r];
        const x0 = Math.max(0, cx - hw);
        const x1 = Math.min(S - 1, cx + hw);
        vis.fill(VISIBLE, yy * S + x0, yy * S + x1 + 1);
      }
    }
  };
  for (const u of w.units) if (!u.landed) mark(u.owner, u.x, u.y, u.def.sight);
  for (const b of w.buildings) mark(b.owner, b.cx, b.cy, b.done ? (running(b) ? b.def.sight : Math.min(DARK_SIGHT, b.def.sight)) : Math.min(3, b.def.sight));
  for (const s of w.scans) mark(s.owner, s.x, s.y, s.r);
  if (w.maxAge > 2) spot(w);
}

/** Bits des camps qui profitent de ce que voit ce joueur : lui et ses alliés. */
function sharers(w: World, player: PlayerId): number {
  let bits = 0;
  for (const p of w.players) if (p.id === player || w.isAlly(player, p.id)) bits |= 1 << p.id;
  return bits;
}

/** Qui a repéré les avions furtifs et les mines ? */
function spot(w: World): void {
  const share = w.players.map((p) => sharers(w, p.id));
  const scanned = (x: number, y: number): number => {
    let bits = 0;
    for (const s of w.scans) if ((s.x - x) ** 2 + (s.y - y) ** 2 < s.r * s.r) bits |= share[s.owner];
    return bits;
  };
  for (const u of w.units) {
    if (!u.def.stealth) continue;
    let bits = scanned(u.x, u.y);
    w.grid.query(w.units, u.x, u.y, STEALTH_SPOT, (e) => {
      if (e.owner !== u.owner && e.hp > 0) bits |= share[e.owner];
    });
    for (const b of w.solid) {
      if (b.owner === u.owner || !b.done) continue;
      const reach = b.kind === 'radar' && b.powered ? STEALTH_RADAR : STEALTH_SPOT;
      if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < reach) bits |= share[b.owner];
    }
    u.spotted = bits;
  }
  for (const b of w.buildings) {
    if (!b.def.hidden) continue;
    // Une mine repérée le reste.
    let bits = b.spotted | share[b.owner] | scanned(b.cx, b.cy);
    w.grid.query(w.units, b.cx, b.cy, MINE_SPOT, (e) => {
      if (e.kind === 'worker' && e.owner !== b.owner) bits |= share[e.owner];
    });
    b.spotted = bits;
  }
}

export function canSee(w: World, player: PlayerId, e: Entity): boolean {
  if (e.owner === player) return true;
  const vis = w.players[player].vis;
  const S = w.map.size;
  if (e.isUnit ? e.def.stealth && !e.landed : e.def.hidden) {
    if (((e.spotted >> player) & 1) === 0) return false;
  }
  if (e.isUnit) return vis[Math.floor(e.y) * S + Math.floor(e.x)] === VISIBLE;
  for (let y = e.ty; y < e.ty + e.def.h; y++) {
    for (let x = e.tx; x < e.tx + e.def.w; x++) if (vis[y * S + x] === VISIBLE) return true;
  }
  return false;
}

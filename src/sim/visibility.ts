import { expose } from './decoy';
import { DARK_SIGHT, MINE_SPOT, SPY_EYES, SPY_HUNTERS, SPY_SPOT, SPY_SPOT_GAIN, STEALTH_RADAR, STEALTH_SPOT, TECH_GAIN } from './data';
import { distToRect, type Entity } from './entities';
import { commsSight, filming } from './orbit';
import { glowing } from './icbm';
import { running } from './supply';
import { extraSight, levelOf } from './tech';
import { riding } from './transport';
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
  const extra = w.players.map((p) => extraSight(p) + commsSight(w, p.id));
  let spies = false;
  let decoys = false;
  for (const u of w.units) {
    if (u.def.spy) spies = true;
    if (u.def.mask) decoys = true;
    if (!u.landed && !riding(u)) mark(u.owner, u.x, u.y, u.inside ? SPY_EYES : u.def.sight + extra[u.owner]);
  }
  for (const b of w.buildings) {
    const { sight } = b.def;
    if (b.def.mask) decoys = true;
    if (sight > 0) mark(b.owner, b.cx, b.cy, !b.done ? Math.min(3, sight) : running(b) ? sight + extra[b.owner] : Math.min(DARK_SIGHT, sight));
  }
  for (const s of w.scans) if (filming(w, s)) mark(s.owner, s.x, s.y, s.r);
  for (const f of w.fallout) if (glowing(w, f)) for (const p of w.players) mark(p.id, f.x, f.y, f.r);
  if (w.maxAge > 2) spot(w);
  if (spies) unmask(w);
  if (decoys) expose(w, w.players.map((p) => sharers(w, p.id)));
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
    for (const s of w.scans) if (filming(w, s) && (s.x - x) ** 2 + (s.y - y) ** 2 < s.r * s.r) bits |= share[s.owner];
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
      const reach = b.kind === 'radar' && running(b) ? STEALTH_RADAR : STEALTH_SPOT;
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

/** Qui a démasqué les espions ? Sapeurs, tireurs d'élite et autres espions ont l'œil, le quartier général aussi. */
function unmask(w: World): void {
  const share = w.players.map((p) => sharers(w, p.id));
  const reach = w.players.map((p) => levelOf(p, 'optics') * SPY_SPOT_GAIN);
  const widest = 6 + TECH_GAIN.optics * 3 * SPY_SPOT_GAIN;
  for (const u of w.units) {
    if (!u.def.spy) continue;
    // Ses alliés le connaissent.
    let bits = share[u.owner];
    if (u.cover > 0) bits = (1 << w.players.length) - 1;
    else if (!u.inside) {
      w.grid.query(w.units, u.x, u.y, widest, (e, d2) => {
        if (e.owner === u.owner || e.hp <= 0 || e.landed || e.inside) return;
        const r = e.kind in SPY_HUNTERS ? SPY_HUNTERS[e.kind]! + reach[e.owner] : SPY_SPOT;
        if (d2 < r * r) bits |= share[e.owner];
      });
      for (const b of w.solid) {
        const r = SPY_HUNTERS[b.kind];
        if (!r || b.owner === u.owner || !b.done || b.sabotage > 0) continue;
        if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < r + reach[b.owner]) bits |= share[b.owner];
      }
    }
    if (bits !== u.spotted) w.noteSpy(u, bits & ~u.spotted);
    u.spotted = bits;
  }
}

export function canSee(w: World, player: PlayerId, e: Entity): boolean {
  if (e.owner === player) return true;
  const vis = w.players[player].vis;
  const S = w.map.size;
  if (e.isUnit && e.inside) return false;
  if (e.isUnit ? (e.def.stealth && !e.landed) || e.def.spy : e.def.hidden) {
    if (((e.spotted >> player) & 1) === 0) return false;
  }
  if (e.isUnit) return vis[Math.floor(e.y) * S + Math.floor(e.x)] === VISIBLE;
  for (let y = e.ty; y < e.ty + e.def.h; y++) {
    for (let x = e.tx; x < e.tx + e.def.w; x++) if (vis[y * S + x] === VISIBLE) return true;
  }
  return false;
}

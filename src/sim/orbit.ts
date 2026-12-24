import {
  ASAT_COST,
  BUILDINGS,
  COMMS_JAM,
  COMMS_SIGHT,
  DATA_YIELD,
  HACK_SHIELD,
  HACK_TICKS,
  NAV_DRIFT,
  NAV_SPEED,
  NAV_SPREAD,
  PASS_SPEED,
  PASS_WARN,
  PASS_WIDE,
  SAT_LAUNCH,
  SAT_LOST,
  sec,
  type SatKind,
} from './data';
import { distToRect, type Building } from './entities';
import { running, updatePower } from './supply';
import type { PlayerId } from './types';
import type { Player, Scan, World } from './world';

/**
 * Satellites et datacenter. Le ciel est public : tout le monde sait qui a quoi
 * en orbite, et voit d'avance la bande qu'un satellite va photographier.
 */

/** Ce que l'espace et l'informatique apportent à un camp en ce moment. */
export interface Assets {
  nav: boolean;
  comms: boolean;
  data: boolean;
}

export const noAssets = (): Assets => ({ nav: false, comms: false, data: false });

/** Ce satellite est-il en service ? La station doit aussi avoir du courant. */
export const inOrbit = (b: Building): boolean => b.kind === 'satellite' && b.done && b.hp > 0 && b.down === 0 && running(b);

/** Refait le compte à chaque tic. Un effet ne compte qu'une fois, même avec deux bâtiments. */
export function updateAssets(w: World): void {
  for (const a of w.assets) a.nav = a.comms = a.data = false;
  for (const b of w.solid) {
    if (b.kind === 'satellite') {
      if (b.sat !== 'watch' && inOrbit(b)) w.assets[b.owner][b.sat] = true;
    } else if (b.kind === 'datacenter' && b.done && b.hp > 0 && running(b)) w.assets[b.owner].data = true;
  }
}

/** Dispersion des obus, écart d'un engin brouillé, résistance au brouillage, vue. */
export const navSpread = (w: World, p: PlayerId): number => (w.assets[p].nav ? NAV_SPREAD : 1);
export const navDrift = (w: World, p: PlayerId): number => (w.assets[p].nav ? NAV_DRIFT : 1);
export const navSpeed = (w: World, p: PlayerId): number => (w.assets[p].nav ? NAV_SPEED : 1);
export const jamPatience = (w: World, p: PlayerId): number => (w.assets[p].comms ? COMMS_JAM : 1);
export const commsSight = (w: World, p: PlayerId): number => (w.assets[p].comms ? COMMS_SIGHT : 0);

/** Acier et pétrole en plus grâce au datacenter. */
export const dataYield = (w: World, p: PlayerId): number => (w.assets[p].data ? DATA_YIELD : 1);

// ------------------------------------------------------------------ passages

/** Demi-largeur de la bande photographiée. */
export const passWidth = (data: boolean): number => Math.round(BUILDINGS.satellite.power!.radius * (data ? PASS_WIDE : 1));

/**
 * Trajectoire d'un bord à l'autre de la carte : elle passe au-dessus de la
 * station, puis du point visé.
 */
export function passPath(size: number, sx: number, sy: number, x: number, y: number): { x: number; y: number; dx: number; dy: number; length: number } {
  let dx = x - sx;
  let dy = y - sy;
  let d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.5) {
    // Station visée elle-même : passer par le centre de la carte.
    dx = size / 2 - sx || 1;
    dy = size / 2 - sy;
    d = Math.sqrt(dx * dx + dy * dy);
  }
  dx /= d;
  dy /= d;
  let from = -Infinity;
  let to = Infinity;
  for (const [p, v] of [
    [sx, dx],
    [sy, dy],
  ]) {
    if (Math.abs(v) < 1e-9) continue;
    const a = -p / v;
    const b = (size - p) / v;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return { x: sx + dx * from, y: sy + dy * from, dx, dy, length: to - from };
}

export function startPass(w: World, b: Building, x: number, y: number): void {
  const p = passPath(w.map.size, b.cx, b.cy, x, y);
  const from = w.tick + PASS_WARN;
  const until = from + Math.ceil(p.length / PASS_SPEED);
  const r = passWidth(w.assets[b.owner].data);
  w.scans.push({ owner: b.owner, x: p.x, y: p.y, r, until, from, by: b.id, vx: p.dx * PASS_SPEED, vy: p.dy * PASS_SPEED });
  w.emit({ t: 'pass', owner: b.owner, x: p.x, y: p.y, tx: p.x + p.dx * p.length, ty: p.y + p.dy * p.length, r });
}

/** La zone est-elle photographiée en ce moment ? Un passage est annoncé avant de commencer. */
export const filming = (w: World, s: Scan): boolean => s.from === undefined || w.tick >= s.from;

/** Fait avancer les satellites. Une station éteinte, détruite ou sans satellite perd le passage en cours. */
export function updateOrbit(w: World): void {
  for (const b of w.solid) if (b.kind === 'satellite' && b.down > 0 && running(b)) b.down--;
  if (w.scans.length === 0) return;
  w.scans = w.scans.filter((s) => {
    if (s.until <= w.tick) return false;
    if (!s.by) return true;
    const b = w.getBuilding(s.by);
    return b !== null && inOrbit(b) && b.sat === 'watch';
  });
  for (const s of w.scans) {
    if (s.vx === undefined || s.vy === undefined || !filming(w, s)) continue;
    s.x += s.vx;
    s.y += s.vy;
  }
}

/** Met un autre satellite en orbite à la place de l'actuel. */
export function cmdOrbit(w: World, p: Player, b: Building | null, sat: SatKind): void {
  if (!b || b.owner !== p.id || b.kind !== 'satellite' || !b.done || b.sat === sat) return;
  if (!running(b)) return w.notice(p.id, 'noPower', b.cx, b.cy, b.kind);
  // Abattu, il faut d'abord attendre le remplaçant : changer d'avis ne fait rien gagner.
  b.down = p.free ? sec(1) : Math.max(b.down, SAT_LAUNCH);
  b.sat = sat;
}

/** Satellite ennemi à abattre : celui qui nous photographie, sinon le plus utile à son camp. */
export function asatTarget(w: World, to: PlayerId): Building | null {
  let best: Building | null = null;
  let bestS = -1;
  for (const b of w.solid) {
    if (b.owner !== to || b.kind !== 'satellite' || !b.done || b.hp <= 0 || b.down > 0) continue;
    const s = w.scans.some((x) => x.by === b.id) ? 2 : b.sat === 'watch' ? 0 : 1;
    if (s > bestS) {
      bestS = s;
      best = b;
    }
  }
  return best;
}

/** La rampe tire vers le ciel au lieu de tirer un missile de croisière. */
export function cmdAsat(w: World, p: Player, b: Building | null, to: PlayerId): void {
  if (!b || b.owner !== p.id || b.kind !== 'silo' || !b.done || !w.players[to] || !w.isEnemy(p.id, to)) return;
  if (!running(b)) return w.notice(p.id, 'noPower', b.cx, b.cy, b.kind);
  if (b.charge > 0) return w.notice(p.id, 'notReady');
  const target = asatTarget(w, to);
  if (!target) return w.notice(p.id, 'noSat');
  const lack = w.canAfford(p, ASAT_COST);
  if (lack) return w.notice(p.id, lack);
  w.pay(p, ASAT_COST, 1);
  b.charge = p.free ? sec(1) : b.def.power!.cooldown;
  target.down = SAT_LOST;
  w.scans = w.scans.filter((s) => s.by !== target.id);
  w.emit({ t: 'asat', owner: p.id, to, x: b.cx, y: b.cy, sat: target.sat });
}

// ------------------------------------------------------------------ cyberattaque

/** Coupe le courant des bâtiments ennemis de la zone. Un datacenter en service raccourcit la panne. */
export function hack(w: World, by: PlayerId, x: number, y: number, r: number): void {
  const hit = new Map<PlayerId, { n: number; ticks: number }>();
  for (const b of w.solid) {
    if (!b.done || b.hp <= 0 || !w.isEnemy(by, b.owner) || (b.def.draw === undefined && b.def.supply === undefined && b.kind !== 'hq')) continue;
    if (distToRect(x, y, b.tx, b.ty, b.def.w, b.def.h) > r) continue;
    const ticks = Math.round(HACK_TICKS * (w.assets[b.owner].data ? HACK_SHIELD : 1));
    b.hack = Math.max(b.hack, ticks);
    hit.set(b.owner, { n: (hit.get(b.owner)?.n ?? 0) + 1, ticks });
  }
  let n = 0;
  for (const [to, h] of hit) {
    n += h.n;
    w.notice(to, 'hacked', x, y);
  }
  w.emit({ t: 'hack', owner: by, x, y, r, n });
  if (n > 0) updatePower(w);
}

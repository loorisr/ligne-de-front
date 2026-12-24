import { DRY_SPEED, JAM_SPEED, MINE_DAMAGE, MINE_SPLASH, SUPPRESS_SPEED } from './data';
import type { Unit } from './entities';
import { DIR_X, DIR_Y } from './flowfield';
import { OVERLAY_MINE, OVERLAY_TRENCH, OVERLAY_WIRE } from './map';
import { burn } from './supply';
import { navSpeed } from './orbit';
import { motorized, speedFactor } from './tech';
import type { World } from './world';

const WP_PERIOD = 10;
const LOOKAHEAD = 9;

/**
 * Dirige l'unité vers un point. (fx, fy, fw, fh) est le rectangle servant de
 * clé au champ de déplacement, partagé par tout le groupe.
 */
export function steer(
  w: World,
  u: Unit,
  gx: number,
  gy: number,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
): void {
  const { map } = w;
  const cls = u.def.move;
  const wdx = u.wx - u.x;
  const wdy = u.wy - u.y;
  const reached = u.hasWp && wdx * wdx + wdy * wdy < 0.2;
  if (!u.hasWp || reached || w.tick - u.wpTick >= WP_PERIOD) {
    const ddx = gx - u.x;
    const ddy = gy - u.y;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 < 18 * 18 && map.clearLine(u.x, u.y, gx, gy, cls)) {
      u.wx = gx;
      u.wy = gy;
      u.hasWp = true;
      u.wpTick = w.tick;
      u.unreachable = false;
    } else {
      const f = w.fields.get(cls, fx, fy, fw, fh);
      if (f) {
        const S = map.size;
        let cx = Math.floor(u.x);
        let cy = Math.floor(u.y);
        u.wpTick = w.tick;
        const start = f.dir[cy * S + cx];
        if (start < 0) {
          u.unreachable = f.dist[cy * S + cx] < 0;
          // Déjà sur la case d'arrivée du champ : finir en ligne droite.
          u.wx = gx;
          u.wy = gy;
          u.hasWp = !u.unreachable;
        } else {
          u.unreachable = false;
          for (let k = 0; k < LOOKAHEAD; k++) {
            const a = f.dir[cy * S + cx];
            if (a < 0) break;
            const nx = cx + DIR_X[a];
            const ny = cy + DIR_Y[a];
            if (k > 0 && !map.clearLine(u.x, u.y, nx + 0.5, ny + 0.5, cls)) break;
            cx = nx;
            cy = ny;
          }
          u.wx = cx + 0.5;
          u.wy = cy + 0.5;
          u.hasWp = true;
        }
      } else if (!u.hasWp) {
        return;
      }
    }
  }
  if (!u.hasWp) return;
  const dx = u.wx - u.x;
  const dy = u.wy - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-6) return;
  let speed = u.def.speed * map.speedAt(Math.floor(u.y) * map.size + Math.floor(u.x), cls);
  if (u.suppress > 0) speed *= SUPPRESS_SPEED;
  if (u.jam > 0) speed *= JAM_SPEED;
  if (u.def.engine && u.fuel <= 0) speed *= DRY_SPEED;
  if (motorized(u.def.armor)) speed *= speedFactor(w.players[u.owner]) * navSpeed(w, u.owner);
  const step = Math.min(speed, d);
  u.vx = (dx / d) * step;
  u.vy = (dy / d) * step;
  u.dx = dx / d;
  u.dy = dy / d;
  u.moving = true;
}

export function resetPath(u: Unit): void {
  u.hasWp = false;
  u.stuck = 0;
  u.unreachable = false;
  u.sx = u.x;
  u.sy = u.y;
}

/** Applique un déplacement en glissant le long des obstacles. */
function displace(w: World, u: Unit, dx: number, dy: number): void {
  const { map } = w;
  const nx = u.x + dx;
  const ny = u.y + dy;
  if (map.free(Math.floor(nx), Math.floor(ny))) {
    u.x = nx;
    u.y = ny;
  } else if (map.free(Math.floor(nx), Math.floor(u.y))) {
    u.x = nx;
  } else if (map.free(Math.floor(u.x), Math.floor(ny))) {
    u.y = ny;
  }
}

export function moveUnits(w: World): void {
  const { map } = w;
  for (const u of w.units) {
    if (u.inside) continue;
    if (u.def.flight) {
      if (!u.moving) continue;
      u.x = Math.min(map.size - 0.6, Math.max(0.6, u.x + u.vx));
      u.y = Math.min(map.size - 0.6, Math.max(0.6, u.y + u.vy));
      continue;
    }
    const cx = Math.floor(u.x);
    const cy = Math.floor(u.y);
    if (!map.free(cx, cy)) {
      // Un bâtiment vient d'être posé sur l'unité : elle en sort.
      const out = map.nearestFree(u.x, u.y);
      if (out) {
        const dx = out[0] + 0.5 - u.x;
        const dy = out[1] + 0.5 - u.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const step = Math.min(d, u.def.speed * 1.5);
        if (d > 0) {
          u.x += (dx / d) * step;
          u.y += (dy / d) * step;
        }
        u.hasWp = false;
      }
      continue;
    }
    if (!u.moving) continue;
    displace(w, u, u.vx, u.vy);
    if (u.def.engine) burn(w, u);
    if (u.def.weapon) u.setup = u.def.weapon.setup;
    const i = Math.floor(u.y) * map.size + Math.floor(u.x);
    if (map.overlay[i] === OVERLAY_MINE) {
      const mine = w.getBuilding(map.overlayId[i]);
      if (mine && mine.hp > 0 && !u.def.spy && w.isEnemy(mine.owner, u.owner)) {
        mine.hp = 0;
        // Un sapeur la désamorce au passage.
        if (u.kind !== 'worker') w.shells.push({ x: mine.cx, y: mine.cy, damage: MINE_DAMAGE, splash: MINE_SPLASH, type: 'bomb', owner: mine.owner, land: w.tick, target: 0 });
      }
    }
    if (u.def.move === 'track') {
      if (map.overlay[i] === OVERLAY_WIRE) {
        const wire = w.getBuilding(map.overlayId[i]);
        if (wire) w.damageBuilding(wire, 12, u.owner);
      }
    }
  }
  separate(w);
  if (w.tick % 20 === 0) {
    for (const u of w.units) {
      if (!u.moving) {
        u.stuck = 0;
      } else {
        const dx = u.x - u.sx;
        const dy = u.y - u.sy;
        const expected = u.def.speed * 20 * 0.12 * (u.def.engine && u.fuel <= 0 ? DRY_SPEED : 1);
        if (dx * dx + dy * dy < expected * expected && u.suppress === 0 && u.jam === 0) u.stuck++;
        else u.stuck = 0;
      }
      u.sx = u.x;
      u.sy = u.y;
    }
  }
}

/** Une unité ancrée ne se laisse pas pousser. */
function anchored(w: World, u: Unit): boolean {
  if (u.moving) return false;
  if (u.hold) return true;
  if (u.def.weapon && u.def.weapon.setup > 0 && u.setup === 0) return true;
  return inTrench(w, u);
}

export function inTrench(w: World, u: Unit): boolean {
  return (
    u.def.armor === 'infantry' &&
    w.map.overlay[Math.floor(u.y) * w.map.size + Math.floor(u.x)] === OVERLAY_TRENCH
  );
}

/** Les sapeurs qui récoltent se croisent sans se gêner, les avions survolent tout. */
function ghost(u: Unit): boolean {
  return u.def.flight !== undefined || (u.kind === 'worker' && u.orders.length > 0 && u.orders[0].k === 'harvest');
}

function separate(w: World): void {
  const g = w.grid;
  g.rebuild(w.units);
  const units = w.units;
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    if (ghost(a) || a.inside) continue;
    const gx = g.cell(a.x);
    const gy = g.cell(a.y);
    for (let cy = gy - 1; cy <= gy + 1; cy++) {
      if (cy < 0 || cy >= g.n) continue;
      for (let cx = gx - 1; cx <= gx + 1; cx++) {
        if (cx < 0 || cx >= g.n) continue;
        for (let j = g.head[cy * g.n + cx]; j !== -1; j = g.next[j]) {
          if (j <= i) continue;
          const b = units[j];
          const min = a.def.radius + b.def.radius;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min || ghost(b)) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) {
            dx = (a.id + b.id) % 2 === 0 ? 1 : -1;
            dy = (a.id * 7 + b.id) % 3 === 0 ? 1 : 0.5;
            d = Math.sqrt(dx * dx + dy * dy);
          }
          const nx = dx / d;
          const ny = dy / d;
          const overlap = Math.min(min - Math.sqrt(d2), 0.25);
          const fa = anchored(w, a);
          const fb = anchored(w, b);
          let wa = fa ? 0 : a.moving ? 0.4 : 0.6;
          let wb = fb ? 0 : b.moving ? 0.4 : 0.6;
          if (wa + wb === 0) wa = wb = 0.3;
          const mass = a.def.radius > b.def.radius + 0.1 ? 0.35 : b.def.radius > a.def.radius + 0.1 ? 2.8 : 1;
          wa *= mass;
          const sum = wa + wb;
          wa /= sum;
          wb /= sum;
          const push = overlap * 0.6;
          let ax = -nx * push * wa;
          let ay = -ny * push * wa;
          let bx = nx * push * wb;
          let by = ny * push * wb;
          // Contournement : on glisse sur le côté au lieu de pousser de face.
          if (a.moving && a.vx * nx + a.vy * ny > 0) {
            const side = a.vx * ny - a.vy * nx > 0 ? -1 : 1;
            ax += -ny * side * push * 0.7;
            ay += nx * side * push * 0.7;
          }
          if (b.moving && b.vx * nx + b.vy * ny < 0) {
            const side = b.vx * ny - b.vy * nx > 0 ? -1 : 1;
            bx += -ny * side * push * 0.7;
            by += nx * side * push * 0.7;
          }
          displace(w, a, ax, ay);
          displace(w, b, bx, by);
        }
      }
    }
  }
}

/** Grille de voisinage : évite de comparer chaque unité à toutes les autres. */
export class Grid {
  readonly n: number;
  readonly head: Int32Array;
  next: Int32Array;

  constructor(
    size: number,
    readonly cellSize = 2,
  ) {
    this.n = Math.ceil(size / cellSize);
    this.head = new Int32Array(this.n * this.n);
    this.next = new Int32Array(256);
  }

  cell(v: number): number {
    const c = Math.floor(v / this.cellSize);
    return c < 0 ? 0 : c >= this.n ? this.n - 1 : c;
  }

  rebuild(units: Unit[]): void {
    if (this.next.length < units.length) this.next = new Int32Array(units.length * 2);
    this.head.fill(-1);
    // Parcours inverse pour que chaque liste soit triée par indice croissant.
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      if (u.inside) continue;
      const c = this.cell(u.y) * this.n + this.cell(u.x);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }

  /** Appelle fn pour chaque unité à moins de r cases (test grossier au carré). */
  query(units: Unit[], x: number, y: number, r: number, fn: (u: Unit, d2: number) => void): void {
    const x0 = this.cell(x - r);
    const x1 = this.cell(x + r);
    const y0 = this.cell(y - r);
    const y1 = this.cell(y + r);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let j = this.head[cy * this.n + cx]; j !== -1; j = this.next[j]) {
          const u = units[j];
          const dx = u.x - x;
          const dy = u.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r2) fn(u, d2);
        }
      }
    }
  }
}


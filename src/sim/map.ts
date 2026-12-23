import { OVERLAY_SPEED, STEEL_PER_NODE, type MoveClass } from './data';
import { Rng } from './rng';

export const GRASS = 0;
export const MUD = 1;
export const FOREST = 2;
export const WATER = 3;
export const RUIN = 4;

export const OVERLAY_NONE = 0;
export const OVERLAY_TRENCH = 1;
export const OVERLAY_WIRE = 2;

export interface SteelNode {
  id: number;
  x: number;
  y: number;
  amount: number;
}

export interface OilSpot {
  id: number;
  x: number;
  y: number;
}

export interface StartPos {
  /** Coin haut-gauche du QG (4 x 4). */
  x: number;
  y: number;
}

/**
 * Carte générée à partir d'une graine. Le client la régénère de son côté :
 * elle n'a donc jamais besoin d'être transmise.
 */
export class GameMap {
  readonly size: number;
  readonly terrain: Uint8Array;
  /** Identifiant de ce qui bloque la case (bâtiment, gisement), 0 si libre. */
  readonly occupied: Int32Array;
  readonly overlay: Uint8Array;
  readonly overlayId: Int32Array;
  readonly steel: SteelNode[] = [];
  readonly oil: OilSpot[] = [];
  readonly starts: StartPos[] = [];
  /** Change quand un obstacle apparaît ou disparaît : invalide les champs de déplacement. */
  version = 1;

  constructor(size: number) {
    this.size = size;
    const n = size * size;
    this.terrain = new Uint8Array(n);
    this.occupied = new Int32Array(n);
    this.overlay = new Uint8Array(n);
    this.overlayId = new Int32Array(n);
  }

  idx(x: number, y: number): number {
    return y * this.size + x;
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  terrainFree(x: number, y: number): boolean {
    return this.inside(x, y) && this.terrain[this.idx(x, y)] < FOREST;
  }

  free(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    const i = y * this.size + x;
    return this.terrain[i] < FOREST && this.occupied[i] === 0;
  }

  speedAt(i: number, cls: MoveClass): number {
    const o = this.overlay[i];
    if (o === OVERLAY_TRENCH) return OVERLAY_SPEED.trench[cls];
    if (o === OVERLAY_WIRE) return OVERLAY_SPEED.wire[cls];
    if (this.terrain[i] === MUD) return OVERLAY_SPEED.mud[cls];
    return 1;
  }

  /** Case libre la plus proche, en cherchant par anneaux. */
  nearestFree(x: number, y: number, maxR = 24): [number, number] | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (this.free(cx, cy)) return [cx, cy];
    for (let r = 1; r <= maxR; r++) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.free(cx + dx, cy + dy)) continue;
          const ex = cx + dx + 0.5 - x;
          const ey = cy + dy + 0.5 - y;
          const d = ex * ex + ey * ey;
          if (d < bestD) {
            bestD = d;
            best = [cx + dx, cy + dy];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  private walkable(x: number, y: number, cls: MoveClass): boolean {
    return this.free(x, y) && this.speedAt(y * this.size + x, cls) > 0.4;
  }

  /**
   * Vrai si le segment ne traverse que des cases franchissables et pas trop
   * lentes : on ne coupe pas tout droit à travers des barbelés.
   */
  clearLine(x0: number, y0: number, x1: number, y1: number, cls: MoveClass): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const n = Math.ceil(dist * 4);
    if (n === 0) return this.free(Math.floor(x0), Math.floor(y0));
    let px = Math.floor(x0);
    let py = Math.floor(y0);
    for (let i = 1; i <= n; i++) {
      const cx = Math.floor(x0 + (dx * i) / n);
      const cy = Math.floor(y0 + (dy * i) / n);
      if (cx === px && cy === py) continue;
      if (!this.walkable(cx, cy, cls)) return false;
      if (cx !== px && cy !== py && (!this.walkable(cx, py, cls) || !this.walkable(px, cy, cls))) return false;
      px = cx;
      py = cy;
    }
    return true;
  }
}

/** Bruit de valeur lissé, sans trigonométrie. */
function valueNoise(rng: Rng, size: number, cell: number): Float64Array {
  const g = Math.ceil(size / cell) + 2;
  const lattice = new Float64Array(g * g);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.float();
  const out = new Float64Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      let fx = x / cell - gx;
      let fy = y / cell - gy;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const a = lattice[gy * g + gx];
      const b = lattice[gy * g + gx + 1];
      const c = lattice[(gy + 1) * g + gx];
      const d = lattice[(gy + 1) * g + gx + 1];
      out[y * size + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  return out;
}

/** Carte à symétrie centrale : les deux camps ont exactement le même terrain. */
export function generateMap(seed: number, size: number): GameMap {
  const map = new GameMap(size);
  const rng = new Rng(seed ^ 0x9e3779b9);
  const S = size;
  const last = S - 1;

  const setBoth = (x: number, y: number, v: number): void => {
    if (!map.inside(x, y)) return;
    map.terrain[map.idx(x, y)] = v;
    map.terrain[map.idx(last - x, last - y)] = v;
  };

  const startX = 12;
  const startY = 12;
  map.starts.push({ x: startX, y: startY }, { x: S - 4 - startX, y: S - 4 - startY });
  const baseX = startX + 2;
  const baseY = startY + 2;

  // Zones à garder dégagées : base et gisements.
  const clear: { x: number; y: number; r: number }[] = [{ x: baseX, y: baseY, r: 14 }];

  const expA = { x: Math.round(S * 0.2 + rng.range(-2, 2)), y: Math.round(S * 0.54 + rng.range(-3, 3)) };
  const expB = { x: Math.round(S * 0.54 + rng.range(-3, 3)), y: Math.round(S * 0.2 + rng.range(-2, 2)) };
  const flank = { x: Math.round(S * 0.14 + rng.range(-1, 2)), y: Math.round(S * 0.86 + rng.range(-2, 1)) };
  const mid = { x: Math.round(S * 0.36 + rng.range(-1, 1)), y: Math.round(S * 0.36 + rng.range(-1, 1)) };
  clear.push({ ...expA, r: 7 }, { ...expB, r: 7 }, { ...flank, r: 8 }, { ...mid, r: 5 });

  // Relief boisé.
  const n1 = valueNoise(rng, S, 9);
  const n2 = valueNoise(rng, S, 4);
  const front = valueNoise(rng, S, 7);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (x + y > last) continue;
      const i = map.idx(x, y);
      const j = map.idx(last - x, last - y);
      // Sur l'anti-diagonale, la case et son image se partagent la même valeur.
      const v = i <= j ? n1[i] * 0.72 + n2[i] * 0.28 : n1[j] * 0.72 + n2[j] * 0.28;
      const f = i <= j ? front[i] : front[j];
      const fromFront = Math.abs(x + y - last);
      if (fromFront < 7 + f * 9) setBoth(x, y, MUD);
      let nearClear = false;
      for (const c of clear) {
        const dx = x - c.x;
        const dy = y - c.y;
        if (dx * dx + dy * dy < c.r * c.r) nearClear = true;
      }
      if (nearClear) continue;
      const border = Math.min(x, y, last - x, last - y);
      const threshold = fromFront < 10 ? 0.72 : border < 3 ? 0.42 : 0.6;
      if (v > threshold) setBoth(x, y, FOREST);
    }
  }

  // Étangs.
  for (let k = 0; k < 4; k++) {
    const px = rng.range(S * 0.12, S * 0.88);
    const py = rng.range(S * 0.12, S * 0.88);
    const r = rng.range(2.2, 4);
    if (clear.some((c) => (c.x - px) ** 2 + (c.y - py) ** 2 < (c.r + r + 1) ** 2)) continue;
    if (clear.some((c) => (last - c.x - px) ** 2 + (last - c.y - py) ** 2 < (c.r + r + 1) ** 2)) continue;
    for (let y = Math.floor(py - r); y <= py + r; y++) {
      for (let x = Math.floor(px - r); x <= px + r; x++) {
        const dx = (x - px) * (y % 2 === 0 ? 0.92 : 1);
        const dy = (y - py) * 1.2;
        if (dx * dx + dy * dy < r * r) setBoth(x, y, WATER);
      }
    }
  }

  // Village détruit au centre : quelques pans de murs.
  const c = S / 2;
  for (let k = 0; k < 7; k++) {
    const hx = Math.round(c + rng.range(-11, 11));
    const hy = Math.round(c + rng.range(-11, 11));
    const w = 2 + rng.int(3);
    const h = 2 + rng.int(3);
    for (let x = hx; x <= hx + w; x++) {
      if (rng.float() < 0.62) setBoth(x, hy, RUIN);
      if (rng.float() < 0.45) setBoth(x, hy + h, RUIN);
    }
    for (let y = hy; y <= hy + h; y++) {
      if (rng.float() < 0.5) setBoth(hx, y, RUIN);
    }
  }

  // Couloir central toujours ouvert entre les deux bases.
  carve(map, setBoth, baseX, baseY, last - baseX, last - baseY, 2);
  carve(map, setBoth, baseX, baseY, expA.x, expA.y, 1);
  carve(map, setBoth, baseX, baseY, expB.x, expB.y, 1);
  carve(map, setBoth, expA.x, expA.y, flank.x, flank.y, 1);
  carve(map, setBoth, flank.x, flank.y, last - expB.x, last - expB.y, 1);

  let nextId = 1;
  const addSteel = (x: number, y: number, amount = STEEL_PER_NODE): void => {
    for (const [nx, ny] of [
      [x, y],
      [last - x, last - y],
    ]) {
      if (!map.inside(nx, ny) || map.occupied[map.idx(nx, ny)] !== 0) continue;
      map.terrain[map.idx(nx, ny)] = GRASS;
      const node = { id: nextId++, x: nx, y: ny, amount };
      map.steel.push(node);
      map.occupied[map.idx(nx, ny)] = node.id;
    }
  };
  const addOil = (x: number, y: number): void => {
    for (const [ox, oy] of [
      [x, y],
      [S - 2 - x, S - 2 - y],
    ]) {
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) map.terrain[map.idx(ox + dx, oy + dy)] = GRASS;
      map.oil.push({ id: nextId++, x: ox, y: oy });
    }
  };
  const cluster = (x: number, y: number, count: number, amount?: number): void => {
    const shape = [
      [0, 0],
      [1, 0],
      [0, 1],
      [2, 1],
      [1, 2],
      [-1, 0],
      [2, 2],
      [0, 3],
    ];
    for (let k = 0; k < count; k++) addSteel(x + shape[k][0], y + shape[k][1], amount);
  };

  // Gisements de départ, à quelques pas du QG.
  cluster(startX - 6, startY + 1, 5);
  cluster(startX + 1, startY - 6, 5);
  addOil(startX + 8, startY - 5);
  // Extensions.
  cluster(expA.x, expA.y, 6);
  addOil(expA.x + 4, expA.y - 3);
  cluster(expB.x, expB.y, 6);
  addOil(expB.x - 3, expB.y + 4);
  // Gisements disputés sur les flancs.
  cluster(flank.x, flank.y, 8, 1000);
  addOil(flank.x + 4, flank.y - 4);

  ensureReachable(map, setBoth);
  return map;
}

type Setter = (x: number, y: number, v: number) => void;

function carve(map: GameMap, set: Setter, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (map.inside(x, y) && map.terrain[map.idx(x, y)] >= FOREST) {
          set(x, y, Math.abs(x + y - (map.size - 1)) < 12 ? MUD : GRASS);
        }
      }
    }
  }
}

/** Garantit que chaque gisement est accessible à pied depuis la première base. */
function ensureReachable(map: GameMap, set: Setter): void {
  const s = map.starts[0];
  const targets = [
    ...map.steel.map((n) => [n.x, n.y] as const),
    ...map.oil.map((o) => [o.x, o.y] as const),
  ];
  for (const [tx, ty] of targets) {
    const seen = floodFill(map, s.x + 2, s.y + 5);
    let ok = false;
    for (let dy = -1; dy <= 2 && !ok; dy++) {
      for (let dx = -1; dx <= 2 && !ok; dx++) {
        if (map.inside(tx + dx, ty + dy) && seen[map.idx(tx + dx, ty + dy)]) ok = true;
      }
    }
    if (!ok) carve(map, set, s.x + 2, s.y + 5, tx, ty, 1);
  }
}

export function floodFill(map: GameMap, x: number, y: number): Uint8Array {
  const seen = new Uint8Array(map.size * map.size);
  if (!map.free(x, y)) return seen;
  const stack = [map.idx(x, y)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const cx = i % map.size;
    const cy = (i - cx) / map.size;
    for (const [nx, ny] of [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ]) {
      if (!map.free(nx, ny)) continue;
      const j = map.idx(nx, ny);
      if (seen[j]) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return seen;
}

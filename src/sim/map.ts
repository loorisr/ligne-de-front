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
export const OVERLAY_MINE = 3;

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

/** Poste frontière : une case neutre au bord de la carte, où tout le monde peut commercer. */
export interface Post {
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
  readonly posts: Post[] = [];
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

/** Côté de la carte selon le nombre de camps. */
export const MAP_SIZES: Record<number, number> = { 2: 96, 3: 132, 4: 128 };

export function generateMap(seed: number, size: number, camps = 2): GameMap {
  return camps > 2 ? generateRing(seed, size, camps) : generateDuel(seed, size);
}

/** Carte à symétrie centrale : les deux camps ont exactement le même terrain. */
function generateDuel(seed: number, size: number): GameMap {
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
  addPosts(map, 2.5, S - 2.5, [(x, y) => [x, y], (x, y) => [S - x, S - y]]);
  return map;
}

interface Turn {
  /** Cosinus et sinus écrits en dur : pas de trigonométrie dans le moteur. */
  c: number;
  s: number;
  /** Quarts de tour appliqués aux petits motifs, qui restent ainsi alignés sur la grille. */
  quarter: number;
}

const S3 = Math.sqrt(0.75);
const R2 = Math.sqrt(0.5);

const TURNS: Record<number, Turn[]> = {
  3: [
    { c: 1, s: 0, quarter: 0 },
    { c: -0.5, s: S3, quarter: 1 },
    { c: -0.5, s: -S3, quarter: 3 },
  ],
  4: [
    { c: 1, s: 0, quarter: 0 },
    { c: 0, s: 1, quarter: 1 },
    { c: -1, s: 0, quarter: 2 },
    { c: 0, s: -1, quarter: 3 },
  ],
};

type Vec = [number, number];

const rotate = ([x, y]: Vec, t: Turn): Vec => [x * t.c - y * t.s, x * t.s + y * t.c];

function quarterTurn([x, y]: Vec, q: number): Vec {
  return q === 0 ? [x, y] : q === 1 ? [-y, x] : q === 2 ? [-x, -y] : [y, -x];
}

/**
 * Carte à trois ou quatre camps, répartis en couronne. Un seul secteur est
 * dessiné, puis tourné : chacun a le même terrain, à l'arrondi près pour trois.
 */
function generateRing(seed: number, size: number, camps: number): GameMap {
  const map = new GameMap(size);
  const rng = new Rng(seed ^ 0x51ed270b ^ (camps << 20));
  const S = size;
  const C = S / 2;
  const turns = TURNS[camps];
  const round = camps === 3;

  // Repère du premier secteur : `a` vers sa base, `b` de côté.
  const local = (a: number, b: number): Vec => [-R2 * a - R2 * b, -R2 * a + R2 * b];
  /** Point ramené au centre d'une case, relatif au centre de la carte. */
  const snap = ([x, y]: Vec): Vec => [Math.floor(C + x) + 0.5 - C, Math.floor(C + y) + 0.5 - C];
  const near = (v: number): number => rng.range(-v, v);

  const R = round ? 52 : 50 / R2;
  const base: Vec = [Math.round(local(R, 0)[0]), Math.round(local(R, 0)[1])];
  const expA = snap(round ? local(36 + near(2), -30 + near(2)) : local(41.7 + near(2), -21.9 + near(2)));
  const expB = snap(round ? local(36 + near(2), 30 + near(2)) : local(41.7 + near(2), 21.9 + near(2)));
  // Direction de la frontière avec le voisin suivant et le précédent.
  const half: Vec = round ? [0.5, S3] : [R2, R2];
  const richR = (round ? 33 : 27) + near(3);
  const richNext = snap(local(half[0] * richR, -half[1] * richR));
  const richPrev = snap(local(half[0] * richR, half[1] * richR));
  const well = snap(local(9, 0));
  const mid = local(R * 0.55, near(5));

  const dirs = turns.map((t) => rotate(local(1, 0), t));
  /** Distance à la frontière la plus proche, mesurée depuis le premier secteur. */
  const toBorder = (x: number, y: number): number => {
    let d = Infinity;
    for (let k = 1; k < camps; k++) {
      const nx = dirs[0][0] - dirs[k][0];
      const ny = dirs[0][1] - dirs[k][1];
      d = Math.min(d, Math.abs(x * nx + y * ny) / Math.sqrt(nx * nx + ny * ny));
    }
    return d;
  };

  const clear: { x: number; y: number; r: number }[] = [];
  for (const t of turns) {
    const spots: [Vec, number][] = [
      [base, 14],
      [expA, 7],
      [expB, 7],
      [richNext, 8],
      [mid, 5],
      [well, 3],
    ];
    for (const [v, r] of spots) {
      const [x, y] = rotate(v, t);
      clear.push({ x, y, r });
    }
  }

  // Dessin du premier secteur, sur toute la grille pour ne pas manquer aux bords.
  const stamp = new Uint8Array(S * S);
  const draw = (x: number, y: number, v: number): void => {
    if (map.inside(x, y)) stamp[map.idx(x, y)] = v;
  };
  const n1 = valueNoise(rng, S, 9);
  const n2 = valueNoise(rng, S, 4);
  const front = valueNoise(rng, S, 7);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = map.idx(x, y);
      const dx = x + 0.5 - C;
      const dy = y + 0.5 - C;
      const r = Math.sqrt(dx * dx + dy * dy);
      const f = front[i];
      const fromFront = Math.min(toBorder(dx, dy) + 3, Math.max(0, r - 9));
      if (fromFront < 6 + f * 6) stamp[i] = MUD;
      const edge = round ? C - r : Math.min(x, y, S - 1 - x, S - 1 - y);
      if (round && edge < -2 + f * 3) {
        stamp[i] = WATER;
        continue;
      }
      if (clear.some((c) => (dx - c.x) * (dx - c.x) + (dy - c.y) * (dy - c.y) < c.r * c.r)) continue;
      const v = n1[i] * 0.72 + n2[i] * 0.28;
      if (v > (edge < 3 ? 0.42 : fromFront < 9 ? 0.7 : 0.6)) stamp[i] = FOREST;
    }
  }

  // Étangs.
  for (let k = 0; k < 3; k++) {
    const [px, py] = local(rng.range(14, R * 0.9), rng.range(-24, 24));
    const r = rng.range(2.2, 3.8);
    if (clear.some((c) => (c.x - px) * (c.x - px) + (c.y - py) * (c.y - py) < (c.r + r + 1) * (c.r + r + 1))) continue;
    for (let y = Math.floor(C + py - r); y <= C + py + r; y++) {
      for (let x = Math.floor(C + px - r); x <= C + px + r; x++) {
        const dx = (x + 0.5 - C - px) * (y % 2 === 0 ? 0.92 : 1);
        const dy = (y + 0.5 - C - py) * 1.2;
        if (dx * dx + dy * dy < r * r) draw(x, y, WATER);
      }
    }
  }

  // Village détruit au centre.
  for (let k = 0; k < 4; k++) {
    const [px, py] = local(rng.range(4, 17), rng.range(-9, 9));
    const hx = Math.round(C + px);
    const hy = Math.round(C + py);
    const w = 2 + rng.int(3);
    const h = 2 + rng.int(3);
    for (let x = hx; x <= hx + w; x++) {
      if (rng.float() < 0.62) draw(x, hy, RUIN);
      if (rng.float() < 0.45) draw(x, hy + h, RUIN);
    }
    for (let y = hy; y <= hy + h; y++) if (rng.float() < 0.5) draw(hx, y, RUIN);
  }

  // Chemins toujours ouverts : vers le centre, les extensions et les frontières.
  const path = (from: Vec, to: Vec, r: number): void => {
    const steps = Math.ceil(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) * 2);
    for (let s = 0; s <= steps; s++) {
      const cx = Math.floor(C + from[0] + ((to[0] - from[0]) * s) / steps);
      const cy = Math.floor(C + from[1] + ((to[1] - from[1]) * s) / steps);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (!map.inside(cx + dx, cy + dy) || stamp[map.idx(cx + dx, cy + dy)] < FOREST) continue;
          const px = cx + dx + 0.5 - C;
          const py = cy + dy + 0.5 - C;
          draw(cx + dx, cy + dy, toBorder(px, py) < 6 || px * px + py * py < 256 ? MUD : GRASS);
        }
      }
    }
  };
  path(base, [0, 0], 2);
  path(base, expA, 1);
  path(base, expB, 1);
  path(expA, richNext, 1);
  path(expB, richPrev, 1);
  path(richNext, [0, 0], 1);
  path(richPrev, [0, 0], 1);

  // Chaque case lit son modèle dans le premier secteur.
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const p: Vec = [x + 0.5 - C, y + 0.5 - C];
      let sector = 0;
      let best = -Infinity;
      for (let k = 0; k < camps; k++) {
        const d = p[0] * dirs[k][0] + p[1] * dirs[k][1];
        if (d > best + 1e-9) {
          best = d;
          sector = k;
        }
      }
      const t = turns[sector];
      const [qx, qy] = rotate(p, { ...t, s: -t.s });
      const cx = Math.floor(C + qx);
      const cy = Math.floor(C + qy);
      map.terrain[map.idx(x, y)] = map.inside(cx, cy) ? stamp[map.idx(cx, cy)] : round ? WATER : FOREST;
    }
  }

  let nextId = 1;
  const CLUSTER: Vec[] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [2, 1],
    [1, 2],
    [-1, 0],
    [2, 2],
    [0, 3],
  ];
  const cluster = (at: Vec, t: Turn, count: number, amount = STEEL_PER_NODE): void => {
    for (let k = 0; k < count; k++) {
      const [ox, oy] = quarterTurn(CLUSTER[k], t.quarter);
      const x = Math.floor(C + at[0] + ox);
      const y = Math.floor(C + at[1] + oy);
      if (!map.inside(x, y) || map.occupied[map.idx(x, y)] !== 0) continue;
      const node = { id: nextId++, x, y, amount };
      map.terrain[map.idx(x, y)] = GRASS;
      map.occupied[map.idx(x, y)] = node.id;
      map.steel.push(node);
    }
  };
  /** `at` : centre du puits, qui couvre 2 x 2 cases. */
  const oil = (at: Vec): void => {
    const x = Math.round(C + at[0]) - 1;
    const y = Math.round(C + at[1]) - 1;
    for (let k = 0; k < 4; k++) map.terrain[map.idx(x + (k & 1), y + (k >> 1))] = GRASS;
    map.oil.push({ id: nextId++, x, y });
  };
  const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

  for (const t of turns) {
    const [bx, by] = rotate(base, t);
    const at: Vec = [Math.round(bx), Math.round(by)];
    map.starts.push({ x: C + at[0] - 2, y: C + at[1] - 2 });
    const spot = (dx: number, dy: number): Vec => plus(at, quarterTurn([dx, dy], t.quarter));
    cluster(spot(-7.5, -0.5), t, 5);
    cluster(spot(-0.5, -7.5), t, 5);
    oil(spot(7, -6));
  }
  for (const t of turns) {
    const a = rotate(expA, t);
    const b = rotate(expB, t);
    cluster(a, t, 6);
    oil(plus(a, quarterTurn([4.5, -2.5], t.quarter)));
    cluster(b, t, 6);
    oil(plus(b, quarterTurn([-2.5, 4.5], t.quarter)));
    const r = rotate(richNext, t);
    cluster(r, t, 8, 1000);
    oil(plus(r, quarterTurn([4.5, -3.5], t.quarter)));
    // Un puits par camp au centre : la prise du village vaut la peine.
    const w = rotate(well, t);
    oil(plus(w, quarterTurn([0.5, 0.5], t.quarter)));
  }

  ensureReachable(map, (x, y, v) => {
    for (const t of turns) {
      const [rx, ry] = rotate([x + 0.5 - C, y + 0.5 - C], t);
      const cx = Math.floor(C + rx);
      const cy = Math.floor(C + ry);
      if (map.inside(cx, cy) && map.occupied[map.idx(cx, cy)] === 0) map.terrain[map.idx(cx, cy)] = v;
    }
  });
  // Au bord de la carte, entre deux camps voisins.
  const edge = round ? 58 : C * R2 * 1.93;
  const [px, py] = local(half[0] * edge, -half[1] * edge);
  const turned = (t: Turn) => (x: number, y: number): Vec => {
    const [rx, ry] = rotate([x - C, y - C], t);
    return [C + rx, C + ry];
  };
  addPosts(map, C + px, C + py, turns.map(turned));
  return map;
}

/**
 * Pose le premier poste sur la case accessible la plus proche du point voulu, et
 * les autres à l'image du premier. Ne change rien au terrain.
 */
function addPosts(map: GameMap, x0: number, y0: number, images: ((x: number, y: number) => Vec)[]): void {
  const s = map.starts[0];
  const seen = floodFill(map, s.x + 2, s.y + 5);
  for (const image of images) {
    const first = map.posts[0];
    const [px, py] = first ? image(first.x + 0.5, first.y + 0.5) : [x0, y0];
    let best: Post | null = null;
    let bestD = Infinity;
    for (let y = 2; y < map.size - 2; y++) {
      for (let x = 2; x < map.size - 2; x++) {
        const d = (x + 0.5 - px) * (x + 0.5 - px) + (y + 0.5 - py) * (y + 0.5 - py);
        if (d >= bestD - 1e-9 || !seen[map.idx(x, y)] || !roomy(map, seen, x, y)) continue;
        bestD = d;
        best = { x, y };
      }
    }
    if (best) map.posts.push(best);
  }
}

/** Assez de place autour pour que deux camions s'y croisent, loin des gisements. */
function roomy(map: GameMap, seen: Uint8Array, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!seen[map.idx(x + dx, y + dy)]) return false;
  return !map.oil.some((o) => Math.abs(o.x + 0.5 - x) < 5 && Math.abs(o.y + 0.5 - y) < 5) && !map.steel.some((n) => Math.abs(n.x - x) < 4 && Math.abs(n.y - y) < 4);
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

/** Garantit que chaque gisement et chaque base sont accessibles à pied depuis la première base. */
function ensureReachable(map: GameMap, set: Setter): void {
  const s = map.starts[0];
  const targets = [
    ...map.starts.slice(2).map((o) => [o.x + 2, o.y + 4] as const),
    ...map.steel.map((n) => [n.x, n.y] as const),
    ...map.oil.map((o) => [o.x, o.y] as const),
  ];
  let seen = floodFill(map, s.x + 2, s.y + 5);
  for (const [tx, ty] of targets) {
    let ok = false;
    for (let dy = -1; dy <= 2 && !ok; dy++) {
      for (let dx = -1; dx <= 2 && !ok; dx++) {
        if (map.inside(tx + dx, ty + dy) && seen[map.idx(tx + dx, ty + dy)]) ok = true;
      }
    }
    if (ok) continue;
    carve(map, set, s.x + 2, s.y + 5, tx, ty, 1);
    seen = floodFill(map, s.x + 2, s.y + 5);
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

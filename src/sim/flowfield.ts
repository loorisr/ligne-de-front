import type { MoveClass } from './data';
import type { GameMap } from './map';

/** Les 8 voisins : les 4 premiers sont orthogonaux. */
export const DIR_X = [1, 0, -1, 0, 1, -1, -1, 1];
export const DIR_Y = [0, 1, 0, -1, 1, 1, -1, -1];

export interface FlowField {
  /** Direction à suivre depuis chaque case, -1 si inaccessible ou arrivé. */
  dir: Int8Array;
  /** Distance au but, -1 si inaccessible. */
  dist: Int32Array;
  version: number;
  lastUsed: number;
}

const BUCKETS = 256;

/**
 * Un champ de déplacement indique, pour chaque case de la carte, la direction
 * du but. Cent soldats envoyés au même endroit partagent le même calcul.
 */
export class FlowFields {
  private cache = new Map<string, FlowField>();
  private buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  private budget = 0;
  private tick = 0;
  /** Compteur pour le banc d'essai. */
  computed = 0;

  constructor(
    private map: GameMap,
    private maxPerTick = 8,
    private capacity = 96,
  ) {}

  clear(): void {
    this.cache.clear();
  }

  beginTick(tick: number): void {
    this.tick = tick;
    this.budget = this.maxPerTick;
    if (this.cache.size > this.capacity) {
      const entries = [...this.cache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed || (a[0] < b[0] ? -1 : 1));
      for (let i = 0; i < entries.length - this.capacity * 0.75; i++) this.cache.delete(entries[i][0]);
    }
  }

  /**
   * Champ menant au rectangle donné. Renvoie null si le budget du tic est
   * épuisé : l'unité patiente alors un tic.
   */
  get(cls: MoveClass, x: number, y: number, w: number, h: number): FlowField | null {
    const key = `${cls}:${x}:${y}:${w}:${h}`;
    const hit = this.cache.get(key);
    if (hit && hit.version === this.map.version) {
      hit.lastUsed = this.tick;
      return hit;
    }
    if (this.budget <= 0) {
      // Mieux vaut suivre un champ un peu périmé que s'arrêter.
      return hit ?? null;
    }
    this.budget--;
    this.computed++;
    const f = this.compute(cls, x, y, w, h, hit);
    f.lastUsed = this.tick;
    this.cache.set(key, f);
    return f;
  }

  private compute(cls: MoveClass, x: number, y: number, w: number, h: number, reuse?: FlowField): FlowField {
    const { map } = this;
    const S = map.size;
    const n = S * S;
    const dir = reuse?.dir ?? new Int8Array(n);
    const dist = reuse?.dist ?? new Int32Array(n);
    dir.fill(-1);
    dist.fill(-1);
    const buckets = this.buckets;
    let pending = 0;

    const seed = (cx: number, cy: number): void => {
      if (!map.free(cx, cy)) return;
      const i = cy * S + cx;
      if (dist[i] === 0) return;
      dist[i] = 0;
      buckets[0].push(i);
      pending++;
    };
    if (w === 1 && h === 1 && map.free(x, y)) {
      seed(x, y);
    } else {
      for (let cx = x - 1; cx <= x + w; cx++) {
        seed(cx, y - 1);
        seed(cx, y + h);
      }
      for (let cy = y; cy < y + h; cy++) {
        seed(x - 1, cy);
        seed(x + w, cy);
      }
    }

    // Dijkstra à seaux : coûts entiers, donc résultat identique partout.
    let d = 0;
    while (pending > 0) {
      const bucket = buckets[d % BUCKETS];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        pending--;
        if (dist[i] !== d) continue;
        const cx = i % S;
        const cy = (i - cx) / S;
        const speed = map.speedAt(i, cls);
        const straight = Math.round(10 / speed);
        const diagonal = Math.round(14 / speed);
        for (let a = 0; a < 8; a++) {
          const nx = cx + DIR_X[a];
          const ny = cy + DIR_Y[a];
          if (!map.free(nx, ny)) continue;
          if (a >= 4 && (!map.free(nx, cy) || !map.free(cx, ny))) continue;
          const j = ny * S + nx;
          const nd = d + (a < 4 ? straight : diagonal);
          if (dist[j] !== -1 && dist[j] <= nd) continue;
          dist[j] = nd;
          // La direction stockée pointe du voisin vers la case courante.
          dir[j] = a < 4 ? (a + 2) % 4 : 4 + ((a - 4 + 2) % 4);
          buckets[nd % BUCKETS].push(j);
          pending++;
        }
      }
      bucket.length = 0;
      d++;
    }
    return { dir, dist, version: map.version, lastUsed: this.tick };
  }
}

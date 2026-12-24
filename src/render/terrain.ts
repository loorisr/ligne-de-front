import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Material,
} from 'three';
import { FOREST, MUD, RUIN, WATER, type GameMap } from '../sim/map';
import { InstancedModel } from './instanced';
import { flatMaterial, terrainMaterial } from './materials';
import { borderPostGeometry } from './commerce';
import { oilGeometry, ruinGeometry, steelNodeGeometry, treeGeometry, type TreeKind } from './models';
import { col } from './palette';

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = (x - ix) ** 2 * (3 - 2 * (x - ix));
  const fy = (y - iy) ** 2 * (3 - 2 * (y - iy));
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** Relief, sol, végétation et gisements. Purement visuel. */
export class Terrain {
  readonly group = new Group();
  private readonly heights: Float32Array;
  private readonly trees: Record<TreeKind, InstancedModel>;
  private readonly ruins: InstancedModel[];
  private readonly nodes: InstancedModel;
  private readonly oil: InstancedModel;
  private readonly posts: InstancedModel;
  private readonly deadOnly: Uint8Array;
  private shownKey = -1;
  private ground!: Mesh;
  readonly amounts = new Map<number, number>();
  private readonly initial = new Map<number, number>();

  constructor(
    private map: GameMap,
    private seed: number,
    model: Material,
  ) {
    const S = map.size;
    this.heights = new Float32Array((S + 1) * (S + 1));
    this.deadOnly = new Uint8Array(S * S);
    this.computeHeights();
    this.ground = this.buildGround();
    this.group.add(this.ground);
    this.group.add(this.buildWater());
    this.buildTable();
    this.trees = {
      pine: new InstancedModel(this.group, treeGeometry('pine'), model, 1024),
      oak: new InstancedModel(this.group, treeGeometry('oak'), model, 512),
      dead: new InstancedModel(this.group, treeGeometry('dead'), model, 256),
    };
    this.ruins = [0, 1, 2].map((v) => new InstancedModel(this.group, ruinGeometry(v), model, 64));
    this.nodes = new InstancedModel(this.group, steelNodeGeometry(), model, 64);
    this.oil = new InstancedModel(this.group, oilGeometry(), model, 16, false, true);
    this.posts = new InstancedModel(this.group, borderPostGeometry(), model, 8);
    for (const n of map.steel) {
      this.amounts.set(n.id, n.amount);
      this.initial.set(n.id, n.amount);
    }
  }

  private computeHeights(): void {
    const { map, seed } = this;
    const S = map.size;
    const N = S + 1;
    for (let y = 0; y <= S; y++) {
      for (let x = 0; x <= S; x++) {
        let h = 0.15 + smooth(x / 13, y / 13, seed) * 1.5 + smooth(x / 5, y / 5, seed + 9) * 0.3;
        // Bases aplanies.
        for (const s of map.starts) {
          const d = Math.hypot(x - s.x - 2, y - s.y - 2);
          const k = Math.min(1, Math.max(0, (d - 7) / 9));
          h = 0.7 + (h - 0.7) * k * k * (3 - 2 * k);
        }
        let water = 0;
        let mud = 0;
        for (const [dx, dy] of [
          [0, 0],
          [-1, 0],
          [0, -1],
          [-1, -1],
        ]) {
          if (!map.inside(x + dx, y + dy)) continue;
          const t = map.terrain[map.idx(x + dx, y + dy)];
          if (t === WATER) water++;
          if (t === MUD) mud++;
        }
        h += (hash2(x, y, seed + 3) - 0.5) * (mud > 0 ? 0.26 : 0.1);
        if (water === 4) h = -0.55;
        else if (water > 0) h = -0.02;
        this.heights[y * N + x] = h;
      }
    }
  }

  heightAt(x: number, y: number): number {
    const S = this.map.size;
    const N = S + 1;
    const cx = Math.min(Math.max(x, 0), S - 0.001);
    const cy = Math.min(Math.max(y, 0), S - 0.001);
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const fx = cx - ix;
    const fy = cy - iy;
    const h = this.heights;
    const a = h[iy * N + ix];
    const b = h[iy * N + ix + 1];
    const c = h[(iy + 1) * N + ix];
    const d = h[(iy + 1) * N + ix + 1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }

  private buildGround(): Mesh {
    const { map, seed } = this;
    const S = map.size;
    const N = S + 1;
    const n = S * S * 6;
    const pos = new Float32Array(n * 3);
    const color = new Float32Array(n * 3);
    const contour = new Float32Array(n);
    const kind = new Float32Array(n * 3);
    const share = (vx: number, vy: number, test: (t: number) => boolean): number => {
      let c = 0;
      for (const [dx, dy] of [
        [0, 0],
        [-1, 0],
        [0, -1],
        [-1, -1],
      ]) {
        const x = Math.min(Math.max(vx + dx, 0), S - 1);
        const y = Math.min(Math.max(vy + dy, 0), S - 1);
        if (test(map.terrain[map.idx(x, y)])) c++;
      }
      return c / 4;
    };
    const grass = [col('#767b47'), col('#80834c'), col('#6c7443'), col('#8c8452')];
    const mud = [col('#6f5a3f'), col('#665239'), col('#786247')];
    const forest = [col('#4c5630'), col('#565f35')];
    const ruin = col('#786c58');
    const shore = col('#8d7c56');
    const dirt = col('#8a7a57');
    let k = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const t = map.terrain[map.idx(x, y)];
        const flip = (x + y) % 2 === 0;
        const corners = flip
          ? [
              [0, 0], [0, 1], [1, 1],
              [0, 0], [1, 1], [1, 0],
            ]
          : [
              [0, 0], [0, 1], [1, 0],
              [1, 0], [0, 1], [1, 1],
            ];
        for (let tri = 0; tri < 2; tri++) {
          const r = hash2(x * 2 + tri, y, seed + 17);
          const patch = smooth(x / 6, y / 6, seed + 40);
          let c =
            t === MUD
              ? mud[Math.floor(r * 3)]
              : t === FOREST
                ? forest[Math.floor(r * 2)]
                : t === RUIN
                  ? ruin
                  : t === WATER
                    ? shore
                    : grass[patch > 0.62 ? (r > 0.35 ? 3 : 1) : patch < 0.32 ? (r > 0.4 ? 2 : 0) : r > 0.5 ? 0 : 1];
          if (t < FOREST) {
            for (const s of map.starts) {
              const d = Math.hypot(x - s.x - 1.5, y - s.y - 1.5) + (r - 0.5) * 2.5;
              if (d < 6.2) c = dirt;
            }
          }
          const j = 0.96 + r * 0.08;
          for (let v = 0; v < 3; v++) {
            const [dx, dy] = corners[tri * 3 + v];
            const vx = x + dx;
            const vy = y + dy;
            // Sommets légèrement décalés : la grille ne se voit plus.
            const inner = vx > 0 && vy > 0 && vx < S && vy < S ? 0.36 : 0;
            pos[k * 3] = vx + (hash2(vx, vy, seed + 5) - 0.5) * inner;
            pos[k * 3 + 1] = this.heights[vy * N + vx];
            pos[k * 3 + 2] = vy + (hash2(vx, vy, seed + 6) - 0.5) * inner;
            color[k * 3] = c.r * j;
            color[k * 3 + 1] = c.g * j;
            color[k * 3 + 2] = c.b * j;
            contour[k] = smooth(vx / 13, vy / 13, seed) * 0.75 + smooth(vx / 5, vy / 5, seed + 9) * 0.12;
            kind[k * 3] = share(vx, vy, (q) => q === FOREST);
            kind[k * 3 + 1] = share(vx, vy, (q) => q === WATER);
            kind[k * 3 + 2] = share(vx, vy, (q) => q === MUD || q === RUIN);
            k++;
          }
        }
        if (t === FOREST && Math.abs(x + y - S) < 15) this.deadOnly[map.idx(x, y)] = 1;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(color, 3));
    g.setAttribute('aContour', new BufferAttribute(contour, 1));
    g.setAttribute('aKind', new BufferAttribute(kind, 3));
    g.computeVertexNormals();
    const mesh = new Mesh(g, terrainMaterial());
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Sol calciné et arbres brûlés autour de ce point, pour le reste de la partie. */
  scorch(x: number, y: number, r: number): void {
    const pos = this.ground.geometry.getAttribute('position');
    const color = this.ground.geometry.getAttribute('color') as BufferAttribute;
    const [ash, soot] = [col('#4a4035'), col('#241e18')];
    // Triangle par triangle : les facettes restent nettes.
    for (let i = 0; i < pos.count; i += 3) {
      const d = Math.hypot((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 - x, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 - y);
      const n = hash2(i, 7, this.seed);
      const k = Math.min(1, Math.max(0, (r + 0.6 - d) / 3.2 + (n - 0.5) * 0.5));
      if (k <= 0) continue;
      const c = d < r * 0.45 && n < 0.75 ? soot : ash;
      const m = k * 0.88;
      for (let v = i; v < i + 3; v++) color.setXYZ(v, color.getX(v) * (1 - m) + c.r * m, color.getY(v) * (1 - m) + c.g * m, color.getZ(v) * (1 - m) + c.b * m);
    }
    color.needsUpdate = true;
    const { map } = this;
    for (let cy = Math.max(0, Math.floor(y - r)); cy < Math.min(map.size, y + r); cy++) {
      for (let cx = Math.max(0, Math.floor(x - r)); cx < Math.min(map.size, x + r); cx++) if (Math.hypot(cx + 0.5 - x, cy + 0.5 - y) < r) this.deadOnly[map.idx(cx, cy)] = 2;
    }
    this.shownKey = -1;
  }

  private buildWater(): Mesh {
    const { map } = this;
    const S = map.size;
    const pos: number[] = [];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let near = false;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (map.inside(x + dx, y + dy) && map.terrain[map.idx(x + dx, y + dy)] === WATER) near = true;
          }
        }
        if (!near) continue;
        pos.push(x, 0, y, x, 0, y + 1, x + 1, 0, y + 1, x, 0, y, x + 1, 0, y + 1, x + 1, 0, y);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return new Mesh(g, flatMaterial('#5e8292', 0.86));
  }

  /** La carte est posée sur une table : marge de papier puis bois sombre. */
  private buildTable(): void {
    const S = this.map.size;
    const paper = new Mesh(new PlaneGeometry(S + 7, S + 7), new MeshBasicMaterial({ color: col('#b0a381') }));
    paper.rotation.x = -Math.PI / 2;
    paper.position.set(S / 2, -0.62, S / 2);
    const table = new Mesh(new PlaneGeometry(S * 5, S * 5), new MeshBasicMaterial({ color: col('#2b241c') }));
    table.rotation.x = -Math.PI / 2;
    table.position.set(S / 2, -0.8, S / 2);
    this.group.add(paper, table);
  }

  /**
   * Décor visible : seulement les cases explorées. Reconstruit quand
   * l'exploration progresse ou qu'un gisement diminue.
   */
  refresh(explored: Uint8Array | null, exploredCount: number, force: boolean): void {
    if (!force && exploredCount === this.shownKey) return;
    this.shownKey = exploredCount;
    const { map, seed } = this;
    const S = map.size;
    const shown = (i: number): boolean => explored === null || explored[i] > 0;
    const models = [this.trees.pine, this.trees.oak, this.trees.dead, ...this.ruins, this.nodes, this.oil, this.posts];
    for (const m of models) m.begin();
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = map.idx(x, y);
        const t = map.terrain[i];
        if (t < FOREST || t === WATER || !shown(i)) continue;
        if (t === RUIN) {
          const v = Math.floor(hash2(x, y, seed + 70) * 3);
          const turn = Math.floor(hash2(x, y, seed + 71) * 4);
          this.ruins[v].push(
            x + 0.5, this.heightAt(x + 0.5, y + 0.5), y + 0.5,
            [1, 0, -1, 0][turn], [0, 1, 0, -1][turn],
            1, 0.8 + hash2(x, y, seed + 72) * 0.5, 1, 1, 1, 1, 1,
          );
          continue;
        }
        const dead = this.deadOnly[i] > 0;
        const pines = smooth(x / 8, y / 8, seed + 90) > 0.48;
        const count = dead ? 1 : 1 + (hash2(x, y, seed + 80) > 0.55 ? 1 : 0);
        for (let k = 0; k < count; k++) {
          const px = x + 0.2 + hash2(x, y, seed + 81 + k * 5) * 0.6;
          const py = y + 0.2 + hash2(x, y, seed + 82 + k * 5) * 0.6;
          const a = hash2(x, y, seed + 83 + k * 5) * 6.28;
          const s = 0.85 + hash2(x, y, seed + 84 + k * 5) * 0.55;
          const m = dead && (this.deadOnly[i] === 2 || hash2(x, y, seed + 85) > 0.25) ? this.trees.dead : pines ? this.trees.pine : this.trees.oak;
          m.push(px, this.heightAt(px, py), py, Math.cos(a), Math.sin(a), s, s, s, 1, 1, 1, this.deadOnly[i] === 2 ? 0.4 : 0.85 + hash2(x, y, seed + 86) * 0.3);
        }
      }
    }
    for (const n of map.steel) {
      const amount = this.amounts.get(n.id) ?? 0;
      if (amount <= 0 || !shown(map.idx(n.x, n.y))) continue;
      const s = 0.72 + 0.45 * Math.sqrt(amount / this.initial.get(n.id)!);
      const a = hash2(n.x, n.y, seed + 95) * 6.28;
      this.nodes.push(n.x + 0.5, this.heightAt(n.x + 0.5, n.y + 0.5), n.y + 0.5, Math.cos(a), Math.sin(a), s, s, s, 1, 1, 1, 1);
    }
    for (const o of map.oil) {
      if (!shown(map.idx(o.x, o.y))) continue;
      this.oil.push(o.x + 1, this.heightAt(o.x + 1, o.y + 1), o.y + 1, 1, 0, 1, 1, 1, 1, 1, 1, 1);
    }
    for (const p of map.posts) {
      if (!shown(map.idx(p.x, p.y))) continue;
      // La barrière s'ouvre vers le milieu de la carte.
      const dx = map.size / 2 - p.x;
      const dy = map.size / 2 - p.y;
      const d = Math.hypot(dx, dy) || 1;
      this.posts.push(p.x + 0.5, this.heightAt(p.x + 0.5, p.y + 0.5), p.y + 0.5, dx / d, dy / d, 1, 1, 1, 1, 1, 1, 1);
    }
    for (const m of models) m.end();
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.group.removeFromParent();
  }
}

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { col } from './palette';

/** Parties animées, voir modelMaterial. */
export const PART = {
  fixed: 0,
  legA: 1,
  legB: 2,
  turret: 3,
  recoil: 4,
  barrel: 5,
  flag: 6,
  beam: 7,
  tool: 8,
  cargo: 9,
  prop: 10,
  dish: 11,
  rotor: 12,
} as const;

export interface PieceOptions {
  /** Rotation en radians. */
  rx?: number;
  ry?: number;
  rz?: number;
  /** Part de la couleur du camp, de 0 à 1. */
  team?: number;
  part?: number;
  pivot?: [number, number, number];
}

/** Assemble un modèle low-poly à partir de formes simples, dans une seule géométrie. */
export class ModelBuilder {
  private pos: number[] = [];
  private color: number[] = [];
  private team: number[] = [];
  private part: number[] = [];
  private pivot: number[] = [];
  private ox = 0;
  private oy = 0;
  private oz = 0;

  /** Décale les pièces ajoutées ensuite. */
  at(x: number, y: number, z: number): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    return this;
  }

  private add(g: BufferGeometry, x: number, y: number, z: number, css: string, o: PieceOptions): this {
    const geo = g.index ? g.toNonIndexed() : g;
    const m = new Matrix4().compose(
      new Vector3(x + this.ox, y + this.oy, z + this.oz),
      new Quaternion().setFromEuler(new Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)),
      new Vector3(1, 1, 1),
    );
    geo.applyMatrix4(m);
    const p = geo.getAttribute('position');
    const c = col(css);
    const [px, py, pz] = o.pivot ?? [0, 0, 0];
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.color.push(c.r, c.g, c.b);
      this.team.push(o.team ?? 0);
      this.part.push(o.part ?? 0);
      this.pivot.push(px + this.ox, py + this.oy, pz + this.oz);
    }
    return this;
  }

  /** Boîte centrée en (x, z), posée à la hauteur y. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    return this.add(new BoxGeometry(w, h, d), x, y + h / 2, z, css, o);
  }

  cyl(rTop: number, rBot: number, h: number, seg: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    return this.add(new CylinderGeometry(rTop, rBot, h, seg), x, y + h / 2, z, css, o);
  }

  /** Cylindre couché, centré en (x, y, z), axe selon o.ry (0 = axe x). */
  tube(r: number, len: number, seg: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    const g = new CylinderGeometry(r, r, len, seg);
    g.rotateZ(Math.PI / 2);
    return this.add(g, x, y, z, css, o);
  }

  /** Roue : axe selon z. */
  wheel(r: number, w: number, seg: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    const g = new CylinderGeometry(r, r, w, seg);
    g.rotateX(Math.PI / 2);
    return this.add(g, x, y, z, css, o);
  }

  cone(r: number, h: number, seg: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    return this.add(new ConeGeometry(r, h, seg), x, y + h / 2, z, css, o);
  }

  blob(r: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}, sy = 1): this {
    const g = new IcosahedronGeometry(r, 0);
    g.scale(1, sy, 1);
    return this.add(g, x, y, z, css, o);
  }

  /** Toit à deux pans, faîtage selon x. */
  gable(w: number, h: number, d: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    const a = w / 2;
    const b = d / 2;
    const v = [
      [-a, 0, b], [a, 0, b], [a, h, 0], [-a, 0, b], [a, h, 0], [-a, h, 0],
      [a, 0, -b], [-a, 0, -b], [-a, h, 0], [a, 0, -b], [-a, h, 0], [a, h, 0],
      [a, 0, b], [a, 0, -b], [a, h, 0],
      [-a, 0, -b], [-a, 0, b], [-a, h, 0],
      [-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, -b], [a, 0, b], [-a, 0, b],
    ].flat();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    return this.add(g, x, y, z, css, o);
  }

  /** Profil dans le plan (x, y) extrudé selon z. Points dans le sens antihoraire. */
  prism(points: [number, number][], depth: number, x: number, y: number, z: number, css: string, o: PieceOptions = {}): this {
    const v: number[] = [];
    const d = depth / 2;
    const n = points.length;
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      v.push(a[0], a[1], d, b[0], b[1], d, c[0], c[1], d);
      v.push(a[0], a[1], -d, c[0], c[1], -d, b[0], b[1], -d);
    }
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      v.push(a[0], a[1], d, a[0], a[1], -d, b[0], b[1], -d);
      v.push(a[0], a[1], d, b[0], b[1], -d, b[0], b[1], d);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    return this.add(g, x, y, z, css, o);
  }

  /** Drapeau flottant, hampe comprise. */
  flag(x: number, y: number, z: number, h: number, size = 0.7): this {
    this.cyl(0.03, 0.035, h, 5, x, y, z, '#4a3b2a');
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const w = size / steps;
      this.box(w, size * 0.6, 0.02, x + w * (i + 0.5), y + h - size * 0.62, z, i === 1 ? '#e9e2cf' : '#ffffff', {
        team: i === 1 ? 0 : 1,
        part: PART.flag,
        pivot: [x, y + h - size * 0.3, z],
      });
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('aTeam', new BufferAttribute(new Float32Array(this.team), 1));
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 1));
    g.setAttribute('aPivot', new BufferAttribute(new Float32Array(this.pivot), 3));
    g.computeVertexNormals();
    return g;
  }
}

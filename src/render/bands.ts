import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial } from 'three';
import { ModelBuilder } from './builder';
import { col } from './palette';
import { DARK, GREY } from './parts';

/** Couloir de `length` cases depuis (x, y), dans la direction (dx, dy), de demi-largeur `r`. */
export interface Band {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  r: number;
  css: string;
}

const MAX = 9000;

/** Bandes que balaient les satellites : deux bords en tirets et des chevrons dans le sens du passage. */
export class Bands {
  readonly mesh: Mesh;
  private pos = new Float32Array(MAX * 3);
  private color = new Float32Array(MAX * 3);
  private n = 0;

  constructor(
    private size: number,
    private heightAt: (x: number, y: number) => number,
  ) {
    const g = new BufferGeometry();
    for (const [name, data] of [
      ['position', this.pos],
      ['color', this.color],
    ] as const) {
      const a = new BufferAttribute(data, 3);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  begin(): void {
    this.n = 0;
  }

  /** `bright` : éclat, de 0 à 1. `thick` : épaisseur du trait, en cases. */
  add(b: Band, bright: number, thick: number): void {
    const c = col(b.css);
    const rgb: [number, number, number] = [c.r * bright, c.g * bright, c.b * bright];
    for (let t = 0; t < b.length; t += 2.2) {
      for (const s of [-1, 1]) {
        const x = b.x + b.dx * t - b.dy * s * b.r;
        const y = b.y + b.dy * t + b.dx * s * b.r;
        this.dash(x, y, b.dx, b.dy, 1.3, thick, rgb);
      }
    }
    for (let t = 5; t < b.length; t += 9) {
      for (const s of [-1, 1]) {
        // Chaque branche du chevron part de la pointe vers l'arrière.
        const k = Math.SQRT1_2;
        this.dash(b.x + b.dx * t, b.y + b.dy * t, (-b.dx - b.dy * s) * k, (-b.dy + b.dx * s) * k, 1.6, thick, rgb);
      }
    }
  }

  private dash(x: number, y: number, dx: number, dy: number, len: number, thick: number, rgb: [number, number, number]): void {
    const ex = x + dx * len;
    const ey = y + dy * len;
    const S = this.size;
    if (Math.min(x, ex) < 0 || Math.min(y, ey) < 0 || Math.max(x, ex) > S || Math.max(y, ey) > S || this.n + 6 > MAX) return;
    const [nx, ny] = [(-dy * thick) / 2, (dx * thick) / 2];
    const a = this.heightAt(x, y) + 0.14;
    const b = this.heightAt(ex, ey) + 0.14;
    const quad = [x + nx, a, y + ny, x - nx, a, y - ny, ex + nx, b, ey + ny, ex + nx, b, ey + ny, x - nx, a, y - ny, ex - nx, b, ey - ny];
    this.pos.set(quad, this.n * 3);
    for (let i = 0; i < 6; i++) this.color.set(rgb, (this.n + i) * 3);
    this.n += 6;
  }

  end(): void {
    const g = this.mesh.geometry;
    this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    g.setDrawRange(0, this.n);
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('color').needsUpdate = true;
  }
}

/** Satellite d'observation : caisse dorée, panneaux solaires et antenne tournée vers le sol. */
export function orbiterGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  b.box(0.7, 0.44, 0.44, 0, 0, 0, '#d8ac4a');
  b.box(0.74, 0.1, 0.48, 0, 0.17, 0, '#ffffff', { team: 1 });
  for (const s of [-1, 1]) {
    b.box(0.05, 0.05, 0.3, 0, 0.2, s * 0.36, GREY);
    b.box(0.5, 0.03, 1.2, 0, 0.21, s * 1.1, '#2f5a8e');
    for (let i = 0; i < 4; i++) b.box(0.52, 0.035, 0.03, 0, 0.21, s * (0.56 + i * 0.34), '#9fc4e0');
  }
  b.cyl(0.08, 0.26, 0.14, 10, 0.1, -0.16, 0, '#e6e6de');
  b.cyl(0.02, 0.02, 0.2, 5, 0.1, -0.3, 0, DARK);
  return b.build();
}

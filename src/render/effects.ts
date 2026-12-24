import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  NormalBlending,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Material,
} from 'three';
import { ModelBuilder } from './builder';
import { InstancedModel } from './instanced';
import { shellGeometry } from './models';
import { col } from './palette';

const MAX = 2600;
const MAX_TRACERS = 300;
const MAX_CRATERS = 180;

interface Layer {
  points: Points;
  geo: BufferGeometry;
  pos: Float32Array;
  color: Float32Array;
  size: Float32Array;
  n: number;
}

/** Fumées, éclairs, traçantes, obus en vol et cratères. */
export class Effects {
  readonly group = new Group();
  // Particules : position, vitesse, gravité, âge, durée, tailles, couleur, opacité
  private px = new Float32Array(MAX);
  private py = new Float32Array(MAX);
  private pz = new Float32Array(MAX);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private vz = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private age = new Float32Array(MAX).fill(1);
  private life = new Float32Array(MAX).fill(0);
  private s0 = new Float32Array(MAX);
  private s1 = new Float32Array(MAX);
  private rgb = new Float32Array(MAX * 3);
  private alpha = new Float32Array(MAX);
  private glow = new Uint8Array(MAX);
  private cursor = 0;
  private soft: Layer;
  private bright: Layer;

  private tracers: InstancedMesh;
  private tr: { x: number; y: number; z: number; dx: number; dy: number; dz: number; len: number; t: number; dur: number }[] = [];
  private shells: InstancedModel;
  private sh: { x: number; y: number; z: number; tx: number; ty: number; tz: number; t: number; dur: number; arc: number; heavy: boolean; trail: 'none' | 'thin' | 'rocket'; bomb: boolean; target?: number }[] = [];
  private craters: InstancedModel;
  private cr: { x: number; y: number; z: number; s: number; a: number }[] = [];
  private crNext = 0;

  constructor(
    model: Material,
    private heightAt: (x: number, y: number) => number,
    /** Position actuelle d'une cible, pour les missiles qui la suivent. */
    private locate: (id: number) => { x: number; y: number; z: number } | null,
  ) {
    this.soft = this.makeLayer(false);
    this.bright = this.makeLayer(true);
    this.tracers = new InstancedMesh(
      new BoxGeometry(1, 0.035, 0.035),
      new MeshBasicMaterial({ color: col('#ffdf9a'), transparent: true, opacity: 0.85 }),
      MAX_TRACERS,
    );
    this.tracers.instanceMatrix.setUsage(DynamicDrawUsage);
    this.tracers.frustumCulled = false;
    this.group.add(this.tracers);
    this.shells = new InstancedModel(this.group, shellGeometry(), model, 64);
    const b = new ModelBuilder();
    b.cyl(0.85, 1.15, 0.12, 9, 0, -0.03, 0, '#5b4630');
    b.cyl(0.72, 0.5, 0.02, 9, 0, 0.085, 0, '#33271b');
    this.craters = new InstancedModel(this.group, b.build(), model, MAX_CRATERS, false, true);
  }

  private makeLayer(additive: boolean): Layer {
    const geo = new BufferGeometry();
    const pos = new Float32Array(MAX * 3);
    const color = new Float32Array(MAX * 4);
    const size = new Float32Array(MAX);
    for (const [name, arr, n] of [
      ['position', pos, 3],
      ['aColor', color, 4],
      ['aSize', size, 1],
    ] as const) {
      const a = new BufferAttribute(arr, n);
      a.setUsage(DynamicDrawUsage);
      geo.setAttribute(name, a);
    }
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
      uniforms: { uScale: { value: 500 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
        void main() {
          vC = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          if (r > 1.0) discard;
          gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - r * r));
          #include <colorspace_fragment>
        }`,
    });
    const points = new Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = additive ? 6 : 5;
    this.group.add(points);
    return { points, geo, pos, color, size, n: 0 };
  }

  setScale(pixels: number): void {
    (this.soft.points.material as ShaderMaterial).uniforms.uScale.value = pixels;
    (this.bright.points.material as ShaderMaterial).uniforms.uScale.value = pixels;
  }

  private spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, css: string, alpha: number, grav = 0, glow = false,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.grav[i] = grav;
    this.age[i] = 0;
    this.life[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    const c = col(css);
    this.rgb[i * 3] = c.r;
    this.rgb[i * 3 + 1] = c.g;
    this.rgb[i * 3 + 2] = c.b;
    this.alpha[i] = alpha;
    this.glow[i] = glow ? 1 : 0;
  }

  /** `up` : altitude du tireur. */
  muzzle(x: number, z: number, dx: number, dz: number, big: boolean, up = 0): void {
    const y = this.heightAt(x, z) + up + (big ? 0.6 : 0.5);
    const r = big ? 1 : 0.55;
    const mx = x + dx * r;
    const mz = z + dz * r;
    this.spawn(mx, y, mz, 0, 0, 0, big ? 0.12 : 0.07, big ? 1.1 : 0.45, big ? 0.7 : 0.3, '#ffcf70', 1, 0, true);
    if (big) {
      for (let k = 0; k < 6; k++) {
        this.spawn(mx, y, mz, dx * (1 + k * 0.5) + rnd(0.4), 0.3 + rnd(0.2), dz * (1 + k * 0.5) + rnd(0.4), 0.9 + Math.random() * 0.6, 0.3, 1.1, '#cfc6b4', 0.4);
      }
    } else if (Math.random() < 0.3) {
      this.spawn(mx, y, mz, dx * 0.4, 0.35, dz * 0.4, 0.6, 0.15, 0.45, '#d5cdbb', 0.3);
    }
  }

  tracer(x: number, z: number, tx: number, tz: number, up = 0, tup = 0): void {
    if (this.tr.length >= MAX_TRACERS) return;
    const y = this.heightAt(x, z) + up + 0.5;
    const ty = this.heightAt(tx, tz) + tup + 0.4;
    const dx = tx - x + rnd(0.25);
    const dy = ty - y;
    const dz = tz - z + rnd(0.25);
    const len = Math.hypot(dx, dy, dz) || 1;
    this.tr.push({ x, y, z, dx: dx / len, dy: dy / len, dz: dz / len, len, t: 0, dur: len / 55 });
  }

  shell(x: number, z: number, tx: number, tz: number, seconds: number, heavy: boolean, rocket = false, up = 0): void {
    const d = Math.hypot(tx - x, tz - z) || 1;
    this.sh.push({
      x,
      y: this.heightAt(x, z) + up + 0.7,
      z,
      tx,
      ty: this.heightAt(tx, tz),
      tz,
      t: 0,
      dur: Math.max(0.05, seconds),
      // Une roquette de saturation part haut ; un tir tendu, presque droit.
      arc: heavy ? d * 0.22 : rocket && up === 0 && d > 6.5 ? d * 0.2 : up > 0 ? 0 : 0.15,
      heavy,
      trail: rocket ? 'rocket' : heavy ? 'thin' : 'none',
      bomb: false,
    });
    if (!rocket) return;
    // Souffle arrière du lance-roquettes.
    const y = this.heightAt(x, z) + up + 0.75;
    for (let k = 0; k < 5; k++) {
      const v = 1.2 + k * 0.6;
      this.spawn(x - ((tx - x) / d) * 0.5, y, z - ((tz - z) / d) * 0.5, (-(tx - x) / d) * v, 0.2, (-(tz - z) / d) * v, 0.8, 0.25, 0.9, '#cfc6b4', 0.45);
    }
  }

  /** Missile guidé : suit sa cible jusqu'à l'impact. `up` : altitude du tireur. */
  missile(x: number, z: number, up: number, target: number, tx: number, tz: number, tup: number, seconds: number): void {
    const y = this.heightAt(x, z) + up + 0.7;
    const d = Math.hypot(tx - x, tz - z) || 1;
    const dx = (tx - x) / d;
    const dz = (tz - z) / d;
    this.sh.push({ x, y, z, tx, ty: this.heightAt(tx, tz) + tup + 0.4, tz, t: 0, dur: Math.max(0.1, seconds), arc: up + tup > 0 ? 0 : d * 0.07, heavy: true, trail: 'rocket', bomb: false, target });
    this.spawn(x + dx * 0.4, y, z + dz * 0.4, 0, 0, 0, 0.14, 0.9, 0.5, '#ffcf70', 1, 0, true);
    for (let k = 0; k < 5; k++) {
      const v = 1 + k * 0.6;
      this.spawn(x - dx * 0.4, y, z - dz * 0.4, -dx * v + rnd(0.2), 0.2, -dz * v + rnd(0.2), 0.9, 0.25, 0.9, '#d8d0be', 0.4);
    }
  }

  /** Départ d'un missile de croisière : flamme et gros nuage au pied de la rampe. */
  liftoff(x: number, z: number): void {
    const y = this.heightAt(x, z);
    this.spawn(x, y + 0.8, z, 0, 0, 0, 0.3, 2.4, 1.4, '#ffcf70', 1, 0, true);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 6.28;
      const v = 0.8 + Math.random();
      this.spawn(x, y + 0.4, z, Math.cos(a) * v, 0.5 + Math.random() * 0.6, Math.sin(a) * v, 1.6 + Math.random(), 0.6, 1.9, k % 3 ? '#ded7c8' : '#b8ae9c', 0.6);
    }
  }

  /** Flamme et fine traînée d'un missile en vol. */
  jet(x: number, y: number, z: number): void {
    this.spawn(x, y, z, 0, 0, 0, 0.07, 0.4, 0.2, '#ffb04a', 1, 0, true);
    if (Math.random() < 0.6) this.spawn(x, y, z, rnd(0.08), 0.05, rnd(0.08), 0.9, 0.16, 0.5, '#e6e0d2', 0.45);
  }

  /** Colonne de feu et de fumée derrière un gros missile qui monte. `ground` : le jet frappe encore le sol. */
  plume(x: number, y: number, z: number, ground: boolean): void {
    this.spawn(x, y, z, 0, -2, 0, 0.12, 1.5, 0.7, '#ffd27a', 1, 0, true);
    this.spawn(x + rnd(0.12), y - 0.5, z + rnd(0.12), rnd(0.3), 0.1, rnd(0.3), 2.6 + Math.random(), 0.55, 1.7, Math.random() < 0.5 ? '#efe9db' : '#d3cbbb', 0.62);
    if (!ground) return;
    const a = Math.random() * 6.28;
    this.spawn(x, this.heightAt(x, z) + 0.3, z, Math.cos(a) * 3, 0.4, Math.sin(a) * 3, 1.7, 0.7, 2.3, '#d9d0bf', 0.55);
  }

  /** Ogive qui rentre dans l'atmosphère. */
  reentry(x: number, y: number, z: number): void {
    this.spawn(x, y, z, 0, 0, 0, 0.1, 2.1, 1.2, '#fff0c4', 1, 0, true);
    this.spawn(x + rnd(0.1), y, z + rnd(0.1), 0, 0, 0, 0.9, 0.95, 0.15, '#ff9a48', 0.8, 0, true);
    this.spawn(x, y, z, rnd(0.2), 0, rnd(0.2), 1.6, 0.4, 1, '#e9e2d3', 0.5);
  }

  /** Antimissile et missile se rencontrent en altitude. */
  skyburst(x: number, y: number, z: number): void {
    this.spawn(x, y, z, 0, 0, 0, 0.35, 7, 4, '#fff6dc', 1, 0, true);
    this.spawn(x, y, z, 0, 0, 0, 0.8, 3, 6.5, '#ffb45c', 0.8, 0, true);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * 6.28;
      const v = 4 + Math.random() * 4;
      this.spawn(x, y, z, Math.cos(a) * v, rnd(3), Math.sin(a) * v, 0.9 + Math.random() * 0.8, 0.4, 0.08, '#ffd27a', 1, 5, true);
      if (k % 2) this.spawn(x, y, z, Math.cos(a) * v * 0.25, rnd(0.7), Math.sin(a) * v * 0.25, 2.4 + Math.random(), 0.9, 2.6, '#cfc8ba', 0.55);
    }
  }

  /** Éclair et mur de poussière d'une très grosse explosion. */
  blastWave(x: number, z: number): void {
    const y = this.heightAt(x, z);
    this.spawn(x, y + 1.5, z, 0, 0, 0, 0.7, 24, 15, '#fff8e2', 1, 0, true);
    this.spawn(x, y + 1.5, z, 0, 1, 0, 1.6, 15, 9, '#ffb45c', 0.8, 0, true);
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * 6.28;
      const v = 7 + Math.random() * 2;
      this.spawn(x + Math.cos(a), y + 0.4, z + Math.sin(a), Math.cos(a) * v, 0.5, Math.sin(a) * v, 1.3 + Math.random() * 0.5, 1.1, 3, k % 3 ? '#cbb893' : '#9d8c70', 0.6);
    }
  }

  /** Cendre qui retombe et brume jaunâtre d'une zone dangereuse. */
  ash(x: number, z: number): void {
    const y = this.heightAt(x, z);
    if (Math.random() < 0.45) this.spawn(x, y + 0.3, z, 0.25, 0.12, rnd(0.15), 3 + Math.random() * 2, 1.4, 2.8, '#c2c95a', 0.16);
    else this.spawn(x, y + 3 + Math.random() * 2, z, 0.3, -0.9, rnd(0.2), 3, 0.09, 0.07, '#4a453c', 0.85);
  }

  /** Protection active : gerbe d'éclats entre le char et le projectile. */
  intercept(x: number, y: number, z: number): void {
    this.spawn(x, y, z, 0, 0, 0, 0.18, 2.2, 1, '#fff2c0', 1, 0, true);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.28;
      this.spawn(x, y, z, Math.cos(a) * 5, 1 + Math.random() * 2, Math.sin(a) * 5, 0.28, 0.2, 0.05, '#ffd27a', 1, 4, true);
    }
    for (let k = 0; k < 4; k++) this.spawn(x, y, z, rnd(1), 0.6, rnd(1), 0.8, 0.4, 1.3, '#b9b3a6', 0.5);
  }

  /** Radio brouillée : petits éclairs bleutés autour de l'engin. */
  jammed(x: number, y: number, z: number): void {
    this.spawn(x + rnd(0.35), y + rnd(0.2), z + rnd(0.35), 0, 0.3, 0, 0.16, 0.3, 0.1, '#9fdcff', 1, 0, true);
  }

  /** Bombe larguée d'une altitude `up`. */
  bomb(x: number, z: number, up: number, tx: number, tz: number, seconds: number): void {
    const ty = this.heightAt(tx, tz);
    this.sh.push({ x, y: this.heightAt(x, z) + up, z, tx, ty, tz, t: 0, dur: Math.max(0.1, seconds), arc: 0, heavy: true, trail: 'none', bomb: true });
  }

  /** Éclat noir d'un obus antiaérien. */
  flakBurst(x: number, z: number, up: number): void {
    const px = x + rnd(0.8);
    const py = this.heightAt(x, z) + up + rnd(0.6);
    const pz = z + rnd(0.8);
    this.spawn(px, py, pz, 0, 0, 0, 0.1, 0.6, 0.3, '#ffc873', 1, 0, true);
    this.spawn(px, py, pz, 0.15, 0.1, 0, 1.1, 0.3, 0.75, '#2e2a26', 0.7);
  }

  /** Avion touché en vol. */
  airburst(x: number, y: number, z: number): void {
    this.spawn(x, y, z, 0, 0, 0, 0.2, 1.6, 0.9, '#ffd98c', 1, 0, true);
    for (let k = 0; k < 7; k++) this.spawn(x, y, z, rnd(1.6), rnd(1), rnd(1.6), 1 + Math.random() * 0.6, 0.35, 1.1, k % 2 ? '#3a3530' : '#6d5c47', 0.6);
    this.spark(x, y, z);
  }

  explosion(x: number, z: number, heavy: boolean): void {
    const y = this.heightAt(x, z);
    const n = heavy ? 1 : 0.5;
    this.spawn(x, y + 0.4, z, 0, 0, 0, 0.16, 2.6 * n, 1.8 * n, '#ffd98c', 1, 0, true);
    this.spawn(x, y + 0.5, z, 0, 0.6, 0, 0.32, 1.7 * n, 2.6 * n, '#ff8a3a', 0.8, 0, true);
    for (let k = 0; k < (heavy ? 12 : 5); k++) {
      const a = Math.random() * 6.28;
      const s = 1 + Math.random() * 2.4;
      this.spawn(x, y + 0.2, z, Math.cos(a) * s * 0.7, 2.5 + Math.random() * 3.5 * n, Math.sin(a) * s * 0.7, 0.7 + Math.random() * 0.4, 0.22, 0.12, '#4b3a26', 1, 9);
    }
    for (let k = 0; k < (heavy ? 8 : 3); k++) {
      this.spawn(x + rnd(0.5), y + 0.3, z + rnd(0.5), rnd(0.6), 0.8 + Math.random() * 0.9, rnd(0.6), 1.3 + Math.random(), 0.7 * n, 2 * n, k % 2 ? '#6d5c47' : '#8b7f6d', 0.6);
    }
    if (heavy) this.crater(x, z, 0.55 + Math.random() * 0.35);
  }

  crater(x: number, z: number, s: number): void {
    const c = { x, y: this.heightAt(x, z), z, s, a: Math.random() * 6.28 };
    if (this.cr.length < MAX_CRATERS) this.cr.push(c);
    else this.cr[this.crNext] = c;
    this.crNext = (this.crNext + 1) % MAX_CRATERS;
    this.drawCraters();
  }

  private drawCraters(): void {
    this.craters.begin();
    for (const c of this.cr) this.craters.push(c.x, c.y, c.z, Math.cos(c.a), Math.sin(c.a), c.s, 1, c.s, 1, 1, 1, 1);
    this.craters.end();
  }

  collapse(x: number, z: number, size: number): void {
    const y = this.heightAt(x, z);
    for (let k = 0; k < 10 * size; k++) {
      this.spawn(x + rnd(size), y + Math.random(), z + rnd(size), rnd(1), 0.5 + Math.random() * 1.4, rnd(1), 1.6 + Math.random() * 1.2, 0.9, 2.6, k % 3 ? '#a3957d' : '#5f564a', 0.7);
    }
    for (let k = 0; k < size; k++) this.explosion(x + rnd(size), z + rnd(size), true);
  }

  smoke(x: number, y: number, z: number, dark: boolean, size = 1): void {
    this.spawn(x + rnd(0.1), y, z + rnd(0.1), 0.25 + rnd(0.1), 0.8, -0.12 + rnd(0.1), 2.4 + Math.random(), 0.3 * size, 1.3 * size, dark ? '#3a3530' : '#b9b3a6', dark ? 0.55 : 0.35);
  }

  fire(x: number, y: number, z: number): void {
    this.spawn(x + rnd(0.3), y, z + rnd(0.3), 0.1, 1.1, 0, 0.45, 0.6, 0.15, '#ff9238', 0.85, 0, true);
  }

  /** Flamme d'une torchère, au bout de sa cheminée. */
  flare(x: number, y: number, z: number): void {
    this.spawn(x + rnd(0.04), y, z + rnd(0.04), 0.35, 0.9, -0.1, 0.4 + Math.random() * 0.2, 0.34, 0.08, Math.random() < 0.4 ? '#ffd27a' : '#ff8a3a', 0.9, 0, true);
  }

  dust(x: number, z: number): void {
    this.spawn(x + rnd(0.2), this.heightAt(x, z) + 0.1, z + rnd(0.2), rnd(0.2), 0.3, rnd(0.2), 0.9, 0.2, 0.75, '#a08a63', 0.3);
  }

  spark(x: number, y: number, z: number): void {
    for (let k = 0; k < 3; k++) this.spawn(x, y, z, rnd(1.4), 1 + Math.random(), rnd(1.4), 0.3, 0.12, 0.05, '#ffd27a', 1, 6, true);
  }

  update(dt: number): void {
    this.soft.n = 0;
    this.bright.n = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.age[i] >= this.life[i]) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      this.vy[i] -= this.grav[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const k = this.age[i] / this.life[i];
      const l = this.glow[i] ? this.bright : this.soft;
      const n = l.n++;
      l.pos[n * 3] = this.px[i];
      l.pos[n * 3 + 1] = this.py[i];
      l.pos[n * 3 + 2] = this.pz[i];
      l.color[n * 4] = this.rgb[i * 3];
      l.color[n * 4 + 1] = this.rgb[i * 3 + 1];
      l.color[n * 4 + 2] = this.rgb[i * 3 + 2];
      l.color[n * 4 + 3] = this.alpha[i] * (1 - k);
      l.size[n] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
    }
    for (const l of [this.soft, this.bright]) {
      l.geo.setDrawRange(0, l.n);
      for (const a of ['position', 'aColor', 'aSize']) l.geo.getAttribute(a).needsUpdate = true;
    }
    this.updateTracers(dt);
    this.updateShells(dt);
  }

  private updateTracers(dt: number): void {
    const m = new Matrix4();
    const q = new Quaternion();
    const X = new Vector3(1, 0, 0);
    const dir = new Vector3();
    const p = new Vector3();
    const s = new Vector3();
    let n = 0;
    this.tr = this.tr.filter((t) => (t.t += dt) < t.dur + 0.05);
    for (const t of this.tr) {
      const head = Math.min(t.len, (t.t / t.dur) * t.len);
      const tail = Math.max(0, head - 1.4);
      if (head - tail < 0.05) continue;
      dir.set(t.dx, t.dy, t.dz);
      q.setFromUnitVectors(X, dir);
      const mid = (head + tail) / 2;
      p.set(t.x + t.dx * mid, t.y + t.dy * mid, t.z + t.dz * mid);
      s.set(head - tail, 1, 1);
      this.tracers.setMatrixAt(n++, m.compose(p, q, s));
    }
    this.tracers.count = n;
    this.tracers.visible = n > 0;
    this.tracers.instanceMatrix.needsUpdate = true;
  }

  private updateShells(dt: number): void {
    this.shells.begin();
    this.sh = this.sh.filter((s) => (s.t += dt) < s.dur);
    for (const s of this.sh) {
      const k = s.t / s.dur;
      const prey = s.target ? this.locate(s.target) : null;
      if (prey) {
        s.tx = prey.x;
        s.ty = prey.y;
        s.tz = prey.z;
      }
      const x = s.x + (s.tx - s.x) * k;
      const z = s.z + (s.tz - s.z) * k;
      const y = s.y + (s.ty - s.y) * (s.bomb ? k * k : k) + s.arc * 4 * k * (1 - k);
      const dx = s.tx - s.x;
      const dz = s.tz - s.z;
      const d = Math.hypot(dx, dz) || 1;
      const slope = ((s.ty - s.y) * (s.bomb ? 2 * k : 1) + s.arc * 4 * (1 - 2 * k)) / d;
      const size = s.bomb ? 1.9 : s.target ? 1.7 : s.heavy ? 1.25 : s.trail === 'rocket' ? 1 : 0.7;
      this.shells.push(x, y, z, dx / d, dz / d, size, size, size, 1, 1, 1, 1, 0, 0, 0, 0, Math.atan(slope));
      if (s.target) {
        const bx = x - (dx / d) * 0.3;
        const bz = z - (dz / d) * 0.3;
        this.spawn(bx, y, bz, 0, 0, 0, 0.07, 0.42, 0.25, '#ffb04a', 1, 0, true);
        this.spawn(bx, y, bz, rnd(0.08), 0.08, rnd(0.08), 1.1, 0.2, 0.6, '#ece6d6', 0.6);
      } else if (s.trail === 'rocket') this.spawn(x, y, z, rnd(0.1), 0.1, rnd(0.1), 0.6, 0.16, 0.5, '#d8d0be', 0.5);
      if (s.trail === 'thin' && Math.random() < 0.35) this.spawn(x, y, z, 0, 0.05, 0, 0.5, 0.12, 0.35, '#cfc8ba', 0.3);
    }
    this.shells.end();
  }
}

const rnd = (r: number): number => (Math.random() * 2 - 1) * r;

import { BufferGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, BufferAttribute, type Material } from 'three';
import type { FalloutView, Snapshot, StrikeView } from '../sim/snapshot';
import { ModelBuilder, PART } from './builder';
import type { Effects } from './effects';
import { InstancedModel } from './instanced';
import { col } from './palette';
import { COAT, CONCRETE, DARK, GLASS, GREY, GREY_DARK, NATO, NATO_DARK, STEEL } from './parts';

/** Missile intercontinental : bâtiments, vol, explosion et retombées. */

const YELLOW = '#e3b63a';
const RED = '#d8402c';
const SHELL = '#e9e7dd';

/** Bandes jaunes et noires le long d'un bord. */
function hazard(b: ModelBuilder, len: number, x: number, y: number, z: number, ry = 0): void {
  const n = Math.round(len / 0.14);
  const w = len / n;
  for (let i = 0; i < n; i++) {
    const d = -len / 2 + w * (i + 0.5);
    b.box(w, 0.045, 0.09, x + Math.cos(ry) * d, y, z - Math.sin(ry) * d, i % 2 ? DARK : YELLOW, { ry });
  }
}

export const strategicBuildings = {
  icbm(b: ModelBuilder): void {
    b.box(2.86, 0.7, 2.86, 0, -0.62, 0, '#7f7b66');
    b.box(2.72, 0.05, 2.72, 0, 0.08, 0, CONCRETE);
    // Puits de béton, margelle rayée
    const [px, pz] = [-0.28, -0.22];
    b.cyl(0.78, 0.86, 0.22, 16, px, 0.12, pz, '#b9b6a8');
    b.cyl(0.6, 0.6, 0.02, 16, px, 0.335, pz, '#15120e');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      b.box(0.09, 0.03, 0.25, px + Math.cos(a) * 0.7, 0.335, pz + Math.sin(a) * 0.7, i % 2 ? DARK : YELLOW, { ry: -a });
    }
    // Les deux vantaux, écartés sur leurs rails
    for (const s of [-1, 1]) {
      b.box(0.62, 0.17, 1.24, px + s * 1.06, 0.33, pz, s < 0 ? '#8f9184' : '#9a9c8e', { team: 0.35 });
      b.box(0.5, 0.05, 1.08, px + s * 1.06, 0.5, pz, GREY_DARK);
      for (const z of [-0.72, 0.72]) b.box(0.95, 0.06, 0.07, px + s * 0.98, 0.13, pz + z, STEEL);
    }
    // Le missile, visible seulement quand il est armé
    const load = { part: PART.cargo, pivot: [px, 0.3, pz] as [number, number, number] };
    b.cyl(0.3, 0.3, 0.5, 12, px, 0.3, pz, SHELL, load);
    b.cyl(0.306, 0.306, 0.12, 12, px, 0.56, pz, COAT, { ...load, team: 1 });
    b.cyl(0.13, 0.3, 0.36, 12, px, 0.8, pz, SHELL, load);
    b.cone(0.13, 0.2, 12, px, 1.16, pz, RED, load);
    // Poste de tir enterré : talus, porte blindée, antennes
    b.box(1.1, 0.46, 0.66, 0.62, 0.08, 0.98, NATO, { team: 0.4 });
    b.box(1.2, 0.1, 0.76, 0.62, 0.54, 0.98, NATO_DARK);
    b.box(0.26, 0.34, 0.04, 0.4, 0.1, 1.32, STEEL);
    b.box(0.34, 0.1, 0.03, 0.86, 0.34, 1.32, GLASS);
    b.cyl(0.015, 0.02, 1.1, 4, 1.02, 0.6, 0.84, STEEL);
    b.cyl(0.26, 0.1, 0.1, 10, 0.4, 0.72, 0.9, '#e6e6de', { rz: -0.5 });
    b.cyl(0.03, 0.04, 0.16, 5, 0.44, 0.62, 0.9, STEEL);
    // Évents, clôture et feux rouges
    for (const x of [-1.12, -0.82]) {
      b.cyl(0.08, 0.08, 0.3, 7, x, 0.12, 1.06, GREY);
      b.cyl(0.13, 0.13, 0.06, 7, x, 0.42, 1.06, GREY_DARK);
    }
    hazard(b, 2.4, -0.05, 0.12, 1.36);
    hazard(b, 2.4, 1.36, 0.12, -0.05, Math.PI / 2);
    for (const [x, z] of [
      [-1.34, -1.34],
      [1.34, -1.34],
      [-1.34, 1.34],
      [1.34, 1.34],
    ]) {
      b.box(0.05, 0.62, 0.05, x, 0.08, z, DARK);
      b.box(0.11, 0.08, 0.11, x, 0.7, z, '#ff4a34');
    }
    for (const [x, z, w, d] of [
      [0, -1.34, 2.64, 0.02],
      [-1.34, 0, 0.02, 2.64],
    ])
      for (const h of [0.28, 0.46]) b.box(w, 0.018, d, x, h, z, STEEL);
  },
  abm(b: ModelBuilder): void {
    b.box(1.88, 0.7, 1.88, 0, -0.62, 0, '#7c7a64');
    b.box(1.78, 0.05, 1.78, 0, 0.08, 0, CONCRETE);
    // Pyramide tronquée : un radar à antenne plate sur chaque face
    const [px, pz] = [-0.2, -0.24];
    b.cyl(0.52, 0.94, 0.98, 4, px, 0.12, pz, '#b4b3a6', { ry: Math.PI / 4 });
    b.cyl(0.46, 0.53, 0.07, 4, px, 1.1, pz, GREY_DARK, { ry: Math.PI / 4, team: 0.7 });
    const slope = 0.297;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const r = 0.535;
      // Disque plaqué sur la face inclinée
      if (i % 2 === 0) b.cyl(0.25, 0.25, 0.03, 14, px, 0.58, pz + Math.cos(a) * r, SHELL, { rx: Math.cos(a) * (Math.PI / 2 - slope) });
      else b.cyl(0.25, 0.25, 0.03, 14, px + Math.sin(a) * r, 0.58, pz, SHELL, { rz: -Math.sin(a) * (Math.PI / 2 - slope) });
      if (i % 2 === 0) b.cyl(0.17, 0.17, 0.04, 14, px, 0.575, pz + Math.cos(a) * r, COAT, { rx: Math.cos(a) * (Math.PI / 2 - slope), team: 0.8 });
      else b.cyl(0.17, 0.17, 0.04, 14, px + Math.sin(a) * r, 0.575, pz, COAT, { rz: -Math.sin(a) * (Math.PI / 2 - slope), team: 0.8 });
    }
    // Quatre intercepteurs coniques dans leurs puits
    for (const [x, z] of [
      [0.66, 0.66],
      [0.66, 0.2],
      [0.2, 0.7],
      [-0.26, 0.7],
    ]) {
      b.cyl(0.18, 0.2, 0.14, 9, x, 0.12, z, NATO_DARK);
      b.cone(0.12, 0.62, 9, x, 0.2, z, SHELL);
      b.cyl(0.085, 0.1, 0.07, 9, x, 0.3, z, RED);
    }
    b.box(0.34, 0.3, 0.3, 0.66, 0.1, -0.62, NATO, { team: 0.5 });
    b.box(0.1, 0.08, 0.1, px, 1.17, pz, '#ff4a34');
  },
};

/** Le missile seul, nez vers l'avant (axe x). */
function missileGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  const up = { rz: -Math.PI / 2 };
  b.tube(0.3, 1.9, 12, -0.2, 0, 0, SHELL);
  b.tube(0.306, 0.16, 12, 0.3, 0, 0, COAT, { team: 1 });
  b.tube(0.306, 0.1, 12, -0.55, 0, 0, DARK);
  b.cyl(0.13, 0.3, 0.42, 12, 0.96, -0.21, 0, SHELL, up);
  b.cone(0.13, 0.24, 12, 1.29, -0.12, 0, RED, up);
  b.cyl(0.18, 0.26, 0.22, 10, -1.26, -0.11, 0, DARK, up);
  for (const s of [-1, 1]) {
    b.box(0.36, 0.03, 0.36, -0.94, -0.015, s * 0.4, GREY);
    b.box(0.36, 0.36, 0.03, -0.94, s * 0.4 - 0.18, 0, GREY);
  }
  return b.build();
}

/** Boule à facettes, plus claire dessus que dessous : elle se passe d'éclairage. */
function puffGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const v = 0.74 + y * 0.26 - x * 0.08;
    c.fill(v, i * 3, i * 3 + 9);
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return g;
}

const PUFFS = 64;
const MAX_CLOUDS = 5;
/** Vie du champignon, en secondes. */
const CLOUD = 13;
const TMP = new Color();
const M4 = new Matrix4();
/** Altitude où l'antimissile rencontre sa cible. */
const MEET = 13;
const TOP = 46;

/** Pour chaque boule : sa place dans la tige ou le chapeau, et sa taille. */
const LAYOUT = Array.from({ length: PUFFS }, (_, i) => {
  const cap = i >= 22;
  const a = i * 2.39996;
  if (!cap) return { cap, x: Math.cos(a) * 0.35, z: Math.sin(a) * 0.35, y: i / 22, r: 0.95 + ((i * 7) % 5) * 0.07, spin: 0 };
  // Chapeau : un tore épais et un dôme.
  const k = (i - 22) / (PUFFS - 22);
  const ring = Math.sqrt(k);
  return { cap, x: Math.cos(a) * ring, z: Math.sin(a) * ring, y: 0.55 * Math.sqrt(1 - ring * ring * 0.85), r: 1.5 - ring * 0.35 + ((i * 5) % 7) * 0.04, spin: a };
});

interface Cloud {
  x: number;
  z: number;
  t: number;
  size: number;
}

const ease = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export class Strategic {
  readonly group = new Group();
  strikes: StrikeView[] = [];
  fallout: FalloutView[] = [];
  /** Violence du souffle à l'écran, de 0 à 1, à amortir par la caméra. */
  shake = 0;

  private missiles: InstancedModel;
  private puffs: InstancedMesh;
  private clouds: Cloud[] = [];
  private fires: { x: number; z: number; at: number }[] = [];
  private rising: { x: number; z: number; t: number; owner: number }[] = [];
  private darts: { x: number; z: number; tx: number; tz: number; t: number; dur: number }[] = [];
  private burnt = new Set<string>();

  constructor(
    model: Material,
    private effects: Effects,
    private heightAt: (x: number, y: number) => number,
    /** Noircit le sol et brûle les arbres. */
    private scorch: (x: number, y: number, r: number) => void,
  ) {
    this.missiles = new InstancedModel(this.group, missileGeometry(), model, 8, true);
    this.puffs = new InstancedMesh(puffGeometry(), new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1 }), PUFFS * MAX_CLOUDS);
    this.puffs.instanceMatrix.setUsage(DynamicDrawUsage);
    this.puffs.setColorAt(0, col('#ffffff'));
    this.puffs.frustumCulled = false;
    this.puffs.visible = false;
    this.group.add(this.puffs);
  }

  apply(s: Snapshot, interval: number): void {
    this.strikes = s.strikes;
    this.fallout = s.fallout;
    for (const f of s.fallout) {
      const key = `${f.x.toFixed(2)};${f.y.toFixed(2)}`;
      if (this.burnt.has(key)) continue;
      this.burnt.add(key);
      this.scorch(f.x, f.y, f.r);
    }
    for (const e of s.events) {
      if (e.t === 'abm') this.darts.push({ x: e.x, z: e.y, tx: e.tx, tz: e.ty, t: 0, dur: (e.ticks * interval) / 1000 });
      if (e.t !== 'icbm') continue;
      if (e.stage === 'launch') {
        this.rising.push({ x: e.sx, z: e.sy, t: 0, owner: e.owner });
        for (let k = 0; k < 3; k++) this.effects.liftoff(e.sx + (k - 1) * 0.7, e.sy + (k % 2) * 0.8);
      } else if (e.stage === 'hit') this.blast(e.x, e.y);
      else this.effects.skyburst(e.x, this.heightAt(e.x, e.y) + MEET, e.y);
    }
  }

  private blast(x: number, z: number): void {
    if (this.clouds.length >= MAX_CLOUDS) this.clouds.shift();
    this.clouds.push({ x, z, t: 0, size: 1 });
    this.shake = 1;
    // Le souffle met le feu de proche en proche.
    for (let k = 0; k < 34; k++) {
      const a = Math.random() * 6.28;
      const d = Math.sqrt(Math.random()) * 8.4;
      this.fires.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, at: 0.12 + d * 0.07 });
    }
    this.effects.blastWave(x, z);
  }

  /** `alpha` : avancée entre deux états du moteur. */
  update(dt: number, alpha: number, teams: Color[]): void {
    this.missiles.begin();
    this.rising = this.rising.filter((r) => (r.t += dt) < 5);
    for (const r of this.rising) {
      const y = this.heightAt(r.x, r.z) + 1 + 0.6 * r.t + 1.7 * r.t * r.t;
      this.push(r.x, y, r.z, 1, 0, Math.PI / 2, teams[r.owner]);
      this.effects.plume(r.x, y - 1.4, r.z, r.t < 1.6);
    }
    for (const s of this.strikes) {
      // Retour dans le ciel : les deux dernières secondes.
      const left = s.left - Math.min(1, alpha);
      if (left > 44 || left <= 0) continue;
      const dx = s.x - s.sx;
      const dz = s.y - s.sy;
      const d = Math.hypot(dx, dz) || 1;
      const k = left / 44;
      const low = s.met ? MEET : 0.6;
      const back = k * 15;
      const [x, z] = [s.x - (dx / d) * back, s.y - (dz / d) * back];
      const y = this.heightAt(s.x, s.y) + low + (TOP - low) * k;
      this.push(x, y, z, dx / d, dz / d, -Math.atan2(TOP - low, 15), teams[s.owner]);
      this.effects.reentry(x, y, z);
    }
    this.missiles.end();
    this.darts = this.darts.filter((s) => (s.t += dt) < s.dur);
    for (const s of this.darts) {
      const k = s.t / s.dur;
      const e = k * k;
      const y0 = this.heightAt(s.x, s.z) + 0.8;
      this.effects.plume(s.x + (s.tx - s.x) * e, y0 + (MEET - 0.8) * k, s.z + (s.tz - s.z) * e, false);
    }
    this.fires = this.fires.filter((f) => {
      f.at -= dt;
      if (f.at <= 0) this.effects.explosion(f.x, f.z, Math.random() < 0.4);
      return f.at > 0;
    });
    // Cendres et brume tant que la zone est dangereuse.
    for (const f of this.fallout) {
      const n = dt * 26 * Math.min(1, f.left / 300);
      for (let k = Math.random() < n % 1 ? Math.floor(n) + 1 : Math.floor(n); k > 0; k--) {
        const a = Math.random() * 6.28;
        const d = Math.sqrt(Math.random()) * f.r;
        this.effects.ash(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d);
      }
    }
    this.shake = Math.max(0, this.shake - dt * 0.8);
    this.drawClouds(dt);
  }

  private push(x: number, y: number, z: number, dx: number, dz: number, roll: number, t: Color): void {
    this.missiles.push(x, y, z, dx, dz, 1, 1, 1, t.r, t.g, t.b, 1, 0, 0, 0, 0, roll);
  }

  private drawClouds(dt: number): void {
    this.clouds = this.clouds.filter((c) => (c.t += dt) < CLOUD);
    let n = 0;
    for (const c of this.clouds) {
      const ground = this.heightAt(c.x, c.z);
      const rise = ease(c.t / 5);
      const wide = 0.35 + 0.65 * ease((c.t - 0.3) / 5.5);
      // En fin de vie, chaque boule rétrécit : pas de transparence à trier.
      const fade = Math.min(1, (CLOUD - c.t) / 4.5);
      const heat = Math.max(0, 1 - c.t / 3.2);
      const top = 1.2 + 7.2 * rise;
      LAYOUT.forEach((p, i) => {
        const wobble = Math.sin(c.t * 1.7 + i * 1.3) * 0.12;
        const drift = Math.max(0, c.t - 5) * 0.16;
        const reach = p.cap ? 4.1 * wide : 0.9 + (1 - rise) * 0.4 + (p.y < 0.15 ? 1.6 * rise : 0);
        const x = c.x + p.x * reach + wobble + drift;
        const z = c.z + p.z * reach + wobble * 0.6 - drift * 0.5;
        const y = ground + (p.cap ? top + p.y * 3 * wide : p.y * top + 0.3);
        const r = p.r * (p.cap ? 0.35 + 1.05 * wide : 0.55 + 0.45 * rise) * Math.max(0, Math.min(1, fade * 1.7 - (i % 7) * 0.1)) * Math.min(1, c.t * 5);
        if (r <= 0.02) return;
        M4.makeRotationY(p.spin + c.t * 0.12).scale({ x: r, y: r * 0.92, z: r } as never).setPosition(x, y, z);
        this.puffs.setMatrixAt(n, M4);
        // Blanc, puis orange, puis brun de cendre ; le dessous du chapeau rougeoie plus longtemps.
        const hot = Math.min(1, heat * (p.cap && p.y < 0.3 ? 1.5 : 1));
        TMP.copy(col(i % 3 === 0 ? '#8d7d6a' : i % 3 === 1 ? '#a3937d' : '#75685a'));
        if (hot > 0) TMP.lerp(col('#ff8a36'), Math.min(1, hot * 1.5));
        if (hot > 0.62) TMP.lerp(col('#fff6d8'), (hot - 0.62) / 0.38);
        this.puffs.setColorAt(n++, TMP);
      });
    }
    this.puffs.count = n;
    this.puffs.visible = n > 0;
    this.puffs.instanceMatrix.needsUpdate = true;
    if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true;
  }
}

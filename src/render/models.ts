import type { BufferGeometry } from 'three';
import type { BuildingKind, UnitKind } from '../sim/data';
import { ModelBuilder, PART } from './builder';

// Teintes tirées des uniformes et du matériel de chaque époque.
const COAT = '#ffffff';
const LEATHER = '#5b4028';
const BOOT = '#33261a';
const SKIN = '#d8a57f';
const STEEL = '#4c5358';
const DARK = '#2e3235';
const WOOD = '#8a6440';
const PLANK = '#a5804f';
const STONE = '#c9bb9a';
const BRICK = '#9a5a41';
const SLATE = '#59636c';
const SAND = '#c3ad7c';
const CONCRETE = '#a7a496';
const CANVAS = '#d9cfb2';
const OLIVE = '#737857';
const OLIVE_DARK = '#565b43';
const TARMAC = '#6f6a5e';
const SKY = '#a9b3ae';
const NATO = '#6d7460';
const NATO_DARK = '#4a5043';
const GREY = '#8d928d';
const GREY_DARK = '#5b6163';
const COMPOSITE = '#2f3436';
const JET = '#8f989b';
const JET_DARK = '#666e72';
const DRONE = '#c3c7c1';

function soldier(b: ModelBuilder, x: number, z: number, opts: { rifle?: boolean; hat?: 'helmet' | 'cap' | 'pot'; crouch?: number; scale?: number } = {}): void {
  const c = opts.crouch ?? 0;
  const leg = 0.3 - c * 0.14;
  b.box(0.12, leg, 0.12, x, 0, z - 0.09, BOOT, { part: PART.legA, pivot: [x, leg, z - 0.09] });
  b.box(0.12, leg, 0.12, x, 0, z + 0.09, BOOT, { part: PART.legB, pivot: [x, leg, z + 0.09] });
  b.box(0.23, 0.16, 0.32, x, leg - 0.05, z, COAT, { team: 0.85 });
  b.box(0.2, 0.26, 0.29, x + c * 0.05, leg + 0.09, z, COAT, { team: 0.95, rz: -c * 0.35 });
  b.box(0.215, 0.045, 0.305, x, leg + 0.08, z, LEATHER);
  const hy = leg + 0.36 - c * 0.03;
  const hx = x + c * 0.1;
  b.box(0.14, 0.14, 0.14, hx + 0.01, hy, z, SKIN);
  if (opts.hat === 'cap') {
    b.cyl(0.1, 0.1, 0.09, 7, hx, hy + 0.11, z, COAT, { team: 0.9 });
    b.box(0.09, 0.02, 0.14, hx + 0.11, hy + 0.11, z, DARK);
  } else if (opts.hat === 'pot') {
    b.cyl(0.13, 0.135, 0.05, 8, hx, hy + 0.08, z, STEEL, { team: 0.55 });
    b.cyl(0.07, 0.13, 0.09, 8, hx, hy + 0.13, z, STEEL, { team: 0.55 });
  } else {
    b.cyl(0.15, 0.16, 0.03, 8, hx, hy + 0.09, z, STEEL, { team: 0.55 });
    b.cyl(0.07, 0.12, 0.09, 8, hx, hy + 0.11, z, STEEL, { team: 0.55 });
    b.box(0.18, 0.05, 0.03, hx, hy + 0.17, z, STEEL, { team: 0.45 });
  }
  b.box(0.12, 0.2, 0.22, x - 0.17, leg + 0.1, z, LEATHER);
  if (opts.rifle) {
    b.box(0.26, 0.08, 0.08, x + 0.12, leg + 0.2, z - 0.14, COAT, { team: 0.9, rz: 0.15 });
    b.box(0.2, 0.08, 0.08, x + 0.14, leg + 0.18, z + 0.13, COAT, { team: 0.9, rz: 0.1, ry: 0.4 });
    b.box(0.46, 0.045, 0.04, x + 0.24, leg + 0.24, z - 0.05, WOOD, { rz: 0.08 });
    b.box(0.3, 0.025, 0.025, x + 0.58, leg + 0.29, z - 0.05, DARK, { rz: 0.08 });
  }
}

function sandbags(b: ModelBuilder, x: number, z: number, n: number, alongX: boolean, rows = 2): void {
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n - (r % 2); i++) {
      const off = (i - (n - 1 - (r % 2)) / 2) * 0.26;
      const w = 0.25;
      if (alongX) b.box(w, 0.12, 0.16, x + off, r * 0.11, z, SAND);
      else b.box(0.16, 0.12, w, x, r * 0.11, z + off, SAND);
    }
  }
}

/** Chenille et galets d'un côté de la caisse. */
function track(b: ModelBuilder, half: number, h: number, z: number, w: number, wheels: number): void {
  b.prism(
    [
      [-half + 0.14, 0],
      [half - 0.24, 0],
      [half, h * 0.5],
      [half - 0.05, h],
      [-half + 0.05, h],
      [-half, h * 0.45],
    ],
    w,
    0,
    0,
    z,
    DARK,
  );
  const span = 2 * half - 0.5;
  for (let i = 0; i < wheels; i++) b.wheel(h * 0.36, w + 0.03, 8, -span / 2 + (span * i) / (wheels - 1), h * 0.4, z, OLIVE_DARK);
}

/** Soldat d'aujourd'hui : casque moulé, gilet porte-plaques, sac. */
function modern(b: ModelBuilder, x: number, z: number, opts: { rifle?: boolean; crouch?: number; goggles?: boolean }): void {
  const c = opts.crouch ?? 0;
  const leg = 0.3 - c * 0.14;
  b.box(0.12, leg, 0.12, x, 0, z - 0.09, NATO_DARK, { part: PART.legA, pivot: [x, leg, z - 0.09] });
  b.box(0.12, leg, 0.12, x, 0, z + 0.09, NATO_DARK, { part: PART.legB, pivot: [x, leg, z + 0.09] });
  b.box(0.21, 0.13, 0.28, x, leg - 0.03, z, COAT, { team: 0.85 });
  b.box(0.2, 0.26, 0.28, x + c * 0.05, leg + 0.09, z, COAT, { team: 0.95, rz: -c * 0.35 });
  b.box(0.235, 0.2, 0.2, x + c * 0.04, leg + 0.12, z, NATO, { rz: -c * 0.35 });
  const hy = leg + 0.36 - c * 0.03;
  const hx = x + c * 0.1;
  b.box(0.13, 0.13, 0.13, hx + 0.01, hy, z, SKIN);
  b.cyl(0.075, 0.125, 0.12, 8, hx, hy + 0.08, z, NATO, { team: 0.55 });
  b.box(0.1, 0.07, 0.19, hx - 0.03, hy + 0.05, z, NATO, { team: 0.55 });
  if (opts.goggles) b.box(0.1, 0.09, 0.17, hx + 0.1, hy + 0.05, z, COMPOSITE);
  else b.box(0.04, 0.05, 0.05, hx + 0.12, hy + 0.14, z, COMPOSITE);
  b.box(0.13, 0.24, 0.22, x - 0.17, leg + 0.1, z, NATO_DARK);
  if (!opts.rifle) return;
  b.box(0.26, 0.08, 0.08, x + 0.12, leg + 0.2, z - 0.14, COAT, { team: 0.9, rz: 0.15 });
  b.box(0.2, 0.08, 0.08, x + 0.14, leg + 0.18, z + 0.13, COAT, { team: 0.9, rz: 0.1, ry: 0.4 });
  b.box(0.42, 0.07, 0.045, x + 0.26, leg + 0.23, z - 0.05, COMPOSITE, { rz: 0.06 });
  b.box(0.05, 0.11, 0.035, x + 0.26, leg + 0.14, z - 0.05, COMPOSITE, { rz: 0.2 });
  b.box(0.1, 0.05, 0.04, x + 0.24, leg + 0.3, z - 0.05, DARK);
  b.tube(0.014, 0.2, 5, x + 0.54, leg + 0.28, z - 0.05, DARK);
}

/** Quadricoptère : `r` est la distance du centre aux rotors, `charge` ajoute l'explosif. */
function quad(b: ModelBuilder, x: number, y: number, z: number, r: number, charge: boolean): void {
  const k = r * Math.SQRT1_2;
  b.box(r * 0.95, r * 0.32, r * 0.55, x, y, z, charge ? COMPOSITE : DRONE, { team: charge ? 0 : 0.15 });
  for (const s of [-1, 1]) b.box(r * 2, r * 0.13, r * 0.16, x, y + r * 0.12, z, COMPOSITE, { ry: s * Math.PI * 0.25 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = x + sx * k;
      const pz = z + sz * k;
      b.cyl(r * 0.12, r * 0.12, r * 0.28, 6, px, y + r * 0.15, pz, COMPOSITE);
      const pivot: [number, number, number] = [px, y, pz];
      b.box(r * 1.05, r * 0.05, r * 0.14, px, y + r * 0.45, pz, '#c9cdc8', { part: PART.rotor, pivot });
      b.box(r * 0.14, r * 0.05, r * 1.05, px, y + r * 0.45, pz, '#c9cdc8', { part: PART.rotor, pivot });
    }
  }
  if (!charge) return;
  b.box(r * 0.5, r * 0.14, r * 0.42, x - r * 0.1, y + r * 0.32, z, COAT, { team: 1 });
  b.tube(r * 0.17, r * 1.25, 6, x + r * 0.15, y - r * 0.12, z, '#9a7a3f');
  b.cone(r * 0.17, r * 0.45, 6, x + r * 0.98, y - r * 0.34, z, '#5a4a2c', { rz: -Math.PI / 2 });
}

const unitBuilders: Record<UnitKind, (b: ModelBuilder) => void> = {
  worker(b) {
    soldier(b, 0, 0, { hat: 'cap' });
    const pivot: [number, number, number] = [0.05, 0.55, -0.16];
    b.box(0.26, 0.07, 0.07, 0.14, 0.5, -0.16, COAT, { team: 0.7, part: PART.tool, pivot });
    b.box(0.5, 0.04, 0.04, 0.4, 0.52, -0.16, WOOD, { part: PART.tool, pivot });
    b.box(0.06, 0.34, 0.05, 0.62, 0.37, -0.16, STEEL, { part: PART.tool, pivot });
    b.box(0.2, 0.18, 0.3, -0.24, 0.42, 0, '#8c4f2f', { part: PART.cargo, pivot: [-0.2, 0.42, 0] });
  },
  rifle(b) {
    soldier(b, 0, 0, { rifle: true });
  },
  mg(b) {
    soldier(b, -0.28, 0.02, { crouch: 1 });
    soldier(b, -0.1, 0.34, { crouch: 1 });
    b.box(0.05, 0.3, 0.05, 0.2, 0, -0.02, DARK, { rz: 0.35 });
    b.box(0.05, 0.3, 0.05, 0.34, 0, 0.14, DARK, { rx: 0.35, rz: -0.25 });
    b.box(0.05, 0.3, 0.05, 0.34, 0, -0.18, DARK, { rx: -0.35, rz: -0.25 });
    b.box(0.3, 0.11, 0.1, 0.24, 0.29, -0.02, '#6a5a38', { part: PART.recoil });
    b.tube(0.05, 0.3, 7, 0.5, 0.35, -0.02, STEEL, { part: PART.recoil });
    b.tube(0.022, 0.2, 5, 0.72, 0.35, -0.02, DARK, { part: PART.recoil });
    b.box(0.14, 0.1, 0.12, 0.22, 0.24, 0.13, '#59683b');
  },
  cavalry(b) {
    const H = '#6d4526';
    const M = '#3c2717';
    for (const [x, z, p] of [
      [0.32, -0.12, PART.legA],
      [0.32, 0.12, PART.legB],
      [-0.32, -0.12, PART.legB],
      [-0.32, 0.12, PART.legA],
    ] as const) {
      b.box(0.09, 0.4, 0.09, x, 0, z, M, { part: p, pivot: [x, 0.42, z] });
    }
    b.box(0.86, 0.32, 0.32, 0, 0.38, 0, H);
    b.box(0.24, 0.46, 0.18, 0.46, 0.52, 0, H, { rz: -0.55 });
    b.box(0.34, 0.16, 0.15, 0.68, 0.86, 0, H, { rz: -0.35 });
    b.box(0.08, 0.4, 0.06, 0.4, 0.66, 0, M, { rz: -0.55 });
    b.box(0.08, 0.36, 0.1, -0.48, 0.3, 0, M, { rz: 0.25 });
    b.box(0.4, 0.05, 0.36, -0.04, 0.69, 0, COAT, { team: 1 });
    // Cavalier
    b.box(0.14, 0.26, 0.09, 0.04, 0.5, -0.2, BOOT);
    b.box(0.14, 0.26, 0.09, 0.04, 0.5, 0.2, BOOT);
    b.box(0.2, 0.32, 0.28, -0.04, 0.72, 0, COAT, { team: 0.95 });
    b.box(0.14, 0.14, 0.14, -0.02, 1.04, 0, SKIN);
    b.cyl(0.14, 0.15, 0.03, 8, -0.03, 1.13, 0, STEEL, { team: 0.55 });
    b.cyl(0.06, 0.12, 0.09, 8, -0.03, 1.15, 0, STEEL, { team: 0.55 });
    // Lance et fanion
    b.cyl(0.018, 0.018, 1.5, 5, 0.12, 0.35, -0.27, WOOD, { rz: -0.12 });
    b.box(0.26, 0.15, 0.02, 0.05, 1.6, -0.27, COAT, { team: 1, part: PART.flag, pivot: [0.2, 1.67, -0.27] });
  },
  gun(b) {
    const G = '#7c8a86';
    b.wheel(0.3, 0.07, 10, 0, 0.3, -0.34, WOOD);
    b.wheel(0.3, 0.07, 10, 0, 0.3, 0.34, WOOD);
    b.wheel(0.09, 0.1, 6, 0, 0.3, -0.34, DARK);
    b.wheel(0.09, 0.1, 6, 0, 0.3, 0.34, DARK);
    b.tube(0.035, 0.7, 5, 0, 0.3, 0, DARK, { ry: Math.PI / 2 });
    b.box(0.05, 0.46, 0.62, 0.12, 0.22, 0, G, { team: 0.55, rz: 0.12 });
    b.box(0.9, 0.09, 0.14, -0.5, 0.12, 0, G, { rz: 0.24 });
    b.box(0.16, 0.14, 0.24, -0.96, 0, 0, DARK);
    b.box(0.4, 0.12, 0.14, 0, 0.37, 0, G, { rz: 0.16 });
    b.tube(0.055, 0.95, 8, 0.42, 0.52, 0, STEEL, { rz: 0.16, part: PART.recoil });
    b.tube(0.075, 0.12, 8, 0.86, 0.59, 0, DARK, { rz: 0.16, part: PART.recoil });
    soldier(b, -0.42, -0.42, { crouch: 0.6 });
    soldier(b, -0.5, 0.42, { crouch: 0.6 });
  },
  tank(b) {
    const G = '#77734b';
    const O = '#a08447';
    for (const z of [-0.42, 0.42]) {
      b.prism(
        [
          [-0.72, 0.1],
          [-0.55, 0],
          [0.6, 0],
          [0.86, 0.22],
          [0.86, 0.42],
          [0.7, 0.54],
          [-0.6, 0.4],
          [-0.74, 0.28],
        ],
        0.17,
        0,
        0,
        z,
        DARK,
      );
      b.box(1.1, 0.12, 0.19, 0.06, 0.18, z, G, { rz: 0.05 });
      b.wheel(0.17, 0.2, 9, 0.66, 0.32, z, '#5a5138');
      b.wheel(0.12, 0.2, 9, -0.58, 0.2, z, '#5a5138');
    }
    b.box(1.02, 0.3, 0.62, -0.02, 0.2, 0, G);
    b.prism(
      [
        [0.35, 0.2],
        [0.78, 0.24],
        [0.78, 0.36],
        [0.35, 0.72],
      ],
      0.56,
      0,
      0,
      0,
      O,
    );
    b.box(0.6, 0.24, 0.6, 0.08, 0.48, 0, G);
    b.box(0.46, 0.2, 0.52, -0.42, 0.42, 0, O, { rz: 0.18 });
    b.box(0.3, 0.05, 0.4, -0.92, 0.12, 0, DARK, { rz: 0.35 });
    const pivot: [number, number, number] = [0.1, 0.72, 0];
    b.cyl(0.23, 0.27, 0.26, 8, 0.1, 0.72, 0, G, { part: PART.turret, pivot, team: 0.75 });
    b.cyl(0.1, 0.14, 0.1, 7, 0.06, 0.98, 0, O, { part: PART.turret, pivot });
    b.tube(0.045, 0.34, 7, 0.46, 0.85, 0, DARK, { part: PART.barrel, pivot });
    b.tube(0.03, 0.2, 7, 0.66, 0.85, 0, STEEL, { part: PART.barrel, pivot });
  },

  // ---------------------------------------------------------------- 1936-1945
  soldier(b) {
    soldier(b, 0, 0, { rifle: true, hat: 'pot' });
    b.tube(0.05, 0.26, 6, -0.18, 0.62, 0, CANVAS, { ry: Math.PI / 2 });
  },
  lmg(b) {
    soldier(b, -0.24, 0, { crouch: 1, hat: 'pot' });
    soldier(b, -0.2, 0.36, { crouch: 1, hat: 'pot' });
    for (const z of [-0.09, 0.09]) b.box(0.03, 0.26, 0.03, 0.46, 0, z, DARK, { rx: z * 4 });
    b.box(0.34, 0.08, 0.07, 0.14, 0.24, 0, WOOD, { part: PART.recoil });
    b.box(0.26, 0.09, 0.08, 0.36, 0.25, 0, STEEL, { part: PART.recoil });
    b.tube(0.028, 0.34, 6, 0.64, 0.3, 0, DARK, { part: PART.recoil });
    b.cyl(0.08, 0.08, 0.05, 8, 0.34, 0.34, 0, DARK, { part: PART.recoil });
    b.box(0.16, 0.12, 0.12, 0.08, 0, 0.3, '#59683b');
  },
  bazooka(b) {
    soldier(b, 0, 0, { hat: 'pot' });
    b.box(0.26, 0.08, 0.08, 0.13, 0.54, -0.14, COAT, { team: 0.9, rz: 0.5 });
    b.box(0.22, 0.08, 0.08, 0.17, 0.5, 0.1, COAT, { team: 0.9, rz: 0.7 });
    b.tube(0.055, 1.05, 8, 0.12, 0.72, -0.17, OLIVE_DARK, { part: PART.recoil });
    b.tube(0.075, 0.07, 8, 0.64, 0.72, -0.17, DARK, { part: PART.recoil });
    b.tube(0.08, 0.1, 8, -0.4, 0.72, -0.17, DARK, { part: PART.recoil });
    for (const z of [-0.06, 0.06]) b.cyl(0.03, 0.045, 0.32, 5, -0.24, 0.44, z, '#b79a4d', { rz: 0.15 });
  },
  car(b) {
    for (const x of [-0.36, 0.38]) {
      for (const z of [-0.33, 0.33]) {
        b.wheel(0.18, 0.13, 9, x, 0.18, z, DARK);
        b.wheel(0.08, 0.15, 6, x, 0.18, z, OLIVE);
      }
    }
    b.prism(
      [
        [-0.6, 0.2],
        [0.52, 0.2],
        [0.66, 0.34],
        [0.24, 0.6],
        [-0.42, 0.6],
        [-0.66, 0.42],
      ],
      0.52,
      0,
      0,
      0,
      OLIVE,
    );
    for (const z of [-0.33, 0.33]) for (const x of [-0.36, 0.38]) b.box(0.42, 0.04, 0.16, x, 0.37, z, OLIVE_DARK);
    b.box(0.02, 0.07, 0.3, 0.42, 0.46, 0, DARK, { rz: 0.95 });
    const pivot: [number, number, number] = [-0.04, 0.6, 0];
    b.cyl(0.17, 0.24, 0.2, 7, -0.04, 0.6, 0, OLIVE, { part: PART.turret, pivot, team: 0.75 });
    b.tube(0.022, 0.46, 6, 0.32, 0.71, 0, DARK, { part: PART.barrel, pivot });
    b.box(0.014, 0.6, 0.014, -0.46, 0.58, 0.18, DARK);
  },
  medium(b) {
    for (const z of [-0.41, 0.41]) track(b, 0.82, 0.36, z, 0.2, 5);
    b.box(1.5, 0.22, 0.64, 0, 0.12, 0, OLIVE_DARK);
    b.prism(
      [
        [-0.8, 0.33],
        [0.86, 0.33],
        [0.44, 0.58],
        [-0.72, 0.58],
      ],
      0.98,
      0,
      0,
      0,
      OLIVE,
    );
    b.box(0.36, 0.04, 0.7, -0.5, 0.58, 0, DARK);
    for (const z of [-0.3, 0.3]) b.tube(0.05, 0.26, 6, -0.84, 0.46, z, '#6a4a36');
    const pivot: [number, number, number] = [0.04, 0.58, 0];
    b.cyl(0.27, 0.36, 0.25, 8, 0.04, 0.58, 0, OLIVE, { part: PART.turret, pivot, team: 0.75 });
    b.box(0.3, 0.18, 0.4, -0.24, 0.61, 0, OLIVE, { part: PART.turret, pivot, team: 0.6 });
    b.cyl(0.1, 0.1, 0.08, 7, -0.06, 0.83, 0.1, OLIVE_DARK, { part: PART.turret, pivot });
    b.box(0.14, 0.17, 0.26, 0.38, 0.61, 0, OLIVE_DARK, { part: PART.turret, pivot });
    b.tube(0.04, 0.72, 7, 0.78, 0.7, 0, DARK, { part: PART.barrel, pivot });
    b.tube(0.056, 0.1, 7, 1.14, 0.7, 0, STEEL, { part: PART.barrel, pivot });
  },
  heavy(b) {
    for (const z of [-0.52, 0.52]) track(b, 0.98, 0.44, z, 0.26, 6);
    b.box(1.8, 0.26, 0.8, 0, 0.16, 0, OLIVE_DARK);
    b.prism(
      [
        [-0.98, 0.42],
        [0.96, 0.42],
        [0.8, 0.7],
        [-0.92, 0.7],
      ],
      1.26,
      0,
      0,
      0,
      '#7d7a5a',
    );
    for (const z of [-0.67, 0.67]) for (let i = 0; i < 4; i++) b.box(0.44, 0.24, 0.03, -0.69 + i * 0.46, 0.3, z, OLIVE, { team: i % 2 ? 0.15 : 0.3 });
    b.box(0.42, 0.05, 0.9, -0.62, 0.7, 0, DARK);
    b.box(0.03, 0.08, 0.26, 0.88, 0.52, -0.3, DARK, { rz: 0.5 });
    for (const z of [-0.26, 0.26]) b.cyl(0.07, 0.07, 0.36, 7, -1.0, 0.42, z, '#6a4a36');
    const pivot: [number, number, number] = [0.06, 0.7, 0];
    b.prism(
      [
        [-0.52, 0],
        [0.46, 0],
        [0.38, 0.3],
        [-0.46, 0.3],
      ],
      0.78,
      0.06,
      0.7,
      0,
      OLIVE,
      { part: PART.turret, pivot, team: 0.75 },
    );
    b.box(0.22, 0.22, 0.6, -0.56, 0.74, 0, OLIVE_DARK, { part: PART.turret, pivot });
    b.cyl(0.13, 0.13, 0.12, 8, -0.14, 1.0, 0.18, OLIVE_DARK, { part: PART.turret, pivot });
    b.box(0.16, 0.24, 0.5, 0.56, 0.73, 0, OLIVE_DARK, { part: PART.turret, pivot });
    b.tube(0.055, 1.0, 8, 1.12, 0.86, 0, DARK, { part: PART.barrel, pivot });
    b.tube(0.08, 0.16, 8, 1.6, 0.86, 0, STEEL, { part: PART.barrel, pivot });
  },
  howitzer(b) {
    for (const z of [-0.36, 0.36]) {
      b.wheel(0.27, 0.13, 10, 0, 0.27, z, DARK);
      b.wheel(0.13, 0.15, 7, 0, 0.27, z, OLIVE);
      b.box(1.0, 0.09, 0.09, -0.55, 0.12, z * 0.85, OLIVE_DARK, { rz: 0.2, ry: z > 0 ? 0.28 : -0.28 });
      b.box(0.05, 0.4, 0.36, 0.16, 0.24, z * 0.72, OLIVE, { team: 0.55, rz: 0.2 });
    }
    b.box(0.42, 0.16, 0.18, -0.04, 0.34, 0, OLIVE_DARK, { rz: 0.42 });
    b.tube(0.07, 1.1, 8, 0.38, 0.68, 0, OLIVE, { rz: 0.42, part: PART.recoil });
    b.tube(0.045, 0.7, 6, 0.24, 0.72, 0, DARK, { rz: 0.42, part: PART.recoil });
    b.tube(0.09, 0.14, 8, 0.86, 0.9, 0, DARK, { rz: 0.42, part: PART.recoil });
    soldier(b, -0.5, -0.36, { crouch: 0.6, hat: 'pot' });
    soldier(b, -0.62, 0.34, { crouch: 0.4, hat: 'pot' });
    for (let i = 0; i < 3; i++) b.tube(0.05, 0.3, 6, -0.86, 0.05 + (i === 2 ? 0.09 : 0), i === 2 ? 0 : -0.06 + i * 0.12, '#b79a4d');
  },
  flak(b) {
    for (const x of [-0.42, 0.42]) for (const z of [-0.26, 0.26]) b.wheel(0.14, 0.09, 8, x, 0.14, z, DARK);
    b.box(1.0, 0.09, 0.16, 0, 0.18, 0, OLIVE_DARK);
    b.box(0.16, 0.07, 0.96, 0, 0.18, 0, OLIVE_DARK);
    const pivot: [number, number, number] = [0, 0.3, 0];
    b.cyl(0.17, 0.22, 0.12, 8, 0, 0.27, 0, OLIVE, { part: PART.turret, pivot });
    b.box(0.05, 0.42, 0.56, 0.2, 0.38, 0, OLIVE, { part: PART.turret, pivot, team: 0.7, rz: 0.15 });
    b.box(0.34, 0.16, 0.24, -0.02, 0.46, 0, STEEL, { part: PART.turret, pivot, rz: 0.7 });
    for (const z of [-0.08, 0.08]) {
      b.tube(0.03, 0.9, 6, 0.4, 0.88, z, DARK, { part: PART.barrel, pivot, rz: 0.7 });
      b.tube(0.045, 0.1, 6, 0.75, 1.17, z, STEEL, { part: PART.barrel, pivot, rz: 0.7 });
    }
    b.box(0.2, 0.26, 0.26, -0.3, 0.42, 0.14, COAT, { part: PART.turret, pivot, team: 0.95 });
    b.box(0.14, 0.14, 0.14, -0.28, 0.68, 0.14, SKIN, { part: PART.turret, pivot });
    b.cyl(0.07, 0.13, 0.1, 8, -0.28, 0.78, 0.14, STEEL, { part: PART.turret, pivot, team: 0.55 });
    soldier(b, -0.52, -0.42, { crouch: 0.4, hat: 'pot' });
  },
  fighter(b) {
    const y = 0.42;
    b.tube(0.15, 0.5, 8, 0.3, y, 0, SKY);
    b.prism(
      [
        [-0.62, 0.06],
        [0.06, -0.15],
        [0.06, 0.15],
        [-0.62, 0.13],
      ],
      0.22,
      0,
      y,
      0,
      SKY,
    );
    b.tube(0.155, 0.12, 8, 0.52, y, 0, COAT, { team: 0.95 });
    b.box(0.3, 0.11, 0.15, 0.02, y + 0.11, 0, '#5d7f8e');
    b.box(0.4, 0.045, 1.5, 0.16, y - 0.1, 0, SKY, { team: 0.2 });
    for (const z of [-0.56, 0.56]) b.box(0.4, 0.05, 0.3, 0.16, y - 0.1, z, COAT, { team: 1 });
    b.box(0.2, 0.035, 0.52, -0.56, y + 0.08, 0, SKY);
    b.box(0.2, 0.24, 0.035, -0.56, y + 0.1, 0, COAT, { team: 1 });
    for (const z of [-0.26, 0.26]) {
      b.box(0.04, 0.2, 0.04, 0.24, y - 0.3, z, DARK);
      b.wheel(0.08, 0.05, 7, 0.25, 0.1, z, DARK);
    }
    const pivot: [number, number, number] = [0.62, y, 0];
    b.cone(0.06, 0.12, 6, 0.65, y - 0.06, 0, DARK, { rz: -Math.PI / 2 });
    b.box(0.02, 0.7, 0.06, 0.62, y - 0.35, 0, DARK, { part: PART.prop, pivot });
    b.box(0.02, 0.06, 0.7, 0.62, y - 0.03, 0, DARK, { part: PART.prop, pivot });
  },
  bomber(b) {
    const y = 0.5;
    b.tube(0.17, 0.6, 8, 0.34, y, 0, OLIVE);
    b.prism(
      [
        [-0.8, 0.04],
        [0.06, -0.17],
        [0.06, 0.17],
        [-0.8, 0.14],
      ],
      0.26,
      0,
      y,
      0,
      OLIVE,
    );
    b.box(0.56, 0.13, 0.18, -0.06, y + 0.13, 0, '#5d7f8e');
    // Ailes en W, train fixe caréné.
    for (const s of [-1, 1]) {
      b.box(0.42, 0.055, 0.44, 0.18, y - 0.16, s * 0.26, OLIVE, { rx: s * 0.35 });
      b.box(0.4, 0.05, 0.62, 0.16, y - 0.16, s * 0.74, OLIVE, { rx: -s * 0.16 });
      b.box(0.36, 0.055, 0.24, 0.16, y - 0.1, s * 0.96, COAT, { team: 1, rx: -s * 0.16 });
      b.box(0.12, 0.28, 0.09, 0.24, y - 0.42, s * 0.46, OLIVE_DARK);
      b.wheel(0.09, 0.06, 7, 0.26, 0.09, s * 0.46, DARK);
    }
    b.box(0.22, 0.04, 0.66, -0.72, y + 0.07, 0, OLIVE);
    b.box(0.24, 0.28, 0.04, -0.72, y + 0.1, 0, COAT, { team: 1 });
    b.tube(0.175, 0.1, 8, 0.6, y, 0, COAT, { team: 0.95 });
    b.tube(0.07, 0.4, 7, 0.16, y - 0.27, 0, DARK);
    const pivot: [number, number, number] = [0.74, y, 0];
    b.cone(0.07, 0.14, 6, 0.74, y - 0.07, 0, DARK, { rz: -Math.PI / 2 });
    b.box(0.02, 0.8, 0.07, 0.74, y - 0.4, 0, DARK, { part: PART.prop, pivot });
    b.box(0.02, 0.07, 0.8, 0.74, y - 0.035, 0, DARK, { part: PART.prop, pivot });
  },

  // ---------------------------------------------------------------- aujourd'hui
  trooper(b) {
    modern(b, 0, 0, { rifle: true });
  },
  support(b) {
    modern(b, -0.22, -0.14, { crouch: 1 });
    for (const z of [-0.09, 0.09]) b.box(0.025, 0.24, 0.025, 0.5, 0, z - 0.14, COMPOSITE, { rx: z * 4 });
    b.box(0.5, 0.09, 0.07, 0.22, 0.24, -0.14, COMPOSITE, { part: PART.recoil });
    b.tube(0.024, 0.36, 6, 0.62, 0.3, -0.14, STEEL, { part: PART.recoil });
    b.box(0.14, 0.12, 0.12, 0.2, 0.13, -0.05, NATO);
    // Second homme : fusil antidrone pointé vers le ciel.
    modern(b, -0.26, 0.32, {});
    b.box(0.5, 0.11, 0.08, 0.0, 0.62, 0.32, '#d9dcd6', { rz: 0.75, part: PART.recoil });
    b.box(0.26, 0.2, 0.06, 0.24, 0.8, 0.32, COMPOSITE, { rz: 0.75, part: PART.recoil });
    b.tube(0.015, 0.34, 5, 0.38, 1.04, 0.28, COMPOSITE, { rz: 0.75 });
    b.tube(0.015, 0.34, 5, 0.38, 1.04, 0.36, COMPOSITE, { rz: 0.75 });
  },
  atgm(b) {
    modern(b, -0.24, -0.02, { crouch: 1 });
    for (const [x, z] of [
      [0.36, -0.2],
      [0.36, 0.2],
      [0.0, 0],
    ])
      b.box(0.035, 0.36, 0.035, x, 0, z, COMPOSITE, { rx: -z * 1.6, rz: (x - 0.2) * 1.4 });
    b.box(0.16, 0.12, 0.16, 0.2, 0.32, 0, NATO_DARK);
    b.tube(0.085, 0.86, 9, 0.24, 0.52, 0, NATO, { part: PART.recoil });
    for (const x of [-0.18, 0.66]) b.tube(0.11, 0.08, 9, x, 0.52, 0, COMPOSITE, { part: PART.recoil });
    b.box(0.2, 0.15, 0.13, 0.22, 0.53, 0.15, COMPOSITE);
    b.box(0.02, 0.08, 0.08, 0.33, 0.56, 0.15, '#7fb7c4');
  },
  operator(b) {
    modern(b, -0.16, -0.06, { crouch: 0.8, goggles: true });
    b.box(0.12, 0.05, 0.22, 0.16, 0.42, -0.06, COMPOSITE);
    // Antenne directionnelle sur trépied
    for (const [x, z] of [
      [0.06, 0.34],
      [-0.12, 0.44],
      [-0.12, 0.24],
    ])
      b.box(0.02, 0.4, 0.02, x, 0, z, COMPOSITE, { rx: -(z - 0.34) * 1.6, rz: (x + 0.06) * 1.6 });
    b.cyl(0.016, 0.016, 0.85, 5, -0.06, 0.32, 0.34, COMPOSITE);
    b.box(0.03, 0.17, 0.17, -0.03, 1.02, 0.34, '#d9dcd6');
    b.cyl(0.01, 0.01, 0.24, 4, -0.06, 1.16, 0.34, COMPOSITE);
    // Drone prêt sur sa caisse
    b.box(0.34, 0.2, 0.28, 0.4, 0, 0.3, NATO_DARK);
    quad(b, 0.4, 0.22, 0.3, 0.13, true);
  },
  robot(b) {
    for (const z of [-0.27, 0.27]) track(b, 0.46, 0.27, z, 0.14, 4);
    b.box(0.72, 0.16, 0.42, 0, 0.13, 0, NATO_DARK);
    b.prism(
      [
        [-0.42, 0.28],
        [0.44, 0.28],
        [0.34, 0.4],
        [-0.38, 0.4],
      ],
      0.52,
      0,
      0,
      0,
      NATO,
    );
    for (const z of [-0.12, 0.12]) b.box(0.03, 0.05, 0.08, 0.42, 0.31, z, '#f1e6b0');
    b.box(0.02, 0.52, 0.02, -0.34, 0.4, 0.2, COMPOSITE);
    b.box(0.02, 0.4, 0.02, -0.34, 0.4, -0.2, COMPOSITE);
    const pivot: [number, number, number] = [0, 0.4, 0];
    b.cyl(0.12, 0.15, 0.1, 8, 0, 0.4, 0, COMPOSITE, { part: PART.turret, pivot });
    b.box(0.3, 0.16, 0.24, -0.02, 0.5, 0, NATO, { part: PART.turret, pivot, team: 0.85 });
    b.box(0.09, 0.12, 0.1, 0.04, 0.66, 0.1, COMPOSITE, { part: PART.turret, pivot });
    b.box(0.02, 0.06, 0.06, 0.095, 0.69, 0.1, '#7fb7c4', { part: PART.turret, pivot });
    b.tube(0.022, 0.46, 6, 0.36, 0.58, -0.06, COMPOSITE, { part: PART.barrel, pivot });
    b.box(0.13, 0.13, 0.1, 0.04, 0.5, -0.17, NATO_DARK, { part: PART.turret, pivot });
  },
  ifv(b) {
    for (const z of [-0.4, 0.4]) track(b, 0.78, 0.34, z, 0.18, 6);
    b.box(1.42, 0.2, 0.62, 0, 0.12, 0, NATO_DARK);
    b.prism(
      [
        [-0.78, 0.3],
        [0.5, 0.3],
        [0.86, 0.42],
        [0.3, 0.66],
        [-0.78, 0.7],
      ],
      0.96,
      0,
      0,
      0,
      NATO,
    );
    for (const z of [-0.5, 0.5]) for (let i = 0; i < 3; i++) b.box(0.42, 0.22, 0.04, -0.5 + i * 0.45, 0.32, z, NATO, { team: i === 1 ? 0.45 : 0.1 });
    b.box(0.05, 0.3, 0.6, -0.8, 0.34, 0, NATO_DARK);
    const pivot: [number, number, number] = [-0.02, 0.68, 0];
    b.prism(
      [
        [-0.3, 0],
        [0.26, 0],
        [0.2, 0.2],
        [-0.26, 0.2],
      ],
      0.46,
      -0.02,
      0.68,
      0,
      NATO,
      { part: PART.turret, pivot, team: 0.8 },
    );
    b.box(0.36, 0.13, 0.12, -0.04, 0.72, 0.31, NATO_DARK, { part: PART.turret, pivot });
    b.box(0.12, 0.12, 0.12, -0.1, 0.88, -0.1, COMPOSITE, { part: PART.turret, pivot });
    b.tube(0.028, 0.66, 7, 0.54, 0.79, 0, COMPOSITE, { part: PART.barrel, pivot });
    b.tube(0.042, 0.08, 7, 0.86, 0.79, 0, STEEL, { part: PART.barrel, pivot });
    b.box(0.014, 0.55, 0.014, -0.28, 0.86, 0.16, COMPOSITE, { part: PART.turret, pivot });
  },
  mbt(b) {
    for (const z of [-0.5, 0.5]) track(b, 1.0, 0.38, z, 0.24, 7);
    b.box(1.86, 0.22, 0.78, 0, 0.14, 0, NATO_DARK);
    b.prism(
      [
        [-1.02, 0.36],
        [0.74, 0.36],
        [1.04, 0.46],
        [0.62, 0.62],
        [-1.0, 0.62],
      ],
      1.24,
      0,
      0,
      0,
      NATO,
    );
    for (const z of [-0.64, 0.64]) for (let i = 0; i < 4; i++) b.box(0.46, 0.26, 0.04, -0.72 + i * 0.48, 0.3, z, i % 2 ? NATO : NATO_DARK, { team: i === 3 ? 0.4 : 0.08 });
    b.box(0.5, 0.04, 0.9, -0.74, 0.62, 0, COMPOSITE);
    const pivot: [number, number, number] = [0, 0.62, 0];
    // Tourelle en coin, blindage composite.
    b.prism(
      [
        [-0.64, 0],
        [0.28, 0],
        [0.62, 0.1],
        [0.3, 0.26],
        [-0.6, 0.28],
      ],
      0.84,
      0,
      0.62,
      0,
      NATO,
      { part: PART.turret, pivot, team: 0.7 },
    );
    b.box(0.24, 0.2, 0.7, -0.72, 0.66, 0, NATO_DARK, { part: PART.turret, pivot });
    b.box(0.16, 0.12, 0.16, 0.06, 0.88, 0.24, COMPOSITE, { part: PART.turret, pivot });
    b.box(0.02, 0.06, 0.1, 0.15, 0.91, 0.24, '#7fb7c4', { part: PART.turret, pivot });
    b.cyl(0.12, 0.13, 0.08, 8, -0.24, 0.88, -0.2, NATO_DARK, { part: PART.turret, pivot });
    // Protection active : tubes de part et d'autre.
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.tube(0.035, 0.16, 6, -0.12 + i * 0.1, 0.8, s * 0.46, COMPOSITE, { part: PART.turret, pivot, ry: s * 1.1 });
    b.tube(0.05, 1.12, 8, 1.04, 0.76, 0, COMPOSITE, { part: PART.barrel, pivot });
    b.tube(0.072, 0.2, 8, 0.98, 0.76, 0, NATO_DARK, { part: PART.barrel, pivot });
    b.box(0.014, 0.6, 0.014, -0.6, 0.9, 0.32, COMPOSITE, { part: PART.turret, pivot });
  },
  spg(b) {
    for (const x of [-0.62, -0.2, 0.66]) {
      for (const z of [-0.33, 0.33]) {
        b.wheel(0.17, 0.14, 9, x, 0.17, z, DARK);
        b.wheel(0.08, 0.16, 6, x, 0.17, z, NATO);
      }
    }
    b.box(1.8, 0.1, 0.5, -0.02, 0.22, 0, NATO_DARK);
    b.prism(
      [
        [0.4, 0.3],
        [0.98, 0.3],
        [0.98, 0.52],
        [0.84, 0.78],
        [0.4, 0.78],
      ],
      0.74,
      0,
      0,
      0,
      NATO,
      { team: 0.55 },
    );
    b.box(0.03, 0.2, 0.6, 0.93, 0.53, 0, '#51636b', { rz: 0.5 });
    b.box(0.42, 0.26, 0.7, 0.14, 0.32, 0, NATO, { team: 0.2 });
    b.box(0.34, 0.28, 0.3, -0.62, 0.32, 0, NATO_DARK);
    b.box(0.4, 0.05, 0.62, -0.96, 0.1, 0, STEEL, { rz: 0.5 });
    b.tube(0.06, 1.5, 8, 0.02, 0.9, 0, NATO, { rz: 0.3, part: PART.recoil });
    b.tube(0.085, 0.4, 8, -0.56, 0.72, 0, NATO_DARK, { rz: 0.3, part: PART.recoil });
    b.tube(0.085, 0.18, 8, 0.74, 1.12, 0, COMPOSITE, { rz: 0.3, part: PART.recoil });
  },
  aav(b) {
    for (const z of [-0.4, 0.4]) track(b, 0.78, 0.34, z, 0.2, 6);
    b.box(1.44, 0.2, 0.62, 0, 0.12, 0, NATO_DARK);
    b.prism(
      [
        [-0.8, 0.32],
        [0.62, 0.32],
        [0.84, 0.42],
        [0.5, 0.54],
        [-0.78, 0.54],
      ],
      1.0,
      0,
      0,
      0,
      NATO,
    );
    const pivot: [number, number, number] = [-0.04, 0.54, 0];
    b.box(0.56, 0.32, 0.44, -0.06, 0.54, 0, NATO, { part: PART.turret, pivot, team: 0.75 });
    for (const s of [-1, 1]) {
      b.box(0.34, 0.2, 0.13, 0.0, 0.66, s * 0.31, NATO_DARK, { part: PART.turret, pivot, rz: 0.5 });
      b.tube(0.028, 0.8, 6, 0.42, 0.98, s * 0.31, COMPOSITE, { part: PART.turret, pivot, rz: 0.5 });
      b.tube(0.045, 0.1, 6, 0.74, 1.16, s * 0.31, STEEL, { part: PART.turret, pivot, rz: 0.5 });
    }
    b.box(0.05, 0.22, 0.24, 0.24, 0.66, 0, '#d9dcd6', { part: PART.turret, pivot });
    const mast: [number, number, number] = [-0.3, 1.0, 0];
    b.cyl(0.03, 0.04, 0.24, 6, -0.3, 0.86, 0, COMPOSITE);
    b.box(0.07, 0.2, 0.5, -0.3, 1.06, 0, '#d9dcd6', { part: PART.dish, pivot: mast });
  },
  jammer(b) {
    for (const x of [-0.56, -0.16, 0.6]) {
      for (const z of [-0.31, 0.31]) {
        b.wheel(0.17, 0.13, 9, x, 0.17, z, DARK);
        b.wheel(0.08, 0.15, 6, x, 0.17, z, NATO);
      }
    }
    b.box(1.6, 0.1, 0.5, 0, 0.22, 0, NATO_DARK);
    b.prism(
      [
        [0.36, 0.3],
        [0.86, 0.3],
        [0.86, 0.5],
        [0.72, 0.74],
        [0.36, 0.74],
      ],
      0.7,
      0,
      0,
      0,
      NATO,
      { team: 0.55 },
    );
    b.box(0.03, 0.18, 0.56, 0.81, 0.51, 0, '#51636b', { rz: 0.5 });
    b.box(1.02, 0.5, 0.7, -0.26, 0.32, 0, NATO, { team: 0.15 });
    b.box(0.9, 0.12, 0.72, -0.26, 0.52, 0, NATO_DARK, { team: 0.7 });
    // Mât et panneaux d'antennes
    b.cyl(0.035, 0.05, 0.8, 6, -0.4, 0.82, 0, COMPOSITE);
    const pivot: [number, number, number] = [-0.4, 1.4, 0];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      b.box(0.04, 0.36, 0.2, -0.4 + Math.cos(a) * 0.14, 1.3, Math.sin(a) * 0.14, '#d9dcd6', { ry: -a, part: PART.dish, pivot });
    }
    for (const [x, z] of [
      [0.06, 0.24],
      [0.06, -0.24],
      [-0.68, 0.24],
      [-0.68, -0.24],
    ])
      b.cyl(0.01, 0.016, 0.72, 4, x, 0.82, z, COMPOSITE);
  },
  jet(b) {
    const y = 0.46;
    b.prism(
      [
        [-0.72, -0.1],
        [0.4, -0.12],
        [1.02, -0.02],
        [0.4, 0.1],
        [-0.72, 0.09],
      ],
      0.26,
      0,
      y,
      0,
      JET,
    );
    b.prism(
      [
        [0.16, 0.06],
        [0.62, 0.04],
        [0.44, 0.18],
        [0.24, 0.2],
      ],
      0.15,
      0,
      y,
      0,
      '#4f6a74',
    );
    for (const s of [-1, 1]) {
      // Aile en flèche faite de trois lames décalées.
      b.box(0.72, 0.035, 0.24, -0.06, y - 0.05, s * 0.24, JET);
      b.box(0.5, 0.032, 0.24, -0.18, y - 0.045, s * 0.46, JET, { team: 0.15 });
      b.box(0.3, 0.03, 0.22, -0.3, y - 0.04, s * 0.68, COAT, { team: 1 });
      b.box(0.34, 0.03, 0.2, -0.76, y - 0.02, s * 0.24, JET);
      b.box(0.3, 0.32, 0.03, -0.66, y + 0.07, s * 0.15, COAT, { team: 0.95, rx: s * 0.28, rz: 0.3 });
      b.tube(0.03, 0.4, 5, -0.02, y - 0.12, s * 0.46, '#e4e2d8');
      b.box(0.34, 0.13, 0.1, 0.12, y - 0.1, s * 0.17, JET_DARK);
      b.box(0.04, 0.2, 0.04, -0.1, y - 0.34, s * 0.2, DARK);
      b.wheel(0.07, 0.05, 7, -0.1, 0.08, s * 0.2, DARK);
    }
    b.tube(0.1, 0.18, 8, -0.76, y - 0.01, 0, COMPOSITE);
    b.box(0.03, 0.2, 0.03, 0.52, y - 0.34, 0, DARK);
    b.wheel(0.06, 0.04, 7, 0.52, 0.07, 0, DARK);
  },
  male(b) {
    const y = 0.42;
    b.tube(0.1, 0.72, 8, 0.12, y, 0, DRONE);
    b.blob(0.13, 0.5, y + 0.03, 0, DRONE, {}, 0.8);
    b.blob(0.07, 0.44, y - 0.13, 0, COMPOSITE);
    // Longues ailes fines, empennage en V inversé et hélice propulsive.
    b.box(0.24, 0.03, 2.1, 0.08, y + 0.07, 0, DRONE);
    for (const s of [-1, 1]) {
      b.box(0.24, 0.034, 0.34, 0.08, y + 0.07, s * 0.92, COAT, { team: 1 });
      b.box(0.62, 0.03, 0.035, -0.5, y + 0.05, s * 0.2, DRONE);
      b.box(0.18, 0.03, 0.34, -0.8, y + 0.14, s * 0.12, COAT, { team: 0.95, rx: -s * 0.85 });
      b.tube(0.03, 0.34, 5, 0.12, y - 0.03, s * 0.34, '#e4e2d8');
      b.box(0.02, 0.26, 0.02, 0.0, y - 0.36, s * 0.16, DARK);
      b.wheel(0.06, 0.04, 6, 0.0, 0.07, s * 0.16, DARK);
    }
    b.box(0.02, 0.26, 0.02, 0.42, y - 0.36, 0, DARK);
    b.wheel(0.05, 0.03, 6, 0.42, 0.06, 0, DARK);
    const pivot: [number, number, number] = [-0.28, y, 0];
    b.box(0.02, 0.44, 0.05, -0.28, y - 0.22, 0, DARK, { part: PART.prop, pivot });
    b.box(0.02, 0.05, 0.44, -0.28, y - 0.025, 0, DARK, { part: PART.prop, pivot });
  },
  recon(b) {
    quad(b, 0, 0.16, 0, 0.27, false);
    b.box(0.2, 0.035, 0.07, 0, 0.3, 0, COAT, { team: 1 });
    b.blob(0.065, 0.13, 0.12, 0, COMPOSITE);
    for (const z of [-0.13, 0.13]) {
      b.box(0.3, 0.02, 0.02, 0, 0, z, COMPOSITE);
      for (const x of [-0.1, 0.1]) b.box(0.018, 0.17, 0.018, x, 0, z, COMPOSITE);
    }
  },
  kamikaze(b) {
    const y = 0.24;
    // Aile delta et moteur à piston à l'arrière.
    b.prism(
      [
        [-0.42, -0.07],
        [0.34, -0.06],
        [0.62, 0],
        [0.34, 0.08],
        [-0.42, 0.08],
      ],
      0.17,
      0,
      y,
      0,
      DRONE,
    );
    for (const s of [-1, 1]) {
      b.box(0.66, 0.035, 0.17, -0.08, y - 0.03, s * 0.15, DRONE);
      b.box(0.48, 0.032, 0.17, -0.17, y - 0.03, s * 0.31, DRONE);
      b.box(0.3, 0.03, 0.17, -0.26, y - 0.03, s * 0.47, COAT, { team: 1 });
      b.box(0.24, 0.2, 0.025, -0.3, y - 0.08, s * 0.56, COAT, { team: 0.9 });
      b.box(0.02, 0.14, 0.02, 0.0, 0.04, s * 0.16, DARK);
    }
    b.tube(0.06, 0.12, 6, -0.46, y, 0, COMPOSITE);
    const pivot: [number, number, number] = [-0.54, y, 0];
    b.box(0.02, 0.4, 0.05, -0.54, y - 0.2, 0, WOOD, { part: PART.prop, pivot });
  },
  fpv(b) {
    quad(b, 0, 0.14, 0, 0.2, true);
  },
};

const buildingBuilders: Record<Exclude<BuildingKind, 'trench' | 'wire'>, (b: ModelBuilder) => void> = {
  hq(b) {
    b.box(3.7, 0.7, 3.7, 0, -0.62, 0, '#8d8063');
    // Mairie réquisitionnée : corps central, deux ailes, beffroi.
    b.box(2.5, 1.2, 1.3, 0.1, 0.08, -0.7, STONE);
    b.gable(2.7, 0.75, 1.55, 0.1, 1.28, -0.7, SLATE, { team: 0.3 });
    b.box(1.0, 1.0, 1.9, -1.1, 0.08, 0.55, STONE);
    b.gable(2.1, 0.6, 1.2, -1.1, 1.08, 0.55, SLATE, { team: 0.3, ry: Math.PI / 2 });
    b.box(0.95, 2.1, 0.95, 0.95, 0.08, -0.6, '#d5c8a8');
    b.box(1.05, 0.1, 1.05, 0.95, 2.18, -0.6, '#a99a78');
    b.cone(0.78, 0.95, 4, 0.95, 2.28, -0.6, SLATE, { team: 0.3, ry: Math.PI / 4 });
    b.wheel(0.24, 0.04, 12, 0.95, 1.75, -0.11, '#efe8d4');
    b.box(0.03, 0.17, 0.05, 0.95, 1.75, -0.09, DARK);
    for (const x of [-0.7, -0.2, 0.3]) {
      b.box(0.2, 0.34, 0.05, x, 0.62, -0.04, '#3f4b52');
      b.box(0.28, 0.05, 0.07, x, 0.98, -0.04, '#e6dcc2');
    }
    b.box(0.32, 0.55, 0.06, -0.2, 0.08, -0.03, '#4d3522');
    for (const z of [0.1, 0.6, 1.1]) b.box(0.05, 0.32, 0.2, -0.58, 0.55, z, '#3f4b52');
    b.box(0.22, 0.6, 0.22, -0.75, 1.5, -0.95, BRICK);
    b.box(0.22, 0.5, 0.22, -1.3, 1.3, 1.1, BRICK);
    // Cour : sacs de sable, caisses, tente d'état-major.
    sandbags(b, 0.7, 1.72, 7, true, 3);
    sandbags(b, 1.72, 0.95, 6, false, 3);
    b.cone(0.62, 0.75, 6, 0.65, 0.08, 0.85, CANVAS, { team: 0.55 });
    b.box(0.3, 0.26, 0.3, 1.35, 0.08, 0.4, PLANK);
    b.box(0.26, 0.24, 0.26, 1.4, 0.34, 0.42, WOOD);
    b.flag(0.95, 3.1, -0.6, 1.25, 0.95);
  },
  depot(b) {
    b.box(1.85, 0.6, 1.85, 0, -0.54, 0, '#85755a');
    for (const [x, z] of [
      [-0.8, -0.8],
      [0.8, -0.8],
      [-0.8, 0.15],
      [0.8, 0.15],
    ])
      b.box(0.1, 1.0, 0.1, x, 0.05, z, WOOD);
    b.box(1.95, 0.07, 1.25, 0, 1.03, -0.33, '#8b9296', { rx: 0.16, team: 0.45 });
    // Rails et poutrelles d'acier.
    for (let i = 0; i < 4; i++) b.box(1.3, 0.09, 0.1, -0.05, 0.06 + Math.floor(i / 3) * 0.1, -0.62 + (i % 3) * 0.17, '#7f8a92');
    b.box(0.34, 0.32, 0.34, 0.55, 0.05, 0.62, PLANK);
    b.box(0.28, 0.26, 0.28, 0.2, 0.05, 0.7, WOOD);
    b.box(0.28, 0.24, 0.28, 0.52, 0.37, 0.6, WOOD);
    // Wagonnet
    b.box(0.5, 0.24, 0.34, -0.5, 0.16, 0.62, STEEL);
    b.box(0.4, 0.1, 0.26, -0.5, 0.38, 0.62, '#8c4f2f');
    for (const x of [-0.65, -0.35]) for (const z of [0.46, 0.78]) b.wheel(0.08, 0.05, 7, x, 0.13, z, DARK);
  },
  derrick(b) {
    b.box(1.85, 0.6, 1.85, 0, -0.54, 0, '#4b4033');
    const legs: [number, number][] = [
      [-0.62, -0.62],
      [0.3, -0.62],
      [-0.62, 0.3],
      [0.3, 0.3],
    ];
    for (const [x, z] of legs) b.box(0.08, 2.15, 0.08, x * 0.55 - 0.07, 0.05, z * 0.55 - 0.07, WOOD, { rz: (x + 0.16) * 0.22, rx: -(z + 0.16) * 0.22 });
    for (const [h, s] of [
      [0.35, 0.86],
      [0.85, 0.68],
      [1.35, 0.5],
      [1.85, 0.32],
    ]) {
      for (const k of [-1, 1]) {
        b.box(s, 0.05, 0.05, -0.16, h, -0.16 + (k * s) / 2, PLANK);
        b.box(0.05, 0.05, s, -0.16 + (k * s) / 2, h, -0.16, PLANK);
      }
    }
    b.box(0.42, 0.1, 0.42, -0.16, 2.12, -0.16, WOOD, { team: 0.7 });
    // Balancier de pompe
    b.box(0.09, 0.62, 0.09, 0.55, 0.05, 0.42, DARK);
    const pivot: [number, number, number] = [0.55, 0.7, 0.42];
    b.box(0.95, 0.1, 0.1, 0.5, 0.65, 0.42, STEEL, { part: PART.beam, pivot });
    b.box(0.13, 0.3, 0.16, 0.06, 0.55, 0.42, STEEL, { part: PART.beam, pivot });
    b.cyl(0.24, 0.24, 0.5, 9, -0.55, 0.05, 0.62, '#6b7378', { team: 0.5 });
    b.cyl(0.17, 0.17, 0.36, 8, -0.1, 0.05, 0.72, BRICK);
  },
  barracks(b) {
    b.box(2.8, 0.7, 2.8, 0, -0.62, 0, '#857a58');
    b.box(2.4, 0.75, 1.1, 0, 0.08, -0.7, PLANK);
    b.gable(2.6, 0.6, 1.4, 0, 0.83, -0.7, '#6d6a5c', { team: 0.5 });
    for (const x of [-0.85, -0.3, 0.75]) b.box(0.26, 0.24, 0.05, x, 0.4, -0.14, '#3b454b');
    b.box(0.3, 0.52, 0.06, 0.22, 0.08, -0.13, '#4a3320');
    b.cyl(0.07, 0.07, 0.5, 6, -0.9, 1.0, -0.95, DARK);
    for (const [x, z] of [
      [-0.75, 0.65],
      [0.25, 0.8],
    ]) {
      b.cyl(0.42, 0.46, 0.2, 8, x, 0.08, z, CANVAS);
      b.cone(0.52, 0.62, 8, x, 0.28, z, CANVAS, { team: 0.65 });
    }
    // Râtelier d'armes
    b.box(0.6, 0.05, 0.05, 0.98, 0.42, 0.35, WOOD);
    for (let i = 0; i < 4; i++) b.box(0.04, 0.5, 0.04, 0.76 + i * 0.15, 0.08, 0.38, i % 2 ? DARK : WOOD, { rx: -0.15 });
    sandbags(b, 0.9, 1.25, 4, true, 2);
    b.flag(1.2, 0.08, 1.05, 1.9, 0.65);
  },
  arsenal(b) {
    b.box(3.75, 0.7, 2.75, 0, -0.62, 0, '#77705f');
    b.box(2.7, 1.05, 1.9, -0.4, 0.08, -0.3, BRICK);
    // Toiture en dents de scie
    for (let i = 0; i < 3; i++) {
      b.prism(
        [
          [-0.45, 0],
          [0.45, 0],
          [0.45, 0.55],
        ],
        1.96,
        -1.3 + i * 0.9,
        1.13,
        -0.3,
        SLATE,
        { team: 0.4 },
      );
      b.box(0.02, 0.36, 1.6, -0.84 + i * 0.9, 1.2, -0.3, '#b9cdd2');
    }
    b.box(0.9, 0.78, 0.06, -0.75, 0.08, 0.67, '#4b4f50');
    b.box(0.04, 0.78, 0.08, -0.75, 0.08, 0.68, DARK);
    for (const x of [0.15, 0.6]) b.box(0.3, 0.3, 0.05, x, 0.5, 0.67, '#394349');
    b.cyl(0.13, 0.2, 2.2, 8, 1.3, 0.08, -0.85, '#87503b');
    b.cyl(0.16, 0.16, 0.1, 8, 1.3, 2.28, -0.85, DARK);
    b.cyl(0.11, 0.17, 1.8, 8, 1.3, 0.08, -0.35, '#87503b');
    // Potence et obus
    b.box(0.1, 1.3, 0.1, 1.45, 0.08, 0.5, STEEL);
    b.box(0.1, 0.1, 0.9, 1.45, 1.3, 0.75, STEEL);
    b.box(0.03, 0.4, 0.03, 1.45, 0.9, 1.1, DARK);
    for (let i = 0; i < 5; i++) b.cyl(0.02, 0.07, 0.3, 6, 0.25 + i * 0.17, 0.08, 1.05, '#b79a4d');
    b.box(0.5, 0.3, 0.36, 1.45, 0.08, 1.1, PLANK);
    b.flag(-1.72, 0.08, 1.1, 2, 0.6);
  },
  hospital(b) {
    b.box(2.8, 0.6, 1.85, 0, -0.54, 0, '#8d8767');
    b.box(1.5, 0.45, 1.15, -0.45, 0.06, -0.1, '#e6e1d0');
    b.gable(1.6, 0.55, 1.3, -0.45, 0.5, -0.1, '#efeadb');
    b.box(0.95, 0.38, 0.85, 0.85, 0.06, -0.3, '#e6e1d0', { ry: Math.PI / 2 });
    b.gable(1.05, 0.45, 0.95, 0.85, 0.43, -0.3, '#efeadb', { ry: Math.PI / 2 });
    // Croix verte sur les pans du toit
    for (const s of [1, -1]) {
      b.box(0.44, 0.03, 0.14, -0.45, 0.78, -0.1 + s * 0.34, '#3f8a5a', { rx: s * 0.7 });
      b.box(0.14, 0.035, 0.44, -0.45, 0.78, -0.1 + s * 0.34, '#3f8a5a', { rx: s * 0.7 });
    }
    b.box(0.3, 0.36, 0.04, -0.45, 0.06, 0.49, '#b9b29b');
    // Brancards
    for (const x of [0.35, 0.8]) {
      b.box(0.24, 0.05, 0.6, x, 0.16, 0.62, CANVAS);
      b.box(0.03, 0.04, 0.76, x - 0.12, 0.15, 0.62, WOOD);
      b.box(0.03, 0.04, 0.76, x + 0.12, 0.15, 0.62, WOOD);
    }
    b.box(0.3, 0.24, 0.3, -1.15, 0.06, 0.72, PLANK);
    b.flag(1.25, 0.06, 0.75, 1.5, 0.5);
  },
  pillbox(b) {
    b.cyl(0.98, 1.05, 0.75, 6, 0, -0.55, 0, '#8b8878');
    b.cyl(0.82, 0.95, 0.5, 6, 0, 0.16, 0, CONCRETE);
    b.cyl(0.9, 0.9, 0.14, 6, 0, 0.66, 0, '#b8b5a7', { team: 0.35 });
    b.cyl(0.55, 0.85, 0.12, 6, 0, 0.8, 0, CONCRETE);
    const pivot: [number, number, number] = [0, 0.5, 0];
    b.box(0.3, 0.13, 0.5, 0.78, 0.42, 0, DARK, { part: PART.turret, pivot });
    b.tube(0.045, 0.5, 6, 1.05, 0.49, 0, STEEL, { part: PART.turret, pivot });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      b.box(0.28, 0.14, 0.18, Math.cos(a) * 0.98, 0.02, Math.sin(a) * 0.98, SAND, { ry: -a + Math.PI / 2 });
    }
  },
  airfield(b) {
    b.box(4.85, 0.7, 3.85, 0, -0.62, 0, '#7f7a5b');
    // Aire de stationnement et marques.
    b.box(3.7, 0.03, 2.75, -0.45, 0.08, 0.5, TARMAC);
    for (const z of [-0.1, 1.3]) for (const x of [-1.35, 0.45]) b.box(0.05, 0.035, 1.1, x, 0.08, z, '#d8cda9');
    b.box(3.5, 0.035, 0.05, -0.45, 0.08, 0.62, '#d8cda9');
    // Hangar en demi-lune
    b.box(3.3, 0.5, 0.95, -0.62, 0.08, -1.38, '#8f9489');
    b.prism(
      [
        [-1.7, 0],
        [1.7, 0],
        [1.45, 0.3],
        [0.85, 0.52],
        [0, 0.6],
        [-0.85, 0.52],
        [-1.45, 0.3],
      ],
      1.05,
      -0.62,
      0.56,
      -1.38,
      SLATE,
      { team: 0.4 },
    );
    b.box(1.9, 0.62, 0.05, -0.62, 0.08, -0.88, '#3c4244');
    for (const x of [-1.25, -0.62, 0.01]) b.box(0.05, 0.62, 0.07, x, 0.08, -0.87, '#a9aea4');
    // Tour de contrôle
    b.box(0.7, 0.95, 0.7, 1.85, 0.08, -1.3, STONE);
    b.box(0.86, 0.08, 0.86, 1.85, 1.03, -1.3, '#a99a78');
    b.box(0.66, 0.32, 0.66, 1.85, 1.11, -1.3, '#8fb0b8');
    b.box(0.8, 0.08, 0.8, 1.85, 1.43, -1.3, SLATE, { team: 0.7 });
    b.box(0.02, 0.6, 0.02, 1.7, 1.5, -1.45, DARK);
    // Citernes et bombes
    for (const z of [-0.1, 0.42]) b.tube(0.2, 0.72, 9, 1.95, 0.3, z, '#8b9296', { team: 0.35 });
    for (let i = 0; i < 4; i++) b.tube(0.07, 0.42, 6, 1.95, 0.16 + (i === 3 ? 0.13 : 0), i === 3 ? 1.02 : 0.85 + i * 0.16, OLIVE_DARK);
    // Manche à air
    b.cyl(0.03, 0.03, 1.2, 5, 2.2, 0.08, 1.7, DARK);
    for (let i = 0; i < 4; i++) b.box(0.14, 0.17 - i * 0.025, 0.1, 2.28 + i * 0.14 - 0.02, 1.08, 1.7, COAT, { team: i % 2 ? 0 : 1, part: PART.flag, pivot: [2.2, 1.16, 1.7] });
  },
  radar(b) {
    b.box(1.85, 0.6, 1.85, 0, -0.54, 0, '#85805f');
    b.box(1.1, 0.5, 0.8, -0.25, 0.06, 0.42, CONCRETE);
    b.box(1.2, 0.08, 0.9, -0.25, 0.56, 0.42, '#b8b5a7', { team: 0.45 });
    b.box(0.24, 0.36, 0.04, -0.45, 0.06, 0.83, '#3f4b52');
    b.box(0.3, 0.12, 0.04, 0.02, 0.3, 0.83, '#3b454b');
    for (const [x, z] of [
      [-0.24, -0.24],
      [0.24, -0.24],
      [-0.24, 0.24],
      [0.24, 0.24],
    ])
      b.box(0.06, 1.7, 0.06, 0.32 + x * 0.7, 0.06, -0.4 + z * 0.7, STEEL, { rz: x * 0.3, rx: -z * 0.3 });
    for (const h of [0.45, 0.9, 1.35]) {
      const r = 0.52 - h * 0.15;
      b.box(r, 0.04, 0.04, 0.32, h, -0.4 - r / 2, STEEL);
      b.box(r, 0.04, 0.04, 0.32, h, -0.4 + r / 2, STEEL);
      b.box(0.04, 0.04, r, 0.32 - r / 2, h, -0.4, STEEL);
      b.box(0.04, 0.04, r, 0.32 + r / 2, h, -0.4, STEEL);
    }
    const pivot: [number, number, number] = [0.32, 1.8, -0.4];
    b.cyl(0.1, 0.14, 0.16, 7, 0.32, 1.74, -0.4, DARK, { part: PART.dish, pivot });
    for (let i = -2; i <= 2; i++) {
      b.box(0.05, 0.62, 0.05, 0.42 + Math.abs(i) * 0.05, 1.86, -0.4 + i * 0.26, '#c7ccc6', { part: PART.dish, pivot, team: i === 0 ? 0.8 : 0 });
    }
    for (const h of [1.92, 2.16, 2.4]) b.box(0.03, 0.04, 1.14, 0.46, h, -0.4, '#c7ccc6', { part: PART.dish, pivot });
    b.box(0.3, 0.04, 0.04, 0.6, 2.16, -0.4, DARK, { part: PART.dish, pivot });
    b.box(0.34, 0.26, 0.3, 0.68, 0.06, 0.62, OLIVE);
  },
  flaktower(b) {
    b.cyl(0.98, 1.04, 0.7, 8, 0, -0.55, 0, '#8b8878');
    b.cyl(0.9, 0.96, 0.32, 8, 0, 0.12, 0, CONCRETE);
    b.cyl(0.66, 0.66, 0.02, 8, 0, 0.44, 0, '#6f6b5c');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.box(0.44, 0.2, 0.15, Math.cos(a) * 0.8, 0.42, Math.sin(a) * 0.8, SAND, { ry: -a + Math.PI / 2 });
    }
    const pivot: [number, number, number] = [0, 0.5, 0];
    b.cyl(0.22, 0.3, 0.2, 8, 0, 0.44, 0, OLIVE, { part: PART.turret, pivot });
    b.box(0.34, 0.24, 0.5, -0.04, 0.6, 0, OLIVE, { part: PART.turret, pivot, team: 0.75, rz: 0.75 });
    for (const z of [-0.2, 0.2]) {
      for (const h of [0, 0.14]) {
        b.tube(0.032, 0.95, 6, 0.38 - h * 0.7, 1.02 + h * 0.7, z, DARK, { part: PART.turret, pivot, rz: 0.75 });
      }
    }
    b.box(0.2, 0.26, 0.24, -0.36, 0.5, 0, COAT, { part: PART.turret, pivot, team: 0.95 });
    b.cyl(0.07, 0.13, 0.12, 8, -0.36, 0.86, 0, STEEL, { part: PART.turret, pivot, team: 0.55 });
    b.box(0.13, 0.12, 0.13, -0.36, 0.75, 0, SKIN, { part: PART.turret, pivot });
    b.box(0.3, 0.2, 0.24, 0.5, 0.44, 0.42, '#59683b', { ry: 0.7 });
  },
  dronepad(b) {
    b.box(3.85, 0.7, 2.85, 0, -0.62, 0, '#7f7c62');
    b.box(3.6, 0.03, 1.95, 0, 0.08, 0.38, TARMAC);
    // Six aires de décollage
    for (const z of [0.05, 1.0]) {
      for (const x of [-1.25, -0.1, 1.05]) {
        b.cyl(0.43, 0.43, 0.035, 14, x, 0.085, z, '#d8cda9');
        b.cyl(0.38, 0.38, 0.04, 14, x, 0.085, z, '#5d5a50');
        for (const s of [-0.09, 0.09]) b.box(0.24, 0.045, 0.05, x, 0.085, z + s, '#d8cda9');
        b.box(0.05, 0.045, 0.18, x, 0.085, z, '#d8cda9');
      }
    }
    // Conteneurs-ateliers
    b.box(1.5, 0.62, 0.66, -1.0, 0.08, -0.98, NATO, { team: 0.55 });
    b.box(1.5, 0.62, 0.66, 0.62, 0.08, -0.98, GREY, { team: 0.15 });
    for (let i = 0; i < 6; i++) b.box(0.03, 0.5, 0.68, -1.6 + i * 0.24, 0.13, -0.98, NATO_DARK);
    b.box(0.5, 0.48, 0.03, 0.4, 0.08, -0.64, '#3c4244');
    b.box(0.34, 0.3, 0.03, 1.05, 0.24, -0.64, '#7fb7c4');
    b.box(1.0, 0.3, 0.5, -1.0, 0.7, -1.0, GREY, { team: 0.3 });
    // Panneaux solaires et antenne de liaison
    for (const x of [0.3, 0.86]) b.box(0.5, 0.03, 0.5, x, 0.78, -0.98, '#2f4a63', { rx: -0.35 });
    b.cyl(0.025, 0.035, 1.5, 5, 1.62, 0.08, -1.0, COMPOSITE);
    b.box(0.05, 0.3, 0.16, 1.62, 1.3, -0.92, '#d9dcd6');
    b.box(0.05, 0.3, 0.16, 1.62, 1.3, -1.08, '#d9dcd6');
    b.flag(-1.78, 0.08, 1.25, 1.5, 0.5);
  },
  jamtower(b) {
    b.box(1.85, 0.6, 1.85, 0, -0.54, 0, '#7c7a64');
    b.box(1.2, 0.56, 0.62, -0.22, 0.06, 0.54, NATO, { team: 0.55 });
    b.box(0.26, 0.4, 0.03, -0.5, 0.06, 0.86, '#3c4244');
    b.box(0.3, 0.12, 0.03, 0.06, 0.34, 0.86, '#7fb7c4');
    b.box(0.4, 0.3, 0.44, 0.62, 0.06, 0.56, GREY_DARK);
    // Pylône haubané, panneaux dans toutes les directions.
    for (const [x, z] of [
      [-0.14, -0.14],
      [0.14, -0.14],
      [-0.14, 0.14],
      [0.14, 0.14],
    ])
      b.box(0.045, 2.3, 0.045, x, 0.06, -0.3 + z, STEEL);
    for (let i = 0; i < 6; i++) {
      const y = 0.3 + i * 0.36;
      b.box(0.32, 0.03, 0.03, 0, y, -0.44, STEEL, { rz: i % 2 ? 0.5 : -0.5 });
      b.box(0.32, 0.03, 0.03, 0, y, -0.16, STEEL, { rz: i % 2 ? -0.5 : 0.5 });
      b.box(0.03, 0.03, 0.32, 0.14, y, -0.3, STEEL, { rx: i % 2 ? 0.5 : -0.5 });
    }
    for (const [h, n, r] of [
      [1.5, 6, 0.3],
      [2.05, 6, 0.26],
    ]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        b.box(0.05, 0.42, 0.2, Math.cos(a) * r, h, -0.3 + Math.sin(a) * r, '#d9dcd6', { ry: -a, team: i % 3 === 0 ? 0.8 : 0 });
      }
    }
    b.cyl(0.012, 0.02, 0.7, 4, 0, 2.36, -0.3, COMPOSITE);
    b.box(0.07, 0.07, 0.07, 0, 3.02, -0.3, '#e0452f');
    for (const [x, z, a] of [
      [0.5, -0.62, 0.62],
      [-0.5, -0.62, -0.62],
    ])
      b.box(0.015, 1.75, 0.015, x, 0.06, z, COMPOSITE, { rz: a });
  },
  sam(b) {
    b.box(1.85, 0.6, 1.85, 0, -0.54, 0, '#7c7a64');
    for (const [x, z, w, d] of [
      [0, 0.84, 1.7, 0.16],
      [0, -0.84, 1.7, 0.16],
      [-0.84, 0, 0.16, 1.5],
    ])
      b.box(w, 0.34, d, x, 0.04, z, SAND);
    b.box(1.1, 0.16, 0.6, -0.05, 0.12, 0, NATO_DARK);
    for (const s of [-1, 1]) for (const x of [-0.5, 0.4]) b.box(0.09, 0.09, 0.5, x, 0.08, s * 0.5, STEEL);
    const pivot: [number, number, number] = [0, 0.3, 0];
    b.cyl(0.3, 0.34, 0.14, 9, 0, 0.27, 0, NATO, { part: PART.turret, pivot });
    b.box(0.5, 0.2, 0.5, -0.14, 0.4, 0, NATO_DARK, { part: PART.turret, pivot });
    // Quatre conteneurs de missiles relevés
    for (const z of [-0.17, 0.17]) {
      for (const h of [0, 1]) {
        const y = 0.84 + h * 0.27;
        const x = 0.06 - h * 0.17;
        b.box(1.3, 0.24, 0.28, x, y - 0.12, z, NATO, { part: PART.turret, pivot, rz: 0.62, team: h ? 0.45 : 0.1 });
        b.box(0.03, 0.2, 0.24, x + 0.55, y + 0.28, z, '#d9dcd6', { part: PART.turret, pivot, rz: 0.62 });
      }
    }
    b.box(0.34, 0.3, 0.3, 0.62, 0.06, 0.52, GREY_DARK);
    b.box(0.05, 0.4, 0.4, 0.64, 0.4, 0.52, '#d9dcd6', { rz: 0.2 });
  },
};

export function unitGeometry(kind: UnitKind): BufferGeometry {
  const b = new ModelBuilder();
  unitBuilders[kind](b);
  return b.build();
}

export function buildingGeometry(kind: Exclude<BuildingKind, 'trench' | 'wire'>): BufferGeometry {
  const b = new ModelBuilder();
  buildingBuilders[kind](b);
  return b.build();
}

/** Bits des voisins d'une tranchée : est, sud, ouest, nord. */
export const N_E = 1;
export const N_S = 2;
export const N_W = 4;
export const N_N = 8;

/** Case de tranchée : fond de caillebotis et talus sur les côtés sans voisine. */
export function trenchGeometry(mask: number): BufferGeometry {
  const b = new ModelBuilder();
  const earth = '#6f583c';
  const lip = '#80694a';
  b.box(1.02, 0.3, 1.02, 0, -0.27, 0, '#3f3122');
  for (let i = 0; i < 4; i++) {
    if (mask & (N_E | N_W) || mask === 0) b.box(0.18, 0.03, 0.6, -0.375 + i * 0.25, 0.03, 0, i % 2 ? '#7d6243' : '#6c5438');
    else b.box(0.6, 0.03, 0.18, 0, 0.03, -0.375 + i * 0.25, i % 2 ? '#7d6243' : '#6c5438');
  }
  const side = (x: number, z: number, alongX: boolean): void => {
    if (alongX) {
      b.box(1.02, 0.34, 0.24, x, -0.05, z, earth, { rx: z > 0 ? 0.25 : -0.25 });
      for (let i = 0; i < 3; i++) b.box(0.31, 0.12, 0.19, -0.34 + i * 0.34, 0.26, z * 0.95, i % 2 ? SAND : '#b39c6c');
    } else {
      b.box(0.24, 0.34, 1.02, x, -0.05, z, earth, { rz: x > 0 ? -0.25 : 0.25 });
      for (let i = 0; i < 3; i++) b.box(0.19, 0.12, 0.31, x * 0.95, 0.26, -0.34 + i * 0.34, i % 2 ? SAND : '#b39c6c');
    }
  };
  if (!(mask & N_E)) side(0.46, 0, false);
  if (!(mask & N_W)) side(-0.46, 0, false);
  if (!(mask & N_S)) side(0, 0.46, true);
  if (!(mask & N_N)) side(0, -0.46, true);
  for (const [x, z] of [
    [0.45, 0.45],
    [-0.45, 0.45],
    [0.45, -0.45],
    [-0.45, -0.45],
  ])
    b.box(0.16, 0.36, 0.16, x, -0.05, z, lip);
  return b.build();
}

export function wireGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  const W = '#8b8f8e';
  for (const [x, z] of [
    [-0.32, -0.3],
    [0.3, 0.28],
    [0.32, -0.34],
    [-0.3, 0.32],
  ]) {
    b.box(0.05, 0.5, 0.05, x, -0.02, z, '#5d472e', { rx: z * 0.5, rz: x * 0.5 });
  }
  for (const [y, a] of [
    [0.16, 0.8],
    [0.28, -0.75],
    [0.36, 0.05],
    [0.22, 1.6],
    [0.12, -0.2],
  ])
    b.box(1.12, 0.022, 0.022, 0, y, 0, W, { ry: a, rz: a * 0.12 });
  for (let i = 0; i < 7; i++) {
    const t = i / 7;
    b.box(0.36, 0.02, 0.02, -0.45 + t * 0.95, 0.2, Math.sin(i * 2) * 0.25, W, { rz: i % 2 ? 0.9 : -0.9, ry: i });
  }
  return b.build();
}

export function steelNodeGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  b.blob(0.42, -0.12, 0.12, 0.08, '#6b5a50', { ry: 0.4 }, 0.8);
  b.blob(0.34, 0.2, 0.1, -0.16, '#7a5442', { ry: 1.2 }, 0.9);
  b.blob(0.24, 0.14, 0.1, 0.28, '#8d4d2e', { ry: 2 }, 0.9);
  b.blob(0.2, -0.24, 0.32, -0.12, '#a3623a', { ry: 0.9 });
  b.box(0.16, 0.12, 0.12, 0.16, 0.34, -0.12, '#8f9aa1', { ry: 0.6, rz: 0.4 });
  b.box(0.12, 0.1, 0.14, -0.08, 0.42, 0.06, '#a4aeb3', { ry: 1.4, rx: 0.5 });
  return b.build();
}

export function oilGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  b.cyl(0.85, 0.95, 0.1, 9, 0, -0.03, 0, '#3a3128');
  b.cyl(0.6, 0.6, 0.03, 9, 0.02, 0.06, 0, '#16130f');
  b.cyl(0.24, 0.24, 0.03, 7, 0.7, 0.03, 0.55, '#1c1813');
  b.blob(0.16, -0.7, 0.05, 0.4, '#57493a');
  b.blob(0.12, 0.62, 0.05, -0.6, '#57493a');
  return b.build();
}

export type TreeKind = 'pine' | 'oak' | 'dead';

export function treeGeometry(kind: TreeKind): BufferGeometry {
  const b = new ModelBuilder();
  if (kind === 'pine') {
    b.cyl(0.06, 0.09, 0.4, 5, 0, -0.1, 0, '#4d3a27');
    b.cone(0.5, 0.85, 6, 0, 0.22, 0, '#36512f');
    b.cone(0.37, 0.75, 6, 0, 0.72, 0, '#41603a', { ry: 0.5 });
    b.cone(0.22, 0.55, 5, 0, 1.2, 0, '#4d6e42', { ry: 0.2 });
  } else if (kind === 'oak') {
    b.cyl(0.07, 0.11, 0.65, 5, 0, -0.1, 0, '#57422c');
    b.blob(0.5, 0, 0.92, 0, '#5b7038', { ry: 0.3 }, 0.85);
    b.blob(0.34, 0.26, 0.75, 0.18, '#687c40', { ry: 1.1 }, 0.85);
    b.blob(0.3, -0.24, 0.78, -0.2, '#506633', { ry: 2 }, 0.85);
  } else {
    b.cyl(0.04, 0.1, 1.05, 5, 0, -0.1, 0, '#4b4036', { rz: 0.08 });
    b.box(0.4, 0.045, 0.045, 0.16, 0.66, 0, '#4b4036', { rz: 0.75 });
    b.box(0.3, 0.04, 0.04, -0.12, 0.5, 0.03, '#564a3e', { rz: -0.8, ry: 0.6 });
  }
  return b.build();
}

export function ruinGeometry(variant: number): BufferGeometry {
  const b = new ModelBuilder();
  const w = ['#a3937a', '#94836a', '#8c6a55'][variant % 3];
  if (variant === 0) {
    b.box(1.02, 0.9, 0.3, 0, -0.1, 0, w);
    b.box(0.4, 0.55, 0.3, -0.3, 0.8, 0, w);
    b.box(0.3, 0.32, 0.31, 0.2, 0.35, 0, '#3d342b');
  } else if (variant === 1) {
    b.box(0.3, 1.25, 1.02, 0, -0.1, 0, w);
    b.box(0.3, 0.4, 0.35, 0, 1.15, 0.32, w);
    b.box(0.31, 0.36, 0.28, 0, 0.45, -0.1, '#3d342b');
  } else {
    b.box(0.85, 0.4, 0.8, 0, -0.1, 0, w, { ry: 0.3 });
    b.box(0.3, 0.75, 0.3, -0.25, -0.1, -0.25, w, { ry: 0.6, rz: 0.12 });
  }
  b.box(0.3, 0.16, 0.24, 0.32, 0, 0.36, '#7d6d58', { ry: 0.7 });
  b.box(0.22, 0.12, 0.26, -0.35, 0, 0.38, '#8a5a44', { ry: 1.9 });
  b.box(0.5, 0.07, 0.08, 0.1, 0.06, -0.4, '#4b3a28', { ry: 0.4, rz: 0.15 });
  return b.build();
}

/** Coque d'échafaudage affichée pendant un chantier, pour une case unité. */
export function scaffoldGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  for (const x of [-0.48, 0.48]) for (const z of [-0.48, 0.48]) b.box(0.03, 1, 0.03, x, 0, z, WOOD);
  for (const y of [0.3, 0.65, 0.98]) {
    for (const s of [-0.48, 0.48]) {
      b.box(0.98, 0.025, 0.02, 0, y, s, PLANK);
      b.box(0.02, 0.025, 0.98, s, y, 0, PLANK);
    }
  }
  b.box(1, 0.03, 1, 0, 0, 0, '#7a6a4d');
  return b.build();
}

export function shellGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  b.tube(0.06, 0.24, 6, 0, 0, 0, '#3a3d3f');
  return b.build();
}

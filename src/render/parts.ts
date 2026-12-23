import { ModelBuilder, PART } from './builder';

// Teintes tirées des uniformes et du matériel de chaque époque.
export const COAT = '#ffffff';
export const LEATHER = '#5b4028';
export const BOOT = '#33261a';
export const SKIN = '#d8a57f';
export const STEEL = '#4c5358';
export const DARK = '#2e3235';
export const WOOD = '#8a6440';
export const PLANK = '#a5804f';
export const STONE = '#c9bb9a';
export const BRICK = '#9a5a41';
export const SLATE = '#59636c';
export const SAND = '#c3ad7c';
export const CONCRETE = '#a7a496';
export const CANVAS = '#d9cfb2';
export const OLIVE = '#737857';
export const OLIVE_DARK = '#565b43';
export const TARMAC = '#6f6a5e';
export const SKY = '#a9b3ae';
export const NATO = '#6d7460';
export const NATO_DARK = '#4a5043';
export const GREY = '#8d928d';
export const GREY_DARK = '#5b6163';
export const COMPOSITE = '#2f3436';
export const JET = '#8f989b';
export const JET_DARK = '#666e72';
export const GLASS = '#5d7f8e';
export const COLD = '#6b7452';
export const COLD_DARK = '#4b5239';
export const DESERT = '#b8a273';
export const DESERT_DARK = '#8b784f';
export const DRONE = '#c3c7c1';

export function soldier(b: ModelBuilder, x: number, z: number, opts: { rifle?: boolean; hat?: 'helmet' | 'cap' | 'pot'; crouch?: number; scale?: number } = {}): void {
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

export function sandbags(b: ModelBuilder, x: number, z: number, n: number, alongX: boolean, rows = 2): void {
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
export function track(b: ModelBuilder, half: number, h: number, z: number, w: number, wheels: number): void {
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
export function modern(b: ModelBuilder, x: number, z: number, opts: { rifle?: boolean; crouch?: number; goggles?: boolean }): void {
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
export function quad(b: ModelBuilder, x: number, y: number, z: number, r: number, charge: boolean): void {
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

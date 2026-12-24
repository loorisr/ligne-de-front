import { PART, type ModelBuilder } from './builder';
import { CANVAS, DARK, GREY_DARK, PLANK, WOOD } from './parts';

const SKIN = '#7f8661';
const SEAM = '#a9ad86';
const ROPE = '#d9cba0';
const PUMP = '#c8452f';

/** Corde tendue du leurre à un piquet planté au sol. */
function stay(b: ModelBuilder, x: number, y: number, z: number, sx: number, sz: number): void {
  const dx = sx - x;
  const dz = sz - z;
  const flat = Math.sqrt(dx * dx + dz * dz);
  b.tube(0.012, Math.sqrt(flat * flat + y * y), 4, (x + sx) / 2, y / 2, (z + sz) / 2, ROPE, { ry: Math.atan2(-dz, dx), rz: -Math.atan2(y, flat) });
  b.box(0.035, 0.12, 0.035, sx, 0, sz, WOOD);
}

/** Leurres, tels que leur propriétaire les voit. L'ennemi, lui, voit le modèle de l'engin imité. */
export const decoyUnits = {
  dummy(b: ModelBuilder): void {
    // Boudins des chenilles, serrés par des sangles
    for (const z of [-0.42, 0.42]) {
      b.tube(0.2, 1.44, 10, 0, 0.21, z, DARK);
      for (const x of [-0.72, 0.72]) b.blob(0.2, x, 0.21, z, DARK);
      for (const x of [-0.5, -0.17, 0.17, 0.5]) b.tube(0.208, 0.035, 10, x, 0.21, z, SEAM);
    }
    // Caisse et tourelle : des coussins de toile, coutures claires
    b.tube(0.27, 1.3, 9, -0.02, 0.37, 0, SKIN);
    b.box(1.34, 0.24, 0.74, -0.02, 0.28, 0, SKIN, { team: 0.35 });
    for (const x of [-0.45, 0.02, 0.46]) b.box(0.03, 0.26, 0.76, x, 0.275, 0, SEAM);
    const pivot: [number, number, number] = [-0.04, 0.58, 0];
    b.cyl(0.25, 0.38, 0.26, 9, -0.04, 0.54, 0, SKIN, { part: PART.turret, pivot, team: 0.7 });
    b.cyl(0.39, 0.39, 0.03, 9, -0.04, 0.54, 0, SEAM, { part: PART.turret, pivot });
    b.blob(0.13, -0.12, 0.82, 0.06, SKIN, { part: PART.turret, pivot }, 0.6);
    // Le canon mollit un peu
    b.tube(0.06, 0.46, 7, 0.46, 0.68, 0, SKIN, { part: PART.turret, pivot, rz: -0.05 });
    b.tube(0.05, 0.42, 7, 0.87, 0.63, 0, SKIN, { part: PART.turret, pivot, rz: -0.2 });
    b.tube(0.062, 0.03, 7, 0.67, 0.67, 0, SEAM, { part: PART.turret, pivot, rz: -0.1 });
    // Haubans, et le compresseur au bout de son tuyau
    for (const x of [-0.55, 0.55]) for (const s of [-1, 1]) stay(b, x, 0.42, s * 0.36, x * 1.6, s * 0.98);
    b.box(0.24, 0.17, 0.18, -1.06, 0.03, 0.2, PUMP);
    b.cyl(0.05, 0.05, 0.06, 7, -1.06, 0.2, 0.2, GREY_DARK);
    b.tube(0.025, 0.34, 5, -0.82, 0.14, 0.17, DARK, { ry: 0.15 });
  },
};

export const decoyBuildings = {
  dummysam(b: ModelBuilder): void {
    // Faux merlon de caisses et de toile
    for (const [x, z, w, d] of [
      [0, 0.84, 1.7, 0.16],
      [0, -0.84, 1.7, 0.16],
      [-0.84, 0, 0.16, 1.5],
    ])
      b.box(w, 0.32, d, x, 0, z, CANVAS);
    for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) for (const s of [-1, 1]) b.box(0.05, 0.36, 0.2, x, 0, s * 0.84, WOOD);
    // Châssis en planches sur deux tréteaux
    b.box(1.1, 0.07, 0.62, -0.05, 0.24, 0, PLANK);
    for (const x of [-0.5, 0.4]) {
      b.box(0.06, 0.34, 0.06, x, 0, 0.22, WOOD, { rx: 0.25 });
      b.box(0.06, 0.34, 0.06, x, 0, -0.22, WOOD, { rx: -0.25 });
    }
    b.box(0.09, 0.5, 0.09, -0.3, 0.28, 0, WOOD);
    b.box(0.07, 0.62, 0.07, 0.26, 0.28, 0.12, WOOD, { rz: -0.2 });
    b.box(0.07, 0.62, 0.07, 0.26, 0.28, -0.12, WOOD, { rz: -0.2 });
    // Quatre tubes de toile peinte, cerclés de bois, ouverts et vides
    for (const z of [-0.17, 0.17]) {
      for (const h of [0, 1]) {
        const y = 0.84 + h * 0.27;
        const x = 0.06 - h * 0.17;
        b.box(1.26, 0.22, 0.27, x, y - 0.11, z, h ? CANVAS : SKIN, { rz: 0.62, team: h ? 0.55 : 0.2 });
        b.box(0.02, 0.18, 0.22, x + 0.52, y + 0.29, z, DARK, { rz: 0.62 });
        for (const k of [-0.4, 0.05, 0.42]) b.box(0.05, 0.25, 0.3, x + k * 0.81, y - 0.125 + k * 0.58, z, PLANK, { rz: 0.62 });
      }
    }
    // Faux radar : un cadre et un drap
    b.box(0.06, 0.62, 0.06, 0.62, 0, 0.36, WOOD);
    b.box(0.06, 0.62, 0.06, 0.62, 0, 0.68, WOOD);
    b.box(0.03, 0.34, 0.4, 0.62, 0.34, 0.52, CANVAS, { rz: 0.12 });
    for (const s of [-1, 1]) stay(b, -0.5, 0.9, s * 0.2, -0.62, s * 0.66);
  },
};

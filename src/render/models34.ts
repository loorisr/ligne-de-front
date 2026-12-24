import type { BuildingKind, UnitKind } from '../sim/data';
import { PART, type ModelBuilder } from './builder';
import {
  BOOT, COAT, COLD, COLD_DARK, COMPOSITE, CONCRETE, DARK, DESERT, DESERT_DARK, GLASS, GREY, GREY_DARK, JET, JET_DARK, NATO, NATO_DARK, SAND, SKIN, SLATE, STEEL, TARMAC, WOOD, modern, track,
} from './parts';

/** Modèles de la Guerre froide et de la Guerre de précision. */

type P3 = [number, number, number];

/** Fantassin des années 1950 à 1980 : casque rond, brelage, fusil d'assaut à chargeur courbe. */
function trooper60(b: ModelBuilder, x: number, z: number, opts: { rifle?: boolean; crouch?: number } = {}): void {
  const c = opts.crouch ?? 0;
  const leg = 0.3 - c * 0.14;
  b.box(0.12, leg, 0.12, x, 0, z - 0.09, BOOT, { part: PART.legA, pivot: [x, leg, z - 0.09] });
  b.box(0.12, leg, 0.12, x, 0, z + 0.09, BOOT, { part: PART.legB, pivot: [x, leg, z + 0.09] });
  b.box(0.22, 0.14, 0.3, x, leg - 0.04, z, COLD, { team: 0.8 });
  b.box(0.2, 0.26, 0.29, x + c * 0.05, leg + 0.09, z, COAT, { team: 0.95, rz: -c * 0.35 });
  b.box(0.225, 0.05, 0.305, x, leg + 0.07, z, COLD_DARK);
  for (const s of [-0.09, 0.09]) b.box(0.03, 0.22, 0.04, x + 0.1 + c * 0.05, leg + 0.1, z + s, COLD_DARK, { rz: -c * 0.35 });
  const hy = leg + 0.36 - c * 0.03;
  const hx = x + c * 0.1;
  b.box(0.14, 0.14, 0.14, hx + 0.01, hy, z, SKIN);
  b.cyl(0.125, 0.145, 0.06, 9, hx, hy + 0.08, z, COLD, { team: 0.4 });
  b.cyl(0.05, 0.125, 0.08, 9, hx, hy + 0.14, z, COLD, { team: 0.4 });
  b.box(0.12, 0.2, 0.22, x - 0.17, leg + 0.1, z, COLD_DARK);
  if (!opts.rifle) return;
  b.box(0.26, 0.08, 0.08, x + 0.12, leg + 0.2, z - 0.14, COAT, { team: 0.9, rz: 0.15 });
  b.box(0.2, 0.08, 0.08, x + 0.14, leg + 0.18, z + 0.13, COAT, { team: 0.9, rz: 0.1, ry: 0.4 });
  b.box(0.16, 0.06, 0.04, x + 0.1, leg + 0.22, z - 0.05, WOOD, { rz: 0.08 });
  b.box(0.24, 0.055, 0.045, x + 0.29, leg + 0.24, z - 0.05, DARK, { rz: 0.08 });
  b.box(0.05, 0.14, 0.035, x + 0.3, leg + 0.12, z - 0.05, DARK, { rz: 0.35 });
  b.tube(0.013, 0.22, 5, x + 0.51, leg + 0.29, z - 0.05, DARK, { rz: 0.08 });
}

/** Tube lance-missile porté à l'épaule. */
function shoulderTube(b: ModelBuilder, x: number, y: number, z: number, len: number, r: number, css: string, up = 0): void {
  b.tube(r, len, 8, x, y, z, css, { rz: up, part: PART.recoil });
  b.box(0.05, 0.12, 0.04, x + 0.05, y - 0.15, z, DARK, { part: PART.recoil });
  b.box(0.12, 0.08, 0.05, x + 0.02, y + r, z + r * 0.6, DARK, { rz: up, part: PART.recoil });
}

/** Camion ou châssis à roues. */
function wheels(b: ModelBuilder, xs: number[], z: number, r: number, css: string): void {
  for (const x of xs) {
    for (const s of [-z, z]) {
      b.wheel(r, 0.14, 9, x, r, s, DARK);
      b.wheel(r * 0.48, 0.16, 6, x, r, s, css);
    }
  }
}

/** Paire d'ailes vue de dessus : contour (x, envergure) de l'aile droite, dans le sens antihoraire. */
function wings(b: ModelBuilder, outline: [number, number][], thick: number, y: number, css: string, team = 0): void {
  b.prism(outline, thick, 0, y, 0, css, { rx: Math.PI / 2, team });
  b.prism(outline.map(([x, z]): [number, number] => [x, -z]).reverse(), thick, 0, y, 0, css, { rx: Math.PI / 2, team });
}

/** Rotor principal (deux ou quatre pales) et rotor de queue. */
function rotors(b: ModelBuilder, y: number, span: number, blades: 2 | 4, tailX: number, tailY: number): void {
  const pivot: P3 = [0, y, 0];
  b.cyl(0.035, 0.05, 0.16, 6, 0, y - 0.14, 0, DARK);
  b.cyl(0.07, 0.07, 0.05, 7, 0, y, 0, DARK, { part: PART.rotor, pivot });
  b.box(span, 0.022, 0.085, 0, y + 0.02, 0, COMPOSITE, { part: PART.rotor, pivot });
  if (blades === 4) b.box(0.085, 0.022, span, 0, y + 0.02, 0, COMPOSITE, { part: PART.rotor, pivot });
  // Rotor de queue : une seule pale oblique, figée, suffit à cette échelle.
  b.box(0.05, 0.05, 0.06, tailX, tailY - 0.025, 0.06, DARK);
  b.box(0.045, 0.42, 0.015, tailX, tailY - 0.21, 0.09, GREY_DARK, { rz: 0.5 });
}

export const coldUnits = {
  assault(b) {
    trooper60(b, 0, 0, { rifle: true });
  },
  gpmg(b) {
    trooper60(b, -0.24, -0.1, { crouch: 1 });
    trooper60(b, -0.3, 0.32, { crouch: 0.8 });
    for (const z of [-0.1, 0.1]) b.box(0.025, 0.25, 0.025, 0.46, 0, z - 0.1, DARK, { rx: z * 4 });
    b.box(0.2, 0.07, 0.05, -0.02, 0.25, -0.1, WOOD, { part: PART.recoil });
    b.box(0.3, 0.1, 0.07, 0.2, 0.25, -0.1, DARK, { part: PART.recoil });
    b.tube(0.024, 0.46, 6, 0.56, 0.31, -0.1, STEEL, { part: PART.recoil });
    // Bande de cartouches
    for (let i = 0; i < 5; i++) b.box(0.03, 0.05, 0.06, 0.2, 0.26 - i * 0.045, -0.03 + i * 0.02, '#b79a4d');
    b.box(0.2, 0.13, 0.13, 0.18, 0, 0.08, COLD);
  },
  rpg(b) {
    trooper60(b, -0.04, 0, { crouch: 0.25 });
    shoulderTube(b, 0.06, 0.64, -0.12, 0.72, 0.035, '#7a6243', 0.05);
    b.cone(0.075, 0.2, 7, 0.56, 0.57, -0.12, COLD, { rz: -Math.PI / 2 + 0.05, part: PART.recoil });
    b.cone(0.075, 0.1, 7, 0.44, 0.61, -0.12, COLD, { rz: Math.PI / 2 + 0.05, part: PART.recoil });
    b.cone(0.07, 0.14, 7, -0.32, 0.54, -0.12, DARK, { rz: -Math.PI / 2, part: PART.recoil });
    // Roquettes de réserve dans le dos
    for (const z of [-0.05, 0.07]) b.tube(0.03, 0.34, 6, -0.28, 0.56, z, COLD, { rz: 1.35 });
  },
  manpads(b) {
    trooper60(b, -0.04, 0, {});
    shoulderTube(b, 0.08, 0.78, -0.13, 0.9, 0.045, COLD, 0.55);
    b.tube(0.055, 0.1, 8, 0.44, 0.99, -0.13, DARK, { rz: 0.55, part: PART.recoil });
    b.box(0.12, 0.11, 0.1, 0.16, 0.6, -0.13, GREY_DARK, { rz: 0.55, part: PART.recoil });
    b.box(0.26, 0.08, 0.08, 0.12, 0.52, -0.14, COAT, { team: 0.9, rz: 0.7 });
    b.tube(0.045, 0.7, 7, -0.24, 0.52, 0.06, COLD, { rz: 1.4 });
  },
  apc(b) {
    for (const z of [-0.36, 0.36]) track(b, 0.74, 0.32, z, 0.18, 6);
    b.box(1.36, 0.16, 0.56, 0, 0.12, 0, COLD_DARK);
    // Avant en coin très allongé, caisse basse.
    b.prism(
      [
        [-0.8, 0.28],
        [0.5, 0.28],
        [0.94, 0.38],
        [0.1, 0.56],
        [-0.78, 0.56],
      ],
      0.9,
      0,
      0,
      0,
      COLD,
    );
    for (const z of [-0.46, 0.46]) b.box(1.2, 0.1, 0.03, -0.12, 0.34, z, COLD, { team: 0.7 });
    for (const z of [-0.18, 0.18]) b.box(0.05, 0.22, 0.28, -0.8, 0.3, z, COLD_DARK);
    const pivot: P3 = [0.02, 0.56, 0];
    b.cyl(0.18, 0.28, 0.16, 9, 0.02, 0.56, 0, COLD, { part: PART.turret, pivot, team: 0.8 });
    b.tube(0.036, 0.44, 7, 0.38, 0.63, 0, DARK, { part: PART.barrel, pivot });
    b.tube(0.03, 0.4, 6, 0.24, 0.77, 0, COLD_DARK, { part: PART.turret, pivot });
    b.cone(0.03, 0.09, 6, 0.48, 0.725, 0, DARK, { part: PART.turret, pivot, rz: -Math.PI / 2 });
  },
  tank60(b) {
    for (const z of [-0.46, 0.46]) track(b, 0.94, 0.37, z, 0.24, 5);
    b.box(1.74, 0.2, 0.7, 0, 0.14, 0, COLD_DARK);
    b.prism(
      [
        [-0.96, 0.36],
        [0.66, 0.36],
        [0.98, 0.44],
        [0.62, 0.56],
        [-0.94, 0.56],
      ],
      1.14,
      0,
      0,
      0,
      COLD,
    );
    for (const z of [-0.5, 0.5]) b.tube(0.09, 0.3, 7, -0.94, 0.52, z * 0.5, COLD_DARK, { ry: Math.PI / 2 });
    for (const z of [-0.56, 0.56]) b.box(0.4, 0.06, 0.18, -0.5, 0.56, z * 0.9, COLD_DARK);
    // Tourelle en bol, projecteur infrarouge, long canon à évacuateur de fumée.
    const pivot: P3 = [0.08, 0.56, 0];
    b.cyl(0.36, 0.48, 0.16, 11, 0.08, 0.56, 0, COLD, { part: PART.turret, pivot, team: 0.65 });
    b.cyl(0.14, 0.36, 0.12, 11, 0.08, 0.72, 0, COLD, { part: PART.turret, pivot, team: 0.65 });
    b.cyl(0.1, 0.11, 0.07, 8, -0.04, 0.8, -0.16, COLD_DARK, { part: PART.turret, pivot });
    b.box(0.09, 0.14, 0.14, 0.44, 0.72, -0.2, GREY_DARK, { part: PART.turret, pivot });
    b.box(0.02, 0.1, 0.1, 0.49, 0.74, -0.2, '#e8dba8', { part: PART.turret, pivot });
    b.tube(0.045, 1.0, 8, 0.98, 0.69, 0, DARK, { part: PART.barrel, pivot });
    b.tube(0.065, 0.16, 8, 1.36, 0.69, 0, COLD, { part: PART.barrel, pivot });
    b.box(0.013, 0.5, 0.013, -0.22, 0.74, 0.18, DARK, { part: PART.turret, pivot });
    // Schnorkel rangé à l'arrière
    b.tube(0.04, 0.6, 6, -0.42, 0.7, 0, COLD_DARK, { part: PART.turret, pivot, ry: Math.PI / 2 });
  },
  rockets(b) {
    wheels(b, [-0.66, -0.3, 0.62], 0.32, 0.18, COLD);
    b.box(1.8, 0.1, 0.5, -0.02, 0.24, 0, COLD_DARK);
    // Cabine à capot long
    b.box(0.34, 0.22, 0.52, 0.82, 0.32, 0, COLD, { team: 0.45 });
    b.box(0.36, 0.42, 0.66, 0.46, 0.32, 0, COLD, { team: 0.6 });
    b.box(0.03, 0.17, 0.56, 0.645, 0.53, 0, GLASS);
    for (const z of [-0.2, 0.2]) b.box(0.03, 0.07, 0.07, 0.995, 0.4, z, '#f1e6b0');
    // Quatre rangées de tubes relevés vers l'avant
    b.box(0.5, 0.22, 0.4, -0.5, 0.34, 0, COLD_DARK);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5; k++) {
        const z = (k - 2) * 0.13;
        const y = 0.72 + row * 0.12;
        const x = -0.42 - row * 0.07;
        b.tube(0.056, 0.92, 6, x, y, z, row === 2 && k % 4 === 0 ? COAT : COLD, { rz: 0.5, part: PART.recoil, team: row === 2 && k % 4 === 0 ? 0.9 : 0 });
        b.tube(0.04, 0.02, 6, x + 0.407, y + 0.222, z, DARK, { rz: 0.5, part: PART.recoil });
      }
    }
    for (const z of [-0.36, 0.36]) b.box(0.05, 0.3, 0.05, -0.94, 0.02, z, STEEL, { rz: 0.4 });
  },
  heli(b) {
    const y = 0.42;
    // Silhouette étroite de l'hélicoptère d'escorte des années 1960.
    b.prism(
      [
        [-0.42, -0.1],
        [0.42, -0.14],
        [0.74, -0.04],
        [0.56, 0.12],
        [0.16, 0.3],
        [-0.36, 0.3],
        [-0.5, 0.1],
      ],
      0.3,
      0,
      y,
      0,
      COLD,
    );
    b.prism(
      [
        [0.1, 0.12],
        [0.62, 0.08],
        [0.42, 0.24],
        [0.14, 0.32],
      ],
      0.25,
      0,
      y,
      0,
      GLASS,
    );
    b.box(0.32, 0.17, 0.24, -0.2, y + 0.26, 0, COLD_DARK);
    b.tube(0.06, 0.12, 7, -0.4, y + 0.32, 0, DARK);
    b.prism(
      [
        [-1.28, 0.16],
        [-0.42, -0.02],
        [-0.42, 0.18],
        [-1.28, 0.24],
      ],
      0.12,
      0,
      y,
      0,
      COLD,
    );
    b.box(0.2, 0.3, 0.05, -1.24, y + 0.2, 0, COAT, { team: 1, rz: 0.35 });
    b.box(0.16, 0.025, 0.5, -0.94, y + 0.12, 0, COLD, { team: 0.6 });
    b.box(0.34, 0.2, 0.312, -0.22, y - 0.01, 0, COAT, { team: 0.95 });
    b.box(0.2, 0.17, 0.135, -0.84, y + 0.07, 0, COAT, { team: 0.95 });
    // Moignons d'ailes et paniers de roquettes
    b.box(0.22, 0.03, 0.96, 0, y + 0.02, 0, COLD_DARK);
    for (const s of [-1, 1]) {
      b.tube(0.085, 0.4, 8, 0.04, y - 0.06, s * 0.42, COLD);
      b.tube(0.07, 0.02, 8, 0.25, y - 0.06, s * 0.42, DARK);
      // Patins
      b.box(0.86, 0.025, 0.03, 0.08, 0, s * 0.22, DARK);
      for (const x of [-0.12, 0.28]) b.box(0.025, 0.3, 0.025, x, 0, s * 0.19, DARK, { rx: s * 0.2 });
    }
    b.blob(0.09, 0.6, y - 0.13, 0, COLD_DARK);
    b.tube(0.02, 0.24, 5, 0.74, y - 0.15, 0, DARK);
    rotors(b, y + 0.52, 2.0, 2, -1.3, y + 0.36);
  },
  lifter(b) {
    // Hélicoptère lourd à deux rotors en tandem, rampe à l'arrière.
    const y = 0.2;
    b.prism(
      [
        [-0.92, 0.3],
        [-0.62, 0],
        [0.72, 0],
        [0.98, 0.14],
        [0.9, 0.36],
        [0.72, 0.5],
        [-0.9, 0.5],
      ],
      0.46,
      0,
      y,
      0,
      COLD,
    );
    b.prism(
      [
        [0.74, 0.2],
        [0.985, 0.16],
        [0.91, 0.35],
        [0.74, 0.46],
      ],
      0.4,
      0,
      y + 0.012,
      0,
      GLASS,
    );
    // Rampe et soute sombre
    b.box(0.34, 0.03, 0.36, -0.79, y + 0.125, 0, DARK, { rz: -0.785 });
    // Pylônes des rotors, celui de l'arrière plus haut.
    b.prism(
      [
        [0.4, 0.48],
        [0.86, 0.44],
        [0.72, 0.68],
        [0.5, 0.68],
      ],
      0.26,
      0,
      y,
      0,
      COLD_DARK,
    );
    b.prism(
      [
        [-0.98, 0.42],
        [-0.36, 0.48],
        [-0.62, 0.92],
        [-0.92, 0.92],
      ],
      0.24,
      0,
      y,
      0,
      COLD,
    );
    b.prism(
      [
        [-0.95, 0.66],
        [-0.48, 0.68],
        [-0.62, 0.93],
        [-0.93, 0.93],
      ],
      0.25,
      0,
      y,
      0,
      COAT,
      { team: 1 },
    );
    b.box(0.5, 0.2, 0.472, -0.1, y + 0.17, 0, COAT, { team: 0.95 });
    for (const s of [-1, 1]) {
      // Réservoirs latéraux, moteurs, hublots, roues.
      b.box(1.16, 0.13, 0.1, 0.02, y + 0.02, s * 0.26, COLD_DARK);
      b.tube(0.085, 0.34, 8, -0.7, y + 0.6, s * 0.19, GREY_DARK);
      b.tube(0.06, 0.02, 8, -0.88, y + 0.6, s * 0.19, DARK);
      for (const x of [-0.46, 0.28, 0.5]) b.box(0.08, 0.08, 0.478, x, y + 0.27, 0, GLASS);
      for (const x of [-0.5, 0.54]) b.wheel(0.09, 0.07, 8, x, 0.09, s * 0.26, DARK);
    }
    for (const [x, top] of [[0.6, y + 0.72], [-0.77, y + 0.97]] as const) {
      const pivot: P3 = [x, top, 0];
      b.cyl(0.04, 0.05, 0.12, 6, x, top - 0.09, 0, DARK);
      b.cyl(0.08, 0.08, 0.05, 7, x, top, 0, DARK, { part: PART.rotor, pivot });
      for (const a of [0, 1, 2]) {
        const t = (a * Math.PI * 2) / 3 + (x > 0 ? 0 : Math.PI / 3);
        b.box(0.8, 0.022, 0.085, x + Math.cos(t) * 0.4, top + 0.02, -Math.sin(t) * 0.4, COMPOSITE, { ry: t, part: PART.rotor, pivot });
      }
    }
  },
  mig(b) {
    const y = 0.44;
    // Fuselage en cigare, entrée d'air dans le nez, aile delta.
    b.tube(0.15, 1.3, 9, 0.0, y, 0, JET);
    b.cone(0.15, 0.24, 9, 0.77, y - 0.12, 0, JET, { rz: -Math.PI / 2 });
    b.tube(0.1, 0.03, 8, 0.78, y, 0, DARK);
    b.cone(0.055, 0.2, 7, 0.86, y - 0.1, 0, COLD_DARK, { rz: -Math.PI / 2 });
    b.box(0.3, 0.09, 0.13, 0.3, y + 0.12, 0, GLASS);
    b.box(0.6, 0.07, 0.09, -0.12, y + 0.13, 0, JET);
    for (const s of [-1, 1]) {
      b.tube(0.026, 0.38, 5, 0.0, y - 0.11, s * 0.4, '#e4e2d8');
      b.box(0.035, 0.2, 0.035, -0.08, y - 0.34, s * 0.18, DARK);
      b.wheel(0.07, 0.05, 7, -0.08, 0.08, s * 0.18, DARK);
    }
    wings(b, [[0.28, 0.1], [-0.3, 0.5], [-0.46, 0.5], [-0.5, 0.1]], 0.032, y - 0.03, JET);
    wings(b, [[-0.3, 0.49], [-0.44, 0.64], [-0.52, 0.64], [-0.46, 0.49]], 0.034, y - 0.03, COAT, 1);
    wings(b, [[-0.52, 0.08], [-0.74, 0.36], [-0.84, 0.36], [-0.76, 0.08]], 0.026, y, JET, 0.35);
    b.prism(
      [
        [-0.72, 0.1],
        [-0.1, 0.12],
        [-0.5, 0.48],
        [-0.74, 0.5],
      ],
      0.035,
      0,
      y,
      0,
      COAT,
      { team: 1 },
    );
    b.tube(0.115, 0.1, 8, -0.68, y, 0, COMPOSITE);
    b.box(0.03, 0.2, 0.03, 0.5, y - 0.34, 0, DARK);
    b.wheel(0.06, 0.04, 7, 0.5, 0.07, 0, DARK);
  },
  striker(b) {
    const y = 0.48;
    // Avion d'attaque trapu : aile haute droite, deux bidons, chapelet de bombes.
    b.prism(
      [
        [-0.78, -0.02],
        [0.3, -0.18],
        [0.8, -0.1],
        [0.86, 0.02],
        [0.4, 0.14],
        [-0.78, 0.14],
      ],
      0.28,
      0,
      y,
      0,
      COLD,
    );
    b.prism(
      [
        [0.2, 0.1],
        [0.62, 0.06],
        [0.5, 0.2],
        [0.28, 0.24],
      ],
      0.18,
      0,
      y,
      0,
      GLASS,
    );
    for (const s of [-1, 1]) {
      b.box(0.5, 0.045, 0.42, -0.02, y - 0.03, s * 0.34, COLD);
      b.box(0.38, 0.04, 0.36, -0.08, y - 0.02, s * 0.72, COLD_DARK);
      b.box(0.3, 0.045, 0.2, -0.1, y - 0.02, s * 0.98, COAT, { team: 1 });
      b.tube(0.075, 0.48, 8, 0.02, y - 0.13, s * 0.46, COLD_DARK);
      for (const z of [0.68, 0.84]) b.tube(0.045, 0.24, 6, 0.0, y - 0.1, s * z, '#8f8a66');
      b.box(0.24, 0.03, 0.34, -0.74, y + 0.08, s * 0.24, COLD);
      b.tube(0.09, 0.4, 8, -0.32, y + 0.12, s * 0.17, COLD_DARK);
      b.tube(0.07, 0.02, 8, -0.53, y + 0.12, s * 0.17, DARK);
      b.box(0.04, 0.24, 0.04, -0.06, y - 0.4, s * 0.24, DARK);
      b.wheel(0.08, 0.06, 7, -0.06, 0.09, s * 0.24, DARK);
    }
    b.box(0.28, 0.34, 0.045, -0.7, y + 0.12, 0, COAT, { team: 1, rz: 0.2 });
    b.tube(0.04, 0.2, 6, 0.88, y - 0.1, 0, DARK);
    b.box(0.03, 0.22, 0.03, 0.56, y - 0.4, 0, DARK);
    b.wheel(0.07, 0.05, 7, 0.56, 0.08, 0, DARK);
  },
  ranger(b) {
    modern(b, 0, 0, { rifle: true });
    b.box(0.24, 0.07, 0.21, 0.0, 0.42, 0, DESERT);
    b.cyl(0.078, 0.128, 0.05, 8, 0, 0.74, 0, DESERT);
  },
  sniper(b) {
    // Couché derrière son fusil lourd, en tenue de camouflage.
    b.box(0.5, 0.14, 0.28, -0.24, 0.03, 0, '#7d7a4c', { team: 0.35, rz: 0.12 });
    b.box(0.36, 0.1, 0.1, -0.62, 0.01, -0.1, BOOT, { ry: 0.2 });
    b.box(0.36, 0.1, 0.1, -0.62, 0.01, 0.1, BOOT, { ry: -0.2 });
    b.box(0.13, 0.13, 0.13, 0.08, 0.15, 0, SKIN);
    b.box(0.17, 0.08, 0.17, 0.06, 0.23, 0, '#7d7a4c');
    for (const [x, z, a] of [
      [-0.36, 0.08, 0.3],
      [-0.2, -0.09, -0.4],
      [-0.06, 0.07, 0.8],
      [0.02, -0.05, 0.1],
    ])
      b.cone(0.07, 0.16, 5, x, 0.14, z, a > 0.2 ? '#6c7440' : '#8b8450', { rx: a, rz: a });
    b.box(0.3, 0.05, 0.24, -0.26, 0.17, 0, COAT, { team: 1, rz: 0.12 });
    b.box(0.32, 0.08, 0.05, 0.22, 0.16, 0, DESERT_DARK, { part: PART.recoil });
    b.tube(0.018, 0.6, 6, 0.66, 0.22, 0, DARK, { part: PART.recoil });
    b.tube(0.03, 0.08, 6, 0.96, 0.22, 0, DARK, { part: PART.recoil });
    b.tube(0.032, 0.24, 7, 0.24, 0.29, 0, COMPOSITE, { part: PART.recoil });
    for (const z of [-0.07, 0.07]) b.box(0.018, 0.2, 0.018, 0.5, 0, z, DARK, { rx: z * 5 });
  },
  tank90(b) {
    for (const z of [-0.5, 0.5]) track(b, 1.0, 0.38, z, 0.24, 7);
    b.box(1.86, 0.22, 0.78, 0, 0.14, 0, DESERT_DARK);
    b.prism(
      [
        [-1.02, 0.36],
        [0.74, 0.36],
        [1.06, 0.44],
        [0.5, 0.58],
        [-1.0, 0.62],
      ],
      1.24,
      0,
      0,
      0,
      DESERT,
    );
    for (const z of [-0.64, 0.64]) for (let i = 0; i < 4; i++) b.box(0.46, 0.24, 0.04, -0.72 + i * 0.48, 0.3, z, i % 2 ? DESERT : DESERT_DARK, { team: i === 3 ? 0.5 : 0.05 });
    const pivot: P3 = [0, 0.62, 0];
    // Tourelle large aux flancs plats, panier arrière.
    b.prism(
      [
        [-0.5, 0],
        [0.36, 0],
        [0.56, 0.08],
        [0.4, 0.26],
        [-0.5, 0.26],
      ],
      0.98,
      0,
      0.62,
      0,
      DESERT,
      { part: PART.turret, pivot, team: 0.9 },
    );
    b.box(0.3, 0.18, 0.86, -0.66, 0.66, 0, DESERT_DARK, { part: PART.turret, pivot });
    b.box(0.14, 0.11, 0.18, 0.2, 0.88, 0.28, COMPOSITE, { part: PART.turret, pivot });
    b.box(0.02, 0.07, 0.12, 0.28, 0.9, 0.28, '#c9713a', { part: PART.turret, pivot });
    b.cyl(0.13, 0.14, 0.08, 8, -0.14, 0.88, -0.24, DESERT_DARK, { part: PART.turret, pivot });
    b.tube(0.016, 0.34, 5, 0.06, 0.99, -0.24, DARK, { part: PART.turret, pivot });
    b.tube(0.05, 1.06, 8, 1.04, 0.75, 0, DESERT_DARK, { part: PART.barrel, pivot });
    b.tube(0.075, 0.2, 8, 0.94, 0.75, 0, DESERT, { part: PART.barrel, pivot });
    for (const z of [-0.34, 0.34]) b.box(0.013, 0.56, 0.013, -0.6, 0.84, z, COMPOSITE, { part: PART.turret, pivot });
  },
  gunship(b) {
    const y = 0.46;
    // Deux cockpits étagés, turbines latérales, seize missiles sous les ailes.
    b.prism(
      [
        [-0.46, -0.12],
        [0.3, -0.18],
        [0.72, -0.12],
        [0.78, 0.0],
        [0.6, 0.06],
        [0.1, 0.28],
        [-0.46, 0.26],
      ],
      0.26,
      0,
      y,
      0,
      NATO,
    );
    b.prism(
      [
        [0.38, 0.06],
        [0.68, 0.02],
        [0.58, 0.14],
        [0.42, 0.18],
      ],
      0.2,
      0,
      y,
      0,
      GLASS,
    );
    b.prism(
      [
        [0.08, 0.18],
        [0.38, 0.14],
        [0.32, 0.3],
        [0.1, 0.34],
      ],
      0.2,
      0,
      y,
      0,
      GLASS,
    );
    b.prism(
      [
        [-1.3, 0.12],
        [-0.44, -0.04],
        [-0.44, 0.2],
        [-1.3, 0.22],
      ],
      0.14,
      0,
      y,
      0,
      NATO,
    );
    b.box(0.22, 0.36, 0.06, -1.28, y + 0.14, 0, COAT, { team: 1, rz: 0.4 });
    b.box(0.18, 0.025, 0.6, -1.22, y + 0.1, 0, NATO, { team: 0.7 });
    b.box(0.22, 0.2, 0.15, -0.84, y + 0.02, 0, COAT, { team: 0.95 });
    b.box(0.4, 0.05, 0.22, -0.2, y + 0.26, 0, COAT, { team: 0.95 });
    b.box(0.26, 0.035, 1.16, -0.08, y + 0.02, 0, NATO_DARK);
    for (const s of [-1, 1]) {
      b.tube(0.1, 0.5, 8, -0.2, y + 0.2, s * 0.22, NATO_DARK);
      b.tube(0.075, 0.02, 8, 0.06, y + 0.2, s * 0.22, DARK);
      for (const dz of [-0.05, 0.05]) for (const dy of [-0.05, 0.05]) b.tube(0.034, 0.4, 5, 0, y - 0.09 + dy, s * 0.52 + dz, '#8d8a5e');
      b.tube(0.08, 0.36, 8, 0, y - 0.08, s * 0.34, NATO_DARK);
      b.box(0.04, 0.3, 0.04, 0.16, 0.08, s * 0.2, DARK, { rx: s * 0.3 });
      b.wheel(0.08, 0.06, 7, 0.16, 0.08, s * 0.25, DARK);
    }
    b.wheel(0.05, 0.04, 6, -1.18, 0.4, 0, DARK);
    b.blob(0.08, 0.8, y - 0.06, 0, COMPOSITE);
    b.box(0.1, 0.09, 0.1, 0.36, y - 0.26, 0, COMPOSITE);
    b.tube(0.022, 0.34, 5, 0.54, y - 0.23, 0, DARK);
    rotors(b, y + 0.5, 2.0, 4, -1.36, y + 0.36);
    // Radar au-dessus du rotor
    b.cyl(0.12, 0.12, 0.07, 9, 0, y + 0.56, 0, GREY);
  },
  stealth(b) {
    const y = 0.4;
    // Facettes : une pointe de flèche presque noire.
    b.prism(
      [
        [-0.5, -0.06],
        [0.3, -0.07],
        [0.92, 0],
        [0.2, 0.2],
        [-0.02, 0.22],
        [-0.62, 0.06],
      ],
      0.34,
      0,
      y,
      0,
      COMPOSITE,
    );
    b.prism(
      [
        [0.16, 0.1],
        [0.5, 0.08],
        [0.18, 0.22],
        [0.08, 0.22],
      ],
      0.18,
      0,
      y + 0.01,
      0,
      '#6d6a4a',
    );
    wings(b, [[0.74, 0.08], [-0.34, 0.74], [-0.56, 0.74], [-0.34, 0.08]], 0.05, y - 0.04, '#454c50');
    wings(b, [[-0.34, 0.735], [-0.62, 0.92], [-0.78, 0.92], [-0.56, 0.735]], 0.052, y - 0.04, COAT, 1);
    for (const s of [-1, 1]) {
      b.box(0.3, 0.32, 0.03, -0.62, y + 0.02, s * 0.2, COMPOSITE, { rx: s * 0.75, rz: 0.55 });
      b.box(0.16, 0.05, 0.035, -0.76, y + 0.27, s * 0.38, COAT, { team: 1, rx: s * 0.75, rz: 0.55 });
      b.box(0.035, 0.2, 0.035, -0.12, y - 0.34, s * 0.2, DARK);
      b.wheel(0.07, 0.05, 7, -0.12, 0.08, s * 0.2, DARK);
    }
    b.box(0.03, 0.2, 0.03, 0.5, y - 0.34, 0, DARK);
    b.wheel(0.06, 0.04, 7, 0.5, 0.07, 0, DARK);
  },
  cruise(b) {
    const y = 0.16;
    b.tube(0.075, 0.86, 8, 0, y, 0, '#d4d5cc');
    b.cone(0.075, 0.18, 8, 0.52, y - 0.09, 0, '#d4d5cc', { rz: -Math.PI / 2 });
    b.tube(0.078, 0.1, 8, 0.24, y, 0, COAT, { team: 1 });
    b.box(0.14, 0.02, 0.8, 0.0, y - 0.01, 0, GREY);
    b.box(0.12, 0.07, 0.09, -0.16, y - 0.14, 0, GREY_DARK);
    for (const a of [0, Math.PI / 2]) b.box(0.12, 0.34, 0.02, -0.4, y - 0.17, 0, GREY, { rx: a });
    b.tube(0.05, 0.06, 7, -0.46, y, 0, DARK);
  },
} satisfies Partial<Record<UnitKind, (b: ModelBuilder) => void>>;

export const coldBuildings = {
  heliport(b) {
    b.box(3.85, 0.7, 3.85, 0, -0.62, 0, '#7f7c62');
    // Quatre aires marquées d'un H
    for (const x of [-0.95, 0.95]) {
      for (const z of [-0.95, 0.95]) {
        b.box(1.74, 0.03, 1.74, x, 0.08, z, TARMAC);
        b.cyl(0.8, 0.8, 0.036, 20, x, 0.08, z, '#d8cda9');
        b.cyl(0.74, 0.74, 0.04, 20, x, 0.08, z, '#625e52');
        for (const s of [-0.2, 0.2]) b.box(0.62, 0.045, 0.09, x, 0.08, z + s, '#d8cda9');
        b.box(0.09, 0.045, 0.4, x, 0.08, z, '#d8cda9');
      }
    }
    // Entre les aires : poste de contrôle, citerne, lampes.
    b.box(0.34, 0.8, 0.34, 0, 0.08, -1.7, CONCRETE);
    b.box(0.46, 0.26, 0.42, 0, 0.88, -1.68, '#8fb0b8');
    b.box(0.56, 0.07, 0.5, 0, 1.14, -1.68, SLATE, { team: 0.8 });
    b.box(0.018, 0.5, 0.018, 0.14, 1.2, -1.74, DARK);
    b.tube(0.15, 0.6, 9, 0, 0.26, 1.66, '#8b9296', { team: 0.5, ry: Math.PI / 2 });
    for (const [x, z] of [
      [-1.84, -1.84],
      [1.84, -1.84],
      [-1.84, 1.84],
      [1.84, 1.84],
    ]) {
      b.box(0.05, 0.3, 0.05, x, 0.08, z, DARK);
      b.box(0.1, 0.07, 0.1, x, 0.38, z, '#f1d06a');
    }
    // Manche à air
    b.cyl(0.025, 0.025, 1.0, 5, 0, 0.08, 0.1, DARK);
    for (let i = 0; i < 4; i++) b.box(0.13, 0.15 - i * 0.022, 0.09, 0.07 + i * 0.13, 0.9, 0.1, COAT, { team: i % 2 ? 0 : 1, part: PART.flag, pivot: [0, 0.97, 0.1] });
  },
  satellite(b) {
    b.box(2.85, 0.7, 2.85, 0, -0.62, 0, '#8a8468');
    b.box(1.25, 0.62, 0.95, 0.62, 0.08, 0.8, CONCRETE);
    b.box(1.35, 0.09, 1.05, 0.62, 0.7, 0.8, '#b8b5a7', { team: 0.5 });
    b.box(0.28, 0.42, 0.04, 0.3, 0.08, 1.29, '#3c4244');
    b.box(0.5, 0.16, 0.04, 0.86, 0.36, 1.29, GLASS);
    b.box(0.3, 0.22, 0.3, 0.9, 0.79, 0.7, GREY_DARK);
    // Grande antenne parabolique tournée vers le ciel
    b.cyl(0.42, 0.52, 0.34, 9, -0.32, 0.08, -0.42, CONCRETE);
    const pivot: P3 = [-0.32, 1.1, -0.42];
    b.cyl(0.14, 0.2, 0.62, 8, -0.32, 0.42, -0.42, GREY, { part: PART.dish, pivot });
    b.box(0.14, 0.42, 0.7, -0.32, 0.84, -0.42, GREY_DARK, { part: PART.dish, pivot });
    const tilt = -0.7;
    b.cyl(1.0, 0.72, 0.16, 14, -0.24, 1.36, -0.42, '#e6e6de', { rz: tilt, part: PART.dish, pivot });
    b.cyl(0.72, 0.3, 0.16, 14, -0.34, 1.24, -0.42, '#d5d6cf', { rz: tilt, part: PART.dish, pivot });
    b.cyl(0.9, 0.9, 0.02, 14, -0.18, 1.5, -0.42, '#c4c7c0', { rz: tilt, part: PART.dish, pivot });
    b.cyl(0.02, 0.02, 0.7, 5, 0.06, 1.5, -0.42, DARK, { rz: tilt, part: PART.dish, pivot });
    b.blob(0.08, 0.3, 2.14, -0.42, COAT, { team: 1, part: PART.dish, pivot });
    // Deux radômes
    b.blob(0.32, -0.95, 0.3, 0.9, '#e6e6de');
    b.blob(0.22, -0.4, 0.22, 1.1, '#e6e6de');
    b.flag(1.25, 0.08, -1.1, 1.7, 0.55);
  },
  silo(b) {
    b.box(2.85, 0.7, 1.85, 0, -0.62, 0, '#7c7a64');
    b.box(2.6, 0.05, 1.6, 0, 0.08, 0, CONCRETE);
    for (const [x, z, w, d] of [
      [0, 0.84, 2.7, 0.16],
      [0, -0.84, 2.7, 0.16],
      [-1.3, 0, 0.16, 1.5],
    ])
      b.box(w, 0.3, d, x, 0.06, z, SAND);
    // Deux missiles bien visibles sur leur rail relevé.
    b.box(1.5, 0.18, 0.9, -0.2, 0.13, 0, NATO_DARK);
    b.box(0.2, 0.62, 0.7, 0.2, 0.28, 0, STEEL, { rz: -0.35 });
    const lean = 0.55;
    const at = (d: number, h: number): [number, number] => [-0.12 + d * Math.cos(lean) - h * Math.sin(lean), 0.82 + d * Math.sin(lean) + h * Math.cos(lean)];
    for (const z of [-0.24, 0.24]) {
      const tube = (r: number, len: number, d: number, css: string, team = 0): void => {
        const [x, y] = at(d, 0.17);
        b.tube(r, len, 9, x, y, z, css, { rz: lean, team });
      };
      const [rx, ry] = at(0, 0);
      b.box(1.7, 0.08, 0.2, rx, ry - 0.04, z, NATO, { rz: lean });
      tube(0.125, 1.5, 0, '#dcdcd2');
      tube(0.13, 0.2, 0.42, COAT, 1);
      tube(0.09, 0.1, -0.8, DARK);
      const [nx, ny] = at(0.9, 0.17);
      b.cone(0.125, 0.3, 9, nx, ny - 0.15, z, COAT, { rz: lean - Math.PI / 2, team: 0.9 });
      const [fx, fy] = at(-0.6, 0.17);
      b.box(0.22, 0.03, 0.44, fx, fy, z, GREY, { rz: lean });
      b.box(0.22, 0.4, 0.03, fx, fy - 0.2, z, GREY, { rz: lean });
    }
    b.box(0.6, 0.5, 0.5, 1.0, 0.13, -0.42, NATO, { team: 0.55 });
    b.box(0.03, 0.2, 0.3, 1.31, 0.34, -0.42, GLASS);
    b.box(0.5, 0.26, 0.4, 0.98, 0.13, 0.42, JET_DARK);
    b.cyl(0.014, 0.02, 1.0, 4, 1.2, 0.63, -0.6, COMPOSITE);
    b.box(0.1, 0.1, 0.1, -1.2, 0.36, 0.72, '#e0452f');
    b.box(0.1, 0.1, 0.1, -1.2, 0.36, -0.72, '#e0452f');
  },
} satisfies Partial<Record<BuildingKind, (b: ModelBuilder) => void>>;

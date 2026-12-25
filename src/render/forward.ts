import { type ModelBuilder } from './builder';
import { CANVAS, CONCRETE, DARK, GREY_DARK, OLIVE, OLIVE_DARK, PLANK, SAND, STEEL, WOOD, sandbags } from './parts';
import { truckChassis } from './energy';

const WARN = '#e08a2c';
const CRATE = '#4d5f6b';
const BLADDER = '#3d3f36';
const DIRT = '#8a7d60';

/** Base avancée et camion de pièces, de 1936 à aujourd'hui. */
export const forwardUnits = {
  spares(b: ModelBuilder): void {
    truckChassis(b);
    // Plateau à ridelles, pièces à l'avant, bâche à l'arrière
    b.box(1.02, 0.05, 0.62, -0.36, 0.31, 0, WOOD);
    for (const s of [-1, 1]) b.box(1.02, 0.16, 0.03, -0.36, 0.36, s * 0.3, PLANK);
    b.box(0.03, 0.16, 0.62, -0.87, 0.36, 0, PLANK);
    b.prism(
      [
        [-0.85, 0.5],
        [-0.33, 0.5],
        [-0.33, 0.86],
        [-0.85, 0.86],
      ],
      0.6,
      0,
      0,
      0,
      CANVAS,
      { team: 0.7 },
    );
    b.gable(0.54, 0.14, 0.62, -0.59, 0.86, 0, CANVAS, { team: 0.7 });
    for (const x of [-0.84, -0.59, -0.34]) b.box(0.03, 0.42, 0.64, x, 0.48, 0, OLIVE_DARK);
    // Moteur de rechange, roues et caisse bleue marquée d'une bande orange
    b.box(0.26, 0.2, 0.26, -0.14, 0.36, -0.13, GREY_DARK);
    for (const x of [-0.21, -0.14, -0.07]) b.cyl(0.03, 0.03, 0.1, 6, x, 0.56, -0.13, STEEL);
    b.wheel(0.03, 0.34, 6, -0.14, 0.44, -0.13, STEEL);
    for (const y of [0.4, 0.5, 0.6]) b.cyl(0.13, 0.13, 0.085, 10, -0.13, y - 0.02, 0.14, DARK);
    b.box(0.42, 0.04, 0.05, -0.36, 0.41, 0.32, WARN);
    b.box(0.42, 0.04, 0.05, -0.36, 0.41, -0.32, WARN);
  },
};

export const forwardBuildings = {
  fob(b: ModelBuilder): void {
    b.box(2.9, 0.6, 2.9, 0, -0.55, 0, DIRT);
    // Plaques de roulement
    for (let i = 0; i < 5; i++) b.box(0.5, 0.03, 1.12, -1.1 + i * 0.55, 0.05, 0.62, i % 2 ? CONCRETE : '#96917f');
    // Atelier sous tente, ouvert sur l'avant, éclairé
    b.box(1.5, 0.62, 0.06, 0.52, 0.06, -1.24, CANVAS);
    for (const x of [-0.21, 1.25]) b.box(0.06, 0.62, 1.0, x, 0.06, -0.76, CANVAS);
    b.gable(1.64, 0.46, 1.16, 0.52, 0.68, -0.76, CANVAS, { team: 0.8 });
    b.box(1.4, 0.03, 0.9, 0.52, 0.06, -0.74, GREY_DARK);
    b.box(0.62, 0.22, 0.24, 0.86, 0.09, -1.02, WOOD);
    b.box(0.2, 0.12, 0.16, 0.74, 0.31, -1.02, STEEL);
    b.box(0.44, 0.3, 0.12, 0.2, 0.09, -1.12, '#8c2f27');
    for (const x of [0.2, 0.84]) b.box(0.3, 0.04, 0.05, x, 0.62, -0.3, '#ffe7a3');
    // Portique et son moteur suspendu
    for (const x of [-0.05, 1.05]) for (const s of [-1, 1]) b.box(0.06, 1.12, 0.06, x, 0.06, 0.34 + s * 0.17, WARN, { rx: s * -0.13 });
    b.box(1.3, 0.09, 0.1, 0.5, 1.14, 0.34, WARN);
    b.box(0.14, 0.1, 0.16, 0.5, 1.05, 0.34, DARK);
    b.box(0.02, 0.3, 0.02, 0.5, 0.78, 0.34, DARK);
    b.box(0.3, 0.2, 0.24, 0.5, 0.58, 0.34, GREY_DARK);
    for (const x of [0.41, 0.5, 0.59]) b.cyl(0.03, 0.03, 0.08, 6, x, 0.78, 0.34, STEEL);
    // Réservoir souple dans sa cuvette de terre
    for (const s of [-1, 1]) b.box(1.16, 0.16, 0.14, -0.85, 0.05, -0.82 + s * 0.52, SAND);
    for (const s of [-1, 1]) b.box(0.14, 0.16, 1.18, -0.85 + s * 0.52, 0.05, -0.82, SAND);
    b.box(0.86, 0.16, 0.86, -0.85, 0.05, -0.82, BLADDER);
    b.box(0.7, 0.1, 0.7, -0.85, 0.2, -0.82, BLADDER);
    b.box(0.72, 0.02, 0.14, -0.85, 0.3, -0.82, WARN);
    // Pompe et fûts
    b.box(0.2, 0.46, 0.16, -1.2, 0.08, 0.06, '#b22d25');
    b.box(0.14, 0.12, 0.02, -1.2, 0.36, 0.15, '#efe3c4');
    b.box(0.03, 0.03, 0.5, -1.06, 0.1, -0.1, DARK);
    for (const [x, z] of [
      [-0.82, 0.02],
      [-0.62, 0.06],
      [-0.74, 0.2],
    ])
      b.cyl(0.09, 0.09, 0.26, 9, x, 0.07, z, CRATE);
    // Caisses de pièces, chenille de rechange et roues
    b.box(0.62, 0.36, 0.34, 1.05, 0.06, 1.16, CRATE, { team: 0.35 });
    b.box(0.64, 0.05, 0.36, 1.05, 0.22, 1.16, WARN);
    b.box(0.4, 0.26, 0.3, 0.98, 0.42, 1.16, OLIVE, { ry: 0.12 });
    b.box(0.34, 0.24, 0.3, 0.52, 0.06, 1.18, PLANK, { ry: -0.15 });
    for (let i = 0; i < 3; i++) b.cyl(0.15, 0.15, 0.09, 10, 0.12, 0.06 + i * 0.1, 1.2, DARK);
    // Sacs de sable sur l'avant et les côtés
    sandbags(b, -0.98, 1.32, 3, true, 2);
    sandbags(b, -1.36, 0.9, 3, false, 2);
    // Projecteur et drapeau
    b.cyl(0.03, 0.04, 1.6, 6, 1.34, 0.06, 0.62, STEEL);
    b.box(0.1, 0.14, 0.3, 1.32, 1.6, 0.62, GREY_DARK);
    b.box(0.02, 0.1, 0.24, 1.26, 1.62, 0.62, '#ffe7a3');
    b.flag(-1.32, 0.06, 0.52, 1.8, 0.55);
  },
};

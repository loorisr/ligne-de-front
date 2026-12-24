import type { BufferGeometry } from 'three';
import { ModelBuilder, PART } from './builder';
import { BRICK, CANVAS, CONCRETE, DARK, GLASS, PLANK, SLATE, STEEL, STONE, WOOD } from './parts';

const SACK = '#bfa877';
const DRUM = '#2f5d73';
const WHITE = '#efe8d4';
const RED = '#b8392c';
const BODY = '#6a5138';

/** Tonneau debout, cerclé. */
function drum(b: ModelBuilder, x: number, y: number, z: number, css = DRUM): void {
  b.cyl(0.09, 0.09, 0.24, 9, x, y, z, css);
  for (const h of [0.05, 0.16]) b.cyl(0.096, 0.096, 0.025, 9, x, y + h, z, STEEL);
}

/** Caisse à lattes. */
function crate(b: ModelBuilder, s: number, x: number, y: number, z: number, ry = 0, part?: { part: number; pivot: [number, number, number] }): void {
  b.box(s, s * 0.8, s, x, y, z, PLANK, { ry, ...part });
  b.box(s * 1.04, s * 0.12, s * 1.04, x, y + s * 0.34, z, WOOD, { ry, ...part });
}

/** Le commerce sert à toutes les époques : camion et halle d'avant-guerre, encore debout aujourd'hui. */
export const commerceUnits = {
  trader(b: ModelBuilder): void {
    for (const x of [-0.5, 0.48]) {
      for (const z of [-0.27, 0.27]) {
        b.wheel(0.17, 0.1, 10, x, 0.17, z, DARK);
        b.wheel(0.08, 0.12, 6, x, 0.17, z, WHITE);
      }
    }
    b.box(1.46, 0.08, 0.36, 0, 0.23, 0, DARK);
    // Capot, radiateur de laiton, phares et cabine ouverte
    b.box(0.34, 0.22, 0.34, 0.56, 0.31, 0, BODY, { team: 0.85 });
    b.box(0.04, 0.24, 0.3, 0.74, 0.29, 0, '#c79a3a');
    for (const s of [-1, 1]) {
      b.wheel(0.05, 0.05, 7, 0.77, 0.44, s * 0.17, WHITE, { ry: Math.PI / 2 });
      b.box(0.34, 0.04, 0.12, 0.48, 0.36, s * 0.27, DARK);
    }
    b.box(0.3, 0.26, 0.5, 0.24, 0.31, 0, BODY, { team: 0.85 });
    b.box(0.03, 0.22, 0.44, 0.38, 0.57, 0, GLASS, { rz: 0.12 });
    b.box(0.36, 0.05, 0.54, 0.22, 0.8, 0, SLATE, { team: 0.85 });
    for (const s of [-1, 1]) b.box(0.04, 0.26, 0.04, 0.1, 0.56, s * 0.23, WOOD);
    // Plateau à ridelles
    b.box(0.92, 0.05, 0.6, -0.36, 0.31, 0, WOOD);
    for (const s of [-1, 1]) b.box(0.92, 0.15, 0.03, -0.36, 0.36, s * 0.29, PLANK);
    b.box(0.03, 0.15, 0.6, -0.82, 0.36, 0, PLANK);
    b.box(0.03, 0.24, 0.6, 0.09, 0.36, 0, PLANK);
    // Chargement : caisses, sacs et tonneau, seulement au retour
    const load = { part: PART.cargo, pivot: [-0.36, 0.36, 0] as [number, number, number] };
    crate(b, 0.3, -0.12, 0.36, -0.12, 0.1, load);
    crate(b, 0.26, -0.14, 0.36, 0.16, -0.2, load);
    crate(b, 0.24, -0.14, 0.6, -0.08, 0.35, load);
    crate(b, 0.3, -0.62, 0.36, 0.1, 0.15, load);
    for (const [x, z] of [
      [-0.4, -0.14],
      [-0.6, -0.17],
    ])
      b.blob(0.13, x, 0.44, z, SACK, load, 0.75);
    b.cyl(0.1, 0.1, 0.27, 9, -0.38, 0.36, 0.14, DRUM, load);
  },
};

export const commerceBuildings = {
  market(b: ModelBuilder): void {
    b.box(2.86, 0.6, 2.86, 0, -0.54, 0, '#857a60');
    b.box(2.7, 0.04, 2.7, 0, 0.05, 0, CONCRETE);
    // Halle de fer et de verre : poteaux, bas-côtés, nef rehaussée par un lanterneau
    for (const x of [-1.2, -0.6, 0, 0.6, 1.2]) for (const z of [-1.18, 0.1]) b.box(0.08, 0.92, 0.08, x, 0.08, z, STEEL);
    b.box(2.5, 0.92, 0.05, 0, 0.08, -1.16, BRICK);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) b.box(0.36, 0.4, 0.04, x, 0.42, -1.2, GLASS);
    b.gable(2.76, 0.42, 1.68, 0, 1, -0.54, SLATE, { team: 0.75 });
    b.box(2.2, 0.3, 0.62, 0, 1.2, -0.54, GLASS);
    for (const x of [-1.05, -0.35, 0.35, 1.05]) b.box(0.05, 0.31, 0.65, x, 1.2, -0.54, STEEL);
    b.gable(2.4, 0.28, 0.82, 0, 1.5, -0.54, SLATE, { team: 0.75 });
    // Fronton et horloge
    b.box(0.8, 0.42, 0.08, 0, 0.92, 0.32, STONE);
    b.gable(0.92, 0.2, 0.14, 0, 1.34, 0.32, STONE);
    b.wheel(0.14, 0.03, 12, 0, 1.14, 0.375, WHITE);
    b.box(0.02, 0.1, 0.02, 0, 1.14, 0.395, DARK);
    b.box(0.07, 0.02, 0.02, 0.03, 1.13, 0.395, DARK);
    // Étals à auvent rayé
    for (const x of [-0.86, 0.86]) {
      b.box(0.72, 0.26, 0.34, x, 0.08, 0.5, WOOD);
      for (let i = 0; i < 5; i++) b.box(0.17, 0.035, 0.56, x - 0.34 + i * 0.17, 0.72, 0.52, i % 2 ? WHITE : RED, { rx: 0.28 });
      for (const s of [-1, 1]) b.box(0.035, 0.6, 0.035, x + s * 0.38, 0.08, 0.74, WOOD);
      for (let i = 0; i < 3; i++) b.blob(0.09, x - 0.22 + i * 0.22, 0.38, 0.5, ['#c8752d', '#7d8d3c', SACK][i], {}, 0.8);
    }
    // Quai de chargement : caisses, sacs et tonneaux
    b.box(1.1, 0.14, 0.42, 0, 0.06, 1.16, CONCRETE);
    crate(b, 0.3, -0.32, 0.2, 1.14, 0.1);
    crate(b, 0.26, 0.02, 0.2, 1.18, -0.2);
    crate(b, 0.24, -0.2, 0.44, 1.12, 0.4);
    for (const [x, z] of [
      [0.32, 1.06],
      [0.42, 1.24],
      [0.24, 1.26],
    ])
      drum(b, x, 0.2, z);
    for (const [x, y, z] of [
      [-1.12, 0.14, 1.1],
      [-0.9, 0.14, 1.18],
      [-1.02, 0.28, 1.14],
    ])
      b.blob(0.15, x, y, z, SACK, {}, 0.7);
    // Ardoise des cours
    for (const x of [0.86, 1.22]) b.box(0.05, 0.62, 0.05, x, 0.08, 1.14, WOOD);
    b.box(0.46, 0.34, 0.05, 1.04, 0.34, 1.15, '#22302b');
    for (let i = 0; i < 3; i++) b.box(0.3 - i * 0.05, 0.025, 0.02, 1, 0.42 + i * 0.09, 1.185, WHITE);
    b.flag(-1.28, 0.06, 0.42, 1.9, 0.5);
  },
};

/** Poste frontière neutre : guérite de douane, barrière rouge et blanche, borne. */
export function borderPostGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  b.box(1.5, 0.3, 1.2, 0, -0.26, 0, '#857a60');
  b.box(0.62, 0.72, 0.56, -0.34, 0.04, -0.16, WHITE);
  b.box(0.64, 0.14, 0.58, -0.34, 0.04, -0.16, STONE);
  b.gable(0.8, 0.3, 0.76, -0.34, 0.76, -0.16, RED);
  b.box(0.2, 0.46, 0.03, -0.42, 0.06, 0.13, WOOD);
  b.box(0.17, 0.18, 0.03, -0.17, 0.4, 0.13, GLASS);
  b.box(0.12, 0.3, 0.12, -0.14, 0.9, -0.3, BRICK);
  // Barrière levée
  b.box(0.12, 0.42, 0.12, 0.16, 0.02, 0.42, STEEL);
  for (let i = 0; i < 6; i++) b.box(0.2, 0.06, 0.05, 0.26 + i * 0.155, 0.5 + i * 0.125, 0.42, i % 2 ? WHITE : RED, { rz: 0.68 });
  b.box(0.16, 0.13, 0.1, 0.05, 0.3, 0.42, DARK);
  // Panneau et marchandises en attente
  b.box(0.05, 0.82, 0.05, 0.52, 0.02, -0.34, WOOD);
  b.box(0.42, 0.2, 0.04, 0.52, 0.66, -0.31, '#2f5d73');
  b.box(0.28, 0.05, 0.03, 0.52, 0.74, -0.285, WHITE);
  crate(b, 0.24, 0.32, 0.03, -0.12, 0.2);
  crate(b, 0.2, 0.56, 0.03, -0.02, -0.3);
  b.blob(0.13, -0.66, 0.1, 0.34, SACK, {}, 0.75);
  b.blob(0.12, -0.48, 0.09, 0.42, CANVAS, {}, 0.75);
  // Pavillon neutre
  b.cyl(0.025, 0.03, 1.7, 5, -0.68, 0, -0.44, WOOD);
  for (let i = 0; i < 4; i++) b.box(0.13, 0.3, 0.02, -0.61 + i * 0.13, 1.38, -0.44, i === 1 || i === 2 ? '#3f8a4c' : WHITE, { part: PART.flag, pivot: [-0.68, 1.53, -0.44] });
  return b.build();
}

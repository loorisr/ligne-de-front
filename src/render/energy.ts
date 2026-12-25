import { PART, type ModelBuilder } from './builder';
import { BRICK, CONCRETE, DARK, GLASS, GREY, GREY_DARK, OLIVE, OLIVE_DARK, SLATE, STEEL } from './parts';

const TANK = '#c9c6b8';
const PIPE = '#9aa09f';
const WARN = '#e08a2c';

/** Diodes des serveurs. */
const LED = '#7fe0ff';
const CLAD = '#d7dad4';

/** Châssis à trois essieux, capot et cabine, communs aux camions militaires. */
export function truckChassis(b: ModelBuilder): void {
  for (const x of [-0.62, -0.3, 0.56]) {
    for (const z of [-0.29, 0.29]) {
      b.wheel(0.16, 0.13, 9, x, 0.16, z, DARK);
      b.wheel(0.07, 0.15, 6, x, 0.16, z, OLIVE_DARK);
    }
  }
  b.box(1.62, 0.09, 0.44, 0, 0.22, 0, OLIVE_DARK);
  // Capot, cabine et pare-chocs
  b.box(0.34, 0.24, 0.46, 0.66, 0.3, 0, OLIVE, { team: 0.55 });
  b.box(0.03, 0.18, 0.34, 0.84, 0.32, 0, DARK);
  b.box(0.06, 0.07, 0.6, 0.86, 0.22, 0, OLIVE_DARK);
  b.prism(
    [
      [0.2, 0.3],
      [0.52, 0.3],
      [0.52, 0.56],
      [0.42, 0.82],
      [0.2, 0.82],
    ],
    0.58,
    0,
    0,
    0,
    OLIVE,
    { team: 0.55 },
  );
  b.box(0.03, 0.2, 0.46, 0.485, 0.58, 0, '#51636b', { rz: 0.37 });
  for (const s of [-1, 1]) {
    b.box(0.17, 0.17, 0.02, 0.32, 0.58, s * 0.29, '#51636b');
    b.box(0.3, 0.05, 0.13, 0.62, 0.34, s * 0.29, OLIVE_DARK);
  }
}

/** Ravitaillement et énergie, de 1936 à aujourd'hui. */
export const energyUnits = {
  truck(b: ModelBuilder): void {
    truckChassis(b);
    // Citerne : trois viroles, deux fonds bombés, passerelle et trous d'homme
    b.tube(0.29, 0.94, 12, -0.34, 0.63, 0, TANK);
    b.tube(0.24, 1.02, 12, -0.34, 0.63, 0, TANK);
    for (const x of [-0.72, -0.34, 0.04]) b.tube(0.3, 0.05, 12, x, 0.63, 0, OLIVE_DARK, { team: 0.8 });
    b.box(0.9, 0.03, 0.14, -0.34, 0.92, 0, GREY_DARK);
    for (const x of [-0.53, -0.15]) b.cyl(0.08, 0.08, 0.06, 8, x, 0.94, 0, STEEL);
    for (const s of [-1, 1]) b.box(0.42, 0.13, 0.05, -0.34, 0.56, s * 0.285, WARN);
    // Dévidoir à l'arrière
    b.wheel(0.12, 0.3, 9, -0.9, 0.44, 0, DARK);
    b.box(0.05, 0.24, 0.42, -0.86, 0.28, 0, OLIVE_DARK);
  },
};

export const energyBuildings = {
  refinery(b: ModelBuilder): void {
    b.box(3.8, 0.6, 2.8, 0, -0.54, 0, '#6d6555');
    // Colonnes de distillation, plateformes et échelles
    const column = (x: number, z: number, r: number, h: number): void => {
      b.cyl(r * 1.25, r * 1.35, 0.16, 10, x, 0.06, z, CONCRETE);
      b.cyl(r, r, h, 10, x, 0.2, z, TANK);
      b.cone(r, r * 0.7, 10, x, 0.2 + h, z, TANK, { team: 0.7 });
      for (let y = 0.7; y < h; y += 0.62) b.cyl(r * 1.45, r * 1.45, 0.05, 10, x, y, z, STEEL);
      b.box(0.04, h, 0.1, x, 0.2, z + r * 1.1, DARK);
    };
    column(-0.55, -0.72, 0.27, 2.3);
    column(0.18, -0.82, 0.2, 1.75);
    column(0.72, -0.72, 0.15, 1.35);
    // Four et sa cheminée
    b.box(0.72, 0.62, 0.62, -1.38, 0.06, -0.78, BRICK);
    b.box(0.82, 0.07, 0.72, -1.38, 0.68, -0.78, SLATE, { team: 0.5 });
    b.cyl(0.08, 0.12, 1.1, 8, -1.5, 0.74, -0.82, '#87503b');
    // Bacs de stockage à bande de couleur
    for (const [x, z, r, h] of [
      [-1.22, 0.62, 0.52, 0.62],
      [-0.02, 0.66, 0.46, 0.52],
    ]) {
      b.cyl(r, r, h, 14, x, 0.06, z, TANK);
      b.cyl(r * 1.02, r * 1.02, 0.14, 14, x, 0.06 + h * 0.55, z, TANK, { team: 1 });
      b.cyl(r * 0.16, r * 1.02, 0.13, 14, x, 0.06 + h, z, TANK);
      b.box(0.1, h, 0.06, x + r * 0.7, 0.06, z + r * 0.75, STEEL);
    }
    // Rack de tuyaux
    for (const x of [-0.95, 0, 0.95]) for (const z of [-0.2, 0.06]) b.box(0.06, 0.5, 0.06, x, 0.06, z, STEEL);
    for (let i = 0; i < 3; i++) b.tube(0.045, 2.6, 6, 0.1, 0.58 + (i === 1 ? 0.06 : 0), -0.2 + i * 0.13, i === 1 ? WARN : PIPE);
    b.tube(0.04, 0.6, 6, -0.55, 0.62, -0.4, PIPE, { ry: Math.PI / 2 });
    b.tube(0.04, 0.6, 6, 0.18, 0.62, -0.42, PIPE, { ry: Math.PI / 2 });
    // Poste de chargement des camions
    b.box(0.72, 0.05, 0.86, 1.32, 0.98, 0.66, SLATE, { team: 0.75 });
    for (const x of [1.03, 1.61]) for (const z of [0.3, 1.02]) b.box(0.06, 0.94, 0.06, x, 0.06, z, STEEL);
    b.box(0.2, 0.44, 0.3, 1.32, 0.06, 0.66, WARN);
    b.box(0.22, 0.12, 0.2, 1.32, 0.34, 0.66, '#e9e2cf');
    // Torchère
    b.cyl(0.045, 0.07, 2.4, 7, 1.62, 0.06, -1.08, STEEL);
    b.cyl(0.08, 0.05, 0.14, 7, 1.62, 2.42, -1.08, DARK);
    for (const [x, z] of [
      [1.36, -1.08],
      [1.78, -0.88],
      [1.78, -1.28],
    ])
      b.box(0.02, 0.02, 0.02, x, 0.1, z, DARK);
    b.flag(1.66, 0.06, 0.1, 1.5, 0.5);
  },
  datacenter(b: ModelBuilder): void {
    b.box(3.85, 0.6, 2.85, 0, -0.54, 0, '#77725f');
    b.box(3.6, 0.05, 2.6, 0, 0.05, 0, CONCRETE);
    // Deux halles de serveurs décalées, bardage clair et bandeau aux couleurs du camp
    for (const [x, z, w] of [
      [-0.35, -0.6, 2.7],
      [-0.1, 0.42, 2.2],
    ]) {
      b.box(w, 0.82, 0.86, x, 0.08, z, CLAD);
      b.box(w + 0.06, 0.13, 0.92, x, 0.78, z, SLATE, { team: 0.9 });
      b.box(w - 0.1, 0.05, 0.76, x, 0.91, z, GREY_DARK);
      for (let i = 0; i < Math.round(w * 2.6); i++) {
        const px = x - w / 2 + 0.24 + i * 0.37;
        if (px > x + w / 2 - 0.15) break;
        b.box(0.24, 0.44, 0.03, px, 0.2, z + 0.44, '#1b2730');
        for (let k = 0; k < 3; k++) b.box(0.17, 0.035, 0.02, px, 0.27 + k * 0.12, z + 0.46, k === 1 ? '#8ff0b0' : LED);
      }
      // Groupes de froid et leurs ventilateurs
      for (let i = 0; i < 3; i++) {
        const px = x + (i - 1) * 0.68;
        b.box(0.5, 0.2, 0.56, px, 0.96, z, GREY);
        b.cyl(0.21, 0.21, 0.05, 12, px, 1.16, z, DARK);
        const pivot: [number, number, number] = [px, 1.2, z];
        b.box(0.38, 0.02, 0.07, px, 1.2, z, '#c9cdc8', { part: PART.rotor, pivot });
        b.box(0.07, 0.02, 0.38, px, 1.2, z, '#c9cdc8', { part: PART.rotor, pivot });
      }
    }
    // Entrée vitrée
    b.box(0.62, 0.62, 0.7, 1.36, 0.08, 0.42, CLAD);
    b.box(0.68, 0.08, 0.78, 1.36, 0.7, 0.42, SLATE, { team: 0.7 });
    b.box(0.42, 0.44, 0.03, 1.36, 0.1, 0.78, GLASS);
    // Pylône de liaison
    for (const s of [-1, 1]) b.box(0.05, 2.0, 0.05, 1.45 + s * 0.11, 0.08, -0.75, STEEL, { rz: s * 0.045 });
    for (const y of [0.6, 1.1, 1.6]) b.box(0.26 - y * 0.05, 0.03, 0.04, 1.45, y, -0.75, STEEL);
    b.wheel(0.17, 0.07, 10, 1.45, 1.72, -0.66, '#e6e6de');
    b.wheel(0.13, 0.06, 10, 1.45, 1.35, -0.66, '#e6e6de');
    b.box(0.07, 0.07, 0.07, 1.45, 2.08, -0.75, '#e0452f');
    // Groupes de secours et transformateur, côté rue
    for (const x of [-1.35, -0.78]) {
      b.box(0.46, 0.34, 0.3, x, 0.08, 1.12, WARN);
      b.box(0.03, 0.2, 0.24, x + 0.24, 0.15, 1.12, DARK);
      b.cyl(0.035, 0.035, 0.3, 6, x - 0.14, 0.42, 1.12, DARK);
    }
    b.box(0.34, 0.36, 0.32, -0.14, 0.08, 1.12, GREY_DARK);
    for (const z of [-0.09, 0, 0.09]) b.cyl(0.025, 0.035, 0.16, 6, -0.14, 0.44, 1.12 + z, '#d8d2bd');
    // Clôture
    for (let i = 0; i <= 6; i++) b.box(0.03, 0.34, 0.03, -1.8 + i * 0.6, 0.08, 1.32, STEEL);
    b.box(3.6, 0.03, 0.02, 0, 0.38, 1.32, STEEL);
    b.box(3.6, 0.03, 0.02, 0, 0.2, 1.32, STEEL);
    b.flag(1.72, 0.08, 1.05, 1.5, 0.5);
  },
  powerplant(b: ModelBuilder): void {
    b.box(2.85, 0.6, 2.85, 0, -0.54, 0, '#77725f');
    // Tour de refroidissement : quatre troncs empilés donnent son galbe.
    const rings: [number, number, number][] = [
      [0.72, 0.6, 0.62],
      [0.6, 0.5, 0.62],
      [0.5, 0.46, 0.5],
      [0.46, 0.5, 0.42],
    ];
    let y = 0.12;
    rings.forEach(([bottom, top, h], i) => {
      b.cyl(top, bottom, h, 16, -0.62, y, -0.55, '#c4c0b2', { team: i === 2 ? 0.75 : 0 });
      y += h;
    });
    b.cyl(0.43, 0.43, 0.03, 16, -0.62, y - 0.02, -0.55, '#4a4a46');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.box(0.05, 0.2, 0.05, -0.62 + Math.cos(a) * 0.72, 0.04, -0.55 + Math.sin(a) * 0.72, CONCRETE);
    }
    // Salle des machines
    b.box(1.35, 0.72, 0.78, 0.5, 0.06, 0.3, BRICK);
    b.gable(1.47, 0.34, 0.94, 0.5, 0.78, 0.3, SLATE, { team: 0.5 });
    for (let i = 0; i < 4; i++) b.box(0.18, 0.36, 0.04, 0.04 + i * 0.31, 0.26, 0.7, '#f0d68a');
    // Chaudière et cheminée rayée
    b.box(0.62, 1.0, 0.6, 0.72, 0.06, -0.52, '#8d8f88');
    b.box(0.68, 0.06, 0.66, 0.72, 1.06, -0.52, SLATE, { team: 0.4 });
    b.cyl(0.1, 0.15, 2.3, 10, 1.02, 0.06, -1.02, '#d9d4c4');
    for (const h of [1.45, 1.95]) b.cyl(0.125, 0.135, 0.22, 10, 1.02, h, -1.02, '#b8402f');
    // Tas de charbon et bande transporteuse
    b.cone(0.36, 0.3, 7, -0.05, 0.04, -1.12, '#26231f');
    b.box(0.86, 0.06, 0.14, 0.32, 0.5, -0.98, DARK, { rz: 0.62 });
    // Transformateurs et pylône
    for (const x of [-0.98, -0.5]) {
      b.box(0.32, 0.34, 0.3, x, 0.06, 0.78, GREY_DARK);
      for (const z of [-0.09, 0, 0.09]) b.cyl(0.025, 0.035, 0.18, 6, x, 0.4, 0.78 + z, '#d8d2bd');
      b.box(0.36, 0.05, 0.34, x, 0.02, 0.78, CONCRETE);
    }
    for (const s of [-1, 1]) b.box(0.045, 1.75, 0.045, -1.16 + s * 0.09, 0.06, 1.18, STEEL, { rz: s * 0.05 });
    for (const [h, w] of [
      [1.25, 0.7],
      [1.55, 0.5],
    ]) {
      b.box(w, 0.045, 0.045, -1.16, h, 1.18, STEEL);
      for (const s of [-1, 1]) b.cyl(0.02, 0.03, 0.12, 5, -1.16 + (s * w) / 2, h - 0.13, 1.18, '#d8d2bd');
    }
    // Éclair, bien lisible sur la clôture
    b.box(0.34, 0.34, 0.03, 0.42, 0.1, 1.24, '#f0c23a');
    b.box(0.05, 0.16, 0.02, 0.45, 0.24, 1.265, DARK, { rz: -0.5 });
    b.box(0.05, 0.16, 0.02, 0.39, 0.12, 1.265, DARK, { rz: -0.5 });
    b.box(1.5, 0.05, 0.03, 0.42, 0.36, 1.22, STEEL);
    b.box(1.5, 0.05, 0.03, 0.42, 0.14, 1.22, STEEL);
    b.flag(1.22, 0.06, 0.95, 1.6, 0.55);
  },
};

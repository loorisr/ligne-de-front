import { World } from '../sim/world';

/**
 * Partie étalon : la même sur tous les appareils. Deux joueurs ne peuvent jouer
 * ensemble que si chacun la calcule exactement pareil.
 */
export const PROBE_TICKS = 12_000;
/** Une empreinte toutes les 15 secondes de jeu. */
export const PROBE_EVERY = 300;

/** Déroule la partie étalon et rend l'empreinte de chaque étape. */
export function* probe(): Generator<number, void> {
  const w = new World({
    seed: 5,
    size: 96,
    ages: [3, 5],
    icbm: true,
    players: ['A', 'B'].map((name, color) => ({ name, color, ai: 'hard' as const })),
  });
  for (let i = 1; i <= PROBE_TICKS; i++) {
    w.step();
    if (i % PROBE_EVERY === 0) yield w.hash() >>> 0;
  }
}

/** Première étape où deux déroulés diffèrent, ou -1. */
export function split(a: number[], b: number[]): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}

/** Empreinte de tout le déroulé, pour reconnaître une version du jeu. */
export const digest = (list: number[]): string => (list.reduce((h, v) => Math.imul(h ^ v, 0x01000193), 0x811c9dc5) >>> 0).toString(36);

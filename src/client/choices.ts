import { TEAM_COLORS } from '../render/palette';
import { AGES, AGE_PATH, MAX_AGE, type AgeId } from '../sim/data';
import { MAP_SIZES } from '../sim/map';
import { cleanName, type Pact } from '../net/salon';
import type { Difficulty } from '../sim/types';

/** Réglages d'une partie, communs au menu et au salon. */

export const LEVELS: { id: Difficulty; name: string; hint: string }[] = [
  { id: 'easy', name: 'Facile', hint: 'Première attaque après 5 minutes, petites vagues. Idéal pour apprendre.' },
  { id: 'normal', name: 'Normal', hint: "L'adversaire se retranche, s'étend et attaque dès 3 ou 4 minutes." },
  { id: 'hard', name: 'Difficile', hint: 'Économie poussée et assauts combinés de fantassins, canons et chars.' },
];

/** « 1914-1918 » donne 1914 au départ et 1918 à l'arrivée. */
export const year = (age: AgeId, end: boolean): string => {
  const y = AGES[age - 1].years;
  return y.includes('-') ? y.split('-')[end ? 1 : 0] : "Aujourd'hui";
};

/** Ce qu'offre chaque âge : joué seul, au départ, à l'arrivée. */
const ERAS: Record<AgeId, { only: string; from: string; to: string }> = {
  1: { only: 'La Grande Guerre seulement : tranchées, mitrailleuses, premiers chars.', from: 'dans les tranchées', to: '' },
  2: { only: 'Tout de suite les blindés rapides, les lance-roquettes, les avions et le radar.', from: 'avec les blindés et les avions à hélice', to: 'aux blindés et aux avions' },
  3: { only: 'La Guerre froide seulement : hélicoptères, avions à réaction, missiles sol-air et champs de mines.', from: 'avec les hélicoptères et les missiles sol-air', to: 'aux hélicoptères et aux avions à réaction' },
  4: { only: 'La Guerre de précision seulement : satellite, missiles de croisière et avion furtif.', from: "avec le satellite et l'avion furtif", to: 'aux missiles de croisière et aux avions furtifs' },
  5: { only: 'Tout de suite les drones, le brouillage, les robots et les missiles guidés.', from: '', to: "aux drones d'aujourd'hui" },
};
export const eraHint = (from: AgeId, to: AgeId): string =>
  from === to
    ? ERAS[from].only
    : `Commence ${ERAS[from].from} et va jusqu'${ERAS[to].to}, en changeant ${to - from === 1 ? 'une fois' : `${to - from} fois`} d'âge au quartier général.`;

export const PACTS: { id: Pact; name: string; hint: (camps: number) => string }[] = [
  { id: 'free', name: 'Diplomatie', hint: () => 'Tous ennemis au départ. Trêves, alliances et trahisons se négocient en jeu.' },
  {
    id: 'teams',
    name: 'Équipes',
    hint: (n) => (n === 4 ? 'Toi et une IA contre deux autres. Alliances définitives, victoire commune.' : 'Toi et une IA contre une troisième. Alliance définitive, victoire commune.'),
  },
  { id: 'war', name: 'Guerre totale', hint: () => 'Chacun pour soi, aucun accord possible.' },
];

export interface Prefs {
  camps: number;
  pact: Pact;
  level: Difficulty;
  color: number;
  from: AgeId;
  to: AgeId;
  /** Mode test : ressources illimitées et construction instantanée pour le joueur. */
  sandbox: boolean;
  /** Missiles intercontinentaux autorisés. */
  icbm: boolean;
  /** Nom montré aux autres joueurs. */
  name: string;
}

const KEY = 'ligne-de-front';

export function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const from = AGE_PATH.includes(p.from!) ? p.from! : 1;
    return {
      camps: MAP_SIZES[p.camps ?? 0] ? p.camps! : 2,
      pact: PACTS.some((x) => x.id === p.pact) ? p.pact! : 'free',
      level: LEVELS.some((l) => l.id === p.level) ? p.level! : 'easy',
      color: Number.isInteger(p.color) && p.color! >= 0 && p.color! < TEAM_COLORS.length ? p.color! : 0,
      from,
      to: AGE_PATH.includes(p.to!) && p.to! >= from ? p.to! : MAX_AGE,
      sandbox: p.sandbox === true,
      icbm: p.icbm === true,
      name: cleanName(String(p.name ?? '')),
    };
  } catch {
    return { camps: 2, pact: 'free', level: 'easy', color: 0, from: 1, to: MAX_AGE, sandbox: false, icbm: false, name: '' };
  }
}

export const randomSeed = (): number => 1 + Math.floor(Math.random() * 9998);

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Stockage refusé : les choix ne seront pas retenus.
  }
}

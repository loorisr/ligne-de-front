import { DATA_BOOST, ENGINE_SAVING, OPTICS_SPREAD, TECH_GAIN, TECHS, type Armor, type DamageType, type TechId } from './data';
import type { Building } from './entities';
import type { Player, World } from './world';

/**
 * Améliorations étudiées au quartier général, à la caserne et à l'arsenal.
 * Leurs effets se lisent ici, pour que chaque règle n'ait qu'un facteur à appliquer.
 */

export type TechLevels = Partial<Record<TechId, number>>;

/** Un camp, ou ce que l'affichage en connaît. */
type Owner = { tech: TechLevels };

export const levelOf = (p: Owner, t: TechId): number => p.tech[t] ?? 0;
const gain = (p: Owner, t: TechId): number => TECH_GAIN[t] * levelOf(p, t);

/** Acier rapporté et pétrole extrait. */
export const yieldFactor = (p: Owner): number => 1 + gain(p, 'mining');
/** Cases de vue en plus. */
export const extraSight = (p: Owner): number => gain(p, 'optics');
export const spreadFactor = (p: Owner): number => 1 - OPTICS_SPREAD * levelOf(p, 'optics');
/** Petits calibres d'un côté, tout ce qui explose de l'autre. */
export const damageFactor = (p: Owner, type: DamageType): number => 1 + gain(p, type === 'bullet' || type === 'auto' ? 'arms' : 'shells');
/** Part des dégâts reçus. */
export function armorFactor(p: Owner, armor: Armor): number {
  switch (armor) {
    case 'infantry':
    case 'cavalry':
      return 1 - gain(p, 'vest');
    case 'vehicle':
    case 'light':
    case 'gun':
      return 1 - gain(p, 'armor');
    case 'building':
      return 1 - gain(p, 'concrete');
    default:
      return 1;
  }
}
/** Les véhicules à moteur, y compris le premier char et les camions. */
export const motorized = (armor: Armor): boolean => armor === 'vehicle' || armor === 'light';
export const speedFactor = (p: Owner): number => 1 + gain(p, 'engines');
export const burnFactor = (p: Owner): number => 1 - ENGINE_SAVING * levelOf(p, 'engines');

/** Prochain niveau d'une amélioration, ou null quand tout est étudié. */
export function nextLevel(p: Owner, t: TechId): (typeof TECHS)[TechId]['levels'][number] | null {
  return TECHS[t].levels[levelOf(p, t)] ?? null;
}

/** Fait avancer l'étude d'un tic. */
export function updateStudy(w: World, b: Building): void {
  if (!b.study) return;
  const p = w.players[b.owner];
  const next = nextLevel(p, b.study);
  if (w.assets[b.owner].data && (w.tick + b.id) % DATA_BOOST === 0) b.studied++;
  if (next && ++b.studied < next.time) return;
  if (next) grant(w, p, b.study);
  b.study = null;
  b.studied = 0;
}

/** Donne un niveau, par l'étude ou par le vol. Une étude devenue inutile est remboursée. */
export function grant(w: World, p: Player, t: TechId): void {
  p.tech[t] = levelOf(p, t) + 1;
  w.emit({ t: 'tech', player: p.id, tech: t, level: p.tech[t]! });
}

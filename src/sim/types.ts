import type { BuildingKind, UnitKind } from './data';

export type PlayerId = number;
export type EntityId = number;

/** Relations diplomatiques. Seul « enemy » est utilisé dans cette version. */
export type Relation = 'enemy' | 'neutral' | 'ally';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface PlayerSetup {
  name: string;
  /** Indice dans la palette de couleurs du client. */
  color: number;
  ai: Difficulty | null;
}

export interface GameConfig {
  seed: number;
  size: number;
  players: PlayerSetup[];
  /** Nombre total d'unités pour le test de charge, 0 pour une partie normale. */
  stress?: number;
}

/**
 * Seules données qu'un joueur peut envoyer au moteur.
 * En multijoueur, ce sont les seules à circuler sur le réseau.
 */
export type Command =
  | { t: 'move'; units: EntityId[]; x: number; y: number; attack?: boolean; queue?: boolean }
  | { t: 'attack'; units: EntityId[]; target: EntityId; queue?: boolean }
  | { t: 'harvest'; units: EntityId[]; node: EntityId; queue?: boolean }
  | { t: 'build'; units: EntityId[]; kind: BuildingKind; tiles: [number, number][]; queue?: boolean }
  | { t: 'assist'; units: EntityId[]; building: EntityId; queue?: boolean }
  | { t: 'stop'; units: EntityId[] }
  | { t: 'hold'; units: EntityId[] }
  | { t: 'train'; building: EntityId; kind: UnitKind }
  | { t: 'cancelTrain'; building: EntityId; index: number }
  | { t: 'rally'; building: EntityId; x: number; y: number; node?: EntityId }
  | { t: 'demolish'; building: EntityId }
  | { t: 'surrender' };

export interface PlayerCommand {
  player: PlayerId;
  cmd: Command;
}

export type NoticeCode =
  | 'noSteel'
  | 'noOil'
  | 'noMen'
  | 'popCap'
  | 'badPlace'
  | 'needBuilding'
  | 'queueFull'
  | 'underAttack'
  | 'baseUnderAttack'
  | 'built'
  | 'nodeEmpty';

/** Événements visuels et sonores : ils n'influencent jamais la simulation. */
export type SimEvent =
  | { t: 'shot'; kind: UnitKind | 'pillbox'; from: EntityId; x: number; y: number; tx: number; ty: number; owner: PlayerId }
  | { t: 'shell'; x: number; y: number; tx: number; ty: number; ticks: number; heavy: boolean; owner: PlayerId }
  | { t: 'boom'; x: number; y: number; r: number; heavy: boolean }
  | { t: 'death'; id: EntityId; kind: UnitKind; x: number; y: number; dx: number; dy: number; owner: PlayerId }
  | { t: 'collapse'; kind: BuildingKind; x: number; y: number; owner: PlayerId }
  | { t: 'trained'; id: EntityId; kind: UnitKind; owner: PlayerId }
  | { t: 'notice'; code: NoticeCode; player: PlayerId; x?: number; y?: number; kind?: BuildingKind }
  | { t: 'defeat'; player: PlayerId }
  | { t: 'gameover'; winners: PlayerId[] };

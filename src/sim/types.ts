import type { BuildingKind, UnitKind } from './data';

export type PlayerId = number;
export type EntityId = number;

/** Relation entre deux camps, toujours réciproque. « neutral » : trêve. */
export type Relation = 'enemy' | 'neutral' | 'ally';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface PlayerSetup {
  name: string;
  /** Indice dans la palette de couleurs du client. */
  color: number;
  ai: Difficulty | null;
  /** Même numéro : alliés dès le départ. */
  team?: number;
}

export interface GameConfig {
  seed: number;
  size: number;
  players: PlayerSetup[];
  /** Vrai si les camps peuvent négocier. Sinon les relations de départ sont définitives. */
  diplomacy?: boolean;
  /** Nombre total d'unités pour le test de charge, 0 pour une partie normale. */
  stress?: number;
}

export type OfferKind = 'truce' | 'ally';
/** Proposer ou accepter (truce, ally), refuser, retirer son offre, rompre un accord (war). */
export type DiploAct = OfferKind | 'war' | 'refuse' | 'withdraw';
export type SignalKind = 'help' | 'attack' | 'steel';
/** Phrases toutes faites, traduites par l'affichage. */
export type SayLine =
  | 'thanks'
  | 'grudge'
  | 'target'
  | 'friend'
  | 'strong'
  | 'notNow'
  | 'coming'
  | 'busy'
  | 'marching'
  | 'poor'
  | 'sent';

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
  | { t: 'diplo'; to: PlayerId; act: DiploAct }
  | { t: 'gift'; to: PlayerId; steel: number; oil: number }
  | { t: 'signal'; kind: SignalKind; x: number; y: number }
  | { t: 'say'; to: PlayerId; line: SayLine }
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
  | { t: 'offer'; from: PlayerId; to: PlayerId; kind: OfferKind }
  | { t: 'refused'; from: PlayerId; to: PlayerId; kind: OfferKind }
  | { t: 'breach'; from: PlayerId; to: PlayerId; was: Relation }
  | { t: 'relation'; a: PlayerId; b: PlayerId; now: Relation }
  | { t: 'gift'; from: PlayerId; to: PlayerId; steel: number; oil: number }
  | { t: 'signal'; from: PlayerId; kind: SignalKind; x: number; y: number }
  | { t: 'say'; from: PlayerId; to: PlayerId; line: SayLine }
  | { t: 'defeat'; player: PlayerId }
  | { t: 'gameover'; winners: PlayerId[] };

import type { AgeId, BuildingKind, SatKind, TechId, UnitKind } from './data';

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
  /** Âge de départ et dernier âge accessible. Absent : premier âge seulement. */
  ages?: [AgeId, AgeId];
  /** Mode test : pour les joueurs humains, rien ne coûte et tout se construit aussitôt. */
  sandbox?: boolean;
  /** Silos intercontinentaux et batteries antimissiles autorisés. */
  icbm?: boolean;
  /** Nombre total d'unités pour le test de charge, 0 pour une partie normale. */
  stress?: number;
}

/** Trêve, alliance, échange de réserves, ou entrée en guerre contre un tiers. */
export type OfferKind = 'truce' | 'ally' | 'deal' | 'join';
/** Contrepartie d'une offre, vue par celui qui la fait : positive, il donne ; négative, il demande. `against` : camp à attaquer, -1 sinon. */
export interface Terms {
  steel: number;
  oil: number;
  against: PlayerId;
}
/** Proposer, accepter, refuser, retirer son offre, rompre un accord (war). */
export type DiploAct = OfferKind | 'accept' | 'war' | 'refuse' | 'withdraw';
/** Ce qu'un camp pense d'un autre, de 0 (hostile) à 4 (amical). */
export type Mood = 0 | 1 | 2 | 3 | 4;
export type SignalKind = 'help' | 'attack' | 'steel' | 'oil';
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
  | 'sent'
  /** Échange trop désavantageux, promesse d'attaquer, parole donnée à la cible. */
  | 'unfair'
  | 'joining'
  | 'sworn'
  /** Première frappe intercontinentale : l'indignation générale. */
  | 'horror';

/** Ce qu'on demande au marché. */
export type Good = 'steel' | 'oil' | 'men';

/** Ce qu'un espion peut faire dans un bâtiment. */
export type MissionAct = 'sabotage' | 'steal' | 'leave';

/** Butin d'un vol : des réserves, ou un niveau d'amélioration. */
export interface Loot {
  steel: number;
  oil: number;
  tech: TechId | null;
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
  /** Pilotes de drones : liaison radio ou fibre optique. */
  | { t: 'link'; units: EntityId[]; fiber: boolean }
  | { t: 'train'; building: EntityId; kind: UnitKind }
  | { t: 'cancelTrain'; building: EntityId; index: number }
  | { t: 'advance'; building: EntityId }
  | { t: 'cancelAdvance'; building: EntityId }
  /** Étudie le niveau suivant d'une amélioration. */
  | { t: 'study'; building: EntityId; tech: TechId }
  | { t: 'cancelStudy'; building: EntityId }
  /** Espions : entrer dans un bâtiment, puis agir de l'intérieur. */
  | { t: 'infiltrate'; units: EntityId[]; building: EntityId; queue?: boolean }
  | { t: 'mission'; units: EntityId[]; act: MissionAct }
  /** Transport : faire monter des soldats, dans un véhicule précis ou au plus simple ; les déposer là, ou sur place. */
  | { t: 'board'; units: EntityId[]; carrier?: EntityId; queue?: boolean }
  | { t: 'unload'; units: EntityId[]; x?: number; y?: number; queue?: boolean }
  | { t: 'rally'; building: EntityId; x: number; y: number; node?: EntityId }
  | { t: 'demolish'; building: EntityId }
  /** Supprime ses propres unités. */
  | { t: 'disband'; units: EntityId[] }
  /** Déclenche le pouvoir d'un bâtiment (satellite, missile de croisière ou intercontinental, cyberattaque). */
  | { t: 'power'; building: EntityId; x: number; y: number }
  /** Change le satellite d'une station. */
  | { t: 'orbit'; building: EntityId; sat: SatKind }
  /** Une rampe de missiles abat un satellite de ce camp. */
  | { t: 'asat'; building: EntityId; to: PlayerId }
  /** Au marché : contre de l'acier, un lot de pétrole ou des volontaires ; contre du pétrole, de l'acier. */
  | { t: 'exchange'; building: EntityId; want: Good }
  /** Camions marchands : vers le marché d'un partenaire, ou un poste frontière. */
  | { t: 'trade'; units: EntityId[]; market?: EntityId; post?: number; queue?: boolean }
  /** Camions-citernes et camions de pièces : approvisionner ce bâtiment (`give`), ou s'y remplir. */
  | { t: 'supply'; units: EntityId[]; building: EntityId; give: boolean; queue?: boolean }
  /** Pour accepter, les contreparties répètent celles de l'offre lue : elle a pu changer entre-temps. */
  | { t: 'diplo'; to: PlayerId; act: DiploAct; steel?: number; oil?: number; against?: PlayerId }
  /** Une IA fait savoir ce qu'elle pense d'un camp. */
  | { t: 'mood'; to: PlayerId; value: Mood }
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
  | 'noStand'
  | 'noBase'
  | 'jammed'
  /** Réservoir ou stock de pièces vide, avec le bâtiment concerné. */
  | 'noFuel'
  | 'noParts'
  | 'dryTank'
  | 'noPower'
  | 'notReady'
  /** Aucun satellite à abattre dans ce camp. */
  | 'noSat'
  /** Une cyberattaque coupe notre courant. */
  | 'hacked'
  | 'underAttack'
  | 'baseUnderAttack'
  | 'built'
  | 'nodeEmpty'
  | 'spyLimit'
  | 'traderLimit'
  /** Un seul silo intercontinental, deux batteries antimissiles. */
  | 'siloLimit'
  | 'abmLimit'
  /** Des troupes souffrent des retombées. */
  | 'fallout'
  | 'menFull'
  /** Un de nos espions est démasqué, un espion ennemi est repéré. */
  | 'spySeen'
  | 'spyFound'
  | 'spyReady'
  | 'decoyLimit'
  /** Leurre : reconnu par nous, reconnu par l'ennemi, détruit par erreur, détruit chez nous. */
  | 'decoyFound'
  | 'decoySeen'
  | 'decoyFooled'
  | 'decoyLost'
  | 'accord'
  /** Transport : aucun véhicule, aucun soldat, plus de place à bord, nulle part où descendre. */
  | 'noCarrier'
  | 'noRider'
  | 'noSeat'
  | 'noLanding';

/** Événements visuels et sonores : ils n'influencent jamais la simulation. */
export type SimEvent =
  | {
      t: 'shot';
      kind: UnitKind | BuildingKind;
      from: EntityId;
      x: number;
      y: number;
      tx: number;
      ty: number;
      owner: PlayerId;
      /** 1 : tiré d'un avion, 2 : sur un avion, 3 : les deux. */
      air: number;
    }
  | { t: 'shell'; from: EntityId; x: number; y: number; tx: number; ty: number; ticks: number; heavy: boolean; rocket: boolean; owner: PlayerId }
  | { t: 'bomb'; x: number; y: number; tx: number; ty: number; ticks: number; owner: PlayerId }
  /** `air` : 1 tiré d'un avion, 2 sur un avion ou un drone, 3 les deux. */
  | { t: 'missile'; from: EntityId; kind: UnitKind | BuildingKind; target: EntityId; x: number; y: number; tx: number; ty: number; ticks: number; owner: PlayerId; air: number }
  | { t: 'launch'; from: EntityId; kind: UnitKind; x: number; y: number; owner: PlayerId }
  /** Un satellite va balayer cette bande. Annoncé à tous. */
  | { t: 'pass'; x: number; y: number; tx: number; ty: number; r: number; owner: PlayerId }
  /** Un satellite vient d'être abattu depuis ce point. */
  | { t: 'asat'; x: number; y: number; owner: PlayerId; to: PlayerId; sat: SatKind }
  /** Silo intercontinental, connu de tous : chantier ouvert, missile prêt, silo perdu. */
  | { t: 'silo'; stage: 'start' | 'armed' | 'lost'; owner: PlayerId; x: number; y: number }
  /** Missile intercontinental, connu de tous : il part, touche ou est arrêté. `first` : tir sans avoir été visé. */
  | { t: 'icbm'; stage: 'launch' | 'hit' | 'stopped'; owner: PlayerId; x: number; y: number; sx: number; sy: number; first: boolean }
  /** Un antimissile part à la rencontre du missile qui vise ce point. */
  | { t: 'abm'; owner: PlayerId; x: number; y: number; tx: number; ty: number; ticks: number }
  /** Cyberattaque : `n` bâtiments privés de courant. */
  | { t: 'hack'; x: number; y: number; r: number; n: number; owner: PlayerId }
  /** Une protection active vient de détruire un projectile. */
  | { t: 'intercept'; by: EntityId; x: number; y: number }
  /** `air` : l'explosion a lieu en plein ciel. */
  | { t: 'boom'; x: number; y: number; r: number; heavy: boolean; air?: boolean }
  | { t: 'death'; id: EntityId; kind: UnitKind; x: number; y: number; dx: number; dy: number; owner: PlayerId }
  | { t: 'collapse'; kind: BuildingKind; x: number; y: number; owner: PlayerId }
  | { t: 'trained'; id: EntityId; kind: UnitKind; owner: PlayerId }
  | { t: 'age'; player: PlayerId; age: AgeId }
  | { t: 'tech'; player: PlayerId; tech: TechId; level: number }
  /** Un espion vient d'agir. */
  | { t: 'spy'; act: 'sabotage' | 'steal'; by: PlayerId; to: PlayerId; kind: BuildingKind; x: number; y: number; loot: Loot }
  | { t: 'notice'; code: NoticeCode; player: PlayerId; x?: number; y?: number; kind?: BuildingKind }
  /** `counter` : réponse à une offre, avec d'autres conditions. */
  | ({ t: 'offer'; from: PlayerId; to: PlayerId; kind: OfferKind; counter: boolean } & Terms)
  | ({ t: 'refused'; from: PlayerId; to: PlayerId; kind: OfferKind } & Terms)
  /** Offre acceptée par `to`, avec ses contreparties. Trêve et alliance donnent aussi l'événement « relation ». */
  | ({ t: 'sealed'; from: PlayerId; to: PlayerId; kind: OfferKind } & Terms)
  /** Un camion marchand livre à son marché ; un camion détruit laisse un butin. */
  | { t: 'trade'; owner: PlayerId; steel: number; x: number; y: number }
  | { t: 'plunder'; by: PlayerId; to: PlayerId; steel: number; x: number; y: number }
  | { t: 'breach'; from: PlayerId; to: PlayerId; was: Relation }
  | { t: 'relation'; a: PlayerId; b: PlayerId; now: Relation }
  | { t: 'gift'; from: PlayerId; to: PlayerId; steel: number; oil: number }
  | { t: 'signal'; from: PlayerId; kind: SignalKind; x: number; y: number }
  | { t: 'say'; from: PlayerId; to: PlayerId; line: SayLine }
  | { t: 'defeat'; player: PlayerId }
  | { t: 'gameover'; winners: PlayerId[] };

/**
 * Toutes les valeurs d'équilibrage du jeu sont ici.
 * Distances en cases, durées en tics (20 tics = 1 seconde).
 */
export const TPS = 20;
export const sec = (s: number): number => Math.round(s * TPS);

export const MAX_POP = 120;
export const MAX_QUEUE = 8;

export type AgeId = 1 | 2 | 3 | 4 | 5;

export const AGES: { id: AgeId; name: string; years: string }[] = [
  { id: 1, name: 'Grande Guerre', years: '1914-1918' },
  { id: 2, name: 'Guerre mécanisée', years: '1936-1945' },
  { id: 3, name: 'Guerre froide', years: '1947-1989' },
  { id: 4, name: 'Guerre de précision', years: '1990-2010' },
  { id: 5, name: 'Guerre des drones', years: "aujourd'hui" },
];

export interface Cost {
  steel: number;
  oil: number;
  men: number;
}

/** Classe de déplacement : détermine le coût des obstacles franchissables. */
export type MoveClass = 'foot' | 'wheel' | 'track';
/** Classe de blindage : détermine les dégâts reçus. */
export type Armor = 'infantry' | 'cavalry' | 'gun' | 'vehicle' | 'building';
export type DamageType = 'bullet' | 'shell' | 'cannon';

export interface Weapon {
  type: DamageType;
  damage: number;
  /** Tics entre deux tirs. */
  reload: number;
  range: number;
  minRange: number;
  /** Rayon d'explosion, 0 pour un tir direct sur une seule cible. */
  splash: number;
  /** Vitesse du projectile en cases par tic, 0 = impact immédiat. */
  projectileSpeed: number;
  /** Dispersion du tir, en cases par case de distance. */
  spread: number;
  /** Tics de mise en batterie après un déplacement. */
  setup: number;
  /** Cloue l'infanterie au sol. */
  suppress: boolean;
}

export type UnitKind = 'worker' | 'rifle' | 'mg' | 'cavalry' | 'gun' | 'tank';
export type BuildingKind =
  | 'hq'
  | 'depot'
  | 'derrick'
  | 'barracks'
  | 'arsenal'
  | 'hospital'
  | 'pillbox'
  | 'trench'
  | 'wire';

export interface UnitDef {
  kind: UnitKind;
  name: string;
  plural: string;
  desc: string;
  age: AgeId;
  hp: number;
  speed: number;
  radius: number;
  sight: number;
  armor: Armor;
  move: MoveClass;
  cost: Cost;
  buildTime: number;
  pop: number;
  weapon: Weapon | null;
}

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  desc: string;
  age: AgeId;
  hp: number;
  w: number;
  h: number;
  sight: number;
  cost: Cost;
  buildTime: number;
  passable: boolean;
  trains: UnitKind[];
  requires: BuildingKind | null;
  weapon: Weapon | null;
  /** Se place en traçant une ligne. */
  line: boolean;
}

const perSec = (casesParSeconde: number): number => casesParSeconde / TPS;

const weapon = (w: Partial<Weapon> & Pick<Weapon, 'type' | 'damage' | 'reload' | 'range'>): Weapon => ({
  minRange: 0,
  splash: 0,
  projectileSpeed: 0,
  spread: 0,
  setup: 0,
  suppress: false,
  ...w,
});

export const UNITS: Record<UnitKind, UnitDef> = {
  worker: {
    kind: 'worker',
    name: 'Sapeur',
    plural: 'Sapeurs',
    desc: "Récolte l'acier, construit, creuse les tranchées et répare.",
    age: 1,
    hp: 45,
    speed: perSec(1.8),
    radius: 0.3,
    sight: 7,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 50, oil: 0, men: 1 },
    buildTime: sec(11),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 4, reload: sec(1.5), range: 3 }),
  },
  rifle: {
    kind: 'rifle',
    name: 'Fusilier',
    plural: 'Fusiliers',
    desc: "Infanterie polyvalente. Redoutable à l'abri d'une tranchée.",
    age: 1,
    hp: 60,
    speed: perSec(1.7),
    radius: 0.3,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 45, oil: 0, men: 1 },
    buildTime: sec(9),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 9, reload: sec(1.2), range: 5.5 }),
  },
  mg: {
    kind: 'mg',
    name: 'Mitrailleuse',
    plural: 'Mitrailleuses',
    desc: "Fauche l'infanterie et la cloue au sol. Doit se mettre en batterie avant de tirer.",
    age: 1,
    hp: 75,
    speed: perSec(1.35),
    radius: 0.38,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 90, oil: 0, men: 2 },
    buildTime: sec(16),
    pop: 2,
    weapon: weapon({
      type: 'bullet',
      damage: 5,
      reload: sec(0.25),
      range: 7,
      setup: sec(1.6),
      suppress: true,
    }),
  },
  cavalry: {
    kind: 'cavalry',
    name: 'Cavalier',
    plural: 'Cavaliers',
    desc: "Rapide, voit loin. Idéal pour éclairer et tomber sur l'artillerie.",
    age: 1,
    hp: 100,
    speed: perSec(3.6),
    radius: 0.42,
    sight: 12,
    armor: 'cavalry',
    move: 'wheel',
    cost: { steel: 75, oil: 0, men: 1 },
    buildTime: sec(13),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 12, reload: sec(1), range: 2.2 }),
  },
  gun: {
    kind: 'gun',
    name: 'Canon de 75',
    plural: 'Canons de 75',
    desc: "Pilonne à longue portée. A besoin d'éclaireurs pour voir ses cibles.",
    age: 1,
    hp: 95,
    speed: perSec(1.15),
    radius: 0.5,
    sight: 6,
    armor: 'gun',
    move: 'wheel',
    cost: { steel: 130, oil: 25, men: 3 },
    buildTime: sec(24),
    pop: 3,
    weapon: weapon({
      type: 'shell',
      damage: 52,
      reload: sec(4.2),
      range: 13,
      minRange: 3,
      splash: 1.6,
      projectileSpeed: 0.5,
      spread: 0.06,
      setup: sec(2.4),
    }),
  },
  tank: {
    kind: 'tank',
    name: "Char d'assaut",
    plural: "Chars d'assaut",
    desc: 'Blindé contre les balles. Écrase les barbelés et franchit les tranchées.',
    age: 1,
    hp: 380,
    speed: perSec(1.2),
    radius: 0.62,
    sight: 7,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 180, oil: 90, men: 2 },
    buildTime: sec(34),
    pop: 4,
    weapon: weapon({
      type: 'cannon',
      damage: 24,
      reload: sec(1.5),
      range: 5.5,
      splash: 0.8,
      projectileSpeed: 0.9,
    }),
  },
};

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hq: {
    kind: 'hq',
    name: 'Quartier général',
    desc: "Forme les sapeurs, reçoit l'acier et assure un petit ravitaillement.",
    age: 1,
    hp: 2200,
    w: 4,
    h: 4,
    sight: 11,
    cost: { steel: 500, oil: 0, men: 0 },
    buildTime: sec(80),
    passable: false,
    trains: ['worker'],
    requires: null,
    weapon: null,
    line: false,
  },
  depot: {
    kind: 'depot',
    name: 'Dépôt',
    desc: "Point de livraison de l'acier. À placer près d'un gisement.",
    age: 1,
    hp: 500,
    w: 2,
    h: 2,
    sight: 7,
    cost: { steel: 90, oil: 0, men: 0 },
    buildTime: sec(14),
    passable: false,
    trains: [],
    requires: null,
    weapon: null,
    line: false,
  },
  derrick: {
    kind: 'derrick',
    name: 'Derrick',
    desc: 'Produit du pétrole en continu. Se construit sur un gisement de pétrole.',
    age: 1,
    hp: 450,
    w: 2,
    h: 2,
    sight: 6,
    cost: { steel: 110, oil: 0, men: 0 },
    buildTime: sec(18),
    passable: false,
    trains: [],
    requires: null,
    weapon: null,
    line: false,
  },
  barracks: {
    kind: 'barracks',
    name: 'Caserne',
    desc: 'Forme fusiliers, mitrailleuses et cavaliers.',
    age: 1,
    hp: 1100,
    w: 3,
    h: 3,
    sight: 8,
    cost: { steel: 150, oil: 0, men: 0 },
    buildTime: sec(28),
    passable: false,
    trains: ['rifle', 'mg', 'cavalry'],
    requires: null,
    weapon: null,
    line: false,
  },
  arsenal: {
    kind: 'arsenal',
    name: 'Arsenal',
    desc: "Fabrique canons et chars d'assaut.",
    age: 1,
    hp: 1300,
    w: 4,
    h: 3,
    sight: 8,
    cost: { steel: 240, oil: 0, men: 0 },
    buildTime: sec(42),
    passable: false,
    trains: ['gun', 'tank'],
    requires: 'barracks',
    weapon: null,
    line: false,
  },
  hospital: {
    kind: 'hospital',
    name: 'Hôpital de campagne',
    desc: "Soigne l'infanterie proche et accélère le retour des hommes au front.",
    age: 1,
    hp: 700,
    w: 3,
    h: 2,
    sight: 7,
    cost: { steel: 140, oil: 0, men: 0 },
    buildTime: sec(26),
    passable: false,
    trains: [],
    requires: 'barracks',
    weapon: null,
    line: false,
  },
  pillbox: {
    kind: 'pillbox',
    name: 'Casemate',
    desc: "Mitrailleuse sous béton. Arrête l'infanterie, craint les canons et les chars.",
    age: 1,
    hp: 750,
    w: 2,
    h: 2,
    sight: 9,
    cost: { steel: 130, oil: 0, men: 1 },
    buildTime: sec(24),
    passable: false,
    trains: [],
    requires: 'barracks',
    weapon: weapon({ type: 'bullet', damage: 5, reload: sec(0.3), range: 7.5, suppress: true }),
    line: false,
  },
  trench: {
    kind: 'trench',
    name: 'Tranchée',
    desc: "L'infanterie qui s'y trouve subit environ trois fois moins de dégâts. Ralentit les roues et les chevaux.",
    age: 1,
    hp: 260,
    w: 1,
    h: 1,
    sight: 0,
    cost: { steel: 6, oil: 0, men: 0 },
    buildTime: sec(3.5),
    passable: true,
    trains: [],
    requires: null,
    weapon: null,
    line: true,
  },
  wire: {
    kind: 'wire',
    name: 'Barbelés',
    desc: "Freine fortement l'infanterie et la cavalerie. Les chars les écrasent.",
    age: 1,
    hp: 90,
    w: 1,
    h: 1,
    sight: 0,
    cost: { steel: 5, oil: 0, men: 0 },
    buildTime: sec(2.5),
    passable: true,
    trains: [],
    requires: null,
    weapon: null,
    line: true,
  },
};

export const UNIT_KINDS = Object.keys(UNITS) as UnitKind[];
export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[];

/** Multiplicateur de dégâts selon l'arme et la cible. */
export const DAMAGE_TABLE: Record<DamageType, Record<Armor, number>> = {
  bullet: { infantry: 1, cavalry: 1.15, gun: 0.8, vehicle: 0.07, building: 0.12 },
  shell: { infantry: 1, cavalry: 1, gun: 1, vehicle: 1.5, building: 2 },
  cannon: { infantry: 0.9, cavalry: 0.9, gun: 1.3, vehicle: 1, building: 2.2 },
};

/** Part des dégâts subis par l'infanterie dans une tranchée. */
export const TRENCH_COVER: Record<DamageType, number> = { bullet: 0.33, shell: 0.4, cannon: 0.55 };

/** Vitesse dans un ouvrage, selon la classe de déplacement. */
export const OVERLAY_SPEED: Record<'trench' | 'wire' | 'mud', Record<MoveClass, number>> = {
  trench: { foot: 0.85, wheel: 0.35, track: 0.8 },
  wire: { foot: 0.22, wheel: 0.15, track: 0.9 },
  mud: { foot: 0.88, wheel: 0.75, track: 0.9 },
};

export const SUPPRESS_TICKS = sec(1.4);
export const SUPPRESS_SPEED = 0.45;

export const STEEL_PER_NODE = 700;
export const CARRY_CAPACITY = 10;
export const GATHER_TICKS = 16;
export const OIL_TICKS = sec(1.3);
export const MEN_START = 30;
export const MEN_CAP = 60;
export const MEN_TICKS = sec(5);
export const HOSPITAL_MEN_TICKS = sec(14);
export const HOSPITAL_RADIUS = 8;
export const HOSPITAL_HEAL_TICKS = 8;
export const START_STEEL = 300;
export const START_OIL = 0;
/** Ravitaillement du QG : évite de rester bloqué sans acier. */
export const HQ_STEEL_TICKS = sec(1.2);
/** 1 acier rend ce nombre de points de structure. */
export const REPAIR_HP_PER_STEEL = 12;

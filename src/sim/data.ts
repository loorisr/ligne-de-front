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

/** Dernier âge jouable pour l'instant. */
export const MAX_AGE: AgeId = 2;

export interface Cost {
  steel: number;
  oil: number;
  men: number;
}

/** Classe de déplacement : détermine le coût des obstacles franchissables. */
export type MoveClass = 'foot' | 'wheel' | 'track' | 'air';
/** Classe de blindage : détermine les dégâts reçus. */
export type Armor = 'infantry' | 'cavalry' | 'gun' | 'vehicle' | 'aircraft' | 'building';
/** auto : canon automatique de petit calibre ; rocket : charge creuse antichar. */
export type DamageType = 'bullet' | 'shell' | 'cannon' | 'rocket' | 'bomb' | 'auto';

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
  hits: 'ground' | 'air' | 'all';
}

/** Un avion vole tant qu'il a du carburant, puis rentre se réarmer à son aérodrome. */
export interface Flight {
  /** Virage maximal par tic, en radians. */
  turn: number;
  /** Rafales ou bombes emportées. */
  ammo: number;
  fuel: number;
  /** Tics au sol pour refaire le plein complet. */
  rearm: number;
}

export type UnitKind =
  | 'worker'
  | 'rifle'
  | 'mg'
  | 'cavalry'
  | 'gun'
  | 'tank'
  | 'soldier'
  | 'lmg'
  | 'bazooka'
  | 'car'
  | 'medium'
  | 'heavy'
  | 'howitzer'
  | 'flak'
  | 'fighter'
  | 'bomber';
export type BuildingKind =
  | 'hq'
  | 'depot'
  | 'derrick'
  | 'barracks'
  | 'arsenal'
  | 'hospital'
  | 'pillbox'
  | 'trench'
  | 'wire'
  | 'airfield'
  | 'radar'
  | 'flaktower';

export interface UnitDef {
  kind: UnitKind;
  name: string;
  plural: string;
  desc: string;
  age: AgeId;
  /** Dernier âge où l'unité se forme encore. */
  until?: AgeId;
  /** Devient cette unité au changement d'âge, sans repasser par la caserne. */
  upgrade?: UnitKind;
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
  /** La tourelle vise sans que la caisse tourne. */
  turret?: boolean;
  flight?: Flight;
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
  /** Places de stationnement, par rapport au coin du bâtiment. */
  stands?: [number, number][];
}

const perSec = (casesParSeconde: number): number => casesParSeconde / TPS;

const weapon = (w: Partial<Weapon> & Pick<Weapon, 'type' | 'damage' | 'reload' | 'range'>): Weapon => ({
  minRange: 0,
  splash: 0,
  projectileSpeed: 0,
  spread: 0,
  setup: 0,
  suppress: false,
  hits: 'ground',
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
    until: 1,
    upgrade: 'soldier',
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
    until: 1,
    upgrade: 'lmg',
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
      hits: 'all',
    }),
  },
  cavalry: {
    kind: 'cavalry',
    name: 'Cavalier',
    plural: 'Cavaliers',
    desc: "Rapide, voit loin. Idéal pour éclairer et tomber sur l'artillerie.",
    age: 1,
    until: 1,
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
    until: 1,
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
    until: 1,
    turret: true,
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

  // ---------------------------------------------------------------- 1936-1945
  soldier: {
    kind: 'soldier',
    name: 'Fantassin',
    plural: 'Fantassins',
    desc: "Fusil semi-automatique. Tient le terrain et protège les chars de l'infanterie.",
    age: 2,
    hp: 70,
    speed: perSec(1.8),
    radius: 0.3,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 50, oil: 0, men: 1 },
    buildTime: sec(9),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 9, reload: sec(0.95), range: 5.5 }),
  },
  lmg: {
    kind: 'lmg',
    name: 'Mitrailleuse légère',
    plural: 'Mitrailleuses légères',
    desc: "Cloue l'infanterie au sol et se met en batterie deux fois plus vite. Gêne aussi les avions.",
    age: 2,
    hp: 85,
    speed: perSec(1.55),
    radius: 0.38,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 95, oil: 0, men: 2 },
    buildTime: sec(15),
    pop: 2,
    weapon: weapon({
      type: 'bullet',
      damage: 5,
      reload: sec(0.2),
      range: 7,
      setup: sec(0.8),
      suppress: true,
      hits: 'all',
    }),
  },
  bazooka: {
    kind: 'bazooka',
    name: 'Lance-roquettes',
    plural: 'Lance-roquettes',
    desc: "Perce les blindages, surtout depuis une tranchée. Presque inutile contre l'infanterie.",
    age: 2,
    hp: 65,
    speed: perSec(1.65),
    radius: 0.3,
    sight: 8,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 80, oil: 5, men: 1 },
    buildTime: sec(13),
    pop: 1,
    weapon: weapon({ type: 'rocket', damage: 60, reload: sec(3.8), range: 5.5, splash: 0.5, projectileSpeed: 0.6 }),
  },
  car: {
    kind: 'car',
    name: 'Automitrailleuse',
    plural: 'Automitrailleuses',
    desc: "Très rapide, voit loin. Harcèle les sapeurs et l'artillerie, évite les chars.",
    age: 2,
    hp: 190,
    speed: perSec(3.5),
    radius: 0.5,
    sight: 12,
    armor: 'vehicle',
    move: 'wheel',
    cost: { steel: 110, oil: 25, men: 1 },
    buildTime: sec(18),
    pop: 2,
    weapon: weapon({ type: 'auto', damage: 9, reload: sec(0.5), range: 5.5 }),
    turret: true,
  },
  medium: {
    kind: 'medium',
    name: 'Char moyen',
    plural: 'Chars moyens',
    desc: 'Rapide et bien armé, fait pour percer puis exploiter. Consomme beaucoup de pétrole.',
    age: 2,
    hp: 600,
    speed: perSec(1.95),
    radius: 0.64,
    sight: 8,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 210, oil: 95, men: 2 },
    buildTime: sec(32),
    pop: 4,
    weapon: weapon({ type: 'cannon', damage: 42, reload: sec(2.1), range: 6.5, splash: 0.8, projectileSpeed: 1.2 }),
    turret: true,
  },
  heavy: {
    kind: 'heavy',
    name: 'Char lourd',
    plural: 'Chars lourds',
    desc: 'Lent, cher, presque imprenable de face. Craint les roquettes et les bombes.',
    age: 2,
    hp: 1250,
    speed: perSec(1.15),
    radius: 0.74,
    sight: 8,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 360, oil: 190, men: 3 },
    buildTime: sec(52),
    pop: 7,
    weapon: weapon({ type: 'cannon', damage: 80, reload: sec(3), range: 7.5, splash: 0.9, projectileSpeed: 1.4 }),
    turret: true,
  },
  howitzer: {
    kind: 'howitzer',
    name: 'Obusier de 105',
    plural: 'Obusiers de 105',
    desc: "Bombarde de très loin. Un radar, un avion ou un éclaireur doit voir l'objectif.",
    age: 2,
    hp: 110,
    speed: perSec(1.3),
    radius: 0.52,
    sight: 6,
    armor: 'gun',
    move: 'wheel',
    cost: { steel: 165, oil: 40, men: 3 },
    buildTime: sec(27),
    pop: 3,
    weapon: weapon({
      type: 'shell',
      damage: 74,
      reload: sec(5),
      range: 16,
      minRange: 4,
      splash: 1.9,
      projectileSpeed: 0.55,
      spread: 0.055,
      setup: sec(2.4),
    }),
  },
  flak: {
    kind: 'flak',
    name: 'Canon antiaérien',
    plural: 'Canons antiaériens',
    desc: "Protège l'armée des avions. Tire mal au sol et doit se mettre en batterie.",
    age: 2,
    hp: 120,
    speed: perSec(1.5),
    radius: 0.5,
    sight: 11,
    armor: 'gun',
    move: 'wheel',
    cost: { steel: 110, oil: 20, men: 2 },
    buildTime: sec(18),
    pop: 2,
    weapon: weapon({ type: 'auto', damage: 11, reload: sec(0.3), range: 9.5, setup: sec(1), hits: 'all' }),
    turret: true,
  },
  fighter: {
    kind: 'fighter',
    name: 'Chasseur',
    plural: 'Chasseurs',
    desc: "Abat les avions et mitraille l'infanterie. Décolle seul si un avion ennemi approche.",
    age: 2,
    hp: 120,
    speed: perSec(6.2),
    radius: 0.6,
    sight: 10,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 130, oil: 70, men: 1 },
    buildTime: sec(24),
    pop: 2,
    weapon: weapon({ type: 'auto', damage: 9, reload: sec(0.25), range: 5, hits: 'all' }),
    flight: { turn: 0.085, ammo: 40, fuel: sec(70), rearm: sec(12) },
  },
  bomber: {
    kind: 'bomber',
    name: 'Bombardier en piqué',
    plural: 'Bombardiers en piqué',
    desc: 'Deux bombes contre un char, un canon ou un bâtiment, puis retour à la base. Sans défense face aux chasseurs.',
    age: 2,
    hp: 180,
    speed: perSec(4.6),
    radius: 0.7,
    sight: 9,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 170, oil: 100, men: 2 },
    buildTime: sec(30),
    pop: 3,
    weapon: weapon({ type: 'bomb', damage: 170, reload: 6, range: 1.4, splash: 1.9 }),
    flight: { turn: 0.06, ammo: 2, fuel: sec(80), rearm: sec(18) },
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
    desc: "Forme l'infanterie et la cavalerie.",
    age: 1,
    hp: 1100,
    w: 3,
    h: 3,
    sight: 8,
    cost: { steel: 150, oil: 0, men: 0 },
    buildTime: sec(28),
    passable: false,
    trains: ['rifle', 'mg', 'cavalry', 'soldier', 'lmg', 'bazooka'],
    requires: null,
    weapon: null,
    line: false,
  },
  arsenal: {
    kind: 'arsenal',
    name: 'Arsenal',
    desc: 'Fabrique les canons et les véhicules.',
    age: 1,
    hp: 1300,
    w: 4,
    h: 3,
    sight: 8,
    cost: { steel: 240, oil: 0, men: 0 },
    buildTime: sec(42),
    passable: false,
    trains: ['gun', 'tank', 'car', 'medium', 'heavy', 'howitzer', 'flak'],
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
    weapon: weapon({ type: 'bullet', damage: 5, reload: sec(0.3), range: 7.5, suppress: true, hits: 'all' }),
    line: false,
  },
  airfield: {
    kind: 'airfield',
    name: 'Aérodrome',
    desc: "Fabrique, ravitaille et répare quatre avions. S'il tombe, les avions au sol sont perdus.",
    age: 2,
    hp: 1100,
    w: 5,
    h: 4,
    sight: 9,
    cost: { steel: 260, oil: 40, men: 0 },
    buildTime: sec(44),
    passable: false,
    trains: ['fighter', 'bomber'],
    requires: 'arsenal',
    weapon: null,
    line: false,
    stands: [
      [1.15, 1.9],
      [2.95, 1.9],
      [1.15, 3.3],
      [2.95, 3.3],
    ],
  },
  radar: {
    kind: 'radar',
    name: 'Station radar',
    desc: "Voit très loin à la ronde : avions qui approchent et cibles pour l'artillerie.",
    age: 2,
    hp: 500,
    w: 2,
    h: 2,
    sight: 24,
    cost: { steel: 180, oil: 40, men: 0 },
    buildTime: sec(30),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
  },
  flaktower: {
    kind: 'flaktower',
    name: 'Batterie antiaérienne',
    desc: 'Canons à tir rapide sur socle. Couvre la base contre les avions, gêne à peine les troupes au sol.',
    age: 2,
    hp: 700,
    w: 2,
    h: 2,
    sight: 12,
    cost: { steel: 140, oil: 0, men: 1 },
    buildTime: sec(22),
    passable: false,
    trains: [],
    requires: 'barracks',
    weapon: weapon({ type: 'auto', damage: 11, reload: sec(0.25), range: 11, hits: 'all' }),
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

/** Arme d'une unité ou d'un bâtiment. */
export function weaponOf(kind: UnitKind | BuildingKind): Weapon | null {
  return kind in UNITS ? UNITS[kind as UnitKind].weapon : BUILDINGS[kind as BuildingKind].weapon;
}

/** Unités qu'un bâtiment forme à cet âge. */
export function trainable(kind: BuildingKind, age: AgeId): UnitKind[] {
  return BUILDINGS[kind].trains.filter((k) => UNITS[k].age <= age && (UNITS[k].until ?? 5) >= age);
}

/** Passage à l'âge indiqué, étudié au quartier général. */
export interface AgeUp {
  cost: Cost;
  time: number;
  requires: BuildingKind;
}

export const AGE_UP: Partial<Record<AgeId, AgeUp>> = {
  2: { cost: { steel: 450, oil: 100, men: 0 }, time: sec(45), requires: 'arsenal' },
};

/** Multiplicateur de dégâts selon l'arme et la cible. */
export const DAMAGE_TABLE: Record<DamageType, Record<Armor, number>> = {
  bullet: { infantry: 1, cavalry: 1.15, gun: 0.8, vehicle: 0.07, aircraft: 0.3, building: 0.12 },
  shell: { infantry: 1, cavalry: 1, gun: 1, vehicle: 1.5, aircraft: 0, building: 2 },
  cannon: { infantry: 0.9, cavalry: 0.9, gun: 1.3, vehicle: 1, aircraft: 0, building: 2.2 },
  rocket: { infantry: 0.25, cavalry: 0.35, gun: 0.8, vehicle: 1.6, aircraft: 0, building: 1 },
  bomb: { infantry: 1, cavalry: 1, gun: 1.3, vehicle: 1.5, aircraft: 0, building: 1.1 },
  auto: { infantry: 0.65, cavalry: 0.75, gun: 0.6, vehicle: 0.22, aircraft: 1, building: 0.12 },
};

/** Part des dégâts subis par l'infanterie dans une tranchée. */
export const TRENCH_COVER: Record<DamageType, number> = {
  bullet: 0.33,
  shell: 0.4,
  cannon: 0.55,
  rocket: 0.6,
  bomb: 0.55,
  auto: 0.4,
};

/** Vitesse dans un ouvrage, selon la classe de déplacement. */
export const OVERLAY_SPEED: Record<'trench' | 'wire' | 'mud', Record<MoveClass, number>> = {
  trench: { foot: 0.85, wheel: 0.35, track: 0.8, air: 1 },
  wire: { foot: 0.22, wheel: 0.15, track: 0.9, air: 1 },
  mud: { foot: 0.88, wheel: 0.75, track: 0.9, air: 1 },
};

export const SUPPRESS_TICKS = sec(1.4);
export const SUPPRESS_SPEED = 0.45;

export const STEEL_PER_NODE = 700;
export const CARRY_CAPACITY = 10;
/** Rendement de la récolte : chaque âge améliore l'outillage. */
export const STEEL_YIELD: Record<AgeId, number> = { 1: 1, 2: 1.3, 3: 1.3, 4: 1.3, 5: 1.3 };
export const GATHER_TICKS = 16;
/** Un baril par derrick tous les tant de tics, selon l'âge. */
export const OIL_TICKS: Record<AgeId, number> = { 1: sec(1.3), 2: sec(0.85), 3: sec(0.85), 4: sec(0.85), 5: sec(0.85) };
export const MEN_START = 30;
export const MEN_CAP = 60;
export const MEN_TICKS = sec(5);
export const HOSPITAL_MEN_TICKS = sec(14);
export const HOSPITAL_RADIUS = 8;
export const HOSPITAL_HEAL_TICKS = 8;
export const START_STEEL = 300;
export const START_OIL = 0;
/** Réserves en plus par âge sauté au départ. */
export const LATE_START: Cost = { steel: 200, oil: 60, men: 0 };
/** Les chasseurs au sol réagissent à un avion ennemi dans ce rayon. */
export const SCRAMBLE_RANGE = 22;
/** Ravitaillement du QG : évite de rester bloqué sans acier. */
export const HQ_STEEL_TICKS = sec(1.2);
/** 1 acier rend ce nombre de points de structure. */
export const REPAIR_HP_PER_STEEL = 12;

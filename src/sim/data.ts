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

/** Âges jouables, dans l'ordre. */
export const AGE_PATH: AgeId[] = [1, 2, 3, 4, 5];
export const MAX_AGE: AgeId = AGE_PATH[AGE_PATH.length - 1];

/** Âge jouable suivant, ou null au dernier. */
export function nextAge(age: AgeId): AgeId | null {
  return AGE_PATH[AGE_PATH.indexOf(age) + 1] ?? null;
}

export interface Cost {
  steel: number;
  oil: number;
  men: number;
}

/** Classe de déplacement : détermine le coût des obstacles franchissables. */
export type MoveClass = 'foot' | 'wheel' | 'track' | 'air';
/** Classe de blindage : détermine les dégâts reçus. */
export type Armor = 'infantry' | 'cavalry' | 'gun' | 'vehicle' | 'light' | 'aircraft' | 'drone' | 'building';
/**
 * auto : canon automatique de petit calibre ; rocket : charge creuse antichar ;
 * salvo : roquettes explosives, peu précises, tirées en rafale ;
 * missile : engin guidé ; drone : charge portée par un drone, qui frappe par le dessus.
 */
export type DamageType = 'bullet' | 'shell' | 'cannon' | 'rocket' | 'salvo' | 'bomb' | 'auto' | 'missile' | 'drone';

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
  /** Suit sa cible jusqu'à l'impact. */
  guided?: boolean;
  /** Lance un drone au lieu de tirer. */
  launch?: UnitKind;
  /** Surveille le ciel : change aussitôt de cible quand un drone approche. */
  alert?: boolean;
  /** Tire par salves : nombre de coups, puis tics de rechargement. */
  burst?: { n: number; pause: number };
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
  /** Pétrole pour un plein complet, 0 pour un appareil à batterie. */
  tank: number;
  /** Drone kamikaze ou missile : explose sur sa cible et ne revient pas. */
  oneWay?: boolean;
  /** Hélicoptère : s'arrête en l'air pour tirer. */
  hover?: boolean;
}

/** Pouvoir d'un bâtiment, déclenché sur un point de la carte. */
export interface Power {
  /** scan : un satellite balaie une bande ; strike : un missile de croisière part ; cyber : le courant ennemi est coupé dans la zone ; icbm : un missile intercontinental part. */
  kind: 'scan' | 'strike' | 'cyber' | 'icbm';
  cooldown: number;
  cost: Cost;
  /** Demi-largeur de la bande photographiée, ou rayon de la cyberattaque ou de l'explosion. */
  radius: number;
}

/** Satellite qu'une station met en orbite : observation, navigation ou communications. */
export type SatKind = 'watch' | 'nav' | 'comms';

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
  | 'bomber'
  | 'assault'
  | 'gpmg'
  | 'rpg'
  | 'manpads'
  | 'apc'
  | 'halftrack'
  | 'lifter'
  | 'tank60'
  | 'rockets'
  | 'heli'
  | 'mig'
  | 'striker'
  | 'ranger'
  | 'sniper'
  | 'tank90'
  | 'gunship'
  | 'stealth'
  | 'cruise'
  | 'trooper'
  | 'support'
  | 'atgm'
  | 'operator'
  | 'robot'
  | 'ifv'
  | 'mbt'
  | 'spg'
  | 'aav'
  | 'jammer'
  | 'jet'
  | 'male'
  | 'recon'
  | 'kamikaze'
  | 'fpv'
  | 'truck'
  | 'spares'
  | 'spy'
  | 'dummy'
  | 'trader';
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
  | 'flaktower'
  | 'heliport'
  | 'mines'
  | 'satellite'
  | 'datacenter'
  | 'silo'
  | 'dronepad'
  | 'jamtower'
  | 'sam'
  | 'refinery'
  | 'powerplant'
  | 'fob'
  | 'dummysam'
  | 'market'
  | 'icbm'
  | 'abm';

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
  /** Piloté par radio : un brouilleur ennemi coupe la liaison. */
  radio?: boolean;
  /** Guidé par satellite : un brouilleur ennemi le fait dévier. */
  gps?: boolean;
  /** Rayon de brouillage. */
  jam?: number;
  /** Protection active : tics entre deux interceptions de roquette ou de missile. */
  aps?: number;
  /** Reste derrière les combattants pendant une marche d'attaque. */
  escort?: boolean;
  /** Lancé par une autre unité, ne reçoit pas d'ordres. */
  auto?: boolean;
  /** Furtif : ne se repère que de près, ou de plus loin par un radar. */
  stealth?: boolean;
  /** Véhicule à moteur : cases parcourues avec un plein, et pétrole pour le refaire. */
  engine?: { range: number; oil: number };
  /** Camion-citerne : pétrole transporté pour les véhicules. */
  tanker?: number;
  /** Camion de pièces : pièces transportées de l'arsenal aux bases avancées. */
  spares?: number;
  /** Fantassins transportés au plus. */
  seats?: number;
  /** Agent infiltré : ne se repère que de près, entre dans les bâtiments adverses. */
  spy?: boolean;
  /** Leurre : l'ennemi le prend pour un char de son âge. */
  mask?: boolean;
  /** Camion marchand : va et vient entre son marché et une destination. */
  trader?: boolean;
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
  /** Rayon de brouillage. */
  jam?: number;
  /** Invisible pour l'ennemi, sauf si un de ses sapeurs s'approche. */
  hidden?: boolean;
  power?: Power;
  /** Courant fourni. */
  supply?: number;
  /** Courant nécessaire pour fonctionner. */
  draw?: number;
  /** Fonctionne sans courant, mais fabrique plus vite quand il en a. */
  boost?: number;
  /** Véhicules et camions-citernes y font le plein. */
  station?: boolean;
  /** Réservoir à lui : ce bâtiment ne se sert pas sur la réserve du camp, il faut l'approvisionner. */
  tank?: number;
  /** Pièces de rechange qu'il peut garder : il répare les véhicules voisins. */
  parts?: number;
  /** Leurre : l'ennemi le prend pour ce bâtiment. */
  mask?: BuildingKind;
  /** N'existe que dans les parties avec missiles intercontinentaux. */
  doom?: boolean;
  /** Arrête les missiles intercontinentaux qui visent un point à cette distance. */
  shield?: number;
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
    until: 2,
    upgrade: 'assault',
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
    until: 2,
    upgrade: 'gpmg',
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
    until: 2,
    upgrade: 'rpg',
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
    engine: { range: 150, oil: 6 },
    name: 'Automitrailleuse',
    plural: 'Automitrailleuses',
    desc: "Très rapide, voit loin. Harcèle les sapeurs et l'artillerie, évite les chars.",
    age: 2,
    until: 2,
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
    engine: { range: 95, oil: 12 },
    name: 'Char moyen',
    plural: 'Chars moyens',
    desc: 'Rapide et bien armé, fait pour percer puis exploiter. Consomme beaucoup de pétrole.',
    age: 2,
    until: 2,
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
    engine: { range: 65, oil: 20 },
    name: 'Char lourd',
    plural: 'Chars lourds',
    desc: 'Lent, cher, presque imprenable de face. Craint les roquettes et les bombes.',
    age: 2,
    until: 2,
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
    until: 2,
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
    until: 2,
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
    until: 2,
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
    flight: { turn: 0.085, ammo: 40, fuel: sec(70), rearm: sec(12), tank: 8 },
  },
  bomber: {
    kind: 'bomber',
    name: 'Bombardier en piqué',
    plural: 'Bombardiers en piqué',
    desc: 'Deux bombes contre un char, un canon ou un bâtiment, puis retour à la base. Sans défense face aux chasseurs.',
    age: 2,
    until: 2,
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
    flight: { turn: 0.06, ammo: 2, fuel: sec(80), rearm: sec(18), tank: 10 },
  },

  // ---------------------------------------------------------------- 1947-1989
  assault: {
    kind: 'assault',
    name: "Fantassin d'assaut",
    plural: "Fantassins d'assaut",
    desc: "Fusil d'assaut à tir rapide. Le gros des troupes de la Guerre froide.",
    age: 3,
    until: 3,
    upgrade: 'ranger',
    hp: 75,
    speed: perSec(1.85),
    radius: 0.3,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 54, oil: 0, men: 1 },
    buildTime: sec(9),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 9, reload: sec(0.85), range: 5.8 }),
  },
  gpmg: {
    kind: 'gpmg',
    name: 'Mitrailleuse polyvalente',
    plural: 'Mitrailleuses polyvalentes',
    desc: "Cloue l'infanterie au sol et gêne les hélicoptères qui passent trop près.",
    age: 3,
    until: 4,
    upgrade: 'support',
    hp: 92,
    speed: perSec(1.6),
    radius: 0.38,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 102, oil: 0, men: 2 },
    buildTime: sec(15),
    pop: 2,
    weapon: weapon({ type: 'bullet', damage: 5, reload: sec(0.2), range: 7.2, setup: sec(0.65), suppress: true, hits: 'all' }),
  },
  rpg: {
    kind: 'rpg',
    name: 'Tireur antichar',
    plural: 'Tireurs antichars',
    desc: 'Roquette bon marché qui perce les chars de près. À poster dans une tranchée ou une ruine.',
    age: 3,
    until: 3,
    upgrade: 'atgm',
    hp: 70,
    speed: perSec(1.7),
    radius: 0.3,
    sight: 8,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 90, oil: 5, men: 1 },
    buildTime: sec(13),
    pop: 1,
    weapon: weapon({ type: 'rocket', damage: 74, reload: sec(3.8), range: 6, splash: 0.5, projectileSpeed: 0.7 }),
  },
  manpads: {
    kind: 'manpads',
    name: 'Tireur sol-air',
    plural: 'Tireurs sol-air',
    desc: "Missile à l'épaule contre les hélicoptères et les avions. Sans défense contre les troupes au sol.",
    age: 3,
    hp: 70,
    speed: perSec(1.75),
    radius: 0.3,
    sight: 11,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 95, oil: 5, men: 1 },
    buildTime: sec(13),
    pop: 1,
    weapon: weapon({ type: 'missile', damage: 80, reload: sec(5), range: 9.5, projectileSpeed: 1, splash: 0.4, setup: sec(0.5), hits: 'air', guided: true }),
    escort: true,
  },
  halftrack: {
    kind: 'halftrack',
    engine: { range: 140, oil: 7 },
    name: 'Semi-chenillé',
    plural: 'Semi-chenillés',
    desc: "Emmène six fantassins à l'abri des balles. Ils descendent seuls au contact pendant une marche d'attaque.",
    age: 2,
    until: 2,
    hp: 220,
    speed: perSec(3),
    radius: 0.58,
    sight: 9,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 95, oil: 20, men: 1 },
    buildTime: sec(16),
    pop: 2,
    weapon: weapon({ type: 'auto', damage: 7, reload: sec(0.5), range: 5.5 }),
    turret: true,
    seats: 6,
  },
  apc: {
    kind: 'apc',
    seats: 6,
    engine: { range: 135, oil: 8 },
    name: 'Blindé léger',
    plural: 'Blindés légers',
    desc: "Rapide, armé d'un canon automatique. Emmène six fantassins, qui descendent seuls au contact. Craint les roquettes.",
    age: 3,
    until: 3,
    hp: 320,
    speed: perSec(2.8),
    radius: 0.58,
    sight: 10,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 145, oil: 40, men: 2 },
    buildTime: sec(21),
    pop: 3,
    weapon: weapon({ type: 'auto', damage: 13, reload: sec(0.45), range: 6 }),
    turret: true,
  },
  tank60: {
    kind: 'tank60',
    engine: { range: 105, oil: 13 },
    name: 'Char principal',
    plural: 'Chars principaux',
    desc: 'Un seul modèle remplace les chars moyens et lourds : mobile, bien armé, fabriqué en série.',
    age: 3,
    until: 3,
    hp: 820,
    speed: perSec(2.05),
    radius: 0.68,
    sight: 8,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 235, oil: 105, men: 2 },
    buildTime: sec(34),
    pop: 4,
    weapon: weapon({ type: 'cannon', damage: 58, reload: sec(2.3), range: 7, splash: 0.8, projectileSpeed: 1.4 }),
    turret: true,
  },
  rockets: {
    kind: 'rockets',
    engine: { range: 140, oil: 9 },
    name: 'Lance-roquettes multiple',
    plural: 'Lance-roquettes multiples',
    desc: "Douze roquettes d'un coup sur une zone, puis un long rechargement. Dévastateur contre un groupe, imprécis contre une cible seule.",
    age: 3,
    until: 4,
    hp: 190,
    speed: perSec(2.2),
    radius: 0.62,
    sight: 7,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 215, oil: 60, men: 2 },
    buildTime: sec(30),
    pop: 4,
    weapon: weapon({
      type: 'salvo',
      damage: 36,
      reload: 4,
      range: 17,
      minRange: 5,
      splash: 1.5,
      projectileSpeed: 0.62,
      spread: 0.1,
      setup: sec(1.6),
      burst: { n: 12, pause: sec(13) },
    }),
  },
  heli: {
    kind: 'heli',
    name: 'Hélicoptère armé',
    plural: 'Hélicoptères armés',
    desc: "Survole les obstacles et s'arrête en l'air pour tirer ses roquettes. Craint les canons antiaériens et les missiles sol-air.",
    age: 3,
    until: 3,
    upgrade: 'gunship',
    hp: 230,
    speed: perSec(4.2),
    radius: 0.7,
    sight: 11,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 195, oil: 80, men: 2 },
    buildTime: sec(28),
    pop: 3,
    weapon: weapon({ type: 'salvo', damage: 27, reload: sec(0.5), range: 6.2, splash: 1, projectileSpeed: 0.8, spread: 0.05 }),
    flight: { turn: 0.09, ammo: 16, fuel: sec(90), rearm: sec(14), tank: 12, hover: true },
  },
  mig: {
    kind: 'mig',
    name: 'Chasseur à réaction',
    plural: 'Chasseurs à réaction',
    desc: "Quatre missiles contre tout ce qui vole, hélicoptères compris. Décolle seul si un appareil ennemi approche.",
    age: 3,
    until: 3,
    hp: 160,
    speed: perSec(7.6),
    radius: 0.65,
    sight: 11,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 185, oil: 95, men: 1 },
    buildTime: sec(28),
    pop: 2,
    weapon: weapon({ type: 'missile', damage: 80, reload: sec(1.2), range: 7, splash: 0.4, projectileSpeed: 0.95, hits: 'air', guided: true }),
    flight: { turn: 0.082, ammo: 4, fuel: sec(60), rearm: sec(14), tank: 14 },
  },
  striker: {
    kind: 'striker',
    name: "Avion d'attaque",
    plural: "Avions d'attaque",
    desc: "Trois bombes incendiaires en un seul passage, contre un groupe, un canon ou un bâtiment, puis retour à la base.",
    age: 3,
    until: 3,
    hp: 200,
    speed: perSec(6),
    radius: 0.7,
    sight: 10,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 215, oil: 115, men: 1 },
    buildTime: sec(32),
    pop: 3,
    weapon: weapon({ type: 'bomb', damage: 125, reload: 5, range: 1.5, splash: 2.4 }),
    flight: { turn: 0.065, ammo: 3, fuel: sec(75), rearm: sec(18), tank: 15 },
  },

  // ---------------------------------------------------------------- 1990-2010
  ranger: {
    kind: 'ranger',
    name: 'Fantassin équipé',
    plural: 'Fantassins équipés',
    desc: 'Gilet pare-balles et lunette de tir. Voit et tire plus loin que ses aînés.',
    age: 4,
    until: 4,
    upgrade: 'trooper',
    hp: 80,
    speed: perSec(1.85),
    radius: 0.3,
    sight: 10,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 57, oil: 0, men: 1 },
    buildTime: sec(9),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 9, reload: sec(0.8), range: 6 }),
  },
  sniper: {
    kind: 'sniper',
    name: "Tireur d'élite",
    plural: "Tireurs d'élite",
    desc: "Abat un fantassin d'une balle, de très loin. Lent à recharger, inutile contre un blindage.",
    age: 4,
    hp: 60,
    speed: perSec(1.65),
    radius: 0.3,
    sight: 12,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 135, oil: 0, men: 1 },
    buildTime: sec(18),
    pop: 2,
    weapon: weapon({ type: 'bullet', damage: 88, reload: sec(4.2), range: 11, setup: sec(1) }),
  },
  tank90: {
    kind: 'tank90',
    engine: { range: 85, oil: 16 },
    name: 'Char composite',
    plural: 'Chars composites',
    desc: "Blindage composite et vision thermique : il repère et touche l'ennemi avant d'être vu.",
    age: 4,
    until: 4,
    hp: 1080,
    speed: perSec(2.15),
    radius: 0.72,
    sight: 10,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 265, oil: 115, men: 2 },
    buildTime: sec(36),
    pop: 5,
    weapon: weapon({ type: 'cannon', damage: 78, reload: sec(2.5), range: 8, splash: 0.8, projectileSpeed: 1.7 }),
    turret: true,
  },
  lifter: {
    kind: 'lifter',
    name: 'Hélicoptère de transport',
    plural: 'Hélicoptères de transport',
    desc: "Dépose huit fantassins n'importe où, derrière les lignes ou par-dessus une forêt. Sans arme : s'il est abattu, tout le monde est perdu.",
    age: 3,
    hp: 280,
    speed: perSec(4.4),
    radius: 0.8,
    sight: 9,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 140, oil: 55, men: 2 },
    buildTime: sec(22),
    pop: 2,
    weapon: null,
    flight: { turn: 0.09, ammo: 1, fuel: sec(110), rearm: sec(8), tank: 11, hover: true },
    seats: 8,
  },
  gunship: {
    kind: 'gunship',
    name: "Hélicoptère d'attaque",
    plural: "Hélicoptères d'attaque",
    desc: 'Huit missiles antichars tirés de loin, en vol stationnaire. La terreur des colonnes blindées sans défense aérienne.',
    age: 4,
    hp: 310,
    speed: perSec(4.6),
    radius: 0.7,
    sight: 12,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 270, oil: 120, men: 2 },
    buildTime: sec(34),
    pop: 3,
    weapon: weapon({ type: 'missile', damage: 95, reload: sec(2.3), range: 8, splash: 0.8, projectileSpeed: 0.6, guided: true }),
    flight: { turn: 0.095, ammo: 8, fuel: sec(100), rearm: sec(16), tank: 14, hover: true },
  },
  stealth: {
    kind: 'stealth',
    name: 'Avion furtif',
    plural: 'Avions furtifs',
    desc: "Deux bombes guidées de forte puissance. La défense ne le voit que de très près, sauf si un radar couvre la zone.",
    age: 4,
    hp: 170,
    speed: perSec(6.4),
    radius: 0.75,
    sight: 10,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 340, oil: 170, men: 1 },
    buildTime: sec(42),
    pop: 4,
    weapon: weapon({ type: 'missile', damage: 260, reload: sec(1), range: 5, splash: 1.8, projectileSpeed: 0.5, guided: true }),
    flight: { turn: 0.065, ammo: 2, fuel: sec(80), rearm: sec(22), tank: 20 },
    stealth: true,
  },
  cruise: {
    kind: 'cruise',
    name: 'Missile de croisière',
    plural: 'Missiles de croisière',
    desc: "Vole bas jusqu'au point désigné. Peut être abattu, et un brouilleur le fait dévier.",
    age: 4,
    hp: 60,
    speed: perSec(8),
    radius: 0.4,
    sight: 4,
    armor: 'drone',
    move: 'air',
    cost: { steel: 0, oil: 0, men: 0 },
    buildTime: sec(1),
    pop: 0,
    weapon: weapon({ type: 'bomb', damage: 400, reload: 1, range: 0.5, splash: 2.6 }),
    flight: { turn: 0.1, ammo: 1, fuel: sec(60), rearm: sec(1), tank: 0, oneWay: true },
    gps: true,
    auto: true,
  },

  // ---------------------------------------------------------------- aujourd'hui
  trooper: {
    kind: 'trooper',
    name: 'Fusilier moderne',
    plural: 'Fusiliers modernes',
    desc: "Fusil d'assaut et optique de nuit. Tient le terrain, mais ne peut rien contre les drones.",
    age: 5,
    hp: 85,
    speed: perSec(1.9),
    radius: 0.3,
    sight: 10,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 60, oil: 0, men: 1 },
    buildTime: sec(9),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 9, reload: sec(0.75), range: 6 }),
  },
  support: {
    kind: 'support',
    name: 'Équipe antidrone',
    plural: 'Équipes antidrones',
    desc: "Mitrailleuse et fusil antidrone. Cloue l'infanterie au sol et abat les petits drones tout proches.",
    age: 5,
    hp: 100,
    speed: perSec(1.65),
    radius: 0.38,
    sight: 10,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 110, oil: 0, men: 2 },
    buildTime: sec(15),
    pop: 2,
    weapon: weapon({
      type: 'bullet',
      damage: 5,
      reload: sec(0.2),
      range: 7.5,
      setup: sec(0.5),
      suppress: true,
      hits: 'all',
      alert: true,
    }),
  },
  atgm: {
    kind: 'atgm',
    name: 'Équipe antichar',
    plural: 'Équipes antichars',
    desc: 'Missile guidé de longue portée. Les chars modernes en interceptent un de temps en temps : tirer à plusieurs.',
    age: 4,
    hp: 75,
    speed: perSec(1.65),
    radius: 0.32,
    sight: 9,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 115, oil: 10, men: 1 },
    buildTime: sec(15),
    pop: 1,
    weapon: weapon({
      type: 'missile',
      damage: 120,
      reload: sec(6),
      range: 9,
      minRange: 1.5,
      splash: 0.6,
      projectileSpeed: 0.55,
      setup: sec(0.8),
      guided: true,
    }),
  },
  operator: {
    kind: 'operator',
    name: 'Pilote de drones',
    plural: 'Pilotes de drones',
    desc: "Lance des drones FPV kamikazes très loin, si quelqu'un voit la cible. Le brouillage les fait tomber, sauf en fibre optique.",
    age: 5,
    hp: 65,
    speed: perSec(1.75),
    radius: 0.32,
    sight: 8,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 130, oil: 5, men: 1 },
    buildTime: sec(17),
    pop: 2,
    weapon: weapon({ type: 'drone', damage: 75, reload: sec(8), range: 15, minRange: 2, splash: 0.9, setup: sec(1.2), launch: 'fpv' }),
  },
  robot: {
    kind: 'robot',
    name: 'Robot de combat',
    plural: 'Robots de combat',
    desc: "Chenillé, armé d'une mitrailleuse, sans aucun homme à bord. Piloté par radio : le brouillage le ralentit et le gêne.",
    age: 5,
    hp: 165,
    speed: perSec(1.7),
    radius: 0.42,
    sight: 8,
    armor: 'light',
    move: 'track',
    cost: { steel: 105, oil: 15, men: 0 },
    buildTime: sec(16),
    pop: 1,
    weapon: weapon({ type: 'bullet', damage: 5, reload: sec(0.35), range: 6 }),
    turret: true,
    radio: true,
  },
  ifv: {
    kind: 'ifv',
    seats: 4,
    engine: { range: 135, oil: 9 },
    name: 'Véhicule de combat',
    plural: 'Véhicules de combat',
    desc: "Canon automatique rapide contre l'infanterie, les robots et les drones. Accompagne les chars avec quatre fantassins à bord.",
    age: 4,
    hp: 430,
    speed: perSec(2.9),
    radius: 0.6,
    sight: 10,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 180, oil: 60, men: 2 },
    buildTime: sec(24),
    pop: 3,
    weapon: weapon({ type: 'auto', damage: 15, reload: sec(0.4), range: 6.5, hits: 'all' }),
    turret: true,
  },
  mbt: {
    kind: 'mbt',
    engine: { range: 95, oil: 15 },
    name: 'Char de combat',
    plural: 'Chars de combat',
    desc: "Rapide, puissant, et sa protection active détruit une roquette ou un missile toutes les 10 secondes. Les drones, eux, passent par-dessus.",
    age: 5,
    hp: 1250,
    speed: perSec(2.2),
    radius: 0.74,
    sight: 9,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 290, oil: 120, men: 2 },
    buildTime: sec(38),
    pop: 5,
    weapon: weapon({ type: 'cannon', damage: 90, reload: sec(2.6), range: 8, splash: 0.8, projectileSpeed: 1.8 }),
    turret: true,
    aps: sec(10),
  },
  spg: {
    kind: 'spg',
    engine: { range: 140, oil: 9 },
    name: 'Canon automoteur',
    plural: 'Canons automoteurs',
    desc: "Obus de précision à très longue portée, puis repart aussitôt. Un drone d'observation doit voir l'objectif.",
    age: 4,
    hp: 230,
    speed: perSec(2.2),
    radius: 0.62,
    sight: 7,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 240, oil: 70, men: 2 },
    buildTime: sec(30),
    pop: 4,
    weapon: weapon({
      type: 'shell',
      damage: 88,
      reload: sec(4.6),
      range: 20,
      minRange: 5,
      splash: 1.9,
      projectileSpeed: 0.7,
      spread: 0.03,
      setup: sec(1.6),
    }),
  },
  aav: {
    kind: 'aav',
    engine: { range: 130, oil: 8 },
    name: 'Antiaérien mobile',
    plural: 'Antiaériens mobiles',
    desc: "Radar et canons jumelés sur chenilles. Nettoie le ciel de tout ce qui vole, ne tire pas au sol.",
    age: 3,
    hp: 400,
    speed: perSec(2.3),
    radius: 0.6,
    sight: 12,
    armor: 'vehicle',
    move: 'track',
    cost: { steel: 190, oil: 50, men: 2 },
    buildTime: sec(24),
    pop: 3,
    weapon: weapon({ type: 'auto', damage: 13, reload: sec(0.2), range: 10.5, hits: 'air', alert: true }),
    turret: true,
    escort: true,
  },
  jammer: {
    kind: 'jammer',
    engine: { range: 140, oil: 7 },
    name: 'Brouilleur mobile',
    plural: 'Brouilleurs mobiles',
    desc: "Coupe la radio ennemie autour de lui : les drones FPV et de reconnaissance tombent, les robots se figent presque. Sans arme.",
    age: 5,
    hp: 260,
    speed: perSec(2.3),
    radius: 0.55,
    sight: 8,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 170, oil: 40, men: 1 },
    buildTime: sec(24),
    pop: 2,
    weapon: null,
    jam: 9,
    escort: true,
  },
  jet: {
    kind: 'jet',
    name: 'Avion de combat',
    plural: 'Avions de combat',
    desc: "Quatre missiles guidés, contre les avions comme contre les blindés. Décolle seul si un avion ennemi approche.",
    age: 4,
    hp: 210,
    speed: perSec(8.2),
    radius: 0.7,
    sight: 12,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 260, oil: 140, men: 1 },
    buildTime: sec(34),
    pop: 3,
    weapon: weapon({ type: 'missile', damage: 95, reload: sec(1.1), range: 8, splash: 0.7, projectileSpeed: 0.9, hits: 'all', guided: true }),
    flight: { turn: 0.08, ammo: 4, fuel: sec(60), rearm: sec(16), tank: 18 },
  },
  male: {
    kind: 'male',
    name: 'Drone armé',
    plural: 'Drones armés',
    desc: "Vole longtemps, voit loin et tire quatre missiles, sans pilote à bord. Relié par satellite, il ignore le brouillage. Lent : proie facile en l'air.",
    age: 5,
    hp: 140,
    speed: perSec(3.6),
    radius: 0.7,
    sight: 13,
    armor: 'aircraft',
    move: 'air',
    cost: { steel: 220, oil: 60, men: 0 },
    buildTime: sec(30),
    pop: 3,
    weapon: weapon({ type: 'missile', damage: 115, reload: sec(1.6), range: 7.5, splash: 0.8, projectileSpeed: 0.6, guided: true }),
    flight: { turn: 0.055, ammo: 4, fuel: sec(130), rearm: sec(18), tank: 8 },
  },
  recon: {
    kind: 'recon',
    name: 'Drone de reconnaissance',
    plural: 'Drones de reconnaissance',
    desc: "Les yeux de l'artillerie et des pilotes. Envoie-le tourner au-dessus de l'ennemi : il revient seul changer de batterie.",
    age: 5,
    hp: 34,
    speed: perSec(4.2),
    radius: 0.35,
    sight: 13,
    armor: 'drone',
    move: 'air',
    cost: { steel: 60, oil: 0, men: 0 },
    buildTime: sec(11),
    pop: 1,
    weapon: null,
    flight: { turn: 0.13, ammo: 1, fuel: sec(75), rearm: sec(9), tank: 0 },
    radio: true,
  },
  kamikaze: {
    kind: 'kamikaze',
    name: 'Drone longue portée',
    plural: 'Drones longue portée',
    desc: "Traverse la carte et s'écrase sur un bâtiment repéré. Lent et bruyant : à lancer en essaim. Le brouillage le fait dévier.",
    age: 5,
    hp: 60,
    speed: perSec(3.3),
    radius: 0.45,
    sight: 5,
    armor: 'drone',
    move: 'air',
    cost: { steel: 80, oil: 10, men: 0 },
    buildTime: sec(13),
    pop: 1,
    weapon: weapon({ type: 'drone', damage: 260, reload: 1, range: 0.5, splash: 1.8 }),
    flight: { turn: 0.07, ammo: 1, fuel: sec(100), rearm: sec(1), tank: 0, oneWay: true },
    gps: true,
  },
  fpv: {
    kind: 'fpv',
    name: 'Drone FPV',
    plural: 'Drones FPV',
    desc: 'Drone kamikaze piloté à distance.',
    age: 5,
    hp: 22,
    speed: perSec(5.6),
    radius: 0.25,
    sight: 3,
    armor: 'drone',
    move: 'air',
    cost: { steel: 0, oil: 0, men: 0 },
    buildTime: sec(1),
    pop: 0,
    weapon: weapon({ type: 'drone', damage: 75, reload: 1, range: 0.5, splash: 0.9 }),
    flight: { turn: 0.24, ammo: 1, fuel: sec(8), rearm: sec(1), tank: 0, oneWay: true },
    radio: true,
    auto: true,
  },

  // ---------------------------------------------------------- de 1936 à aujourd'hui
  truck: {
    kind: 'truck',
    name: 'Camion-citerne',
    plural: 'Camions-citernes',
    desc: 'Fait le plein des véhicules proches. Sans ordre, il va seul vers ceux qui en manquent et rentre se remplir. Explose s\'il est détruit.',
    age: 2,
    hp: 120,
    speed: perSec(2.7),
    radius: 0.55,
    sight: 6,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 90, oil: 40, men: 1 },
    buildTime: sec(16),
    pop: 1,
    weapon: null,
    escort: true,
    tanker: 60,
  },
  spares: {
    kind: 'spares',
    name: 'Camion de pièces',
    plural: 'Camions de pièces',
    desc: "Formé à la base avancée. Va seul charger des pièces de rechange à l'arsenal, une pour 1 acier, et en garnit les bases qui en manquent.",
    age: 2,
    hp: 120,
    speed: perSec(2.7),
    radius: 0.55,
    sight: 6,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 80, oil: 20, men: 1 },
    buildTime: sec(14),
    pop: 1,
    weapon: null,
    escort: true,
    spares: 40,
  },
  trader: {
    kind: 'trader',
    name: 'Camion marchand',
    plural: 'Camions marchands',
    desc: "Va chez un partenaire ou au poste frontière, et rapporte de l'acier. Plus c'est loin, plus il gagne. Si l'ennemi le détruit, il empoche une part du chargement.",
    age: 1,
    hp: 120,
    speed: perSec(2.3),
    radius: 0.55,
    sight: 6,
    armor: 'light',
    move: 'wheel',
    cost: { steel: 80, oil: 0, men: 1 },
    buildTime: sec(14),
    pop: 1,
    weapon: null,
    escort: true,
    trader: true,
  },
  spy: {
    kind: 'spy',
    name: 'Espion',
    plural: 'Espions',
    desc: "Invisible tant que personne ne s'approche. Entre dans un bâtiment ennemi, montre ce qui s'y prépare, puis sabote ou vole. Craint les sapeurs, les tireurs d'élite, les autres espions et le quartier général.",
    age: 1,
    hp: 50,
    speed: perSec(2),
    radius: 0.3,
    sight: 8,
    armor: 'infantry',
    move: 'foot',
    cost: { steel: 130, oil: 0, men: 2 },
    buildTime: sec(20),
    pop: 1,
    weapon: null,
    spy: true,
  },
  dummy: {
    kind: 'dummy',
    name: 'Faux char',
    plural: 'Faux chars',
    desc: "Char gonflable. L'ennemi le prend pour un vrai et gâche dessus obus, drones et missiles, jusqu'à ce qu'un de ses soldats s'approche. Ne tire pas, ne prend pas de place dans l'armée.",
    age: 2,
    hp: 110,
    speed: perSec(1.4),
    radius: 0.64,
    sight: 3,
    armor: 'vehicle',
    move: 'foot',
    cost: { steel: 35, oil: 0, men: 0 },
    buildTime: sec(7),
    pop: 0,
    weapon: null,
    mask: true,
  },
};

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hq: {
    kind: 'hq',
    station: true,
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
    station: true,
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
    trains: ['rifle', 'mg', 'cavalry', 'soldier', 'lmg', 'bazooka', 'assault', 'ranger', 'trooper', 'gpmg', 'support', 'rpg', 'atgm', 'operator', 'manpads', 'sniper', 'spy'],
    requires: null,
    weapon: null,
    line: false,
  },
  arsenal: {
    kind: 'arsenal',
    draw: 3,
    boost: 0.25,
    station: true,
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
    trains: ['gun', 'tank', 'car', 'medium', 'heavy', 'howitzer', 'flak', 'halftrack', 'apc', 'ifv', 'tank60', 'tank90', 'mbt', 'robot', 'rockets', 'spg', 'aav', 'jammer', 'truck', 'dummy'],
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
    tank: 80,
    name: 'Aérodrome',
    desc: "Fabrique, ravitaille et répare quatre avions. Son réservoir se remplit seul à moins de 12 cases d'un derrick, sinon par camion-citerne. S'il tombe, les avions au sol sont perdus.",
    age: 2,
    hp: 1100,
    w: 5,
    h: 4,
    sight: 9,
    cost: { steel: 260, oil: 40, men: 0 },
    buildTime: sec(44),
    passable: false,
    trains: ['fighter', 'bomber', 'mig', 'striker', 'jet', 'stealth', 'male'],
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
    draw: 2,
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
  heliport: {
    kind: 'heliport',
    tank: 60,
    name: 'Héliport',
    desc: "Fabrique, ravitaille et répare quatre hélicoptères. Son réservoir se remplit seul à moins de 12 cases d'un derrick, sinon par camion-citerne.",
    age: 3,
    hp: 850,
    w: 4,
    h: 4,
    sight: 9,
    cost: { steel: 210, oil: 40, men: 0 },
    buildTime: sec(34),
    passable: false,
    trains: ['heli', 'gunship', 'lifter'],
    requires: 'arsenal',
    weapon: null,
    line: false,
    stands: [
      [1.05, 1.05],
      [2.95, 1.05],
      [1.05, 2.95],
      [2.95, 2.95],
    ],
  },
  mines: {
    kind: 'mines',
    name: 'Champ de mines',
    desc: "Explose sous le premier ennemi qui passe dessus, blindé ou non. Invisible, sauf pour un sapeur adverse tout proche, qui la désamorce en marchant dessus.",
    age: 3,
    hp: 40,
    w: 1,
    h: 1,
    sight: 0,
    cost: { steel: 12, oil: 0, men: 0 },
    buildTime: sec(2.5),
    passable: true,
    trains: [],
    requires: null,
    weapon: null,
    line: true,
    hidden: true,
  },
  satellite: {
    kind: 'satellite',
    draw: 3,
    name: 'Station satellite',
    desc: "Met un satellite en orbite, au choix : observation, navigation ou communications. Celui d'observation photographie une bande de terrain d'un bord à l'autre de la carte, avions furtifs et mines compris.",
    age: 4,
    hp: 550,
    w: 3,
    h: 3,
    sight: 9,
    cost: { steel: 250, oil: 70, men: 0 },
    buildTime: sec(34),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
    power: { kind: 'scan', cooldown: sec(70), cost: { steel: 0, oil: 15, men: 0 }, radius: 8 },
  },
  datacenter: {
    kind: 'datacenter',
    draw: 6,
    name: 'Datacenter',
    desc: "Études et drones avancent moitié plus vite, l'acier et le pétrole rentrent 12 % mieux, les FPV brouillés finissent leur course. Lance des cyberattaques. Très gourmand en courant : sans lui, tout s'arrête.",
    age: 5,
    hp: 750,
    w: 4,
    h: 3,
    sight: 7,
    cost: { steel: 360, oil: 110, men: 0 },
    buildTime: sec(42),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
    power: { kind: 'cyber', cooldown: sec(80), cost: { steel: 60, oil: 30, men: 0 }, radius: 7 },
  },
  silo: {
    kind: 'silo',
    draw: 3,
    name: 'Rampe de missiles',
    desc: 'Lance un missile de croisière sur un point déjà exploré de la carte, aussi loin soit-il, ou abat un satellite ennemi.',
    age: 4,
    hp: 700,
    w: 3,
    h: 2,
    sight: 8,
    cost: { steel: 330, oil: 120, men: 0 },
    buildTime: sec(42),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
    power: { kind: 'strike', cooldown: sec(50), cost: { steel: 130, oil: 40, men: 0 }, radius: 0 },
  },
  dronepad: {
    kind: 'dronepad',
    draw: 3,
    name: 'Base de drones',
    desc: "Fabrique et recharge six drones : reconnaissance et longue portée. Les pilotes de FPV, eux, sortent de la caserne.",
    age: 5,
    hp: 700,
    w: 4,
    h: 3,
    sight: 9,
    cost: { steel: 200, oil: 20, men: 0 },
    buildTime: sec(30),
    passable: false,
    trains: ['recon', 'kamikaze'],
    requires: 'barracks',
    weapon: null,
    line: false,
    stands: [
      [0.75, 1.55],
      [1.9, 1.55],
      [3.05, 1.55],
      [0.75, 2.5],
      [1.9, 2.5],
      [3.05, 2.5],
    ],
  },
  jamtower: {
    kind: 'jamtower',
    draw: 3,
    name: 'Station de brouillage',
    desc: 'Coupe la radio des drones et des robots ennemis à 12 cases à la ronde, et dévie les drones longue portée.',
    age: 5,
    hp: 500,
    w: 2,
    h: 2,
    sight: 8,
    cost: { steel: 190, oil: 40, men: 0 },
    buildTime: sec(28),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
    jam: 12,
  },
  sam: {
    kind: 'sam',
    draw: 2,
    name: 'Batterie de missiles',
    desc: "Missiles sol-air de très longue portée. Redoutable contre les avions, gaspillée sur les petits drones.",
    age: 3,
    hp: 650,
    w: 2,
    h: 2,
    sight: 14,
    cost: { steel: 230, oil: 40, men: 1 },
    buildTime: sec(30),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: weapon({ type: 'missile', damage: 110, reload: sec(3.4), range: 17, projectileSpeed: 1.1, splash: 0.5, hits: 'air', guided: true }),
    line: false,
  },
  refinery: {
    kind: 'refinery',
    draw: 2,
    station: true,
    name: 'Raffinerie',
    desc: 'Trois derricks donnent moitié plus de pétrole. Les véhicules y font le plein, les camions-citernes deux fois plus vite. Explose si elle est détruite.',
    age: 2,
    hp: 750,
    w: 4,
    h: 3,
    sight: 7,
    cost: { steel: 210, oil: 0, men: 0 },
    buildTime: sec(30),
    passable: false,
    trains: [],
    requires: 'derrick',
    weapon: null,
    line: false,
  },
  market: {
    kind: 'market',
    name: 'Marché',
    desc: "Échange acier et pétrole, engage des volontaires, à des prix qui montent quand on en abuse. Forme des camions marchands, qui rapportent de l'acier.",
    age: 1,
    hp: 700,
    w: 3,
    h: 3,
    sight: 7,
    cost: { steel: 140, oil: 0, men: 0 },
    buildTime: sec(24),
    passable: false,
    trains: ['trader'],
    requires: 'barracks',
    weapon: null,
    line: false,
  },
  powerplant: {
    kind: 'powerplant',
    supply: 10,
    name: 'Centrale électrique',
    desc: 'Alimente radars, missiles, satellite, drones, brouillage, datacenter et raffinerie. Le courant en trop accélère les arsenaux.',
    age: 2,
    hp: 800,
    w: 3,
    h: 3,
    sight: 7,
    cost: { steel: 180, oil: 0, men: 0 },
    buildTime: sec(28),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
  },
  icbm: {
    kind: 'icbm',
    draw: 4,
    doom: true,
    name: 'Silo intercontinental',
    desc: "Un seul par camp, et tout le monde sait où il est. Son missile rase une zone entière après 40 secondes d'alerte générale. Tirer sans avoir été visé rompt tous tes accords.",
    age: 3,
    hp: 1500,
    w: 3,
    h: 3,
    sight: 6,
    cost: { steel: 700, oil: 300, men: 0 },
    buildTime: sec(80),
    passable: false,
    trains: [],
    requires: 'powerplant',
    weapon: null,
    line: false,
    // Le missile est compris dans le silo : quand il est armé, il peut partir.
    power: { kind: 'icbm', cooldown: sec(180), cost: { steel: 0, oil: 0, men: 0 }, radius: 9 },
  },
  abm: {
    kind: 'abm',
    draw: 3,
    doom: true,
    name: 'Batterie antimissile',
    desc: "Arrête un missile intercontinental qui vise un point à moins de 13 cases, puis recharge pendant deux minutes et demie. Deux par camp. Sans courant ou sabotée, elle laisse tout passer.",
    age: 3,
    hp: 700,
    w: 2,
    h: 2,
    sight: 8,
    cost: { steel: 260, oil: 90, men: 0 },
    buildTime: sec(40),
    passable: false,
    trains: [],
    requires: 'arsenal',
    weapon: null,
    line: false,
    shield: 13,
  },
  fob: {
    kind: 'fob',
    station: true,
    tank: 100,
    parts: 80,
    name: 'Base avancée',
    desc: "Près du front, fait le plein des véhicules et répare ceux qui sont à l'arrêt. Vit sur ses stocks : carburant des camions-citernes ou d'un derrick proche, pièces apportées de l'arsenal par les camions qu'elle forme.",
    age: 2,
    hp: 800,
    w: 3,
    h: 3,
    sight: 9,
    cost: { steel: 170, oil: 40, men: 0 },
    buildTime: sec(24),
    passable: false,
    trains: ['spares'],
    requires: 'arsenal',
    weapon: null,
    line: false,
  },
  dummysam: {
    kind: 'dummysam',
    name: 'Fausse batterie',
    desc: "Maquette de batterie de missiles, en bois et en toile. L'ennemi la prend pour une vraie : ses avions l'évitent, ses missiles la visent, ses troupes viennent la détruire. Se trahit dès qu'un soldat s'approche.",
    age: 3,
    hp: 160,
    w: 2,
    h: 2,
    sight: 3,
    cost: { steel: 45, oil: 0, men: 0 },
    buildTime: sec(9),
    passable: false,
    trains: [],
    requires: null,
    weapon: null,
    line: false,
    mask: 'sam',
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

// ------------------------------------------------------------------ améliorations

export type TechId = 'mining' | 'optics' | 'concrete' | 'arms' | 'vest' | 'armor' | 'shells' | 'engines';

export interface TechDef {
  id: TechId;
  name: string;
  /** Bâtiment où elle s'étudie. */
  at: BuildingKind;
  /** Effet d'un niveau. Les niveaux s'ajoutent. */
  desc: string;
  levels: { name: string; age: AgeId; cost: Cost; time: number }[];
}

/** Chaque niveau s'ouvre avec un âge. */
const levels = (...names: [string, string, string]): TechDef['levels'] => [
  { name: names[0], age: 1, cost: { steel: 150, oil: 0, men: 0 }, time: sec(35) },
  { name: names[1], age: 2, cost: { steel: 290, oil: 50, men: 0 }, time: sec(50) },
  { name: names[2], age: 4, cost: { steel: 460, oil: 110, men: 0 }, time: sec(65) },
];

/** Gain de chaque niveau. */
export const TECH_GAIN: Record<TechId, number> = {
  mining: 0.08,
  optics: 1,
  concrete: 0.1,
  arms: 0.1,
  vest: 0.08,
  armor: 0.08,
  shells: 0.08,
  engines: 0.07,
};
/** Dispersion des obus et consommation des moteurs en moins, par niveau. */
export const OPTICS_SPREAD = 0.15;
export const ENGINE_SAVING = 0.1;

export const TECHS: Record<TechId, TechDef> = {
  mining: {
    id: 'mining',
    name: 'Extraction',
    at: 'hq',
    desc: "8 % d'acier et de pétrole en plus.",
    levels: levels('Marteaux-piqueurs', 'Engins de chantier', 'Extraction automatisée'),
  },
  optics: {
    id: 'optics',
    name: 'Optiques',
    at: 'hq',
    desc: 'Unités et bâtiments voient une case plus loin, les obus tombent plus groupés, les espions ennemis sont démasqués de plus loin.',
    levels: levels('Périscopes de tranchée', 'Télémètres', 'Vision thermique'),
  },
  concrete: {
    id: 'concrete',
    name: 'Fortification',
    at: 'hq',
    desc: 'Les bâtiments subissent 10 % de dégâts en moins.',
    levels: levels('Béton armé', 'Abris enterrés', 'Béton à haute résistance'),
  },
  arms: {
    id: 'arms',
    name: 'Armes légères',
    at: 'barracks',
    desc: 'Fusils, mitrailleuses et canons automatiques infligent 10 % de dégâts en plus.',
    levels: levels('Balles perforantes', 'Tir automatique', 'Viseurs point rouge'),
  },
  vest: {
    id: 'vest',
    name: "Protection de l'infanterie",
    at: 'barracks',
    desc: 'Les soldats à pied et les cavaliers subissent 8 % de dégâts en moins.',
    levels: levels("Casque d'acier", 'Gilet pare-éclats', 'Plaques céramiques'),
  },
  armor: {
    id: 'armor',
    name: 'Blindage',
    at: 'arsenal',
    desc: 'Les véhicules et les canons subissent 8 % de dégâts en moins.',
    levels: levels('Acier cémenté', 'Blindage incliné', 'Blindage composite'),
  },
  shells: {
    id: 'shells',
    name: 'Munitions lourdes',
    at: 'arsenal',
    desc: 'Obus, roquettes, bombes et missiles infligent 8 % de dégâts en plus.',
    levels: levels('Obus brisants', 'Charge creuse', 'Obus flèche'),
  },
  engines: {
    id: 'engines',
    name: 'Moteurs',
    at: 'arsenal',
    desc: 'Les véhicules roulent 7 % plus vite et consomment 10 % de carburant en moins.',
    levels: levels('Suspension à ressorts', 'Moteur diesel', 'Turbine'),
  },
};
export const TECH_IDS = Object.keys(TECHS) as TechId[];

/** Améliorations qu'étudie ce bâtiment. */
export const techsAt = (kind: BuildingKind): TechId[] => TECH_IDS.filter((t) => TECHS[t].at === kind);

// ------------------------------------------------------------------ espionnage

/** Espions au plus par camp, en jeu ou en formation. */
export const SPY_MAX = 2;
/** Distance à laquelle un espion est démasqué : par n'importe qui, puis par ceux qui savent chercher. */
export const SPY_SPOT = 1.4;
export const SPY_HUNTERS: Partial<Record<UnitKind | BuildingKind, number>> = { worker: 3, sniper: 6, spy: 5, hq: 4.5 };
/** Portée gagnée par niveau d'optiques. */
export const SPY_SPOT_GAIN = 0.5;
/** Tics à l'intérieur avant de pouvoir agir, puis à découvert après l'action. */
export const SPY_PREP = sec(6);
export const SPY_COVER = sec(10);
/** Un bâtiment saboté s'arrête pendant ce temps. Un sapeur au travail le raccourcit d'autant de tics par tic. */
export const SABOTAGE_TICKS = sec(40);
export const SABOTAGE_REPAIR = 2;
/** Part de la structure perdue dans l'explosion. */
export const SABOTAGE_HURT = 0.12;
/** Part des réserves volée, et maximum. */
export const THEFT_SHARE = 0.15;
export const THEFT_MAX = { steel: 200, oil: 80 };
/** Ce que l'espion voit autour du bâtiment où il se cache. */
export const SPY_EYES = 6;

// ------------------------------------------------------------------ leurres

/** Char que l'ennemi croit voir, selon l'âge du propriétaire. */
export const MASKS: Record<AgeId, UnitKind> = { 1: 'tank', 2: 'medium', 3: 'tank60', 4: 'tank90', 5: 'mbt' };
/** Leurres au plus par camp, en jeu ou en fabrication. */
export const DECOY_MAX: Partial<Record<UnitKind | BuildingKind, number>> = { dummy: 6, dummysam: 3 };
/** Un leurre se reconnaît à cette distance, par des troupes au sol. D'en haut, il faut un datacenter. */
export const DECOY_SPOT = 4;
export const DECOY_HUNTERS: Partial<Record<UnitKind, number>> = { sniper: 7, spy: 6 };
/** Portée gagnée par niveau d'optiques. */
export const DECOY_SPOT_GAIN = 0.5;

// ------------------------------------------------------------------ satellites et datacenter

export const SATS: Record<SatKind, { name: string; desc: string }> = {
  watch: { name: 'Observation', desc: "Photographie une bande de terrain d'un bord à l'autre de la carte. Tout le monde voit la bande avant le passage." },
  nav: { name: 'Navigation', desc: 'Véhicules 10 % plus rapides. Obus et roquettes 40 % plus groupés, même sur une cible qui bouge. Missiles et drones longue portée dévient moitié moins sous le brouillage.' },
  comms: { name: 'Communications', desc: 'Unités et bâtiments voient une case plus loin. Les drones tiennent trois fois plus longtemps sous le brouillage.' },
};
export const SAT_KINDS = Object.keys(SATS) as SatKind[];
/** Mise en orbite d'un autre satellite, et attente d'un remplaçant quand il est abattu. */
export const SAT_LAUNCH = sec(40);
export const SAT_LOST = sec(120);
/** Délai entre l'annonce et le passage, puis cases balayées par tic. */
export const PASS_WARN = sec(6);
export const PASS_SPEED = 0.25;
/** Bande élargie par l'analyse d'images d'un datacenter. */
export const PASS_WIDE = 1.5;
export const NAV_SPREAD = 0.6;
export const NAV_DRIFT = 0.5;
/** Les véhicules trouvent la meilleure route. */
export const NAV_SPEED = 1.1;
export const COMMS_SIGHT = 1;
export const COMMS_JAM = 3;
export const ASAT_COST: Cost = { steel: 110, oil: 50, men: 0 };
/** Avec un datacenter, études, formation et recharge des drones gagnent un tic tous les tant de tics (2 : moitié plus vite). */
export const DATA_BOOST = 2;
/** Logistique : acier et pétrole en plus. */
export const DATA_YIELD = 1.12;
/** Écart, en cases, d'un FPV qui finit seul sa course sous le brouillage. */
export const SMART_DRIFT = 0.8;
/** Durée d'une cyberattaque, et part subie quand la victime a son propre datacenter. */
export const HACK_TICKS = sec(20);
export const HACK_SHIELD = 0.5;

// ------------------------------------------------------------------ missile intercontinental

/** Du départ à l'impact : le temps d'évacuer, ou de riposter. */
export const ICBM_FLIGHT = sec(40);
/** Dégâts au centre, sur une unité puis sur un bâtiment, et part qui en reste au bord de la zone. */
export const ICBM_UNIT = 450;
export const ICBM_BUILDING = 2100;
export const ICBM_EDGE = 0.4;
/** Part subie par l'infanterie enterrée, et par la tranchée elle-même. */
export const ICBM_TRENCH = 0.22;
/** L'explosion reste visible de tous pendant ce temps. */
export const ICBM_GLOW = sec(8);
/** Retombées : durée, puis dégâts par seconde. */
export const FALLOUT_TICKS = sec(60);
export const FALLOUT_HURT: Partial<Record<Armor, number>> = { infantry: 2.5, cavalry: 2.5, gun: 2, light: 1.5, vehicle: 1 };
/** Batteries antimissiles au plus par camp, comme dans le traité ABM de 1972. */
export const ABM_MAX = 2;
export const ABM_RELOAD = sec(150);
/** Tics entre le départ de l'antimissile et la rencontre. */
export const ABM_LEAD = sec(3);

/** Passage à l'âge indiqué, étudié au quartier général. */
export interface AgeUp {
  cost: Cost;
  time: number;
  requires: BuildingKind;
}

export const AGE_UP: Partial<Record<AgeId, AgeUp>> = {
  2: { cost: { steel: 450, oil: 100, men: 0 }, time: sec(45), requires: 'arsenal' },
  3: { cost: { steel: 600, oil: 170, men: 0 }, time: sec(45), requires: 'airfield' },
  4: { cost: { steel: 750, oil: 210, men: 0 }, time: sec(50), requires: 'heliport' },
  5: { cost: { steel: 900, oil: 250, men: 0 }, time: sec(55), requires: 'satellite' },
};

/** Multiplicateur de dégâts selon l'arme et la cible. */
export const DAMAGE_TABLE: Record<DamageType, Record<Armor, number>> = {
  bullet: { infantry: 1, cavalry: 1.15, gun: 0.8, vehicle: 0.07, light: 0.55, aircraft: 0.3, drone: 0.8, building: 0.12 },
  shell: { infantry: 1, cavalry: 1, gun: 1, vehicle: 1.5, light: 1.4, aircraft: 0, drone: 0, building: 2 },
  cannon: { infantry: 0.9, cavalry: 0.9, gun: 1.3, vehicle: 1, light: 1.2, aircraft: 0, drone: 0, building: 2.2 },
  rocket: { infantry: 0.25, cavalry: 0.35, gun: 0.8, vehicle: 1.6, light: 1.2, aircraft: 0, drone: 0, building: 1 },
  salvo: { infantry: 1, cavalry: 1, gun: 1.2, vehicle: 0.8, light: 1.1, aircraft: 0, drone: 0, building: 1.1 },
  bomb: { infantry: 1, cavalry: 1, gun: 1.3, vehicle: 1.5, light: 1.5, aircraft: 0, drone: 0, building: 1.1 },
  auto: { infantry: 0.65, cavalry: 0.75, gun: 0.6, vehicle: 0.22, light: 0.6, aircraft: 1, drone: 1, building: 0.12 },
  missile: { infantry: 0.4, cavalry: 0.4, gun: 1, vehicle: 1.6, light: 1.4, aircraft: 1, drone: 0.35, building: 0.9 },
  drone: { infantry: 0.9, cavalry: 0.9, gun: 1.5, vehicle: 2, light: 1.7, aircraft: 0, drone: 0, building: 0.8 },
};

/** Part des dégâts subis par l'infanterie dans une tranchée. */
export const TRENCH_COVER: Record<DamageType, number> = {
  bullet: 0.33,
  shell: 0.4,
  cannon: 0.55,
  rocket: 0.6,
  salvo: 0.42,
  bomb: 0.55,
  auto: 0.4,
  missile: 0.6,
  // Un drone entre dans la tranchée : elle ne protège presque plus.
  drone: 0.8,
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
export const STEEL_YIELD: Record<AgeId, number> = { 1: 1, 2: 1.3, 3: 1.45, 4: 1.55, 5: 1.9 };
export const GATHER_TICKS = 16;
/** Un baril par derrick tous les tant de tics, selon l'âge. */
export const OIL_TICKS: Record<AgeId, number> = { 1: sec(1.3), 2: sec(0.85), 3: sec(0.75), 4: sec(0.65), 5: sec(0.6) };
export const MEN_START = 30;
export const MEN_CAP = 60;
export const MEN_TICKS = sec(5);
export const HOSPITAL_MEN_TICKS = sec(14);
export const HOSPITAL_RADIUS = 8;
export const HOSPITAL_HEAL_TICKS = 8;
export const START_STEEL = 300;
export const START_OIL = 0;
/** Réserves en plus quand la partie commence à un âge avancé. */
export const LATE_START: Record<AgeId, { steel: number; oil: number }> = {
  1: { steel: 0, oil: 0 },
  2: { steel: 200, oil: 60 },
  3: { steel: 280, oil: 90 },
  4: { steel: 340, oil: 110 },
  5: { steel: 400, oil: 120 },
};
/** Distance à laquelle un appareil furtif est repéré, et par un radar ou un satellite d'observation. */
export const STEALTH_SPOT = 3.5;
export const STEALTH_RADAR = 11;
/** Un sapeur devine les mines ennemies à cette distance. */
export const MINE_SPOT = 3.2;
export const MINE_DAMAGE = 95;
export const MINE_SPLASH = 1.1;
/** Un drone radio brouillé pendant ce temps tombe. Les FPV, tout près du sol, décrochent plus vite. */
export const JAM_FALL = sec(1.8);
export const JAM_FALL_FPV = sec(0.6);
/** Un robot brouillé avance et tire au ralenti. */
export const JAM_SPEED = 0.35;
/** Écart maximal, en cases, d'un drone longue portée brouillé. */
export const JAM_DRIFT = 4;
/** Fibre optique : insensible au brouillage, mais portée et vitesse réduites. */
export const FIBER_RANGE = 10;
export const FIBER_SPEED = 0.8;
/** Les chasseurs au sol réagissent à un avion ennemi dans ce rayon. */
export const SCRAMBLE_RANGE = 22;
/** Courant du groupe électrogène du quartier général. */
export const BASE_POWER = 4;
/** Un radar sans courant ne voit plus que ses abords. */
export const DARK_SIGHT = 7;
/** Derricks qu'une raffinerie peut servir, et tics de plus entre deux barils supplémentaires (2 : moitié plus de pétrole). */
export const REFINERY_WELLS = 3;
export const REFINERY_GAIN = 2;
/** Vitesse d'un véhicule en panne sèche. */
export const DRY_SPEED = 0.3;
/** Le plein se fait par petites doses, tous les tant de tics. */
export const PUMP_PERIOD = 10;
/** Distance entre un camion-citerne et le véhicule servi. */
export const PUMP_RANGE = 2.8;
/** Distance au bord d'un bâtiment où l'on fait le plein, et pétrole versé dans une citerne à chaque dose. */
export const STATION_RANGE = 3;
export const STATION_FLOW = 5;
/** Un camion sans ordre sert les véhicules dans ce rayon, et rentre se remplir sous cette charge. */
export const CLIENT_RANGE = 24;
export const LOW_LOAD = 6;
/** Un derrick ou une raffinerie à cette distance remplit un réservoir par tuyau, d'une unité tous les tant de tics. */
export const PIPE_RANGE = 12;
export const PIPE_PERIOD = 20;
/** Une base avancée sert les véhicules à cette distance de son bord. */
export const FOB_RANGE = 5;
/** Réparation : une pièce rend tant de points de structure, à tant de véhicules à la fois, tous les tant de tics. */
export const MEND_HP = 12;
export const MEND_CREWS = 4;
export const MEND_PERIOD = 20;
/** Un camion sans ordre livre un réservoir quand il y manque au moins cette part. */
export const RESTOCK_AT = 0.3;
/** Explosion d'une citerne pleine. */
export const TRUCK_BLAST = 70;
export const BLAST_RADIUS = 2;
/** Ravitaillement du QG : évite de rester bloqué sans acier. */
export const HQ_STEEL_TICKS = sec(1.2);

// ------------------------------------------------------------------ commerce

/** Pétrole échangé d'un coup au marché. */
export const OIL_LOT = 50;
/** Cours normal : acier pour une unité de pétrole. */
export const OIL_PRICE = 1.8;
export const OIL_PRICE_MIN = 0.35;
export const OIL_PRICE_MAX = 6;
/** Chaque lot échangé fait bouger le cours d'autant. */
export const PRICE_STEP = 1.08;
/** Volontaires étrangers engagés d'un coup, prix normal de chacun en acier, et hausse à chaque engagement. */
export const MEN_LOT = 5;
export const MEN_PRICE = 24;
export const MEN_PRICE_MAX = 150;
export const MEN_STEP = 1.14;
/** Part de l'écart rattrapée chaque seconde. */
export const PRICE_CALM = 0.004;
/** Commission du marché. */
export const TRADE_FEE = 0.2;
/** Acier gagné par case de distance, à l'aller-retour. */
export const TRADE_RATE = 0.8;
/** Commercer avec un partenaire rapporte plus, et lui laisse cette part. */
export const TRADE_PARTNER = 1.3;
export const TRADE_GUEST = 0.35;
/** Tics de chargement ou de déchargement. */
export const TRADE_LOAD = sec(2.5);
export const TRADER_MAX = 10;
/** Butin pour qui détruit un camion marchand, en plus de la moitié du chargement. */
export const TRADER_LOOT = 25;
/** 1 acier rend ce nombre de points de structure. */
export const REPAIR_HP_PER_STEEL = 12;

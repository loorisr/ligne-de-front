import { BUILDINGS, FIBER_RANGE, UNITS, type BuildingDef, type BuildingKind, type SatKind, type TechId, type UnitDef, type UnitKind } from './data';
import type { EntityId, PlayerId } from './types';

export type Order =
  | { k: 'move'; x: number; y: number; fx: number; fy: number; attack: boolean }
  | { k: 'attack'; target: EntityId }
  | { k: 'harvest'; node: EntityId }
  | { k: 'build'; building: EntityId }
  /** Missile de croisière : un point, sans se laisser distraire. */
  | { k: 'strike'; x: number; y: number }
  /** Espion : entrer dans un bâtiment adverse. */
  | { k: 'infiltrate'; building: EntityId }
  /** Fantassin : monter dans ce véhicule. */
  | { k: 'board'; carrier: EntityId }
  /** Transport : attendre ses passagers ici, ou les déposer là. */
  | { k: 'pick'; x: number; y: number }
  | { k: 'unload'; x: number; y: number }
  /** Camion marchand : marché d'un partenaire, ou poste frontière. */
  | { k: 'trade'; market: EntityId; post: number }
  /** Camion : approvisionner ce bâtiment sans relâche, ou s'y remplir. */
  | { k: 'supply'; building: EntityId; give: boolean };

export class Unit {
  readonly isUnit = true;
  def: UnitDef;
  hp: number;
  /** Direction du corps. */
  dx = 1;
  dy = 0;
  /** Direction de visée. */
  ax = 1;
  ay = 0;
  orders: Order[] = [];
  /** Cible acquise automatiquement. */
  target: EntityId = 0;
  cooldown = 0;
  setup: number;
  suppress = 0;
  hold = false;
  chasing = false;
  guardX: number;
  guardY: number;

  // Déplacement
  moving = false;
  vx = 0;
  vy = 0;
  hasWp = false;
  wx = 0;
  wy = 0;
  wpTick = 0;
  sx: number;
  sy: number;
  stuck = 0;
  unreachable = false;

  // Récolte, et chargement des camions marchands
  carry = 0;
  returning = false;
  gather = 0;
  lastNode: EntityId = 0;
  working = false;

  // Avions, et aussi carburant des véhicules (fuel) et chargement des camions de ravitaillement (ammo)
  /** Aérodrome d'attache et place occupée. */
  home: EntityId = 0;
  stand = 0;
  landed = false;
  ammo = 0;
  fuel = 0;
  /** Tics restants avant d'être prêt à redécoller. */
  rearm = 0;
  /** Au sol, le plein attend que du pétrole arrive. */
  dry = false;
  /** À court de munitions ou de carburant : rentre sans discuter. */
  homing = false;
  /** Tics de ligne droite après un passage sur la cible. */
  pass = 0;
  /** Drone kamikaze arrivé au bout : il disparaît sans laisser d'épave. */
  spent = false;

  // Guerre électronique
  /** Tics passés sous le brouillage ennemi. */
  jam = 0;
  /** Liaison par fibre optique : insensible au brouillage. */
  fiber = false;
  /** Tics avant que la protection active soit de nouveau prête. */
  aps = 0;
  /** Coups déjà partis dans la salve en cours. */
  shots = 0;
  /** Camps qui ont repéré cet appareil furtif ou cet espion, ou reconnu ce leurre, un bit par camp. */
  spotted = 0;

  // Espion
  /** Bâtiment où se cache l'espion, ou véhicule qui porte ce soldat. 0 : dehors. */
  inside: EntityId = 0;
  /** Tics avant de pouvoir agir, une fois à l'intérieur. */
  prep = 0;
  /** Tics à découvert après une action : tout le monde le voit. */
  cover = 0;

  /** En réparation jusqu'à ce tic. */
  mended = 0;

  /** Soldats à bord de ce transport. */
  cargo: EntityId[] = [];

  constructor(
    readonly id: EntityId,
    readonly owner: PlayerId,
    public kind: UnitKind,
    public x: number,
    public y: number,
  ) {
    this.def = UNITS[kind];
    this.hp = this.def.hp;
    this.setup = this.def.weapon?.setup ?? 0;
    this.guardX = this.sx = x;
    this.guardY = this.sy = y;
    this.ammo = this.def.flight?.ammo ?? this.def.tanker ?? this.def.spares ?? 0;
    this.fuel = this.def.flight?.fuel ?? this.def.engine?.range ?? 0;
  }

  /** Rééquipement au changement d'âge : mêmes hommes, nouvelles armes. */
  become(kind: UnitKind): void {
    const health = this.hp / this.def.hp;
    this.kind = kind;
    this.def = UNITS[kind];
    this.hp = Math.max(1, Math.round(health * this.def.hp));
    this.setup = this.def.weapon?.setup ?? 0;
    this.shots = 0;
    if (this.def.flight) {
      this.ammo = this.def.flight.ammo;
      this.fuel = Math.min(this.fuel, this.def.flight.fuel);
    }
  }
}

export interface QueueItem {
  kind: UnitKind;
  t: number;
}

export class Building {
  readonly isUnit = false;
  readonly def: BuildingDef;
  hp: number;
  progress = 0;
  done = false;
  queue: QueueItem[] = [];
  rally: { x: number; y: number; node: EntityId } | null = null;
  cooldown = 0;
  target: EntityId = 0;
  ax = 1;
  ay = 0;
  /** Tics d'étude de l'âge suivant, 0 si aucune étude en cours. */
  research = 0;
  /** Amélioration à l'étude, et tics déjà passés dessus. */
  study: TechId | null = null;
  studied = 0;
  /** Tics de panne qui restent après un sabotage. */
  sabotage = 0;
  /** Tics sans courant qui restent après une cyberattaque. */
  hack = 0;
  /** Satellite de cette station, et tics avant qu'il soit en service. */
  sat: SatKind = 'watch';
  down = 0;
  /** Ouvriers au travail pendant ce tic. */
  builders = 0;
  /** Tics avant que le pouvoir du bâtiment soit prêt. */
  charge = 0;
  /** Reçoit du courant. Sans effet sur ceux qui s'en passent. */
  powered = true;
  /** Stocks : carburant et pièces de rechange. */
  fuel: number;
  parts: number;
  /** Un derrick ou une raffinerie proche remplit le réservoir. */
  piped = false;
  /** Camps qui ont repéré ce champ de mines ou reconnu ce leurre, un bit par camp. */
  spotted = 0;

  constructor(
    readonly id: EntityId,
    readonly owner: PlayerId,
    readonly kind: BuildingKind,
    readonly tx: number,
    readonly ty: number,
  ) {
    this.def = BUILDINGS[kind];
    this.hp = Math.ceil(this.def.hp * 0.1);
    // Livré à moitié plein.
    this.fuel = (this.def.tank ?? 0) / 2;
    this.parts = (this.def.parts ?? 0) / 2;
  }

  get cx(): number {
    return this.tx + this.def.w / 2;
  }

  get cy(): number {
    return this.ty + this.def.h / 2;
  }
}

export type Entity = Unit | Building;

/** Portée de tir, réduite pour un pilote de drones à fibre optique. */
export function rangeOf(u: Unit): number {
  return u.fiber && u.def.weapon!.launch ? FIBER_RANGE : u.def.weapon!.range;
}

/** Distance d'un point au bord d'un rectangle de cases (0 à l'intérieur). */
export function distToRect(x: number, y: number, rx: number, ry: number, rw: number, rh: number): number {
  const dx = x < rx ? rx - x : x > rx + rw ? x - rx - rw : 0;
  const dy = y < ry ? ry - y : y > ry + rh ? y - ry - rh : 0;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Distance entre une unité et le bord de sa cible. */
export function distToEntity(u: Unit, e: Entity): number {
  if (e.isUnit) {
    const dx = e.x - u.x;
    const dy = e.y - u.y;
    return Math.max(0, Math.sqrt(dx * dx + dy * dy) - e.def.radius);
  }
  return distToRect(u.x, u.y, e.tx, e.ty, e.def.w, e.def.h);
}

import { BUILDINGS, UNITS, type BuildingDef, type BuildingKind, type UnitDef, type UnitKind } from './data';
import type { EntityId, PlayerId } from './types';

export type Order =
  | { k: 'move'; x: number; y: number; fx: number; fy: number; attack: boolean }
  | { k: 'attack'; target: EntityId }
  | { k: 'harvest'; node: EntityId }
  | { k: 'build'; building: EntityId };

export class Unit {
  readonly isUnit = true;
  readonly def: UnitDef;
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

  // Récolte
  carry = 0;
  returning = false;
  gather = 0;
  lastNode: EntityId = 0;
  working = false;

  constructor(
    readonly id: EntityId,
    readonly owner: PlayerId,
    readonly kind: UnitKind,
    public x: number,
    public y: number,
  ) {
    this.def = UNITS[kind];
    this.hp = this.def.hp;
    this.setup = this.def.weapon?.setup ?? 0;
    this.guardX = this.sx = x;
    this.guardY = this.sy = y;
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
  /** Ouvriers au travail pendant ce tic. */
  builders = 0;

  constructor(
    readonly id: EntityId,
    readonly owner: PlayerId,
    readonly kind: BuildingKind,
    readonly tx: number,
    readonly ty: number,
  ) {
    this.def = BUILDINGS[kind];
    this.hp = Math.ceil(this.def.hp * 0.1);
  }

  get cx(): number {
    return this.tx + this.def.w / 2;
  }

  get cy(): number {
    return this.ty + this.def.h / 2;
  }
}

export type Entity = Unit | Building;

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

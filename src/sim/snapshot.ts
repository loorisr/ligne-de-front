import { power } from './diplomacy';
import { BUILDING_KINDS, UNIT_KINDS, UNITS, type AgeId, type UnitKind } from './data';
import { distToEntity, type Unit } from './entities';
import { inTrench } from './movement';
import { running } from './supply';
import type { EntityId, OfferKind, PlayerId, Relation, SimEvent } from './types';
import { canSee, EXPLORED, VISIBLE } from './visibility';
import type { PlayerStats, World } from './world';

/** Spectateur : voit tout, ne commande rien. */
export const SPECTATOR = -1;

/** Champs d'une unité dans le tableau transmis à l'affichage. */
export const U = { id: 0, kind: 1, owner: 2, x: 3, y: 4, dx: 5, dy: 6, ax: 7, ay: 8, hp: 9, flags: 10, order: 11, ammo: 12, fuel: 13 } as const;
export const U_STRIDE = 14;
/** Champs d'un bâtiment. `built` vaut 1 quand il est terminé, `on` vaut 0 quand il s'arrête faute de courant. */
export const B = { id: 0, kind: 1, owner: 2, tx: 3, ty: 4, hp: 5, built: 6, train: 7, ax: 8, ay: 9, on: 10 } as const;
export const B_STRIDE = 11;

export const F_MOVING = 1;
export const F_WORKING = 2;
export const F_TRENCH = 4;
export const F_DEPLOYED = 8;
export const F_HOLD = 16;
export const F_SUPPRESSED = 32;
export const F_CARRYING = 64;
export const F_FLYING = 128;
/** Avion en approche, train sorti, ou drone kamikaze qui plonge sur sa cible. */
export const F_LANDING = 256;
/** Sous le brouillage ennemi. */
export const F_JAMMED = 512;
export const F_FIBER = 1024;

export const ORDER_LABELS = ['En attente', 'En marche', "Marche d'attaque", 'Attaque', 'Récolte', 'Chantier', 'Au sol, prêt', 'Au sol, se réarme', 'En patrouille', 'Rentre à la base', 'Plus de base où se poser', 'Brouillé', 'Au sol, attend du pétrole', 'Rentre faire le plein', 'Ravitaille un véhicule', 'Va remplir sa citerne', 'En panne sèche'];

export interface OwnBuilding {
  id: EntityId;
  queue: { kind: UnitKind; frac: number }[];
  /** Avancement du passage à l'âge suivant, 0 si aucun. */
  research: number;
  rally: { x: number; y: number } | null;
  /** Tics avant que le pouvoir du bâtiment soit prêt. */
  charge: number;
}

export interface MyState {
  steel: number;
  oil: number;
  men: number;
  pop: number;
  age: AgeId;
  /** Courant produit et courant demandé. */
  power: number;
  load: number;
}

/** Ce que chacun sait des accords en cours. Les offres ne sont connues que des intéressés. */
export interface DiploState {
  relations: Relation[][];
  /** Tics restants avant la fin de la trêve ou la reprise de la guerre, 0 sinon. */
  truceLeft: number[][];
  warIn: number[][];
  offers: { from: PlayerId; to: PlayerId; kind: OfferKind; left: number }[];
  power: number[];
  defeated: boolean[];
  ages: AgeId[];
}

export interface Snapshot {
  tick: number;
  units: Float32Array;
  buildings: Float32Array;
  events: SimEvent[];
  vis: Uint8Array | null;
  nodes: [EntityId, number][];
  me: MyState | null;
  own: OwnBuilding[];
  /** Envoyé de temps en temps seulement. */
  diplo: DiploState | null;
  over: { winners: PlayerId[] } | null;
  /** Bilan, envoyé à la fin de la partie ou dès que ce joueur est éliminé. */
  stats: PlayerStats[] | null;
  /** Durée de calcul du tic, en ms. */
  cost: number;
}

function orderCode(u: Unit): number {
  const o = u.orders[0];
  if (u.jam > 0) return 11;
  if (u.def.flight) {
    if (u.landed && u.dry) return 12;
    if (u.landed) return u.rearm > 0 || u.hp < u.def.hp * 0.5 ? 7 : 6;
    if (u.def.flight.oneWay) return u.target || o?.k === 'attack' ? 3 : 8;
    if (u.homing && u.home && u.ammo > 0) return 13;
    if (u.homing || (!o && !u.target)) return u.home ? 9 : 10;
    return u.target || o?.k === 'attack' ? 3 : 8;
  }
  if (u.def.tanker && !o) return u.returning ? 15 : u.target || u.working ? 14 : 0;
  if (u.def.engine && u.fuel <= 0) return 16;
  if (!o) return u.target ? 3 : 0;
  if (o.k === 'move') return o.attack ? 2 : 1;
  return o.k === 'attack' ? 3 : o.k === 'harvest' ? 4 : 5;
}

function diploState(w: World, viewer: PlayerId): DiploState {
  const d = w.diplomacy;
  const left = (m: number[][]): number[][] => m.map((row) => row.map((t) => Math.max(0, t - w.tick)));
  const offers: DiploState['offers'] = [];
  d.offers.forEach((row, from) =>
    row.forEach((o, to) => {
      if (o && (viewer === SPECTATOR || from === viewer || to === viewer)) offers.push({ from, to, kind: o.kind, left: o.until - w.tick });
    }),
  );
  return {
    relations: d.relations.map((r) => r.slice()),
    truceLeft: left(d.truceEnd),
    warIn: left(d.warAt),
    offers,
    power: power(w),
    defeated: w.players.map((p) => p.defeated),
    ages: w.players.map((p) => p.age),
  };
}

/** Photographie de la partie telle que ce joueur a le droit de la voir. */
export function takeSnapshot(w: World, viewer: PlayerId, full: boolean): Snapshot {
  const all = viewer === SPECTATOR;
  const seen = w.units.filter((u) => all || canSee(w, viewer, u));
  const units = new Float32Array(seen.length * U_STRIDE);
  seen.forEach((u, i) => {
    const o = i * U_STRIDE;
    let flags = 0;
    if (u.moving) flags |= F_MOVING;
    if (u.working) flags |= F_WORKING;
    if (inTrench(w, u)) flags |= F_TRENCH;
    if (u.def.weapon && u.def.weapon.setup > 0 && u.setup === 0) flags |= F_DEPLOYED;
    if (u.hold) flags |= F_HOLD;
    if (u.suppress > 0) flags |= F_SUPPRESSED;
    if (u.carry > 0) flags |= F_CARRYING;
    if (u.jam > 0) flags |= F_JAMMED;
    if (u.fiber) flags |= F_FIBER;
    if (u.def.flight && !u.landed) {
      flags |= F_FLYING;
      const o0 = u.orders[0];
      const prey = u.def.flight.oneWay ? w.getEntity(o0?.k === 'attack' ? o0.target : u.target) : null;
      if (prey && distToEntity(u, prey) < 3.2) flags |= F_LANDING;
      const b = u.homing || (u.orders.length === 0 && !u.target) ? w.getBuilding(u.home) : null;
      if (b && (b.cx - u.x) ** 2 + (b.cy - u.y) ** 2 < 30) flags |= F_LANDING;
    }
    units[o + U.id] = u.id;
    units[o + U.kind] = UNIT_KINDS.indexOf(u.kind);
    units[o + U.owner] = u.owner;
    units[o + U.x] = u.x;
    units[o + U.y] = u.y;
    units[o + U.dx] = u.dx;
    units[o + U.dy] = u.dy;
    units[o + U.ax] = u.ax;
    units[o + U.ay] = u.ay;
    units[o + U.hp] = Math.max(0, u.hp / u.def.hp);
    units[o + U.flags] = flags;
    units[o + U.order] = orderCode(u);
    // Munitions d'un avion, chargement d'un camion-citerne, ou charge de la protection active d'un char.
    units[o + U.ammo] = u.def.flight ? u.ammo / u.def.flight.ammo : u.def.tanker ? u.ammo / u.def.tanker : u.def.aps ? 1 - u.aps / u.def.aps : 1;
    units[o + U.fuel] = u.def.flight ? u.fuel / u.def.flight.fuel : u.def.engine ? Math.min(1, u.fuel / u.def.engine.range) : 0;
  });

  const known = w.buildings.filter((b) => all || canSee(w, viewer, b));
  const buildings = new Float32Array(known.length * B_STRIDE);
  known.forEach((b, i) => {
    const o = i * B_STRIDE;
    const q = b.queue[0];
    buildings[o + B.id] = b.id;
    buildings[o + B.kind] = BUILDING_KINDS.indexOf(b.kind);
    buildings[o + B.owner] = b.owner;
    buildings[o + B.tx] = b.tx;
    buildings[o + B.ty] = b.ty;
    buildings[o + B.hp] = Math.max(0, b.hp / b.def.hp);
    buildings[o + B.built] = b.done ? 1 : Math.min(0.99, b.progress / b.def.buildTime);
    buildings[o + B.train] = q ? q.t / UNITS[q.kind].buildTime : 0;
    buildings[o + B.ax] = b.ax;
    buildings[o + B.ay] = b.ay;
    buildings[o + B.on] = !b.done || running(b) ? 1 : 0;
  });

  let events = w.events;
  if (!all) {
    const vis = w.players[viewer].vis;
    const at = (x: number, y: number): boolean => {
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      return w.map.inside(cx, cy) && vis[w.map.idx(cx, cy)] === VISIBLE;
    };
    events = events.filter((e) => {
      switch (e.t) {
        case 'shot':
        case 'shell':
        case 'bomb':
        case 'missile':
          return e.owner === viewer || at(e.x, e.y) || at(e.tx, e.ty);
        case 'scan':
          return w.isAlly(e.owner, viewer);
        case 'boom':
        case 'launch':
        case 'intercept':
        case 'death':
        case 'collapse':
          return at(e.x, e.y);
        case 'trained':
          return e.owner === viewer;
        case 'notice':
          return e.player === viewer;
        case 'offer':
        case 'refused':
        case 'gift':
        case 'say':
          return e.from === viewer || e.to === viewer;
        case 'signal':
          return w.isAlly(e.from, viewer);
        default:
          return true;
      }
    });
  }

  const nodes: [EntityId, number][] = [];
  if (full) for (const n of w.map.steel) nodes.push([n.id, n.amount]);
  else for (const id of w.dirtyNodes) nodes.push([id, w.getNode(id)?.amount ?? 0]);
  w.dirtyNodes.clear();

  const p = all ? null : w.players[viewer];
  return {
    tick: w.tick,
    units,
    buildings,
    events,
    vis: p && (full || w.tick % 5 === 0) ? p.vis.slice() : null,
    nodes,
    me: p && { steel: p.steel, oil: p.oil, men: p.men, pop: p.pop, age: p.age, power: p.power, load: p.load },
    own: all
      ? []
      : w.solid
          .filter((b) => b.owner === viewer && (b.def.trains.length > 0 || b.def.power))
          .map((b) => ({
            id: b.id,
            research: b.research > 0 ? b.research / w.nextUp(w.players[b.owner])!.time : 0,
            queue: b.queue.map((q) => ({ kind: q.kind, frac: q.t / UNITS[q.kind].buildTime })),
            rally: b.rally && { x: b.rally.x, y: b.rally.y },
            charge: b.charge,
          })),
    diplo: full || w.tick % 5 === 0 ? diploState(w, viewer) : null,
    over: w.over ? { winners: w.winners } : null,
    stats: w.over || p?.defeated ? w.players.map((x) => ({ ...x.stats })) : null,
    cost: 0,
  };
}

export { EXPLORED, VISIBLE };

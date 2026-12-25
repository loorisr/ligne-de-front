import { power, termsOf } from './diplomacy';
import { BUILDING_KINDS, HACK_TICKS, SABOTAGE_TICKS, SPY_PREP, UNIT_KINDS, UNITS, type AgeId, type BuildingKind, type SatKind, type TechId, type UnitKind } from './data';
import { distToEntity, type Building, type Unit } from './entities';
import { ICBM_RADIUS } from './icbm';
import { inTrench } from './movement';
import { lootOf } from './spy';
import { lit, loadOf, running } from './supply';
import { nextLevel, type TechLevels } from './tech';
import { nearestMarket, tradersOf } from './trade';
import { low, manifest, riding, waiting } from './transport';
import type { EntityId, Loot, Mood, OfferKind, PlayerId, Relation, SimEvent, Terms } from './types';
import { facadeOf, guiseOf } from './decoy';
import { canSee, EXPLORED, VISIBLE } from './visibility';
import type { PlayerStats, World } from './world';

/** Spectateur : voit tout, ne commande rien. */
export const SPECTATOR = -1;

/** Champs d'une unité dans le tableau transmis à l'affichage. */
export const U = { id: 0, kind: 1, owner: 2, x: 3, y: 4, dx: 5, dy: 6, ax: 7, ay: 8, hp: 9, flags: 10, order: 11, ammo: 12, fuel: 13 } as const;
export const U_STRIDE = 14;
/** Champs d'un bâtiment. `built` vaut 1 quand il est terminé, `on` vaut 0 quand il s'arrête faute de courant, `sab` la part de la panne qui reste après un sabotage, `hack` après une cyberattaque, `found` vaut 1 quand l'ennemi a reconnu notre leurre. `fuel` et `parts` : stocks, cachés à l'ennemi (-1) ; `piped` vaut 1 quand un derrick remplit le réservoir. */
export const B = { id: 0, kind: 1, owner: 2, tx: 3, ty: 4, hp: 5, built: 6, train: 7, ax: 8, ay: 9, on: 10, sab: 11, hack: 12, found: 13, fuel: 14, parts: 15, piped: 16 } as const;
export const B_STRIDE = 17;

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
/** Espion caché dans un bâtiment, ou soldat à bord d'un véhicule. */
export const F_INSIDE = 2048;
/** Espion démasqué par un ennemi, ou leurre reconnu. */
export const F_UNMASKED = 4096;
/** Hélicoptère au ras du sol, qui charge ou dépose des soldats. */
export const F_LOW = 8192;
/** Entre les mains des mécaniciens d'une base avancée. */
export const F_MENDING = 16384;

export const ORDER_LABELS = ['En attente', 'En marche', "Marche d'attaque", 'Attaque', 'Récolte', 'Chantier', 'Au sol, prêt', 'Au sol, se réarme', 'En patrouille', 'Rentre à la base', 'Plus de base où se poser', 'Brouillé', 'Au sol, attend du pétrole', 'Rentre faire le plein', 'Ravitaille un véhicule', 'Va remplir sa citerne', 'En panne sèche', "S'infiltre", 'Se prépare, à l’intérieur', 'En place, prêt à agir', 'À découvert', 'À bord', 'Va embarquer', 'Attend ses passagers', 'Va débarquer ses passagers', 'Va charger', 'Rapporte son chargement', 'Attend un marché', 'Approvisionne une base', 'Va charger des pièces'];

export interface OwnBuilding {
  id: EntityId;
  queue: { kind: UnitKind; frac: number }[];
  /** Avancement du passage à l'âge suivant, 0 si aucun. */
  research: number;
  rally: { x: number; y: number } | null;
  /** Tics avant que le pouvoir du bâtiment soit prêt. */
  charge: number;
  study: Study | null;
}

/** Amélioration à l'étude, de 0 à 1. */
export interface Study {
  tech: TechId;
  frac: number;
}

/** Ce qu'un espion apprend de l'intérieur. */
export interface Intel {
  spy: EntityId;
  building: EntityId;
  kind: BuildingKind;
  owner: PlayerId;
  /** Tics avant de pouvoir agir. */
  prep: number;
  queue: { kind: UnitKind; frac: number }[];
  study: Study | null;
  /** Passage à l'âge suivant, 0 si aucun. */
  research: number;
  /** Réserves, vues du quartier général. */
  stock: { steel: number; oil: number } | null;
  /** Ce qu'un vol rapporterait. */
  loot: Loot | null;
}

/** Satellite d'un camp, connu de tous. `down` : tics avant qu'il soit en service. */
export interface OrbitView {
  station: EntityId;
  owner: PlayerId;
  sat: SatKind;
  down: number;
  /** La station fonctionne. */
  on: boolean;
}

/** Bande qu'un satellite balaie, ou va balayer dans `wait` tics. */
export interface PassView {
  owner: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  wait: number;
  left: number;
}

/** Silo intercontinental, connu de tous. `built` : avancement du chantier ; `wait` : tics avant que le missile soit prêt. */
export interface SiloView {
  id: EntityId;
  owner: PlayerId;
  x: number;
  y: number;
  built: number;
  wait: number;
}

/** Missile en vol : `left` tics avant l'impact, sur `total`. */
export interface StrikeView {
  id: EntityId;
  owner: PlayerId;
  sx: number;
  sy: number;
  x: number;
  y: number;
  r: number;
  left: number;
  total: number;
  /** Un antimissile est parti à sa rencontre. */
  met: boolean;
}

export interface FalloutView {
  x: number;
  y: number;
  r: number;
  left: number;
  total: number;
}

/** Passagers d'un transport. */
export interface Cargo {
  id: EntityId;
  crew: { id: EntityId; kind: UnitKind; hp: number }[];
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
  tech: TechLevels;
  /** Prix du marché en acier, et camions marchands en service ou commandés. */
  oilPrice: number;
  menPrice: number;
  traders: number;
}

/** Ce que chacun sait des accords en cours. Les offres ne sont connues que des intéressés. */
export interface DiploState {
  relations: Relation[][];
  /** Tics restants avant la fin de la trêve ou la reprise de la guerre, 0 sinon. */
  truceLeft: number[][];
  warIn: number[][];
  offers: ({ from: PlayerId; to: PlayerId; kind: OfferKind; left: number } & Terms)[];
  /** Ce que chaque camp pense de ce joueur, et accords que chacun a rompus. */
  moods: Mood[];
  betrayals: number[];
  power: number[];
  defeated: boolean[];
  ages: AgeId[];
  /** Camps à qui ce joueur peut répondre par un missile intercontinental sans perdre ses accords. */
  owed: boolean[];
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
  intel: Intel[];
  cargo: Cargo[];
  orbits: OrbitView[];
  passes: PassView[];
  silos: SiloView[];
  strikes: StrikeView[];
  fallout: FalloutView[];
  /** Envoyé de temps en temps seulement. */
  diplo: DiploState | null;
  over: { winners: PlayerId[] } | null;
  /** Bilan, envoyé à la fin de la partie ou dès que ce joueur est éliminé. */
  stats: PlayerStats[] | null;
  /** Durée de calcul du tic, en ms. */
  cost: number;
}

function orderCode(w: World, u: Unit): number {
  const o = u.orders[0];
  if (riding(u)) return 21;
  if (u.jam > 0) return 11;
  if (u.def.flight) {
    if (u.landed && u.dry) return 12;
    if (u.landed) return u.rearm > 0 || u.hp < u.def.hp * 0.5 ? 7 : 6;
    if (u.def.flight.oneWay) return u.target || o?.k === 'attack' ? 3 : 8;
    if (u.homing && u.home && u.ammo > 0) return 13;
    if (!u.homing && o?.k === 'pick') return 23;
    if (!u.homing && o?.k === 'unload') return 24;
    if (waiting(u)) return 0;
    if (u.homing || (!o && !u.target)) return u.home ? 9 : 10;
    return u.target || o?.k === 'attack' ? 3 : 8;
  }
  if (u.def.spy) {
    if (u.inside) return u.prep > 0 ? 18 : 19;
    if (u.cover > 0) return 20;
    if (o?.k === 'infiltrate') return 17;
  }
  if (loadOf(u.def) > 0 && (!o || o.k === 'supply')) {
    const fetching = o ? !o.give || u.returning : u.returning;
    if (fetching) return u.def.tanker ? 15 : 29;
    if (o || w.getBuilding(u.target)) return 28;
    return u.target || u.working ? 14 : 0;
  }
  if (u.def.engine && u.fuel <= 0) return 16;
  if (!o) return u.target ? 3 : 0;
  if (o.k === 'move') return o.attack ? 2 : 1;
  if (o.k === 'board') return 22;
  if (o.k === 'pick') return 23;
  if (o.k === 'unload') return 24;
  if (o.k === 'trade') return !nearestMarket(w, u.owner, u.x, u.y) ? 27 : u.returning ? 26 : 25;
  return o.k === 'attack' ? 3 : o.k === 'harvest' ? 4 : 5;
}

function diploState(w: World, viewer: PlayerId): DiploState {
  const d = w.diplomacy;
  const left = (m: number[][]): number[][] => m.map((row) => row.map((t) => Math.max(0, t - w.tick)));
  const offers: DiploState['offers'] = [];
  d.offers.forEach((row, from) =>
    row.forEach((o, to) => {
      if (o && (viewer === SPECTATOR || from === viewer || to === viewer)) offers.push({ from, to, kind: o.kind, left: o.until - w.tick, ...termsOf(o) });
    }),
  );
  return {
    relations: d.relations.map((r) => r.slice()),
    truceLeft: left(d.truceEnd),
    warIn: left(d.warAt),
    offers,
    moods: w.players.map((p) => (viewer === SPECTATOR ? 2 : d.moods[p.id][viewer])),
    betrayals: d.betrayals.slice(),
    power: power(w),
    defeated: w.players.map((p) => p.defeated),
    ages: w.players.map((p) => p.age),
    owed: w.players.map((p) => viewer !== SPECTATOR && d.provoked(viewer, p.id)),
  };
}

/** Ce qu'un bâtiment forme et étudie. */
function works(w: World, b: Building): Pick<OwnBuilding, 'queue' | 'research' | 'study'> {
  const p = w.players[b.owner];
  return {
    research: b.research > 0 ? b.research / w.nextUp(p)!.time : 0,
    queue: b.queue.map((q) => ({ kind: q.kind, frac: q.t / UNITS[q.kind].buildTime })),
    study: b.study && { tech: b.study, frac: b.studied / (nextLevel(p, b.study)?.time ?? 1) },
  };
}

function intelOf(w: World, u: Unit): Intel[] {
  const b = w.getBuilding(u.inside);
  if (!b) return [];
  const p = w.players[b.owner];
  return [
    {
      spy: u.id,
      building: b.id,
      kind: b.kind,
      owner: b.owner,
      prep: u.prep,
      ...works(w, b),
      stock: b.kind === 'hq' ? { steel: p.steel, oil: p.oil } : null,
      loot: lootOf(w, u.owner, b),
    },
  ];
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
    if (u.mended > w.tick) flags |= F_MENDING;
    if (u.inside) flags |= F_INSIDE;
    if ((u.def.spy || (u.def.mask && u.owner === viewer)) && w.players.some((p) => (u.spotted >> p.id) & 1 && w.isEnemy(p.id, u.owner))) flags |= F_UNMASKED;
    if (u.def.flight && !u.landed) {
      flags |= F_FLYING;
      if (low(u)) flags |= F_LOW;
      const o0 = u.orders[0];
      const prey = u.def.flight.oneWay ? w.getEntity(o0?.k === 'attack' ? o0.target : u.target) : null;
      if (prey && distToEntity(u, prey) < 3.2) flags |= F_LANDING;
      const b = u.homing || (u.orders.length === 0 && !u.target && !waiting(u)) ? w.getBuilding(u.home) : null;
      if (b && (b.cx - u.x) ** 2 + (b.cy - u.y) ** 2 < 30) flags |= F_LANDING;
    }
    units[o + U.id] = u.id;
    units[o + U.kind] = UNIT_KINDS.indexOf(all ? u.kind : guiseOf(w, viewer, u));
    units[o + U.owner] = u.owner;
    units[o + U.x] = u.x;
    units[o + U.y] = u.y;
    units[o + U.dx] = u.dx;
    units[o + U.dy] = u.dy;
    units[o + U.ax] = u.ax;
    units[o + U.ay] = u.ay;
    units[o + U.hp] = Math.max(0, u.hp / u.def.hp);
    units[o + U.flags] = flags;
    units[o + U.order] = orderCode(w, u);
    // Munitions d'un avion, chargement d'un camion, ou charge de la protection active d'un char.
    units[o + U.ammo] = u.def.flight ? u.ammo / u.def.flight.ammo : loadOf(u.def) > 0 ? u.ammo / loadOf(u.def) : u.def.aps ? 1 - u.aps / u.def.aps : u.def.spy ? 1 - u.prep / SPY_PREP : 1;
    units[o + U.fuel] = u.def.flight ? u.fuel / u.def.flight.fuel : u.def.engine ? Math.min(1, u.fuel / u.def.engine.range) : 0;
  });

  const known = w.buildings.filter((b) => all || canSee(w, viewer, b));
  const buildings = new Float32Array(known.length * B_STRIDE);
  known.forEach((b, i) => {
    const o = i * B_STRIDE;
    const q = b.queue[0];
    buildings[o + B.id] = b.id;
    buildings[o + B.kind] = BUILDING_KINDS.indexOf(all ? b.kind : facadeOf(w, viewer, b));
    buildings[o + B.owner] = b.owner;
    buildings[o + B.tx] = b.tx;
    buildings[o + B.ty] = b.ty;
    buildings[o + B.hp] = Math.max(0, b.hp / b.def.hp);
    buildings[o + B.built] = b.done ? 1 : Math.min(0.99, b.progress / b.def.buildTime);
    buildings[o + B.train] = q ? q.t / UNITS[q.kind].buildTime : 0;
    buildings[o + B.ax] = b.ax;
    buildings[o + B.ay] = b.ay;
    buildings[o + B.on] = !b.done || lit(b) ? 1 : 0;
    buildings[o + B.sab] = b.sabotage / SABOTAGE_TICKS;
    buildings[o + B.hack] = b.hack / HACK_TICKS;
    buildings[o + B.found] = b.def.mask && b.owner === viewer && w.players.some((p) => (b.spotted >> p.id) & 1 && w.isEnemy(p.id, b.owner)) ? 1 : 0;
    const open = all || w.isAlly(viewer, b.owner);
    buildings[o + B.fuel] = open && b.def.tank ? b.fuel : -1;
    buildings[o + B.parts] = open && b.def.parts ? b.parts : -1;
    buildings[o + B.piped] = open && b.piped ? 1 : 0;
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
        case 'hack':
          return e.owner === viewer || at(e.x, e.y);
        case 'boom':
        case 'launch':
        case 'intercept':
        case 'death':
        case 'collapse':
          return at(e.x, e.y);
        case 'trained':
        case 'trade':
          return e.owner === viewer;
        case 'plunder':
          return e.by === viewer || e.to === viewer;
        case 'notice':
          return e.player === viewer;
        case 'offer':
        case 'refused':
        case 'gift':
        case 'sealed':
        case 'say':
          return e.from === viewer || e.to === viewer;
        case 'signal':
          return w.isAlly(e.from, viewer);
        case 'tech':
          return e.player === viewer;
        case 'spy':
          return e.by === viewer || e.to === viewer;
        default:
          return true;
      }
    });
    // Tout le monde apprend le tir vers l'orbite, mais pas d'où il est parti.
    events = events.map((e) => (e.t === 'asat' && e.owner !== viewer && !at(e.x, e.y) ? { ...e, x: -1, y: -1 } : e));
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
    me: p && { steel: p.steel, oil: p.oil, men: p.men, pop: p.pop, age: p.age, power: p.power, load: p.load, tech: { ...p.tech }, oilPrice: w.oilPrice, menPrice: w.menPrice, traders: tradersOf(w, viewer) },
    own: all
      ? []
      : w.solid
          .filter((b) => b.owner === viewer && (b.def.trains.length > 0 || b.def.power || b.def.shield))
          .map((b) => ({
            id: b.id,
            ...works(w, b),
            rally: b.rally && { x: b.rally.x, y: b.rally.y },
            charge: b.charge,
          })),
    intel: all ? [] : w.units.filter((u) => u.owner === viewer && u.inside).flatMap((u) => intelOf(w, u)),
    cargo: w.units.filter((u) => u.cargo.length > 0 && (all || u.owner === viewer)).map((u) => ({ id: u.id, crew: manifest(w, u) })),
    orbits: w.maxAge < 4 ? [] : w.solid.filter((b) => b.kind === 'satellite' && b.done && b.hp > 0).map((b) => ({ station: b.id, owner: b.owner, sat: b.sat, down: b.down, on: running(b) })),
    passes: w.scans.map((s) => ({ owner: s.owner, x: s.x, y: s.y, vx: s.vx ?? 0, vy: s.vy ?? 0, r: s.r, wait: Math.max(0, (s.from ?? 0) - w.tick), left: s.until - w.tick })),
    silos: !w.config.icbm ? [] : w.solid.filter((b) => b.kind === 'icbm' && b.hp > 0).map((b) => ({ id: b.id, owner: b.owner, x: b.cx, y: b.cy, built: b.done ? 1 : Math.min(0.99, b.progress / b.def.buildTime), wait: b.charge })),
    strikes: w.strikes.map((s) => ({ id: s.id, owner: s.owner, sx: s.sx, sy: s.sy, x: s.x, y: s.y, r: ICBM_RADIUS, left: s.land - w.tick, total: s.land - s.start, met: s.by !== 0 })),
    fallout: w.fallout.map((f) => ({ x: f.x, y: f.y, r: f.r, left: f.until - w.tick, total: f.until - f.since })),
    diplo: full || w.tick % 5 === 0 ? diploState(w, viewer) : null,
    over: w.over ? { winners: w.winners } : null,
    stats: w.over || p?.defeated ? w.players.map((x) => ({ ...x.stats })) : null,
    cost: 0,
  };
}

export { EXPLORED, VISIBLE };

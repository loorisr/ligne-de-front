import { ASAT_COST, BUILDINGS, FOB_RANGE, MAX_POP, PIPE_RANGE, TECH_IDS, TECHS, UNITS, sec, type AgeId, type BuildingKind, type TechId, type UnitKind } from '../sim/data';
import { canHit } from '../sim/combat';
import { distToRect, type Building, type Unit } from '../sim/entities';
import { asatTarget } from '../sim/orbit';
import { lootOf } from '../sim/spy';
import { canRide } from '../sim/transport';
import { lit, mendable } from '../sim/supply';
import { nextLevel } from '../sim/tech';
import { lineTiles } from '../sim/geometry';
import { OVERLAY_TRENCH } from '../sim/map';
import { canPlace } from '../sim/orders';
import { Rng } from '../sim/rng';
import type { Command, Difficulty, EntityId, GameConfig, PlayerId } from '../sim/types';
import { exposed, facadeOf, guiseOf } from '../sim/decoy';
import { canSee, EXPLORED, VISIBLE } from '../sim/visibility';
import type { World } from '../sim/world';
import { Diplomat } from './diplomat';
import { Doomsday, type Known } from './doomsday';
import { Merchant } from './merchant';

interface Level {
  /** Tics entre deux réflexions. */
  period: number;
  workers: number;
  firstWave: number;
  waveGrowth: number;
  maxWave: number;
  /** Troupes gardées au plus en réserve, au-delà de la prochaine attaque. */
  spare: number;
  barracks: number;
  arsenals: number;
  derricks: number;
  arsenalAt: number;
  fortify: boolean;
  /** Ordres de formation en file par bâtiment. */
  depth: number;
  /** Aucune attaque avant ce tic. */
  peace: number;
  /** Attend canons et chars avant d'attaquer. */
  combined: boolean;
  /** Début des économies pour changer d'âge. */
  advanceAt: number;
  airfields: number;
  fighters: number;
  bombers: number;
  heavies: number;
  /** Délai entre un changement d'âge et le début des économies pour le suivant. */
  modernAfter: number;
  helis: number;
  /** Tireurs d'élite et missiles de croisière. */
  finesse: boolean;
  /** Pilotes de drones par fusilier. */
  pilots: number;
  scouts: number;
  /** Drones longue portée lancés ensemble. */
  swarm: number;
  robots: number;
  jammers: number;
  /** Camions-citernes au plus, sans compter celui des livraisons. */
  trucks: number;
  /** Base avancée derrière la ligne de défense : les véhicules abîmés s'y replient sous cette part de leur santé. 0 : aucune. */
  retreat: number;
  /** Améliorations étudiées en même temps, et niveau le plus haut visé. */
  studies: number;
  /** Aucune étude avant ce tic. */
  studyAt: number;
  spies: number;
  /** Semi-chenillés pour porter l'infanterie, avant que les blindés légers ne s'en chargent. */
  halftracks: number;
  /** L'infanterie part à l'assaut dans les blindés qui ont de la place. */
  mounted: boolean;
  /** Hélicoptères de transport, pour débarquer dans le dos de l'ennemi. */
  lifters: number;
  /** Stations satellite au plus. */
  stations: number;
  /** Datacenter et cyberattaques. */
  data: boolean;
  /** Abat les satellites ennemis. */
  asat: boolean;
  /** Faux chars devant la ligne de défense, et fausses batteries. */
  decoys: number;
  fakes: number;
  /** Pas de marché avant ce tic, camions marchands en temps normal, et chasseurs de convois ennemis. */
  marketAt: number;
  traders: number;
  hunters: number;
  /** Missile intercontinental : silo, batteries antimissiles au plus, et tics d'hésitation avant une première frappe sans risque. */
  icbm: boolean;
  /** Soldats à avoir avant d'entreprendre un silo. */
  standing: number;
  shields: number;
  patience: number;
}

export const LEVELS: Record<Difficulty, Level> = {
  easy: {
    period: 50,
    workers: 11,
    firstWave: 6,
    waveGrowth: 2,
    maxWave: 16,
    spare: 8,
    barracks: 1,
    arsenals: 1,
    derricks: 1,
    arsenalAt: sec(420),
    fortify: false,
    depth: 1,
    peace: sec(330),
    combined: false,
    advanceAt: sec(600),
    airfields: 1,
    fighters: 1,
    bombers: 1,
    heavies: 0,
    modernAfter: sec(420),
    helis: 1,
    finesse: false,
    pilots: 0.15,
    scouts: 1,
    swarm: 2,
    robots: 2,
    jammers: 0,
    trucks: 1,
    retreat: 0,
    studies: 1,
    studyAt: sec(480),
    spies: 0,
    halftracks: 0,
    mounted: false,
    lifters: 0,
    stations: 1,
    data: false,
    asat: false,
    decoys: 0,
    fakes: 0,
    marketAt: sec(540),
    traders: 2,
    hunters: 0,
    icbm: false,
    standing: 99,
    shields: 1,
    patience: 0,
  },
  normal: {
    period: 24,
    workers: 18,
    firstWave: 11,
    waveGrowth: 5,
    maxWave: 34,
    spare: 999,
    barracks: 2,
    arsenals: 1,
    derricks: 2,
    arsenalAt: sec(200),
    fortify: true,
    depth: 2,
    peace: sec(210),
    combined: false,
    advanceAt: sec(390),
    airfields: 1,
    fighters: 2,
    bombers: 2,
    heavies: 1,
    modernAfter: sec(240),
    helis: 2,
    finesse: true,
    pilots: 0.3,
    scouts: 1,
    swarm: 4,
    robots: 4,
    jammers: 1,
    trucks: 2,
    retreat: 0.3,
    studies: 2,
    studyAt: sec(330),
    spies: 1,
    halftracks: 1,
    mounted: true,
    lifters: 1,
    stations: 1,
    data: true,
    asat: true,
    decoys: 2,
    fakes: 1,
    marketAt: sec(330),
    traders: 3,
    hunters: 2,
    icbm: true,
    standing: 12,
    shields: 1,
    patience: sec(90),
  },
  hard: {
    period: 12,
    workers: 26,
    firstWave: 16,
    waveGrowth: 7,
    maxWave: 50,
    spare: 999,
    barracks: 3,
    arsenals: 2,
    derricks: 3,
    arsenalAt: sec(130),
    fortify: true,
    depth: 2,
    peace: sec(150),
    combined: true,
    advanceAt: sec(270),
    airfields: 2,
    fighters: 3,
    bombers: 5,
    heavies: 3,
    modernAfter: sec(170),
    helis: 4,
    finesse: true,
    pilots: 0.45,
    scouts: 2,
    swarm: 4,
    robots: 6,
    jammers: 2,
    trucks: 3,
    retreat: 0.35,
    studies: 3,
    studyAt: sec(300),
    spies: 2,
    halftracks: 2,
    mounted: true,
    lifters: 1,
    stations: 2,
    data: true,
    asat: true,
    decoys: 5,
    fakes: 1,
    marketAt: sec(270),
    traders: 4,
    hunters: 3,
    icbm: true,
    standing: 12,
    shields: 2,
    patience: sec(20),
  },
};

/** Carré de la distance au-delà de laquelle un derrick serait trop loin de la base. */
const DERRICK_REACH = 60 * 60;

type Phase = 'gather' | 'stage' | 'assault';

const thirsty = (u: Unit): boolean => u.def.engine !== undefined && u.fuel < u.def.engine.range * 0.3;

/** Réservoir qui compte sur les camions-citernes. */
const needsTruck = (b: Building): boolean => b.def.tank !== undefined && b.done && !b.piped;

/** Intérêt d'un bâtiment pour nos bombardiers. */
const BOMB_VALUE: Partial<Record<BuildingKind, number>> = {
  airfield: 11,
  arsenal: 9,
  derrick: 8,
  market: 6,
  barracks: 7,
  pillbox: 7,
  hq: 6,
  radar: 6,
  depot: 5,
  hospital: 4,
  flaktower: 3,
  jamtower: 8,
  sam: 8,
  dronepad: 9,
  heliport: 10,
  satellite: 8,
  silo: 10,
  refinery: 10,
  powerplant: 11,
  datacenter: 12,
  icbm: 18,
  abm: 9,
  fob: 8,
};

/** Intérêt d'un bâtiment pour nos espions. */
const SPY_VALUE: Partial<Record<BuildingKind, number>> = {
  arsenal: 9,
  powerplant: 9,
  datacenter: 10,
  airfield: 8,
  heliport: 8,
  dronepad: 8,
  silo: 8,
  refinery: 8,
  barracks: 7,
  depot: 6,
  market: 5,
  satellite: 5,
  sam: 5,
  jamtower: 5,
  derrick: 4,
  radar: 4,
  hq: 3,
  icbm: 14,
  abm: 8,
  fob: 7,
};

/** Ce que coûte à l'ennemi la perte du courant dans chaque bâtiment. */
const HACK_VALUE: Partial<Record<BuildingKind, number>> = { powerplant: 7, jamtower: 4, sam: 3, datacenter: 3, radar: 1, silo: 1, satellite: 1, dronepad: 1, refinery: 1, icbm: 3, abm: 3 };

/** Qui tient chaque rôle, de la Guerre froide à aujourd'hui. */
const ROLES: Partial<Record<AgeId, { line: UnitKind; mg: UnitKind; at: UnitKind; tank: UnitKind; light: UnitKind; art: UnitKind }>> = {
  3: { line: 'assault', mg: 'gpmg', at: 'rpg', tank: 'tank60', light: 'apc', art: 'rockets' },
  4: { line: 'ranger', mg: 'gpmg', at: 'atgm', tank: 'tank90', light: 'ifv', art: 'rockets' },
  5: { line: 'trooper', mg: 'support', at: 'atgm', tank: 'mbt', light: 'ifv', art: 'spg' },
};
const FIGHTERS: Record<AgeId, UnitKind> = { 1: 'fighter', 2: 'fighter', 3: 'mig', 4: 'jet', 5: 'jet' };
const BOMBERS: Record<AgeId, UnitKind> = { 1: 'bomber', 2: 'bomber', 3: 'striker', 4: 'stealth', 5: 'male' };

const isFighter = (k: UnitKind): boolean => k === 'fighter' || k === 'mig' || k === 'jet';
const isBomber = (k: UnitKind): boolean => k === 'bomber' || k === 'striker' || k === 'stealth' || k === 'male';

/**
 * Joueur artificiel. Il reçoit les mêmes informations qu'un humain (brouillard
 * compris), paie les mêmes prix et n'agit que par des ordres ordinaires.
 */
export class AiBrain {
  private level: Level;
  private rng: Rng;
  private phase: Phase = 'gather';
  private wave: number;
  private force = new Set<EntityId>();
  private forceStart = 0;
  private phaseTick = 0;
  private stageX = 0;
  private stageY = 0;
  /** Bâtiments ennemis déjà repérés. */
  private known = new Map<EntityId, Known>();
  private dugIn = false;
  private garrisoned = 0;
  private garrisonTick = 0;
  private lastDefend = -9999;
  private front: { x: number; y: number } | null = null;
  /** Gisement à explorer avant de pouvoir y construire. */
  private expandTo: { x: number; y: number } | null = null;
  private expandTick = -9999;
  /** Seulement à plus de deux camps. */
  readonly diplomat: Diplomat | null;
  private readonly merchant: Merchant;
  private readonly doom: Doomsday;
  /** Détachement parti couper les routes commerciales de l'ennemi. */
  private hunt = new Set<EntityId>();
  private huntTick = 0;
  private lastAid = -9999;
  private lastCall = -9999;
  /** Pétrole mis de côté pour un bâtiment ou le prochain âge. */
  private oilSaving = 0;
  /** Dernier avion ennemi aperçu. */
  private airSeen = -99999;
  private sortie = -9999;
  /** Dernier drone radio ennemi aperçu. */
  private droneSeen = -99999;
  private age: AgeId;
  private readonly firstAge: AgeId;
  /** Tic du dernier changement d'âge. */
  private agedAt = 0;
  /** Drones déjà perdus au brouillage lors du dernier bilan, et fin du recours à la fibre optique. */
  private jamLosses = 0;
  private fiberUntil = 0;
  private scoutTick = -9999;
  private scouts = 0;
  private scoutLost = -9999;
  /** Tic d'arrivée de chaque espion dans sa cachette. */
  private hidden = new Map<EntityId, number>();
  private spies = 0;
  private spyLost = -9999;
  /** Fantassins débarqués, ou en route pour l'être, dans le dos de l'ennemi. */
  private raid = new Set<EntityId>();
  private raidTick = -9999;
  /** Dernier changement de satellite. */
  private orbitTick = 0;
  /** Leurres : faux chars en service, dernières commandes. */
  private dummies = 0;
  /** Dernier tic où l'acier suffisait pour former un soldat. */
  private fundedAt = 0;
  private dummyTick = 0;
  private fakeTick = 0;

  constructor(
    readonly player: PlayerId,
    difficulty: Difficulty,
    config: GameConfig,
  ) {
    const { seed, players } = config;
    this.diplomat = players.length > 2 ? new Diplomat(player, seed, players.length) : null;
    this.level = LEVELS[difficulty];
    this.merchant = new Merchant(player, this.level.traders);
    this.doom = new Doomsday(player, this.level.icbm ? this.level.patience : null, difficulty !== 'easy');
    this.rng = new Rng(seed * 31 + player * 7919 + 5);
    this.wave = this.level.firstWave;
    this.age = this.firstAge = config.ages?.[0] ?? 1;
  }

  think(w: World): Command[] {
    if (w.tick % this.level.period !== 0) return [];
    if (w.players[this.player].defeated) return [];
    const out: Command[] = [];
    // Quitter une zone visée passe avant tout le reste.
    const own = w.units.filter((u) => u.owner === this.player);
    const away = w.config.icbm ? this.doom.evacuate(w, own, out) : null;
    const mine = away && away.size > 0 ? own.filter((u) => !away.has(u.id)) : own;
    const workers = mine.filter((u) => u.kind === 'worker');
    const bases = w.solid.filter((b) => b.owner === this.player);
    const porter = this.age > 1 ? this.haul(mine, bases, out) : 0;
    const army = mine.filter((u) => u.kind !== 'worker' && !u.def.flight && !u.def.spy && !u.def.mask && !u.def.trader && !u.def.spares && u.id !== porter);
    const spies = mine.filter((u) => u.def.spy);
    const planes = mine.filter((u) => u.def.flight && !u.def.auto);
    if (w.players[this.player].age !== this.age) {
      this.age = w.players[this.player].age;
      this.agedAt = w.tick;
    }
    this.scout(w);
    this.diplomat?.think(w, army.reduce((n, u) => n + u.def.pop, 0), out);
    let saving = this.economy(w, workers, army.length, bases, out);
    saving += this.study(w, workers, army, bases, saving, out);
    this.merchant.think(w, mine, bases, { steel: saving, oil: this.oilSaving, army: army.length, attackedAt: this.lastDefend, workers: workers.length }, out);
    this.recruit(w, workers, army, planes, spies, bases, saving, out);
    if (this.age > 1 && this.level.decoys > 0) this.deceive(w, mine.filter((u) => u.def.mask), out);
    this.command(w, army, bases, out);
    if (planes.length > 0) this.fly(w, planes, bases, out);
    this.airborne(w, army, planes, out);
    if (this.age === 5) this.electronicWar(w, army, planes, bases, out);
    if (this.age >= 4) this.powers(w, army, bases, saving, out);
    if (w.config.icbm) this.doom.fire(w, bases, this.known, w.tick - this.lastDefend < sec(20), this.diplomat?.temper === 'fierce', out);
    if (this.age > 1) this.refuel(army, bases, out);
    if (this.age > 1) this.mend(army, bases, out);
    if (this.level.spies > 0) this.espionage(w, spies, bases, out);
    return out;
  }

  /** Mémorise les bâtiments vus, oublie ceux dont la destruction est constatée. */
  private scout(w: World): void {
    for (const b of w.solid) {
      if (!w.isEnemy(this.player, b.owner)) continue;
      // Comme un joueur, il croit ce qu'il voit : un leurre compte tant qu'il n'est pas reconnu.
      if (exposed(this.player, b)) this.known.delete(b.id);
      else if (canSee(w, this.player, b)) this.known.set(b.id, { x: b.cx, y: b.cy, owner: b.owner, kind: facadeOf(w, this.player, b) });
    }
    // Les silos intercontinentaux n'ont rien de secret.
    if (w.config.icbm) {
      for (const b of this.doom.threats(w)) this.known.set(b.id, { x: b.cx, y: b.cy, owner: b.owner, kind: 'icbm' });
      for (const [id, k] of this.known) if (k.kind === 'icbm' && !w.getBuilding(id)) this.known.delete(id);
    }
    if (w.maxAge > 1) {
      for (const u of w.units) {
        if (!u.def.flight || u.landed || !w.isEnemy(this.player, u.owner) || !canSee(w, this.player, u)) continue;
        if (u.def.radio) this.droneSeen = w.tick;
        else this.airSeen = w.tick;
      }
    }
    const vis = w.players[this.player].vis;
    for (const [id, pos] of this.known) {
      if (!w.getBuilding(id) && vis[w.map.idx(Math.floor(pos.x), Math.floor(pos.y))] === VISIBLE) this.known.delete(id);
    }
  }

  // ------------------------------------------------------------------ économie

  /** Renvoie l'acier à mettre de côté pour le prochain bâtiment. */
  private economy(w: World, workers: Unit[], troops: number, bases: Building[], out: Command[]): number {
    const p = w.players[this.player];
    this.oilSaving = 0;
    const done = (k: BuildingKind): number => bases.filter((b) => b.kind === k && b.done).length;
    const count = (k: BuildingKind): number => bases.filter((b) => b.kind === k).length;

    const busy = new Set<EntityId>();
    for (const u of workers) if (u.orders[0]?.k === 'build') busy.add(u.id);
    const free = workers.filter((u) => !busy.has(u.id));

    // Chantiers abandonnés et réparations.
    for (const b of w.buildings) {
      if (b.owner !== this.player) continue;
      const damaged = b.done && !b.def.passable && !b.def.mask && (b.hp < b.def.hp * 0.75 || b.sabotage > sec(4));
      if (b.done && !damaged) continue;
      if (workers.some((u) => u.orders.some((o) => o.k === 'build' && o.building === b.id))) continue;
      const u = this.closest(free, b.cx, b.cy, 40);
      if (!u) break;
      free.splice(free.indexOf(u), 1);
      out.push({ t: 'assist', units: [u.id], building: b.id });
    }

    // Sapeurs inactifs.
    for (const u of free) {
      if (u.orders.length > 0) continue;
      const node = this.bestNode(w, u, bases);
      if (node) out.push({ t: 'harvest', units: [u.id], node });
    }

    const hq = bases.find((b) => b.kind === 'hq');
    const home = hq ?? bases[0];
    if (!home) return 0;

    const plan: BuildingKind[] = [];
    // Sans flaque libre, un derrick prévu bloquerait tout ce qui suit.
    const wells = w.map.oil.some((o) => w.map.occupied[w.map.idx(o.x, o.y)] === 0 && (o.x + 1 - home.cx) ** 2 + (o.y + 1 - home.cy) ** 2 < DERRICK_REACH);
    if (!hq) plan.push('hq');
    if (count('barracks') < 1 && workers.length >= 7) plan.push('barracks');
    if (wells && count('derrick') < 1 && done('barracks') >= 1) plan.push('derrick');
    if (this.needDepot(w, bases)) plan.push('depot');
    if (count('arsenal') < 1 && done('barracks') >= 1 && w.tick > this.level.arsenalAt) plan.push('arsenal');
    if (count('barracks') < this.level.barracks && workers.length >= 12) plan.push('barracks');
    if (count('hospital') < 1 && count('arsenal') >= 1) plan.push('hospital');
    if (wells && count('derrick') < this.level.derricks && done('arsenal') >= 1) plan.push('derrick');
    if (this.level.fortify && count('pillbox') < 2 && done('arsenal') >= 1) plan.push('pillbox');
    if (count('arsenal') < this.level.arsenals && done('hospital') >= 1) plan.push('arsenal');
    if (count('market') < 1 && done('barracks') >= 1 && w.tick > this.level.marketAt) {
      // Plus d'acier, mais du pétrole à vendre : le marché devient la priorité.
      if (p.steel < 200 && p.oil > 650) plan.unshift('market');
      // Sinon, seulement quand l'acier commence à dépasser ce qu'on sait en faire.
      else if (done('arsenal') >= 1 && p.steel > 600) plan.unshift('market');
    }
    if (p.steel > 700 && count('barracks') < this.level.barracks + 2 && done('barracks') >= 1) plan.push('barracks');

    if (p.age > 1) {
      const raided = w.tick - this.airSeen < sec(240);
      if (raided && count('flaktower') < (this.level.fortify ? 2 : 1)) plan.unshift('flaktower');
      if (count('airfield') < 1 && done('arsenal') >= 1) plan.push('airfield');
      if (count('refinery') < 1 && done('derrick') >= Math.min(2, this.level.derricks) && done('arsenal') >= 1) plan.push('refinery');
      if (this.level.retreat > 0 && count('fob') < 1 && done('airfield') >= 1 && w.units.filter((u) => u.owner === this.player && u.def.engine).length >= 3) plan.push('fob');
      if (this.level.fortify && count('radar') < 1 && done('airfield') >= 1) plan.push('radar');
      if (count('airfield') < this.level.airfields && done('radar') >= 1) plan.push('airfield');
      if (wells && this.level.fortify && count('derrick') < this.level.derricks + (p.age >= 3 ? 2 : 1) && done('airfield') >= 1) plan.push('derrick');
      if (p.age >= 3) {
        if (raided && this.level.fortify && count('sam') < 1) plan.unshift('sam');
        // L'héliport et la station satellite ouvrent aussi les âges suivants.
        const since = w.tick - this.agedAt;
        const add = (k: BuildingKind, urgent: boolean): void => {
          if (count(k) > 0 || done('arsenal') < 1) return;
          if (urgent) plan.unshift(k);
          else plan.push(k);
        };
        if (p.age >= 4) {
          if (this.level.finesse && done('satellite') >= 1) add('silo', since > sec(300));
          add('satellite', (p.age === 4 && w.maxAge > 4) || since > sec(270));
          if (count('satellite') < this.level.stations && done('satellite') >= 1 && done('silo') >= 1 && since > sec(300) && p.steel > 600) plan.push('satellite');
        }
        add('heliport', (p.age === 3 && w.maxAge > 3) || since > sec(180));
        if (w.config.icbm) {
          const silos = this.doom.threats(w);
          // Un silo coûte une armée : il en faut déjà une debout, un front calme, et le dernier âge atteint ou de l'acier en trop.
          const { steel, oil } = BUILDINGS.icbm.cost;
          const calm = w.tick - this.lastDefend > sec(30) && troops >= this.level.standing;
          const late = p.age === w.maxAge && since > sec(silos.length > 0 ? 60 : 150);
          if (this.level.icbm && done('powerplant') >= 1 && workers.length >= 12 && p.oil >= oil && ((calm && late) || p.steel > steel + 250)) add('icbm', true);
          // Le chantier adverse est annoncé : la défense doit être prête avant le missile.
          const want = silos.some((b) => b.done) ? this.level.shields : silos.length > 0 && this.level.fortify ? 1 : 0;
          if (count('abm') < want && done('arsenal') >= 1) plan.unshift('abm');
        }
      }
      if (p.age === 5) {
        if (count('dronepad') < 1 && done('arsenal') >= 1) plan.unshift('dronepad');
        // Rentable à la longue seulement : avec l'acier en trop, mais alors avant le reste.
        if (this.level.data && count('datacenter') < 1 && done('dronepad') >= 1 && workers.length >= 12 && w.tick - this.agedAt > sec(200) && p.steel > 520) plan.unshift('datacenter');
        if (w.tick - this.droneSeen < sec(240) && count('jamtower') < Math.min(1, this.level.jammers) && done('arsenal') >= 1) plan.unshift('jamtower');
      }
    }

    if (this.level.fortify && !this.dugIn && done('barracks') >= 1 && w.tick > this.level.arsenalAt && p.steel > (p.age >= 3 ? 280 : 160)) {
      this.digIn(w, free, home, out);
    }

    // Changer d'âge passe avant les bâtiments de confort.
    const up = w.nextUp(p);
    if (up && hq?.done && p.age < w.maxAge && w.tick > (p.age === 1 || this.agedAt === 0 ? this.level.advanceAt : this.agedAt + this.level.modernAfter * (w.maxAge - this.firstAge > 2 ? 0.55 : 1)) && done(up.requires) >= 1 && !bases.some((b) => b.research > 0)) {
      if (p.steel >= up.cost.steel && p.oil >= up.cost.oil) {
        out.push({ t: 'advance', building: hq.id });
      } else {
        this.oilSaving = up.cost.oil;
        return up.cost.steel;
      }
    }

    const building = bases.filter((b) => !b.done).length;
    // Du courant d'abord, pour ce qui est éteint comme pour ce qui va être construit.
    if (p.age > 1 && done('arsenal') >= 1 && bases.every((b) => b.hack <= 0) && bases.every((b) => b.kind !== 'powerplant' || (b.done && b.sabotage <= 0))) {
      const next = plan.length > 0 && BUILDINGS[plan[0]].boost === undefined ? (BUILDINGS[plan[0]].draw ?? 0) : 0;
      const wip = bases.reduce((n, b) => n + (b.done || b.def.boost !== undefined ? 0 : (b.def.draw ?? 0)), 0);
      if (p.load + wip + next > p.power && (next > 0 || bases.some((b) => b.done && !lit(b)))) plan.unshift('powerplant');
    }
    // Rien d'urgent, et de l'acier d'avance : une fausse batterie devant la base.
    if (p.age >= 3 && this.dugIn && count('dummysam') < this.level.fakes && plan.every((k) => k !== 'sam') && p.steel > 550 && workers.length >= 14 && w.tick - this.lastDefend > sec(30) && w.tick - this.fakeTick > sec(150)) plan.unshift('dummysam');
    if (building >= 2 || plan.length === 0) return 0;
    const kind = plan[0];
    const def = BUILDINGS[kind];
    if (def.requires && done(def.requires) === 0) return 0;
    if (p.steel < def.cost.steel || p.oil < def.cost.oil) {
      this.oilSaving = def.cost.oil;
      return def.cost.steel;
    }
    this.expandTo = null;
    if (kind === 'dummysam') this.fakeTick = w.tick;
    const spot = this.place(w, kind, home, bases);
    if (!spot) {
      this.explore(w, free, out);
      return this.expandTo ? def.cost.steel : 0;
    }
    const builders = this.closestMany(free, spot[0], spot[1], kind === 'hq' ? 5 : def.buildTime > sec(25) ? 3 : 2);
    if (builders.length > 0) {
      out.push({ t: 'build', units: builders.map((u) => u.id), kind, tiles: [spot] });
      for (const u of builders) out.push({ t: 'harvest', units: [u.id], node: this.bestNode(w, u, bases) ?? 0, queue: true });
    }
    return def.cost.steel;
  }

  private bestNode(w: World, u: Unit, bases: Building[]): EntityId | null {
    let best: EntityId | null = null;
    let bestS = Infinity;
    for (const n of w.map.steel) {
      if (n.amount <= 0) continue;
      let drop = Infinity;
      for (const b of bases) {
        if (b.done && (b.kind === 'hq' || b.kind === 'depot')) {
          drop = Math.min(drop, distToRect(n.x + 0.5, n.y + 0.5, b.tx, b.ty, b.def.w, b.def.h));
        }
      }
      if (drop > 14 || (w.config.icbm && this.doom.hot(w, n.x + 0.5, n.y + 0.5))) continue;
      const dx = n.x - u.x;
      const dy = n.y - u.y;
      const s = drop * 3 + Math.sqrt(dx * dx + dy * dy) * 0.4 + (w.harvesters.get(n.id) ?? 0) * 3;
      if (s < bestS) {
        bestS = s;
        best = n.id;
      }
    }
    return best;
  }

  /** Un nouveau dépôt devient utile quand les gisements proches s'épuisent. */
  private needDepot(w: World, bases: Building[]): boolean {
    if (bases.some((b) => b.kind === 'depot' && !b.done)) return false;
    let near = 0;
    for (const n of w.map.steel) {
      if (n.amount <= 0) continue;
      const served = bases.some(
        (b) => (b.kind === 'hq' || b.kind === 'depot') && distToRect(n.x + 0.5, n.y + 0.5, b.tx, b.ty, b.def.w, b.def.h) < 9,
      );
      if (served) near += n.amount;
    }
    return near < 1800;
  }

  private place(w: World, kind: BuildingKind, home: Building, bases: Building[]): [number, number] | null {
    const { map } = w;
    const def = BUILDINGS[kind];
    if (kind === 'derrick') {
      let best: { x: number; y: number } | null = null;
      let bestD = DERRICK_REACH;
      for (const o of map.oil) {
        if (map.occupied[map.idx(o.x, o.y)] !== 0) continue;
        const d = (o.x + 1 - home.cx) ** 2 + (o.y + 1 - home.cy) ** 2;
        if (d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (!best) return null;
      if (canPlace(w, this.player, 'derrick', best.x, best.y)) return [best.x, best.y];
      this.expandTo = best;
      return null;
    }
    let cx = home.cx;
    let cy = home.cy;
    if (kind === 'depot') {
      let bestD = Infinity;
      for (const n of map.steel) {
        if (n.amount < 100) continue;
        if (bases.some((b) => (b.kind === 'hq' || b.kind === 'depot') && distToRect(n.x + 0.5, n.y + 0.5, b.tx, b.ty, b.def.w, b.def.h) < 9)) continue;
        const d = (n.x + 0.5 - home.cx) ** 2 + (n.y + 0.5 - home.cy) ** 2;
        if (d < bestD) {
          bestD = d;
          cx = n.x;
          cy = n.y;
        }
      }
      if (bestD === Infinity) return null;
      if (w.players[this.player].vis[map.idx(Math.floor(cx), Math.floor(cy))] === 0) {
        this.expandTo = { x: cx, y: cy };
        return null;
      }
    } else if (kind === 'pillbox') {
      const f = this.frontPoint(w, home);
      cx = f.x + this.rng.range(-6, 6);
      cy = f.y + this.rng.range(-6, 6);
    } else if (kind === 'fob') {
      // Juste derrière la ligne de défense : l'armée au repos y est réparée sans bouger.
      const f = this.frontPoint(w, home);
      cx = home.cx + (f.x - home.cx) * 0.8;
      cy = home.cy + (f.y - home.cy) * 0.8;
    } else if (kind === 'dummysam') {
      // Sur un flanc, entre la ligne de défense et la base.
      const f = this.frontPoint(w, home);
      const side = this.rng.float() < 0.5 ? 0.5 : -0.5;
      cx = home.cx + (f.x - home.cx) * 0.8 - (f.y - home.cy) * side;
      cy = home.cy + (f.y - home.cy) * 0.8 + (f.x - home.cx) * side;
    }
    const toC = map.size / 2;
    let best: [number, number] | null = null;
    let bestS = Infinity;
    const ahead = kind === 'pillbox' || kind === 'dummysam' || kind === 'fob';
    // Un réservoir relié à un derrick se passe de camions.
    const wells = def.tank && !ahead ? bases.filter((b) => b.done && (b.kind === 'derrick' || b.kind === 'refinery')) : [];
    const R = kind === 'depot' || ahead ? 6 : 16;
    for (let ty = Math.floor(cy) - R; ty <= cy + R; ty++) {
      for (let tx = Math.floor(cx) - R; tx <= cx + R; tx++) {
        if (!canPlace(w, this.player, kind, tx, ty)) continue;
        if (!this.roomy(w, tx, ty, def.w, def.h)) continue;
        const mx = tx + def.w / 2;
        const my = ty + def.h / 2;
        const d = Math.sqrt((mx - cx) ** 2 + (my - cy) ** 2);
        if (kind !== 'depot' && !ahead) {
          if (d < 6) continue;
          // Ne pas gêner la récolte.
          if (map.steel.some((n) => n.amount > 0 && distToRect(n.x + 0.5, n.y + 0.5, tx, ty, def.w, def.h) < 3)) continue;
        }
        const dry = wells.length > 0 && !wells.some((b) => distToRect(b.cx, b.cy, tx, ty, def.w, def.h) <= PIPE_RANGE);
        const s = d + (dry ? 20 : 0) + 0.15 * Math.sqrt((mx - toC) ** 2 + (my - toC) ** 2) + this.rng.float();
        if (s < bestS) {
          bestS = s;
          best = [tx, ty];
        }
      }
    }
    return best;
  }

  /** Envoie un sapeur reconnaître le prochain gisement. */
  private explore(w: World, free: Unit[], out: Command[]): void {
    if (!this.expandTo || w.tick - this.expandTick < sec(30)) return;
    this.expandTick = w.tick;
    const u = this.closest(free, this.expandTo.x, this.expandTo.y, 200);
    if (u) out.push({ t: 'move', units: [u.id], x: this.expandTo.x, y: this.expandTo.y });
  }

  /** Garde un passage d'une case autour de chaque bâtiment. */
  private roomy(w: World, tx: number, ty: number, bw: number, bh: number): boolean {
    for (let y = ty - 1; y <= ty + bh; y++) {
      for (let x = tx - 1; x <= tx + bw; x++) if (!w.map.free(x, y)) return false;
    }
    return true;
  }

  private frontPoint(w: World, home: Building): { x: number; y: number } {
    if (this.front) return this.front;
    // À plusieurs, la ligne de défense fait face au centre : elle couvre deux voisins.
    const enemy = this.diplomat ? null : w.players.find((p) => w.isEnemy(this.player, p.id));
    const e = enemy ? w.map.starts[enemy.id] : { x: w.map.size / 2, y: w.map.size / 2 };
    const dx = e.x + 2 - home.cx;
    const dy = e.y + 2 - home.cy;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const spot = w.map.nearestFree(home.cx + (dx / d) * 15, home.cy + (dy / d) * 15);
    this.front = spot ? { x: spot[0] + 0.5, y: spot[1] + 0.5 } : { x: home.cx, y: home.cy + 4 };
    return this.front;
  }

  /** Creuse une tranchée face à l'ennemi, avec des barbelés devant. */
  private digIn(w: World, free: Unit[], home: Building, out: Command[]): void {
    this.dugIn = true;
    const f = this.frontPoint(w, home);
    let dx = f.x - home.cx;
    let dy = f.y - home.cy;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= d;
    dy /= d;
    const line = (ahead: number, half: number): [number, number][] => {
      const mx = f.x + dx * ahead;
      const my = f.y + dy * ahead;
      return lineTiles(
        Math.floor(mx - dy * half),
        Math.floor(my + dx * half),
        Math.floor(mx + dy * half),
        Math.floor(my - dx * half),
      );
    };
    const crew = this.closestMany(free, f.x, f.y, 4).map((u) => u.id);
    if (crew.length === 0) return;
    out.push({ t: 'build', units: crew, kind: 'trench', tiles: line(1, 4) });
    out.push({ t: 'build', units: crew, kind: w.players[this.player].age >= 3 ? 'mines' : 'wire', tiles: line(5, 4), queue: true });
  }

  /** Faux chars : en ordre lâche devant la ligne de défense, là où l'ennemi les voit en premier. */
  private deceive(w: World, dummies: Unit[], out: Command[]): void {
    this.dummies = dummies.length;
    const home = w.solid.find((b) => b.owner === this.player && b.kind === 'hq') ?? w.solid.find((b) => b.owner === this.player);
    if (!home) return;
    const f = this.frontPoint(w, home);
    const d = Math.sqrt((f.x - home.cx) ** 2 + (f.y - home.cy) ** 2) || 1;
    const dx = (f.x - home.cx) / d;
    const dy = (f.y - home.cy) / d;
    dummies.forEach((u, i) => {
      if (u.orders.length > 0) return;
      const side = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 3.4;
      const ahead = 4.5 + (i % 3) * 1.3;
      const spot = w.map.nearestFree(f.x + dx * ahead - dy * side, f.y + dy * ahead + dx * side);
      if (spot && (spot[0] + 0.5 - u.x) ** 2 + (spot[1] + 0.5 - u.y) ** 2 > 6) out.push({ t: 'move', units: [u.id], x: spot[0] + 0.5, y: spot[1] + 0.5 });
    });
  }

  /** Améliorations : la plus rentable d'abord, selon l'armée du moment. Renvoie l'acier à mettre de côté. */
  private study(w: World, workers: Unit[], army: Unit[], bases: Building[], saving: number, out: Command[]): number {
    const p = w.players[this.player];
    const { studies } = this.level;
    if (w.tick < this.level.studyAt || w.tick - this.lastDefend < sec(25)) return 0;
    if (bases.filter((b) => b.study).length >= studies || workers.length < 10) return 0;
    const pop = (foot: boolean): number => army.reduce((n, u) => n + ((u.def.armor === 'infantry' || u.def.armor === 'cavalry') === foot ? u.def.pop : 0), 0);
    const foot = pop(true);
    const machines = pop(false);
    // L'armée d'abord : une étude ne tire pas, et la première attaque adverse arrive tôt.
    const known = TECH_IDS.reduce((n, t) => n + (p.tech[t] ?? 0), 0);
    if (foot + machines < Math.min(this.level.maxWave, this.level.firstWave + known * 3)) return 0;
    // Acier que chaque niveau devrait rapporter ou épargner d'ici la fin.
    const worth: Record<TechId, number> = {
      mining: workers.length * 22,
      optics: (foot + machines) * 3,
      concrete: bases.length * 14,
      arms: foot * 14,
      vest: foot * 12,
      armor: machines * 17,
      shells: machines * 17,
      engines: machines * 7,
    };
    let best: { b: Building; tech: TechId; steel: number; oil: number } | null = null;
    let bestS = 1;
    for (const tech of TECH_IDS) {
      const next = nextLevel(p, tech);
      if (!next || next.age > p.age || (p.tech[tech] ?? 0) >= studies || bases.some((b) => b.study === tech)) continue;
      const b = bases.find((x) => x.kind === TECHS[tech].at && x.done && !x.study);
      if (!b) continue;
      const s = worth[tech] / (next.cost.steel + 2 * next.cost.oil);
      if (s <= bestS) continue;
      bestS = s;
      best = { b, tech, steel: next.cost.steel, oil: next.cost.oil };
    }
    if (!best) return 0;
    if (p.steel - saving >= best.steel && p.oil - this.oilSaving >= best.oil) out.push({ t: 'study', building: best.b.id, tech: best.tech });
    else if (bestS < 1.4) return 0;
    this.oilSaving += best.oil;
    return best.steel;
  }

  // ------------------------------------------------------------------ recrutement

  private recruit(w: World, workers: Unit[], army: Unit[], planes: Unit[], spies: Unit[], bases: Building[], saving: number, out: Command[]): void {
    const p = w.players[this.player];
    let steel = p.steel;
    let oil = p.oil;
    let men = p.men;
    // Des appareils cloués au sol : leur laisser de quoi faire le plein.
    if (planes.some((u) => u.dry)) oil -= 20;
    const queued = (k: UnitKind): number =>
      bases.reduce((n, b) => n + b.queue.filter((q) => q.kind === k).length, 0);
    // Les hommes manquent avant l'acier : en garder pour les canons et les chars.
    const heavy = bases.some((b) => b.kind === 'arsenal' && b.done) ? 6 : 0;
    const order = (b: Building, kind: UnitKind, reserve: number): boolean => {
      const c = UNITS[kind].cost;
      const keep = b.kind === 'barracks' ? heavy : 0;
      if (steel - reserve < c.steel || oil - this.oilSaving < c.oil || men - keep < c.men) return false;
      steel -= c.steel;
      oil -= c.oil;
      men -= c.men;
      out.push({ t: 'train', building: b.id, kind });
      return true;
    };

    const hq = bases.find((b) => b.kind === 'hq' && b.done);
    if (hq) {
      if (workers.length + queued('worker') < this.level.workers && hq.queue.length < 2) order(hq, 'worker', 0);
      if (!hq.rally) {
        const n = w.map.steel.find((s) => s.amount > 0 && distToRect(s.x + 0.5, s.y + 0.5, hq.tx, hq.ty, 4, 4) < 8);
        if (n) out.push({ t: 'rally', building: hq.id, x: n.x, y: n.y, node: n.id });
      }
    }

    const has = (k: UnitKind): number => army.filter((u) => u.kind === k).length + queued(k);
    const armor = w.units.some((u) => u.def.armor === 'vehicle' && w.isEnemy(this.player, u.owner) && canSee(w, this.player, u) && !exposed(this.player, u));
    const home = hq ?? bases[0];
    const modern = p.age > 1;
    const roles = ROLES[p.age];
    const raided = w.tick - this.airSeen < sec(240);
    // Guerre mécanisée : l'arsenal se sert avant les casernes, qui lui laissent de quoi payer le prochain engin.
    const weight = (infantry: boolean): number =>
      army.reduce((n, u) => n + ((u.def.armor === 'infantry') === infantry ? u.def.pop : 0), 0) +
      bases.reduce((n, b) => n + b.queue.reduce((m, q) => m + (!UNITS[q.kind].flight && (UNITS[q.kind].armor === 'infantry') === infantry ? UNITS[q.kind].pop : 0), 0), 0);
    const foot = modern ? weight(true) : 0;
    const machines = modern ? weight(false) : 0;
    const shops = modern ? [...bases].sort((a, b) => Number(b.kind === 'arsenal') - Number(a.kind === 'arsenal') || a.id - b.id) : bases;
    let tankFund = 0;
    const engines = army.filter((u) => u.def.engine).length;
    const tankers = w.units.filter((u) => u.owner === this.player && u.def.tanker).length + queued('truck');
    const spares = w.units.filter((u) => u.owner === this.player && u.def.spares).length + queued('spares');
    const trucks = (engines >= 2 ? Math.min(this.level.trucks, Math.ceil(engines / 6)) : 0) + (bases.some(needsTruck) ? 1 : 0);
    for (const b of shops) {
      if (!b.done || b.kind === 'hq' || b.kind === 'market' || b.def.trains.length === 0) continue;
      if (b.kind === 'fob') {
        if (spares < 1) order(b, 'spares', 0);
        continue;
      }
      if (!b.rally && home && !b.def.stands) {
        const f = this.frontPoint(w, home);
        out.push({ t: 'rally', building: b.id, x: f.x, y: f.y });
      }
      if (b.queue.length >= this.level.depth) continue;
      if (!b.def.stands && army.length >= Math.min(this.wave, this.level.maxWave) + this.level.spare) continue;
      // Garder une petite armée même quand on économise pour construire.
      const reserve = army.length < 4 ? 0 : saving;
      if (b.kind === 'airfield') {
        const parked = planes.filter((u) => u.home === b.id).length + b.queue.length;
        if (parked >= b.def.stands!.length || (army.length < 6 && !raided)) continue;
        const sum = (is: (k: UnitKind) => boolean): number =>
          planes.filter((u) => is(u.kind)).length + bases.reduce((n, x) => n + x.queue.filter((q) => is(q.kind)).length, 0);
        const fighters = sum(isFighter);
        const bombers = sum(isBomber);
        if (fighters < this.level.fighters && (fighters <= bombers || raided)) order(b, FIGHTERS[p.age], reserve);
        else if (bombers < this.level.bombers) order(b, BOMBERS[p.age], reserve);
      } else if (b.kind === 'heliport') {
        const lifters = planes.filter((u) => u.def.seats).length + queued('lifter');
        const flying = planes.filter((u) => u.def.flight!.hover && u.def.weapon).length + b.queue.length;
        if (flying > 0 && army.length >= 14 && lifters < this.level.lifters && this.dropZone(w, { x: b.cx, y: b.cy }) && planes.filter((u) => u.home === b.id).length + b.queue.length < b.def.stands!.length) order(b, 'lifter', reserve);
        else if (army.length >= 6 && flying < Math.min(this.level.helis, b.def.stands!.length)) order(b, p.age === 3 ? 'heli' : 'gunship', reserve);
      } else if (b.kind === 'dronepad') {
        const count = (k: UnitKind): number => planes.filter((u) => u.kind === k && (u.landed || k === 'recon')).length + queued(k);
        if (planes.filter((u) => u.home === b.id).length + b.queue.length >= b.def.stands!.length) continue;
        if (count('recon') < this.level.scouts) {
          if (w.tick - this.scoutLost > sec(40)) order(b, 'recon', 0);
        } else if (army.length >= 6 && count('kamikaze') < this.level.swarm) order(b, 'kamikaze', reserve);
      } else if (b.kind === 'barracks' && army.length >= this.level.firstWave && spies.length + queued('spy') < this.level.spies && w.tick > this.level.peace + sec(150) && w.tick - this.spyLost > sec(100) && order(b, 'spy', reserve)) {
        continue;
      } else if (b.kind === 'arsenal' && modern && tankers < trucks && order(b, 'truck', 0)) {
        continue;
      } else if (b.kind === 'arsenal' && modern && army.length >= 8 && w.tick - this.dummyTick > sec(25) && this.dummies + queued('dummy') < this.level.decoys && b.queue.length === 0 && order(b, 'dummy', reserve + 320)) {
        this.dummyTick = w.tick;
        continue;
      } else if (roles && b.kind === 'barracks') {
        if (foot > 30 && machines < foot * 0.7) continue;
        const troops = has(roles.line);
        let kind = roles.line;
        if (has(roles.at) < troops * (armor ? 0.6 : 0.15)) kind = roles.at;
        else if (has(roles.mg) < troops * 0.35) kind = roles.mg;
        else if (raided && has('manpads') < Math.min(2, troops * 0.25)) kind = 'manpads';
        else if (p.age === 5 && has('operator') < troops * this.level.pilots) kind = 'operator';
        else if (p.age === 4 && this.level.finesse && has('sniper') < troops * 0.15) kind = 'sniper';
        if (!order(b, kind, reserve + tankFund) && kind !== roles.line && men > 14 && troops < 10) order(b, roles.line, reserve + tankFund);
      } else if (roles) {
        const drones = p.age === 5 && w.tick - this.droneSeen < sec(240);
        const tanks = has('mbt') + has('tank90') + has('tank60') + has('medium') + has('heavy') * 1.5;
        const guns = has('spg') + has('rockets') + has('howitzer');
        const robots = p.age === 5 ? this.level.robots : 0;
        let kind = roles.tank;
        // Un brouilleur ou un antiaérien ne sert que s'il a des blindés à couvrir.
        if (drones && has('jammer') < Math.min(this.level.jammers, tanks * 0.5)) kind = 'jammer';
        else if ((raided || drones) && has('aav') + has('flak') < Math.min(this.level.fortify ? 2 : 1, 1 + tanks * 0.25)) kind = 'aav';
        else if (tanks >= 1 && has('apc') + has('ifv') < tanks * 0.6) kind = roles.light;
        else if (guns < tanks * 0.5) kind = roles.art === 'rockets' && p.age === 4 && has('rockets') > has('spg') ? 'spg' : roles.art;
        else if (has('robot') < Math.min(robots, tanks * 1.5)) kind = 'robot';
        // Quand les hommes manquent, les robots prennent le relais.
        if (men < 6 && has('robot') < robots * 2) kind = 'robot';
        if (!order(b, kind, reserve) && foot >= 10 && machines < foot && oil >= UNITS[kind].cost.oil) tankFund = UNITS[kind].cost.steel;
      } else if (modern && b.kind === 'barracks') {
        // Trop de fantassins pour trop peu de blindés : garder la place et les hommes.
        if (foot > 40 && machines < foot * 0.6) continue;
        const troops = has('soldier');
        let kind: UnitKind = 'soldier';
        if (has('bazooka') < troops * (armor ? 0.7 : 0.2)) kind = 'bazooka';
        else if (has('lmg') < troops * 0.35) kind = 'lmg';
        if (!order(b, kind, reserve + tankFund) && kind !== 'soldier' && men > 14 && troops < 10) order(b, 'soldier', reserve + tankFund);
      } else if (modern) {
        const tanks = has('medium') + has('heavy') * 1.5;
        let kind: UnitKind = 'medium';
        if (raided && has('flak') < (this.level.fortify ? 2 : 1)) kind = 'flak';
        else if (has('car') < 1) kind = 'car';
        else if (tanks >= 2 && has('halftrack') < this.level.halftracks) kind = 'halftrack';
        else if (has('howitzer') + has('gun') < tanks * 0.6) kind = 'howitzer';
        else if (tanks >= 3 && has('heavy') < this.level.heavies) kind = 'heavy';
        if (!order(b, kind, reserve) && foot >= 10 && machines < foot && oil >= UNITS[kind].cost.oil) tankFund = UNITS[kind].cost.steel;
      } else if (b.kind === 'barracks') {
        const rifles = has('rifle');
        let kind: UnitKind = 'rifle';
        if (has('mg') < rifles * 0.35) kind = 'mg';
        else if (has('cavalry') < 1 + rifles * 0.12) kind = 'cavalry';
        if (!order(b, kind, reserve) && kind !== 'rifle' && men > 14) order(b, 'rifle', reserve);
      } else {
        const kind: UnitKind = has('tank') * (armor ? 1.2 : 1) <= has('gun') ? 'tank' : 'gun';
        if (!order(b, kind, reserve) && kind === 'tank' && has('gun') < 3) order(b, 'gun', reserve);
      }
    }
  }

  // ------------------------------------------------------------------ armée

  private command(w: World, army: Unit[], bases: Building[], out: Command[]): void {
    const home = bases.find((b) => b.kind === 'hq') ?? bases[0];
    if (!home) return;
    const front = this.frontPoint(w, home);
    if (w.players[this.player].steel >= 80) this.fundedAt = w.tick;
    const dip = this.diplomat;
    if (dip && dip.foe === null && this.phase !== 'gather') {
      // Plus personne à combattre pour l'instant : retour à la base.
      const away = army.filter((u) => this.force.has(u.id)).map((u) => u.id);
      if (away.length > 0) out.push({ t: 'move', units: away, x: front.x, y: front.y });
      this.force.clear();
      this.phase = 'gather';
      this.garrisoned = 0;
    }
    for (const id of this.hunt) if (!army.some((u) => u.id === id && u.orders.length > 0)) this.hunt.delete(id);
    const reserve = army.filter((u) => !this.force.has(u.id) && !this.raid.has(u.id) && !this.hunt.has(u.id));
    const force = army.filter((u) => this.force.has(u.id));

    // Défense : toute menace armée près de nos bâtiments.
    let threat: Unit | null = null;
    let threats = 0;
    for (const u of w.units) {
      if (u.def.flight || u.def.spy || !w.isEnemy(this.player, u.owner) || !canSee(w, this.player, u) || exposed(this.player, u)) continue;
      if (!bases.some((b) => distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < 11)) continue;
      threats += UNITS[guiseOf(w, this.player, u)].pop;
      if (!threat || u.kind !== 'worker') threat = u;
    }
    if (threat && w.tick - this.lastDefend > sec(3)) {
      this.lastDefend = w.tick;
      let ids = reserve.map((u) => u.id);
      const power = reserve.reduce((n, u) => n + u.def.pop, 0);
      if (power < threats && this.phase === 'stage') ids = army.map((u) => u.id);
      if (ids.length > 0) out.push({ t: 'move', units: ids, x: threat.x, y: threat.y, attack: true });
      this.garrisoned = 0;
      if (dip && threats > power * 1.5 && w.tick - this.lastCall > sec(90) && w.players.some((p) => p.id !== this.player && !p.defeated && w.isAlly(this.player, p.id))) {
        this.lastCall = w.tick;
        out.push({ t: 'signal', kind: 'help', x: threat.x, y: threat.y });
      }
    }

    if (this.phase === 'gather') {
      // De retour au camp, tout le monde descend.
      const home = reserve.filter((u) => u.cargo.length > 0 && u.orders.length === 0 && !u.target && w.tick - this.phaseTick > sec(4)).map((u) => u.id);
      if (home.length > 0) out.push({ t: 'unload', units: home });
      const aid = !threat && dip !== null && this.aidAlly(w, dip, reserve, out);
      if (!threat && !aid) this.ambush(w, reserve, front, out);
      if (!threat && !aid) this.garrison(w, reserve, front, out);
      const size = reserve.reduce((n, u) => n + u.def.pop, 0);
      const heavies = reserve.filter((u) => u.def.armor === 'gun' || u.def.armor === 'vehicle' || (u.def.armor === 'light' && !u.def.tanker)).length;
      // À effectif plein, attendre davantage ne sert plus à rien.
      const me = w.players[this.player];
      const crowded = me.pop >= MAX_POP - 6;
      // Plus d'acier, plus de renforts : autant jouer son va-tout que d'attendre indéfiniment.
      const broke = w.tick - this.fundedAt > sec(100) && w.tick > this.level.peace;
      // En 1914, un assaut précoce de fusiliers peut réussir. Face aux mitrailleuses de 1936, non.
      const early = me.age === 1 && w.tick < this.level.arsenalAt + sec(90);
      // Face aux drones et aux blindés modernes, l'infanterie seule se fait décimer.
      const ready = me.age >= 3 && this.level.fortify ? heavies >= (this.level.combined ? 4 : 3) || crowded : !this.level.combined || early || heavies >= 3 || crowded;
      if (dip) {
        // Un allié a désigné une cible : partir sans attendre la vague complète.
        const eager = dip.strike !== null && size >= Math.max(6, Math.min(this.wave, this.level.maxWave) * 0.55);
        const full = (ready && w.tick > this.level.peace && size >= Math.min(this.wave, this.level.maxWave)) || (broke && size >= 3);
        if (!threat && !aid && dip.foe !== null && (eager || full)) this.launch(w, reserve, front, out);
        return;
      }
      if (!threat && ((ready && w.tick > this.level.peace && size >= Math.min(this.wave, this.level.maxWave)) || (broke && size >= 3))) {
        this.launch(w, reserve, front, out);
      }
      return;
    }

    if (force.length === 0 || force.length < this.forceStart * 0.3) {
      // Vague brisée : repli et préparation d'une attaque plus forte.
      if (force.length > 0) out.push({ t: 'move', units: force.map((u) => u.id), x: front.x, y: front.y });
      this.force.clear();
      this.phase = 'gather';
      this.wave += this.level.waveGrowth;
      this.garrisoned = 0;
      return;
    }

    this.convoy(force, out);
    if (this.phase === 'stage') {
      const arrived = force.filter((u) => (u.x - this.stageX) ** 2 + (u.y - this.stageY) ** 2 < 81).length;
      const waited = w.tick - this.phaseTick;
      if (arrived >= force.length * 0.75 || waited > sec(75)) {
        this.phase = 'assault';
        this.phaseTick = w.tick;
        const lead = force.filter((u) => u.cargo.length === 0 && !u.inside);
        this.assault(w, lead.length > 0 ? lead : force, out);
        return;
      }
      return;
    }
    const idle = force.filter((u) => u.orders.length === 0 && !u.target && !u.returning && !u.inside && u.cargo.length === 0);
    if (idle.length > force.length * 0.4) this.assault(w, idle, out);
    // Les renforts rejoignent l'assaut par paquets.
    if (reserve.length >= 8 && !threat) {
      for (const u of reserve) this.force.add(u.id);
      this.forceStart = Math.max(this.forceStart, force.length + reserve.length);
      this.assault(w, reserve, out);
    }
  }

  /** Secourt un allié attaqué, à sa demande ou dès que l'attaque est visible. */
  private aidAlly(w: World, dip: Diplomat, reserve: Unit[], out: Command[]): boolean {
    if (reserve.length === 0) return false;
    let spot: { x: number; y: number } | null = dip.help;
    if (!spot) {
      const friends = w.solid.filter((b) => b.owner !== this.player && w.isAlly(this.player, b.owner));
      if (friends.length === 0 || reserve.length < 4) return false;
      let pop = 0;
      for (const u of w.units) {
        if (u.kind === 'worker' || u.def.flight || !w.isEnemy(this.player, u.owner) || !canSee(w, this.player, u) || exposed(this.player, u)) continue;
        if (!friends.some((b) => distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < 9)) continue;
        pop += UNITS[guiseOf(w, this.player, u)].pop;
        spot ??= u;
      }
      if (pop < 4 || !spot) return false;
    }
    if (w.tick - this.lastAid > sec(6)) {
      this.lastAid = w.tick;
      this.garrisoned = 0;
      out.push({ t: 'move', units: reserve.map((u) => u.id), x: spot.x, y: spot.y, attack: true });
    }
    return true;
  }

  /** Sans camion pour s'en occuper, un véhicule de réserve presque à sec rentre faire le plein. */
  private refuel(army: Unit[], bases: Building[], out: Command[]): void {
    if (army.some((u) => u.def.tanker && !u.returning)) return;
    for (const u of army) {
      if (!thirsty(u) || this.force.has(u.id) || u.orders.length > 0) continue;
      let best: Building | null = null;
      let bestD = Infinity;
      for (const b of bases) {
        if (!b.def.station || !b.done) continue;
        const d = distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      if (best && bestD > 2) out.push({ t: 'move', units: [u.id], x: best.cx, y: best.cy });
    }
  }

  /** Un camion-citerne reste à l'arrière pour les réservoirs sans derrick. Il se débrouille seul : il suffit de ne pas l'emmener à l'assaut. */
  private haul(mine: Unit[], bases: Building[], out: Command[]): EntityId {
    if (!bases.some(needsTruck)) return 0;
    const u = mine.find((x) => x.def.tanker);
    const home = bases.find((b) => b.kind === 'hq') ?? bases[0];
    if (!u) return 0;
    if (u.orders.length === 0 && !u.target && !u.returning && (u.guardX - home.cx) ** 2 + (u.guardY - home.cy) ** 2 > 18 * 18) out.push({ t: 'move', units: [u.id], x: home.cx, y: home.cy });
    return u.id;
  }

  /** Les véhicules trop abîmés quittent l'assaut pour la base avancée. */
  private mend(army: Unit[], bases: Building[], out: Command[]): void {
    const b = bases.find((x) => x.kind === 'fob' && x.done && x.sabotage <= 0 && x.parts >= 10);
    if (!b) return;
    for (const u of army) {
      if (!mendable(u) || u.def.tanker || u.cargo.length > 0 || u.hp > u.def.hp * this.level.retreat) continue;
      if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < FOB_RANGE - 1) continue;
      const o = u.orders[0];
      if (o?.k === 'move' && !o.attack && (o.x - b.cx) ** 2 + (o.y - b.cy) ** 2 < 36) continue;
      this.force.delete(u.id);
      this.hunt.delete(u.id);
      const d = Math.sqrt((u.x - b.cx) ** 2 + (u.y - b.cy) ** 2) || 1;
      out.push({ t: 'move', units: [u.id], x: b.cx + ((u.x - b.cx) / d) * 3, y: b.cy + ((u.y - b.cy) / d) * 3 });
    }
  }

  private garrison(w: World, reserve: Unit[], front: { x: number; y: number }, out: Command[]): void {
    const loose = reserve.filter((u) => u.orders.length === 0 && !u.target && !u.returning && !u.inside && !thirsty(u));
    if (loose.length === 0 || (w.config.icbm && this.doom.hot(w, front.x, front.y))) return;
    if (Math.abs(reserve.length - this.garrisoned) < 3 && w.tick - this.garrisonTick < sec(25)) return;
    const far = loose.some((u) => (u.x - front.x) ** 2 + (u.y - front.y) ** 2 > 64);
    if (!far && Math.abs(reserve.length - this.garrisoned) < 3) return;
    this.garrisoned = reserve.length;
    this.garrisonTick = w.tick;
    let trench: [number, number] | null = null;
    for (let dy = -6; dy <= 6 && !trench; dy++) {
      for (let dx = -6; dx <= 6 && !trench; dx++) {
        const x = Math.floor(front.x) + dx;
        const y = Math.floor(front.y) + dy;
        if (w.map.inside(x, y) && w.map.overlay[w.map.idx(x, y)] === OVERLAY_TRENCH) trench = [x, y];
      }
    }
    const foot = loose.filter((u) => u.def.armor === 'infantry').map((u) => u.id);
    const rest = loose.filter((u) => u.def.armor !== 'infantry').map((u) => u.id);
    if (trench && foot.length > 0) {
      out.push({ t: 'move', units: foot, x: trench[0] + 0.5, y: trench[1] + 0.5 });
      if (rest.length > 0) out.push({ t: 'move', units: rest, x: front.x, y: front.y });
    } else {
      out.push({ t: 'move', units: loose.map((u) => u.id), x: front.x, y: front.y });
    }
  }

  /** Quelques unités rapides vont couper la route commerciale d'un ennemi dont le marché est connu. */
  private ambush(w: World, reserve: Unit[], front: { x: number; y: number }, out: Command[]): void {
    const n = this.level.hunters;
    if (n === 0 || w.tick < this.huntTick || reserve.length < 10) return;
    this.huntTick = w.tick + sec(20);
    const market = [...this.known.values()].find((b) => b.kind === 'market' && w.isEnemy(this.player, b.owner));
    if (!market) return;
    const near = (p: { x: number; y: number }): number => (p.x - market.x) ** 2 + (p.y - market.y) ** 2;
    const post = [...w.map.posts].sort((a, b) => near(a) - near(b))[0];
    if (!post) return;
    this.huntTick = w.tick + sec(130);
    const team = reserve
      .filter((u) => u.def.weapon && !u.def.escort && u.def.weapon.setup === 0 && u.cargo.length === 0 && !u.inside && !thirsty(u))
      .sort((a, b) => b.def.speed - a.def.speed || a.id - b.id)
      .slice(0, n);
    if (team.length < n) return;
    const units = team.map((u) => u.id);
    for (const id of units) this.hunt.add(id);
    // Un tour du côté du marché, puis retour.
    const mx = post.x + (market.x - post.x) * 0.3;
    const my = post.y + (market.y - post.y) * 0.3;
    out.push({ t: 'move', units, x: post.x + 0.5, y: post.y + 0.5, attack: true });
    out.push({ t: 'move', units, x: mx, y: my, attack: true, queue: true });
    out.push({ t: 'move', units, x: post.x + 0.5, y: post.y + 0.5, attack: true, queue: true });
    out.push({ t: 'move', units, x: front.x, y: front.y, queue: true });
  }

  private launch(w: World, units: Unit[], front: { x: number; y: number }, out: Command[]): void {
    this.force = new Set(units.map((u) => u.id));
    this.forceStart = units.length;
    this.phase = 'stage';
    this.phaseTick = w.tick;
    const t = this.pickTarget(w, front.x, front.y);
    const dx = t.x - front.x;
    const dy = t.y - front.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const go = Math.max(0, d - 20);
    const spot = w.map.nearestFree(front.x + (dx / d) * go, front.y + (dy / d) * go);
    this.stageX = spot ? spot[0] + 0.5 : front.x;
    this.stageY = spot ? spot[1] + 0.5 : front.y;
    const mounted = this.level.mounted ? this.mount(units, out) : new Set<EntityId>();
    const walk = units.filter((u) => !mounted.has(u.id)).map((u) => u.id);
    if (walk.length > 0) out.push({ t: 'move', units: walk, x: this.stageX, y: this.stageY, attack: true });
    // Pour ceux qui n'auraient pas pu monter.
    const riders = units.filter((u) => mounted.has(u.id) && !u.def.seats).map((u) => u.id);
    if (riders.length > 0) out.push({ t: 'move', units: riders, x: this.stageX, y: this.stageY, attack: true, queue: true });
  }

  /** Plus rapides, les blindés chargés de soldats suivent le gros de la troupe au lieu d'arriver seuls au contact. */
  private convoy(force: Unit[], out: Command[]): void {
    const idle = force.filter((u) => u.cargo.length > 0 && u.orders.length === 0 && !u.target);
    if (idle.length === 0) return;
    const pack = force.filter((u) => u.cargo.length === 0 && !u.inside && !u.def.tanker && u.orders[0]?.k !== 'board');
    if (pack.length === 0) {
      out.push({ t: 'move', units: idle.map((u) => u.id), x: this.stageX, y: this.stageY, attack: true });
      return;
    }
    const x = pack.reduce((n, u) => n + u.x, 0) / pack.length;
    const y = pack.reduce((n, u) => n + u.y, 0) / pack.length;
    const late = idle.filter((u) => (u.x - x) ** 2 + (u.y - y) ** 2 > 16).map((u) => u.id);
    if (late.length > 0) out.push({ t: 'move', units: late, x, y, attack: true });
  }

  /** Remplit les blindés avec les fantassins les plus proches. Renvoie ceux qui embarquent et leurs véhicules. */
  private mount(units: Unit[], out: Command[]): Set<EntityId> {
    const all = new Set<EntityId>();
    const cars = units.filter((u) => u.def.seats && !thirsty(u) && u.cargo.length < u.def.seats);
    let foot = units.filter((u) => canRide(u) && !u.inside && u.kind !== 'worker' && u.def.weapon !== null && u.def.weapon.range <= 8);
    // La moitié au plus : les chars ont besoin d'infanterie à leurs côtés.
    let left = Math.floor(foot.length / 2);
    for (const c of cars) {
      const crew = this.closestMany(foot, c.x, c.y, Math.min(left, c.def.seats! - c.cargo.length)).filter((u) => (u.x - c.x) ** 2 + (u.y - c.y) ** 2 < 150);
      if (crew.length < 2) continue;
      left -= crew.length;
      out.push({ t: 'board', units: crew.map((u) => u.id), carrier: c.id });
      all.add(c.id);
      for (const u of crew) all.add(u.id);
      foot = foot.filter((u) => !all.has(u.id));
    }
    return all;
  }

  /** Pendant l'assaut, un hélicoptère dépose des renforts près d'un bâtiment isolé. */
  private airborne(w: World, army: Unit[], planes: Unit[], out: Command[]): void {
    const men = army.filter((u) => this.raid.has(u.id));
    this.raid = new Set(men.map((u) => u.id));
    // Une fois au sol, de bâtiment en bâtiment.
    const idle = men.filter((u) => !u.inside && u.orders.length === 0 && !u.target);
    if (idle.length > 0 && w.tick - this.raidTick > sec(3)) this.assault(w, idle, out);
    const lifter = planes.find((u) => u.def.seats && u.landed && u.rearm === 0 && u.orders.length === 0 && u.hp >= u.def.hp * 0.7);
    if (!lifter) return;
    if (lifter.cargo.length > 0) {
      out.push({ t: 'unload', units: [lifter.id] });
      return;
    }
    // Seulement une fois l'assaut engagé, quand l'armée ennemie est occupée ailleurs.
    if (this.phase !== 'assault' || w.tick - this.phaseTick < sec(8) || men.length > 3 || w.tick - this.raidTick < sec(100)) return;
    const foot = army.filter((u) => canRide(u) && !u.inside && !u.target && u.def.weapon !== null && u.def.weapon.range <= 8 && !this.raid.has(u.id) && (u.x - lifter.x) ** 2 + (u.y - lifter.y) ** 2 < 900);
    if (foot.length < 5 || army.length < 14) return;
    const spot = this.dropZone(w, lifter);
    if (!spot) return;
    const crew = this.closestMany(foot, lifter.x, lifter.y, lifter.def.seats!).map((u) => u.id);
    for (const id of crew) {
      this.raid.add(id);
      this.force.delete(id);
    }
    this.raidTick = w.tick;
    out.push({ t: 'board', units: crew, carrier: lifter.id });
    // Par les côtés : au-dessus du front, il serait abattu.
    const via = this.flank(w, lifter, spot);
    if (via) out.push({ t: 'move', units: [lifter.id], x: via.x, y: via.y, queue: true });
    out.push({ t: 'unload', units: [lifter.id], x: spot.x, y: spot.y, queue: true });
  }

  /** Lieu de débarquement : derrière un bâtiment ennemi à l'écart des autres, loin de ce qui peut abattre l'hélicoptère. */
  private dropZone(w: World, from: { x: number; y: number }): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestS = 0;
    const S = w.map.size;
    for (const k of this.known.values()) {
      const value = BOMB_VALUE[k.kind];
      if (!value || k.kind === 'pillbox' || k.kind === 'hq' || !w.isEnemy(this.player, k.owner)) continue;
      const dx = k.x - from.x;
      const dy = k.y - from.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const spot = w.map.nearestFree(Math.min(S - 3, Math.max(3, k.x + (dx / d) * 6)), Math.min(S - 3, Math.max(3, k.y + (dy / d) * 6)));
      if (!spot) continue;
      let s = value + 2;
      for (const f of this.known.values()) {
        const d2 = (f.x - spot[0]) ** 2 + (f.y - spot[1]) ** 2;
        if (d2 < 200) s -= f.kind === 'hq' ? 6 : 1.5;
        if ((f.kind === 'flaktower' || f.kind === 'sam') && d2 < 225) s -= 20;
        else if (f.kind === 'pillbox' && d2 < 81) s -= 4;
      }
      if (s > bestS) {
        bestS = s;
        best = { x: spot[0] + 0.5, y: spot[1] + 0.5 };
      }
    }
    return best;
  }

  private assault(w: World, units: Unit[], out: Command[]): void {
    let mx = 0;
    let my = 0;
    for (const u of units) {
      mx += u.x;
      my += u.y;
    }
    const t = this.pickTarget(w, mx / units.length, my / units.length);
    out.push({ t: 'move', units: units.map((u) => u.id), x: t.x, y: t.y, attack: true });
  }

  /** Bâtiment ennemi connu le plus proche, sinon la base adverse, sinon l'inconnu. */
  private pickTarget(w: World, x: number, y: number): { x: number; y: number } {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    const dip = this.diplomat;
    if (dip?.strike) {
      // Cible désignée par un allié, tant qu'on n'y est pas arrivé.
      const s = dip.strike;
      if ((s.x - x) ** 2 + (s.y - y) ** 2 > 64) return { x: s.x, y: s.y };
      dip.strike = null;
    }
    for (const pos of this.known.values()) {
      if (!w.isEnemy(this.player, pos.owner)) continue;
      let d = ((pos.x - x) ** 2 + (pos.y - y) ** 2) * (dip && pos.owner !== dip.foe ? 4 : 1);
      // Faire taire un silo d'abord, mais pas en traversant des retombées.
      if (pos.kind === 'icbm') d *= 0.4;
      if (w.config.icbm && this.doom.hot(w, pos.x, pos.y)) d = d * 4 + 400;
      if (d < bestD) {
        bestD = d;
        best = pos;
      }
    }
    if (best) return best;
    const vis = w.players[this.player].vis;
    const rivals = dip ? [...w.players].sort((a, b) => Number(b.id === dip.foe) - Number(a.id === dip.foe) || a.id - b.id) : w.players;
    for (const p of rivals) {
      if (!w.isEnemy(this.player, p.id) || p.defeated) continue;
      const s = w.map.starts[p.id];
      if (vis[w.map.idx(s.x + 2, s.y + 2)] < EXPLORED) return { x: s.x + 2, y: s.y + 2 };
    }
    for (let k = 0; k < 40; k++) {
      const rx = this.rng.int(w.map.size);
      const ry = this.rng.int(w.map.size);
      if (vis[w.map.idx(rx, ry)] !== VISIBLE && w.map.free(rx, ry)) return { x: rx + 0.5, y: ry + 0.5 };
    }
    return { x: w.map.size / 2, y: w.map.size / 2 };
  }

  // ------------------------------------------------------------------ aviation

  private fly(w: World, planes: Unit[], bases: Building[], out: Command[]): void {
    const ready = planes.filter((u) => u.landed && u.rearm === 0 && u.orders.length === 0 && u.hp >= u.def.hp * 0.5);
    const bombers = ready.filter((u) => isBomber(u.kind));
    const fighters = ready.filter((u) => isFighter(u.kind));
    const fleet = planes.filter((u) => isBomber(u.kind)).length;
    // Frapper groupé, pour ne pas offrir les bombardiers un par un à la défense.
    if (bombers.length > 0 && bombers.length >= Math.min(fleet, 3)) {
      const target = this.bombTarget(w, bases);
      if (target) {
        out.push({ t: 'attack', units: bombers.map((u) => u.id), target: target.id });
        const escort = fighters.slice(0, Math.ceil(fighters.length / 2)).map((u) => u.id);
        if (escort.length > 0) out.push({ t: 'move', units: escort, x: target.x, y: target.y });
        this.sortie = w.tick;
        return;
      }
    }
    const helis = ready.filter((u) => u.def.flight!.hover && u.def.weapon);
    if (helis.length > 0) {
      const menace = this.menace(w, bases);
      const lead = this.phase === 'assault' ? w.units.find((u) => this.force.has(u.id)) : undefined;
      const all = planes.filter((u) => u.def.flight!.hover && u.def.weapon).length;
      // Contre les blindés qui approchent, sinon avec l'assaut, jamais seul au-dessus de la base adverse.
      if (menace) out.push({ t: 'attack', units: helis.map((u) => u.id), target: menace.id });
      else if (lead && helis.length >= Math.min(all, 2)) out.push({ t: 'move', units: helis.map((u) => u.id), x: lead.x, y: lead.y });
    }
    if (this.phase !== 'assault') {
      const away = planes.filter((u) => u.def.flight!.hover && u.def.weapon && !u.landed && u.orders[0]?.k === 'move').map((u) => u.id);
      if (away.length > 0) out.push({ t: 'stop', units: away });
    }
    if (this.phase === 'assault' && fighters.length > 0 && w.tick - this.sortie > sec(30)) {
      const lead = w.units.find((u) => this.force.has(u.id));
      if (lead) {
        out.push({ t: 'move', units: fighters.map((u) => u.id), x: lead.x, y: lead.y });
        this.sortie = w.tick;
      }
    }
    // Fin de l'escorte : les chasseurs reviennent couvrir la base.
    if (w.tick - this.sortie > sec(45)) {
      const away = planes.filter((u) => isFighter(u.kind) && u.orders.length > 0).map((u) => u.id);
      if (away.length > 0) out.push({ t: 'stop', units: away });
    }
  }

  /** Engin ennemi qui menace la base. */
  private menace(w: World, bases: Building[]): Unit | null {
    for (const u of w.units) {
      if ((u.def.armor !== 'vehicle' && u.def.armor !== 'gun' && u.def.armor !== 'light') || !w.isEnemy(this.player, u.owner) || !canSee(w, this.player, u) || exposed(this.player, u)) continue;
      if (bases.some((b) => distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < 13)) return u;
    }
    return null;
  }

  /** Satellites, missiles de croisière et cyberattaques. */
  private powers(w: World, army: Unit[], bases: Building[], saving: number, out: Command[]): void {
    const p = w.players[this.player];
    this.orbit(w, army, bases, out);
    for (const b of bases) {
      const pw = b.def.power;
      if (!pw || pw.kind === 'icbm' || !b.done || b.charge > 0 || b.down > 0 || (pw.kind === 'scan' && b.sat !== 'watch') || p.oil - this.oilSaving < pw.cost.oil || p.steel - saving < pw.cost.steel) continue;
      if (pw.kind === 'cyber') {
        const t = this.hackTarget(w, army, pw.radius);
        if (t) out.push({ t: 'power', building: b.id, x: t.x, y: t.y });
        continue;
      }
      if (pw.kind === 'strike') {
        const rich = p.oil - this.oilSaving >= ASAT_COST.oil && p.steel - saving >= ASAT_COST.steel;
        const to = this.level.asat && rich ? this.skyTarget(w, bases) : null;
        if (to !== null) {
          out.push({ t: 'asat', building: b.id, to });
          continue;
        }
        const t = this.richTarget(w, b, true);
        if (t) out.push({ t: 'power', building: b.id, x: t.x, y: t.y });
        continue;
      }
      // Photographier un camp ennemi : sa base, ou un de ses bâtiments connus.
      const foes = w.players.filter((q) => !q.defeated && w.isEnemy(this.player, q.id));
      if (foes.length === 0) continue;
      const foe = foes[this.rng.int(foes.length)];
      const seen = [...this.known.values()].filter((k) => k.owner === foe.id);
      const s = w.map.starts[foe.id];
      const at = seen.length > 0 && this.rng.float() < 0.5 ? seen[this.rng.int(seen.length)] : { x: s.x + 2, y: s.y + 2 };
      out.push({ t: 'power', building: b.id, x: at.x + this.rng.range(-5, 5), y: at.y + this.rng.range(-5, 5) });
    }
  }

  /** Observer d'abord. Une seconde station, ou une base ennemie bien connue, laisse aider les canons ou les drones. */
  private orbit(w: World, army: Unit[], bases: Building[], out: Command[]): void {
    if (!this.level.finesse || w.tick - this.orbitTick < sec(150)) return;
    const stations = bases.filter((b) => b.kind === 'satellite' && b.done);
    if (stations.length === 0) return;
    const seen = [...this.known.values()].filter((k) => w.isEnemy(this.player, k.owner)).length;
    const guns = army.reduce((n, u) => n + ((u.def.weapon?.spread ?? 0) > 0 ? u.def.pop : 0), 0);
    const drones = army.reduce((n, u) => n + (u.def.weapon?.launch || u.def.radio ? u.def.pop : 0), 0);
    const help = guns > drones * 1.5 ? 'nav' : 'comms';
    const spare = this.level.stations === 1 && seen >= 9;
    stations.forEach((b, i) => {
      const want = i > 0 || spare ? help : 'watch';
      if (b.sat === want || b.down > 0 || this.orbitTick === w.tick) return;
      this.orbitTick = w.tick;
      out.push({ t: 'orbit', building: b.id, sat: want });
    });
  }

  /** Camp dont un satellite nous photographie, ou aide ses canons et ses drones. */
  private skyTarget(w: World, bases: Building[]): PlayerId | null {
    for (const s of w.scans) {
      if (!s.by || s.vx === undefined || s.vy === undefined || !w.isEnemy(this.player, s.owner) || !asatTarget(w, s.owner)) continue;
      // Seulement si la bande couvre une bonne part de la base.
      const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      const under = bases.filter((b) => Math.abs((b.cx - s.x) * s.vy! - (b.cy - s.y) * s.vx!) / v < s.r).length;
      if (under >= 4) return s.owner;
    }
    // Avant le dernier âge, le pétrole sert d'abord à y arriver.
    if (this.age < 5 || this.rng.float() > 0.1) return null;
    for (const q of w.players) if (!q.defeated && w.isEnemy(this.player, q.id) && (w.assets[q.id].nav || w.assets[q.id].comms)) return q.id;
    return null;
  }

  /** Pendant l'assaut : la zone où couper le courant gêne le plus la défense. */
  private hackTarget(w: World, army: Unit[], r: number): { x: number; y: number } | null {
    if (this.phase !== 'assault') return null;
    const force = army.filter((u) => this.force.has(u.id));
    if (force.length === 0) return null;
    const lead = force[Math.floor(force.length / 2)];
    const foes = [...this.known.values()].filter((k) => w.isEnemy(this.player, k.owner));
    // Trop tôt, le courant serait revenu avant le contact.
    if (!foes.some((k) => (k.x - lead.x) ** 2 + (k.y - lead.y) ** 2 < 22 * 22)) return null;
    let best: { x: number; y: number } | null = null;
    let bestS = 3;
    for (const k of foes) {
      if (!HACK_VALUE[k.kind]) continue;
      const s = foes.reduce((n, f) => n + ((f.x - k.x) ** 2 + (f.y - k.y) ** 2 < r * r ? (HACK_VALUE[f.kind] ?? 0) : 0), 0);
      if (s > bestS) {
        bestS = s;
        best = k;
      }
    }
    return best;
  }

  /** D'abord les engins qui menacent la base, sinon le bâtiment connu le plus rentable. */
  private bombTarget(w: World, bases: Building[]): { id: EntityId; x: number; y: number } | null {
    const near = this.menace(w, bases);
    if (near) return near;
    const field = bases.find((b) => b.kind === 'airfield');
    return field ? this.richTarget(w, field, false) : null;
  }

  /** Bâtiment ennemi connu le plus rentable à frapper depuis ce point. */
  private richTarget(w: World, field: Building, gps: boolean): { id: EntityId; x: number; y: number } | null {
    let best: { id: EntityId; x: number; y: number } | null = null;
    let bestS = -Infinity;
    for (const [id, k] of this.known) {
      // Un missile ne se guide que sur un point déjà exploré.
      if (!w.isEnemy(this.player, k.owner) || (gps && w.players[this.player].vis[w.map.idx(Math.floor(k.x), Math.floor(k.y))] === 0)) continue;
      let s = (BOMB_VALUE[k.kind] ?? 0) - Math.sqrt((k.x - field.cx) ** 2 + (k.y - field.cy) ** 2) * 0.05;
      for (const f of this.known.values()) {
        const d2 = (f.x - k.x) ** 2 + (f.y - k.y) ** 2;
        if (f.kind === 'flaktower' && d2 < 100) s -= 4;
        else if (f.kind === (gps ? 'jamtower' : 'sam') && d2 < 144) s -= 4;
      }
      if (this.diplomat && k.owner === this.diplomat.foe) s += 3;
      if (s > bestS) {
        bestS = s;
        best = { id, x: k.x, y: k.y };
      }
    }
    return best;
  }

  /** Âge moderne : éclairer, lancer les essaims, choisir entre radio et fibre optique. */
  private electronicWar(w: World, army: Unit[], planes: Unit[], bases: Building[], out: Command[]): void {
    // Trop de drones tombés d'un coup : l'ennemi brouille, passer à la fibre un moment.
    const { lost } = w.players[this.player];
    if (this.level.jammers > 0 && lost - this.jamLosses >= 3) this.fiberUntil = w.tick + sec(120);
    if (lost - this.jamLosses >= 3 || w.tick % sec(60) < this.level.period) this.jamLosses = lost;
    // Un datacenter guide les drones brouillés : la fibre ne sert plus.
    const fiber = w.tick < this.fiberUntil && !w.assets[this.player].data;
    const relink = army.filter((u) => u.def.weapon?.launch && !u.inside && u.fiber !== fiber).map((u) => u.id);
    if (relink.length > 0) out.push({ t: 'link', units: relink, fiber });

    const pad = bases.find((b) => b.kind === 'dronepad' && b.done);
    const alive = planes.filter((u) => u.kind === 'recon').length;
    if (alive < this.scouts) this.scoutLost = w.tick;
    this.scouts = alive;
    const swarm = planes.filter((u) => u.kind === 'kamikaze' && u.landed && u.rearm === 0 && u.orders.length === 0);
    if (pad && swarm.length >= this.level.swarm) {
      const t = this.richTarget(w, pad, true);
      if (t) out.push({ t: 'attack', units: swarm.map((u) => u.id), target: t.id });
    }

    if (w.tick - this.scoutTick < sec(6)) return;
    this.scoutTick = w.tick;
    const scouts = planes.filter((u) => u.kind === 'recon' && u.rearm === 0 && !u.homing);
    const home = bases.find((b) => b.kind === 'hq') ?? bases[0];
    if (scouts.length === 0 || !home) return;
    const force = army.filter((u) => this.force.has(u.id));
    const from = force.length > 0 ? force : [this.frontPoint(w, home)];
    let mx = 0;
    let my = 0;
    for (const u of from) {
      mx += u.x / from.length;
      my += u.y / from.length;
    }
    const goal = this.pickTarget(w, mx, my);
    const blind = this.known.size === 0;
    const dx = goal.x - mx;
    const dy = goal.y - my;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    // Le premier éclaire devant l'armée, le second surveille la base adverse.
    const ahead = blind && force.length === 0 ? d - 4 : Math.min(d, 9);
    out.push({ t: 'move', units: [scouts[0].id], x: mx + (dx / d) * ahead, y: my + (dy / d) * ahead });
    if (scouts.length > 1) out.push({ t: 'move', units: [scouts[1].id], x: goal.x - (dx / d) * 6, y: goal.y - (dy / d) * 6 });
  }

  /** Espions : se glisser dans un bâtiment connu, voler ou attendre le bon moment pour saboter, puis disparaître. */
  private espionage(w: World, spies: Unit[], bases: Building[], out: Command[]): void {
    if (spies.length < this.spies) this.spyLost = w.tick;
    this.spies = spies.length;
    const home = bases.find((b) => b.kind === 'hq') ?? bases[0];
    if (!home) return;
    // Un espion adverse démasqué près de la base : les plus proches s'en occupent.
    for (const u of w.units) {
      if (!u.def.spy || !w.isEnemy(this.player, u.owner) || !canSee(w, this.player, u)) continue;
      const guards = w.units.filter((g) => g.owner === this.player && g.def.weapon && g.kind !== 'worker' && !g.def.flight && !this.force.has(g.id) && canHit(g.def.weapon, u) && (g.x - u.x) ** 2 + (g.y - u.y) ** 2 < 400);
      const near = this.closestMany(guards, u.x, u.y, 3).filter((g) => g.orders[0]?.k !== 'attack');
      if (near.length > 0) out.push({ t: 'attack', units: near.map((g) => g.id), target: u.id });
    }
    for (const u of spies) {
      if (u.inside) {
        const b = w.getBuilding(u.inside);
        if (!b || u.prep > 0) continue;
        if (!this.hidden.has(u.id)) this.hidden.set(u.id, w.tick);
        const loot = lootOf(w, this.player, b);
        const rich = loot !== null && (loot.tech !== null || loot.steel >= 70 || loot.oil >= 30);
        // Mieux vaut frapper pendant l'assaut, mais sans attendre toute la partie.
        if (rich) out.push({ t: 'mission', units: [u.id], act: 'steal' });
        else if (this.phase === 'assault' || w.tick - this.hidden.get(u.id)! > sec(50)) out.push({ t: 'mission', units: [u.id], act: 'sabotage' });
        continue;
      }
      this.hidden.delete(u.id);
      // Une troupe en vue : s'écarter avant d'être démasqué, puis reprendre la route.
      if (u.cover === 0 && this.dodge(w, u, out)) continue;
      if (u.orders.length > 0) continue;
      if (u.cover > 0) {
        const f = this.frontPoint(w, home);
        if ((u.x - f.x) ** 2 + (u.y - f.y) ** 2 > 25) out.push({ t: 'move', units: [u.id], x: f.x, y: f.y });
        continue;
      }
      let best: EntityId | null = null;
      let bestS = 0;
      for (const [id, k] of this.known) {
        const value = SPY_VALUE[k.kind];
        if (!value || !w.isEnemy(this.player, k.owner) || spies.some((x) => x.inside === id)) continue;
        const s = value - Math.sqrt((k.x - u.x) ** 2 + (k.y - u.y) ** 2) * 0.05 + this.rng.range(0, 5);
        if (s > bestS) {
          bestS = s;
          best = id;
        }
      }
      if (best === null) continue;
      const k = this.known.get(best)!;
      const via = this.flank(w, u, k);
      if (via) out.push({ t: 'move', units: [u.id], x: via.x, y: via.y });
      out.push({ t: 'infiltrate', units: [u.id], building: best, queue: via !== null });
    }
  }

  /** Point de passage à l'écart de la ligne droite, où marchent les armées. */
  private flank(w: World, u: Unit, to: { x: number; y: number }): { x: number; y: number } | null {
    const dx = to.x - u.x;
    const dy = to.y - u.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 30) return null;
    const S = w.map.size;
    const side = this.rng.float() < 0.5 ? -1 : 1;
    let best: { x: number; y: number } | null = null;
    let bestD = 0;
    for (const s of [side, -side]) {
      const x = Math.min(S - 4, Math.max(4, u.x + dx * 0.55 - (dy / d) * s * d * 0.45));
      const y = Math.min(S - 4, Math.max(4, u.y + dy * 0.55 + (dx / d) * s * d * 0.45));
      // Écart réel une fois ramené dans la carte.
      const off = Math.abs((x - u.x) * dy - (y - u.y) * dx) / d;
      const spot = w.map.nearestFree(x, y);
      if (spot && off > bestD + 6) {
        bestD = off;
        best = { x: spot[0] + 0.5, y: spot[1] + 0.5 };
      }
    }
    return best;
  }

  private dodge(w: World, u: Unit, out: Command[]): boolean {
    const goal = u.orders[u.orders.length - 1];
    if (goal?.k !== 'infiltrate') return false;
    let ex = 0;
    let ey = 0;
    let n = 0;
    w.grid.query(w.units, u.x, u.y, 5, (e) => {
      if (e.hp <= 0 || e.def.flight || e.kind === 'worker' || !w.isEnemy(this.player, e.owner) || !canSee(w, this.player, e)) return;
      ex += e.x;
      ey += e.y;
      n++;
    });
    const b = w.getBuilding(goal.building);
    if (n === 0 || (b && distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) < 6)) return false;
    let dx = u.x - ex / n;
    let dy = u.y - ey / n;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= d;
    dy /= d;
    // En biais : s'éloigner sans rebrousser chemin.
    const gx = b ? b.cx - u.x : 0;
    const gy = b ? b.cy - u.y : 0;
    const s = -dy * gx + dx * gy > 0 ? 1 : -1;
    const spot = w.map.nearestFree(u.x + (dx - dy * s * 0.8) * 6, u.y + (dy + dx * s * 0.8) * 6);
    if (!spot) return false;
    out.push({ t: 'move', units: [u.id], x: spot[0] + 0.5, y: spot[1] + 0.5 }, { t: 'infiltrate', units: [u.id], building: goal.building, queue: true });
    return true;
  }

  private closest(units: Unit[], x: number, y: number, max: number): Unit | null {
    let best: Unit | null = null;
    let bestD = max * max;
    for (const u of units) {
      const d = (u.x - x) ** 2 + (u.y - y) ** 2 + (u.carry > 5 ? 9 : 0);
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  private closestMany(units: Unit[], x: number, y: number, n: number): Unit[] {
    const d = (u: Unit): number => (u.x - x) ** 2 + (u.y - y) ** 2;
    return [...units].sort((a, b) => d(a) - d(b) || a.id - b.id).slice(0, n);
  }
}

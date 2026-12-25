import {
  ABM_RELOAD,
  AGE_UP,
  BUILDINGS,
  DATA_BOOST,
  HOSPITAL_HEAL_TICKS,
  HOSPITAL_MEN_TICKS,
  HOSPITAL_RADIUS,
  HQ_STEEL_TICKS,
  LATE_START,
  MAX_AGE,
  MAX_POP,
  MAX_QUEUE,
  MEN_CAP,
  MEN_PRICE,
  MEN_START,
  MEN_TICKS,
  OIL_PRICE,
  OIL_TICKS,
  REFINERY_GAIN,
  REFINERY_WELLS,
  SAT_KINDS,
  SPY_MAX,
  START_OIL,
  START_STEEL,
  TECH_IDS,
  TECHS,
  UNITS,
  nextAge,
  sec,
  trainable,
  type AgeId,
  type AgeUp,
  type BuildingKind,
  type Cost,
  type TechId,
  type UnitKind,
} from './data';
import { freeStand, standPos } from './air';
import { canHit, landShells, updatePillbox, type Shell } from './combat';
import { Diplomacy } from './diplomacy';
import { Building, Unit, type Entity, type Order } from './entities';
import { FlowFields } from './flowfield';
import { generateMap, OVERLAY_MINE, OVERLAY_NONE, OVERLAY_TRENCH, OVERLAY_WIRE, type GameMap, type SteelNode } from './map';
import { Grid, moveUnits, resetPath } from './movement';
import { cmdAsat, cmdOrbit, dataYield, hack, noAssets, startPass, updateAssets, updateOrbit, type Assets } from './orbit';
import { canPlace, nearestNode, updateUnit } from './orders';
import { Rng } from './rng';
import { canInfiltrate, mission } from './spy';
import { blast, canSupply, running, serveStation, updatePower, updateStock } from './supply';
import { calmPrice, cmdTrade, exchange, startTrading, tradersFull } from './trade';
import { armorFactor, nextLevel, updateStudy, yieldFactor, type TechLevels } from './tech';
import { cmdBoard, cmdUnload, dropOne, riding, wreck } from './transport';
import type {
  Command,
  Difficulty,
  EntityId,
  GameConfig,
  NoticeCode,
  PlayerCommand,
  PlayerId,
  PlayerSetup,
  Relation,
  SimEvent,
} from './types';
import { updateVisibility } from './visibility';
import { burst, decoyCap, decoysOf } from './decoy';
import { allowed, doomLimit, launch, updateStrikes, type Fallout, type Strike } from './icbm';
import { AiBrain } from '../ai/ai';

export interface PlayerStats {
  kills: number;
  losses: number;
  trained: number;
  built: number;
  steel: number;
}

export interface Player {
  id: PlayerId;
  setup: PlayerSetup;
  age: AgeId;
  steel: number;
  oil: number;
  men: number;
  /** Population en jeu et en formation. */
  pop: number;
  defeated: boolean;
  vis: Uint8Array;
  stats: PlayerStats;
  lastNotice: Record<string, number>;
  /** Dégâts subis, par auteur. */
  hurt: number[];
  /** Drones perdus à cause du brouillage. */
  lost: number;
  /** Mode test : ressources illimitées et construction immédiate. */
  free: boolean;
  /** Courant produit et courant demandé par ce qui ne marche pas sans. */
  power: number;
  load: number;
  /** Niveau atteint dans chaque amélioration. */
  tech: TechLevels;
  /** Acier rapporté par les camions marchands, les siens et ceux de ses partenaires. */
  traded: number;
}

/** Zone photographiée par un satellite, jusqu'au tic indiqué. Elle avance de (vx, vy) par tic à partir de `from`. */
export interface Scan {
  owner: PlayerId;
  x: number;
  y: number;
  r: number;
  until: number;
  from?: number;
  /** Station qui reçoit les images. */
  by?: EntityId;
  vx?: number;
  vy?: number;
}

/**
 * État complet d'une partie. `step` avance d'un tic à partir des ordres reçus :
 * mêmes graine et mêmes ordres donnent toujours la même partie.
 */
export class World {
  tick = 0;
  readonly map: GameMap;
  readonly rng: Rng;
  readonly maxAge: AgeId;
  readonly players: Player[];
  readonly diplomacy: Diplomacy;
  units: Unit[] = [];
  buildings: Building[] = [];
  /** Bâtiments hors tranchées et barbelés. */
  solid: Building[] = [];
  shells: Shell[] = [];
  scans: Scan[] = [];
  /** Missiles intercontinentaux en vol, et zones encore dangereuses. */
  strikes: Strike[] = [];
  fallout: Fallout[] = [];
  /** Satellites et datacenter en service, par camp. Recalculé à chaque tic. */
  readonly assets: Assets[];
  events: SimEvent[] = [];
  readonly grid: Grid;
  readonly fields: FlowFields;
  readonly harvesters = new Map<EntityId, number>();
  /** Gisements dont la quantité a changé depuis le dernier envoi au client. */
  readonly dirtyNodes = new Set<EntityId>();
  /** Cours du pétrole et solde d'un volontaire, en acier. Les mêmes pour tous les marchés. */
  oilPrice = OIL_PRICE;
  menPrice = MEN_PRICE;
  over = false;
  winners: PlayerId[] = [];

  /** Brouilleurs en service, tous camps confondus. */
  readonly jammers: { owner: PlayerId; x: number; y: number; r: number }[] = [];

  /** Lus aussi par la sauvegarde. */
  nextId: number;
  readonly brains: AiBrain[] = [];
  private entities = new Map<EntityId, Entity>();
  private nodes = new Map<EntityId, SteelNode>();
  private pathsDirty = false;

  /** `bare` : sans bases ni unités, pour y replacer celles d'une sauvegarde. */
  constructor(
    readonly config: GameConfig,
    bare = false,
  ) {
    this.map = generateMap(config.seed, config.size, config.players.length);
    this.rng = new Rng(config.seed);
    this.grid = new Grid(config.size);
    this.fields = new FlowFields(this.map);
    for (const n of this.map.steel) this.nodes.set(n.id, n);
    this.nextId = 1 + Math.max(...this.map.steel.map((n) => n.id), ...this.map.oil.map((o) => o.id));
    const [age, maxAge] = config.ages ?? [1, 1];
    this.maxAge = maxAge < MAX_AGE ? maxAge : MAX_AGE;
    this.players = config.players.map((setup, id) => ({
      id,
      setup,
      age,
      steel: START_STEEL + LATE_START[age].steel,
      oil: START_OIL + LATE_START[age].oil,
      men: MEN_START,
      pop: 0,
      defeated: false,
      vis: new Uint8Array(config.size * config.size),
      stats: { kills: 0, losses: 0, trained: 0, built: 0, steel: 0 },
      lastNotice: {},
      hurt: config.players.map(() => 0),
      lost: 0,
      free: config.sandbox === true && setup.ai === null,
      power: 0,
      load: 0,
      tech: {},
      traded: 0,
    }));
    this.assets = this.players.map(noAssets);
    for (const p of this.players) if (p.free) p.steel = p.oil = 99999;
    this.diplomacy = new Diplomacy(this);
    if (bare) return;
    if (config.stress) this.setupStress(config.stress);
    else this.setupBases();
    this.grid.rebuild(this.units);
    updateVisibility(this);
  }

  // ------------------------------------------------------------------ mise en place

  private setupBases(): void {
    for (const p of this.players) {
      const s = this.map.starts[p.id];
      const hq = this.addBuilding(p.id, 'hq', s.x, s.y, true);
      // Unités de départ du côté du centre de la carte.
      const tx = hq.cx < this.config.size / 2 ? 1 : -1;
      const ty = hq.cy < this.config.size / 2 ? 1 : -1;
      const bx = hq.cx + tx * 3.2;
      const by = hq.cy + ty * 3.2;
      for (let i = 0; i < 6; i++) {
        const u = this.spawn(p.id, 'worker', bx + (i - 2.5) * 0.8 * ty, by - (i - 2.5) * 0.8 * tx);
        const node = nearestNode(this, u.x, u.y, 20, true);
        if (node) this.giveOrder(u, { k: 'harvest', node: node.id });
      }
      for (let i = 0; i < 3; i++) {
        const near = 2 + i * 0.8;
        const far = 3 - i * 0.8;
        this.spawn(p.id, FOOT[p.age], bx + tx * (tx === ty ? near : far), by + ty * (tx === ty ? far : near));
      }
      if (p.setup.ai) this.brains.push(new AiBrain(p.id, p.setup.ai, this.config));
    }
  }

  /** Test de charge : deux armées face à face, renouvelées en permanence. */
  private setupStress(total: number): void {
    for (const p of this.players) {
      const s = this.map.starts[p.id];
      this.addBuilding(p.id, 'hq', s.x, s.y, true);
    }
    for (let i = 0; i < total; i++) this.spawnStressUnit(i % this.players.length, this.rng.range(0, 0.44));
  }

  /** `ahead` : fraction du chemin déjà parcourue vers l'adversaire. */
  private spawnStressUnit(owner: PlayerId, ahead = 0): void {
    const { age } = this.players[owner];
    const mix = STRESS_MIX[age];
    const kind = mix[this.rng.int(mix.length)];
    const s = this.map.starts[owner];
    const e = this.map.starts[(owner + 1) % this.players.length];
    const at = (from: number, to: number): number =>
      Math.min(this.config.size - 1, Math.max(0, from + (to - from) * ahead + 2 + this.rng.range(-13, 13)));
    const spot = this.map.nearestFree(at(s.x, e.x), at(s.y, e.y));
    const goal = this.map.nearestFree(e.x + 2 + this.rng.range(-10, 10), e.y + 2 + this.rng.range(-10, 10));
    if (!spot || !goal) return;
    const u = this.spawn(owner, kind, spot[0] + 0.5, spot[1] + 0.5);
    u.orders.push({ k: 'move', x: goal[0] + 0.5, y: goal[1] + 0.5, fx: e.x + 5, fy: e.y + 5, attack: true });
  }

  spawn(owner: PlayerId, kind: UnitKind, x: number, y: number): Unit {
    const spot = UNITS[kind].flight || this.map.free(Math.floor(x), Math.floor(y)) ? null : this.map.nearestFree(x, y);
    const u = new Unit(this.nextId++, owner, kind, spot ? spot[0] + 0.5 : x, spot ? spot[1] + 0.5 : y);
    const c = this.config.size / 2;
    const dx = c - u.x;
    const dy = c - u.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    // Au centre exact de la carte, garder la direction de départ.
    if (d > 0) {
      u.dx = u.ax = dx / d;
      u.dy = u.ay = dy / d;
    }
    this.adopt(u);
    this.players[owner].pop += u.def.pop;
    return u;
  }

  addBuilding(owner: PlayerId, kind: BuildingKind, tx: number, ty: number, done = false): Building {
    const b = new Building(this.nextId++, owner, kind, tx, ty);
    if (done) {
      b.done = true;
      b.hp = b.def.hp;
      b.progress = b.def.buildTime;
    }
    this.adopt(b);
    return b;
  }

  /** Inscrit une unité ou un bâtiment déjà construit dans les registres et sur la carte. */
  adopt(e: Entity): void {
    this.entities.set(e.id, e);
    if (e.isUnit) {
      this.units.push(e);
      return;
    }
    this.buildings.push(e);
    if (e.def.passable) {
      this.map.overlayId[this.map.idx(e.tx, e.ty)] = e.id;
      if (e.done) this.setOverlay(e);
    } else {
      this.solid.push(e);
      for (let y = e.ty; y < e.ty + e.def.h; y++) {
        for (let x = e.tx; x < e.tx + e.def.w; x++) this.map.occupied[this.map.idx(x, y)] = e.id;
      }
      this.map.version++;
    }
  }

  /** Remet à neuf tout ce qui se recalcule. Voir saveWorld. */
  settle(): void {
    this.pathsDirty = false;
    this.map.version++;
    this.fields.clear();
    this.grid.rebuild(this.units);
    updatePower(this);
    if (this.maxAge > 2) this.updateJammers();
    updateAssets(this);
  }

  private setOverlay(b: Building): void {
    this.map.overlay[this.map.idx(b.tx, b.ty)] = b.kind === 'trench' ? OVERLAY_TRENCH : b.kind === 'mines' ? OVERLAY_MINE : OVERLAY_WIRE;
    this.pathsDirty = true;
  }

  // ------------------------------------------------------------------ accès

  getEntity(id: EntityId): Entity | null {
    return this.entities.get(id) ?? null;
  }

  getUnit(id: EntityId): Unit | null {
    const e = this.entities.get(id);
    return e && e.isUnit ? e : null;
  }

  getBuilding(id: EntityId): Building | null {
    const e = this.entities.get(id);
    return e && !e.isUnit ? e : null;
  }

  getNode(id: EntityId): SteelNode | null {
    const n = this.nodes.get(id);
    return n && n.amount > 0 ? n : null;
  }

  relation(a: PlayerId, b: PlayerId): Relation {
    return this.diplomacy.relations[a][b];
  }

  isEnemy(a: PlayerId, b: PlayerId): boolean {
    return this.diplomacy.relations[a][b] === 'enemy';
  }

  isAlly(a: PlayerId, b: PlayerId): boolean {
    return this.diplomacy.relations[a][b] === 'ally';
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  notice(player: PlayerId, code: NoticeCode, x?: number, y?: number, kind?: BuildingKind): void {
    this.emit({ t: 'notice', code, player, x, y, kind });
  }

  /** Alerte d'attaque, limitée pour ne pas inonder le joueur. */
  noteAttack(player: PlayerId, x: number, y: number, base: boolean): void {
    const p = this.players[player];
    const code = base ? 'baseUnderAttack' : 'underAttack';
    if (this.tick - (p.lastNotice[code] ?? -9999) < sec(12)) return;
    p.lastNotice[code] = this.tick;
    this.notice(player, code, x, y);
  }

  countHarvester(node: EntityId, delta: number): void {
    this.harvesters.set(node, Math.max(0, (this.harvesters.get(node) ?? 0) + delta));
  }

  // ------------------------------------------------------------------ ordres

  giveOrder(u: Unit, o: Order, queue = false): void {
    if (!queue) this.clearOrders(u);
    if (o.k === 'harvest') {
      this.countHarvester(o.node, 1);
      u.lastNode = o.node;
    }
    u.orders.push(o);
  }

  clearOrders(u: Unit): void {
    for (const o of u.orders) if (o.k === 'harvest') this.countHarvester(o.node, -1);
    u.orders.length = 0;
    u.target = 0;
    u.chasing = false;
    u.hold = false;
    u.gather = 0;
    u.guardX = u.x;
    u.guardY = u.y;
    resetPath(u);
  }

  /** Unités de ce joueur parmi celles-ci. Un soldat à bord d'un véhicule ne reçoit pas d'ordres. */
  private ownUnits(player: PlayerId, ids: EntityId[], aboard = false): Unit[] {
    const out: Unit[] = [];
    const seen = new Set<EntityId>();
    for (const id of ids) {
      const u = this.getUnit(id);
      if (!u || u.owner !== player || u.hp <= 0 || u.def.auto || seen.has(id) || (!aboard && riding(u))) continue;
      seen.add(id);
      out.push(u);
    }
    return out;
  }

  canAfford(p: Player, c: Cost): NoticeCode | null {
    if (p.free) return null;
    if (p.steel < c.steel) return 'noSteel';
    if (p.oil < c.oil) return 'noOil';
    if (p.men < c.men) return 'noMen';
    return null;
  }

  pay(p: Player, c: Cost, sign: number): void {
    if (p.free) return;
    p.steel -= Math.trunc(c.steel * sign);
    p.oil -= Math.trunc(c.oil * sign);
    p.men -= Math.trunc(c.men * sign);
  }

  hasBuilding(player: PlayerId, kind: BuildingKind): boolean {
    return this.solid.some((b) => b.owner === player && b.kind === kind && b.done);
  }

  exec({ player, cmd }: PlayerCommand): void {
    const p = this.players[player];
    if (!p || p.defeated || this.over) return;
    switch (cmd.t) {
      case 'move':
        if (Number.isFinite(cmd.x) && Number.isFinite(cmd.y)) this.cmdMove(this.ownUnits(player, cmd.units), cmd);
        break;
      case 'attack': {
        let e = this.getEntity(cmd.target);
        // Viser un avion au sol, c'est viser son aérodrome.
        if (e?.isUnit && e.landed) e = this.getBuilding(e.home);
        if (!e || !this.isEnemy(player, e.owner)) break;
        for (const u of this.ownUnits(player, cmd.units)) {
          if (u.def.weapon && canHit(u.def.weapon, e)) this.giveOrder(u, { k: 'attack', target: e.id }, cmd.queue);
          // Un transport chargé dépose ses hommes tout près.
          else if (u.cargo.length > 0) {
            const [ex, ey] = e.isUnit ? [e.x, e.y] : [e.cx, e.cy];
            const d = Math.sqrt((u.x - ex) ** 2 + (u.y - ey) ** 2) || 1;
            cmdUnload(this, [u], ex + ((u.x - ex) / d) * 5, ey + ((u.y - ey) / d) * 5, cmd.queue === true);
          }
          // Un drone sans arme va observer la cible.
          else if (u.def.flight && !u.def.weapon) {
            this.giveOrder(u, { k: 'move', x: e.isUnit ? e.x : e.cx, y: e.isUnit ? e.y : e.cy, fx: 0, fy: 0, attack: true }, cmd.queue);
          }
        }
        break;
      }
      case 'harvest': {
        const node = this.getNode(cmd.node);
        if (!node) break;
        const workers = this.ownUnits(player, cmd.units).filter((u) => u.kind === 'worker');
        for (const u of workers) if (!cmd.queue) this.clearOrders(u);
        for (const u of workers) {
          const n = nearestNode(this, node.x + 0.5, node.y + 0.5, 4, true) ?? node;
          this.giveOrder(u, { k: 'harvest', node: n.id }, true);
          if (u.carry >= 10) u.returning = true;
        }
        break;
      }
      case 'build':
        this.cmdBuild(p, cmd);
        break;
      case 'assist': {
        const b = this.getBuilding(cmd.building);
        if (!b || !this.isAlly(player, b.owner)) break;
        for (const u of this.ownUnits(player, cmd.units)) {
          if (u.kind === 'worker') this.giveOrder(u, { k: 'build', building: b.id }, cmd.queue);
        }
        break;
      }
      case 'stop':
        for (const u of this.ownUnits(player, cmd.units)) {
          this.clearOrders(u);
          // Pour un hélicoptère de transport chargé, s'arrêter veut dire rentrer.
          if (u.def.flight && u.def.seats) u.hold = true;
        }
        break;
      case 'hold':
        for (const u of this.ownUnits(player, cmd.units)) {
          this.clearOrders(u);
          u.hold = true;
        }
        break;
      case 'link':
        for (const u of this.ownUnits(player, cmd.units)) if (u.def.weapon?.launch) u.fiber = cmd.fiber === true;
        break;
      case 'train':
        this.cmdTrain(p, cmd.building, cmd.kind);
        break;
      case 'advance':
        this.cmdAdvance(p, cmd.building);
        break;
      case 'cancelAdvance': {
        const b = this.getBuilding(cmd.building);
        if (!b || b.owner !== player || b.research === 0) break;
        b.research = 0;
        this.pay(p, this.nextUp(p)!.cost, -1);
        break;
      }
      case 'study':
        this.cmdStudy(p, cmd.building, cmd.tech);
        break;
      case 'cancelStudy': {
        const b = this.getBuilding(cmd.building);
        if (b && b.owner === player) this.dropStudy(b);
        break;
      }
      case 'infiltrate': {
        const b = this.getBuilding(cmd.building);
        if (!canInfiltrate(this, player, b)) break;
        for (const u of this.ownUnits(player, cmd.units)) {
          if (u.def.spy && u.inside !== b.id) this.giveOrder(u, { k: 'infiltrate', building: b.id }, cmd.queue);
        }
        break;
      }
      case 'mission':
        for (const u of this.ownUnits(player, cmd.units)) if (u.def.spy && ['sabotage', 'steal', 'leave'].includes(cmd.act)) mission(this, u, cmd.act);
        break;
      case 'board':
        cmdBoard(this, player, this.ownUnits(player, cmd.units), cmd.carrier, cmd.queue === true);
        break;
      case 'unload':
        cmdUnload(this, this.ownUnits(player, cmd.units), Number.isFinite(cmd.x) ? cmd.x : undefined, Number.isFinite(cmd.y) ? cmd.y : undefined, cmd.queue === true);
        break;
      case 'cancelTrain': {
        const b = this.getBuilding(cmd.building);
        if (!b || b.owner !== player || !b.queue[cmd.index]) break;
        const [item] = b.queue.splice(cmd.index, 1);
        this.pay(p, UNITS[item.kind].cost, -1);
        p.pop -= UNITS[item.kind].pop;
        break;
      }
      case 'rally': {
        const b = this.getBuilding(cmd.building);
        if (!b || b.owner !== player || b.def.trains.length === 0 || b.def.stands) break;
        const spot = this.map.nearestFree(cmd.x, cmd.y, 8);
        if (spot) b.rally = { x: spot[0] + 0.5, y: spot[1] + 0.5, node: this.getNode(cmd.node ?? 0) ? cmd.node! : 0 };
        break;
      }
      case 'demolish': {
        const b = this.getBuilding(cmd.building);
        if (!b || b.owner !== player) break;
        if (!b.done) this.pay(p, b.def.cost, -(1 - b.progress / b.def.buildTime));
        if (b.research > 0) this.pay(p, this.nextUp(p)!.cost, -1);
        this.dropStudy(b);
        for (const q of b.queue) {
          this.pay(p, UNITS[q.kind].cost, -1);
          p.pop -= UNITS[q.kind].pop;
        }
        b.queue.length = 0;
        b.hp = 0;
        break;
      }
      case 'disband':
        for (const u of this.ownUnits(player, cmd.units, true)) {
          // Les passagers descendent d'abord.
          while (u.cargo.length > 0 && dropOne(this, u));
          u.hp = 0;
        }
        break;
      case 'power':
        this.cmdPower(p, cmd);
        break;
      case 'orbit':
        if (SAT_KINDS.includes(cmd.sat)) cmdOrbit(this, p, this.getBuilding(cmd.building), cmd.sat);
        break;
      case 'asat':
        cmdAsat(this, p, this.getBuilding(cmd.building), cmd.to);
        break;
      case 'exchange':
        exchange(this, p, this.getBuilding(cmd.building), cmd.want);
        break;
      case 'trade':
        cmdTrade(this, player, this.ownUnits(player, cmd.units), { market: cmd.market ?? 0, post: cmd.post ?? -1 }, cmd.queue === true);
        break;
      case 'supply': {
        const b = this.getBuilding(cmd.building);
        if (!b) break;
        for (const u of this.ownUnits(player, cmd.units)) if (canSupply(this, u, b, cmd.give === true)) this.giveOrder(u, { k: 'supply', building: b.id, give: cmd.give === true }, cmd.queue);
        break;
      }
      case 'mood':
      case 'diplo':
      case 'gift':
      case 'signal':
      case 'say':
        this.diplomacy.exec(player, cmd);
        break;
      case 'surrender':
        this.defeat(p);
        break;
    }
  }

  private cmdMove(all: Unit[], cmd: Extract<Command, { t: 'move' }>): void {
    // Les avions patrouillent autour du point, sans formation ni obstacles.
    for (const u of all) {
      if (!u.def.flight) continue;
      const x = Math.min(Math.max(cmd.x, 1), this.map.size - 1);
      const y = Math.min(Math.max(cmd.y, 1), this.map.size - 1);
      this.giveOrder(u, { k: 'move', x, y, fx: 0, fy: 0, attack: true }, cmd.queue);
    }
    const units = all.filter((u) => !u.def.flight);
    if (units.length === 0) return;
    const S = this.map.size;
    const tx = Math.min(Math.max(cmd.x, 0.5), S - 0.5);
    const ty = Math.min(Math.max(cmd.y, 0.5), S - 0.5);
    const goal = this.map.nearestFree(tx, ty);
    if (!goal) return;
    const [fx, fy] = goal;
    const send = (u: Unit, x: number, y: number): void =>
      this.giveOrder(u, { k: 'move', x, y, fx, fy, attack: cmd.attack === true }, cmd.queue);

    let rest = units;
    if (this.map.overlay[this.map.idx(fx, fy)] === OVERLAY_TRENCH) rest = this.garrisonTrench(units, fx, fy, send);
    if (rest.length === 0) return;
    if (rest.length === 1 && rest === units) {
      const exact = this.map.free(Math.floor(tx), Math.floor(ty));
      send(rest[0], exact ? tx : fx + 0.5, exact ? ty : fy + 0.5);
      return;
    }

    // Formation : rangs perpendiculaires à la marche, blindés devant, canons derrière.
    let mx = 0;
    let my = 0;
    for (const u of rest) {
      mx += u.x;
      my += u.y;
    }
    let dx = tx - mx / rest.length;
    let dy = ty - my / rest.length;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0.5) {
      dx /= len;
      dy /= len;
    } else {
      dx = 1;
      dy = 0;
    }
    const rx = -dy;
    const ry = dx;
    const sorted = [...rest].sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.id - b.id);
    const cols = Math.max(1, Math.ceil(Math.sqrt(sorted.length * 1.8)));
    let depth = 0;
    const rows: { units: Unit[]; depth: number; gap: number }[] = [];
    for (let i = 0; i < sorted.length; i += cols) {
      const row = sorted.slice(i, i + cols);
      const gap = Math.max(...row.map((u) => u.def.radius)) * 2 + 0.25;
      row.sort((a, b) => a.x * rx + a.y * ry - (b.x * rx + b.y * ry) || a.id - b.id);
      rows.push({ units: row, depth, gap });
      depth += gap;
    }
    for (const row of rows) {
      row.units.forEach((u, c) => {
        const side = (c - (row.units.length - 1) / 2) * row.gap;
        const back = row.depth - depth / 2 + row.gap / 2;
        let x = tx + rx * side - dx * back;
        let y = ty + ry * side - dy * back;
        if (!this.map.free(Math.floor(x), Math.floor(y))) {
          const spot = this.map.nearestFree(x, y, 6);
          x = spot ? spot[0] + 0.5 : fx + 0.5;
          y = spot ? spot[1] + 0.5 : fy + 0.5;
        }
        send(u, x, y);
      });
    }
  }

  /** Répartit l'infanterie dans la tranchée visée. Renvoie les unités en trop. */
  private garrisonTrench(units: Unit[], fx: number, fy: number, send: (u: Unit, x: number, y: number) => void): Unit[] {
    const S = this.map.size;
    const foot = units.filter((u) => u.def.armor === 'infantry');
    const others = units.filter((u) => u.def.armor !== 'infantry');
    const queue = [this.map.idx(fx, fy)];
    const seen = new Set(queue);
    for (let k = 0; k < queue.length && queue.length < foot.length; k++) {
      const cx = queue[k] % S;
      const cy = (queue[k] - cx) / S;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!this.map.inside(cx + dx, cy + dy)) continue;
          const j = this.map.idx(cx + dx, cy + dy);
          if (seen.has(j) || this.map.overlay[j] !== OVERLAY_TRENCH) continue;
          seen.add(j);
          queue.push(j);
        }
      }
    }
    const free = new Set(foot);
    const slots = queue.length >= foot.length ? 1 : 2;
    for (let s = 0; s < slots; s++) {
      for (const cell of queue) {
        if (free.size === 0) break;
        const cx = (cell % S) + 0.5;
        const cy = Math.floor(cell / S) + 0.5;
        let best: Unit | null = null;
        let bestD = Infinity;
        for (const u of free) {
          const d = (u.x - cx) * (u.x - cx) + (u.y - cy) * (u.y - cy);
          if (d < bestD) {
            bestD = d;
            best = u;
          }
        }
        if (!best) break;
        free.delete(best);
        const off = slots === 1 ? 0 : s === 0 ? -0.24 : 0.24;
        send(best, cx + off, cy + off);
      }
    }
    return [...free, ...others];
  }

  private cmdBuild(p: Player, cmd: Extract<Command, { t: 'build' }>): void {
    const def = BUILDINGS[cmd.kind];
    const workers = this.ownUnits(p.id, cmd.units).filter((u) => u.kind === 'worker');
    if (!def || def.age > p.age || workers.length === 0 || !Array.isArray(cmd.tiles) || !allowed(this.config, cmd.kind)) return;
    if (def.requires && !this.hasBuilding(p.id, def.requires)) {
      this.notice(p.id, 'needBuilding', undefined, undefined, def.requires);
      return;
    }
    if (def.mask && decoysOf(this, p.id, cmd.kind) >= decoyCap(cmd.kind)) return this.notice(p.id, 'decoyLimit');
    const full = def.doom ? doomLimit(this, p.id, cmd.kind) : null;
    if (full) return this.notice(p.id, full);
    const sites: Building[] = [];
    for (const [tx, ty] of cmd.tiles.slice(0, def.line ? 60 : 1)) {
      if (!Number.isInteger(tx) || !Number.isInteger(ty) || !canPlace(this, p.id, cmd.kind, tx, ty)) {
        if (!def.line) this.notice(p.id, 'badPlace');
        continue;
      }
      const lack = this.canAfford(p, def.cost);
      if (lack) {
        this.notice(p.id, lack);
        break;
      }
      this.pay(p, def.cost, 1);
      const b = this.addBuilding(p.id, cmd.kind, tx, ty, p.free);
      if (cmd.kind === 'icbm') this.emit({ t: 'silo', stage: 'start', owner: p.id, x: b.cx, y: b.cy });
      if (p.free) this.onBuilt(b);
      else sites.push(b);
    }
    if (sites.length === 0) return;
    workers.forEach((u, i) => {
      if (!cmd.queue) this.clearOrders(u);
      const from = Math.floor((i * sites.length) / workers.length);
      for (let k = 0; k < sites.length; k++) {
        this.giveOrder(u, { k: 'build', building: sites[(from + k) % sites.length].id }, true);
      }
    });
  }

  /** Lance l'étude de l'âge suivant. Une seule à la fois. */
  private cmdAdvance(p: Player, id: EntityId): void {
    const b = this.getBuilding(id);
    const up = this.nextUp(p);
    if (!b || b.owner !== p.id || b.kind !== 'hq' || !b.done || !up || p.age >= this.maxAge) return;
    if (this.solid.some((x) => x.owner === p.id && x.research > 0)) return;
    if (!this.hasBuilding(p.id, up.requires)) return this.notice(p.id, 'needBuilding', undefined, undefined, up.requires);
    const lack = this.canAfford(p, up.cost);
    if (lack) return this.notice(p.id, lack);
    this.pay(p, up.cost, 1);
    b.research = p.free ? up.time : 1;
  }

  /** Lance l'étude du niveau suivant d'une amélioration. Une seule à la fois par bâtiment. */
  private cmdStudy(p: Player, id: EntityId, tech: TechId): void {
    const b = this.getBuilding(id);
    const next = TECHS[tech] && nextLevel(p, tech);
    if (!b || b.owner !== p.id || !b.done || b.study || !next || TECHS[tech].at !== b.kind || next.age > p.age) return;
    if (this.solid.some((x) => x.owner === p.id && x.study === tech)) return;
    const lack = this.canAfford(p, next.cost);
    if (lack) return this.notice(p.id, lack);
    this.pay(p, next.cost, 1);
    b.study = tech;
    b.studied = p.free ? next.time : 0;
  }

  /** Abandonne l'étude en cours et la rembourse. */
  dropStudy(b: Building): void {
    if (!b.study) return;
    const p = this.players[b.owner];
    const next = nextLevel(p, b.study);
    if (next) this.pay(p, next.cost, -1);
    b.study = null;
    b.studied = 0;
  }

  /** Satellite n'importe où ; missiles et cyberattaque, sur un point déjà exploré. */
  private cmdPower(p: Player, cmd: Extract<Command, { t: 'power' }>): void {
    const b = this.getBuilding(cmd.building);
    const pw = b?.def.power;
    if (!b || !pw || b.owner !== p.id || !b.done || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
    if (!running(b)) return this.notice(p.id, 'noPower', b.cx, b.cy, b.kind);
    if (b.charge > 0 || b.down > 0) return this.notice(p.id, 'notReady');
    if (pw.kind === 'scan' && b.sat !== 'watch') return;
    const S = this.map.size;
    const x = Math.min(Math.max(cmd.x, 0.5), S - 0.5);
    const y = Math.min(Math.max(cmd.y, 0.5), S - 0.5);
    if (pw.kind !== 'scan' && p.vis[this.map.idx(Math.floor(x), Math.floor(y))] === 0) return this.notice(p.id, 'badPlace');
    const lack = this.canAfford(p, pw.cost);
    if (lack) return this.notice(p.id, lack);
    this.pay(p, pw.cost, 1);
    b.charge = p.free ? sec(1) : pw.cooldown;
    if (pw.kind === 'scan') return startPass(this, b, x, y);
    if (pw.kind === 'cyber') return hack(this, p.id, x, y, pw.radius);
    if (pw.kind === 'icbm') return launch(this, b, x, y);
    const u = this.spawn(p.id, 'cruise', b.cx, b.cy);
    const dx = x - u.x;
    const dy = y - u.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    u.dx = u.ax = dx / d;
    u.dy = u.ay = dy / d;
    u.orders.push({ k: 'strike', x, y });
    this.emit({ t: 'launch', from: b.id, kind: 'cruise', x: b.cx, y: b.cy, owner: p.id });
  }

  /** Conditions du prochain âge, même s'il est au-delà de la limite de la partie. */
  nextUp(p: Player): AgeUp | null {
    const next = nextAge(p.age);
    return next ? AGE_UP[next]! : null;
  }

  private reachAge(p: Player): void {
    p.age = nextAge(p.age)!;
    const next = (k: UnitKind): UnitKind => (UNITS[k].upgrade && UNITS[UNITS[k].upgrade].age <= p.age ? UNITS[k].upgrade : k);
    for (const u of this.units) if (u.owner === p.id && next(u.kind) !== u.kind) u.become(next(u.kind));
    for (const b of this.solid) if (b.owner === p.id) for (const q of b.queue) q.kind = next(q.kind);
    this.emit({ t: 'age', player: p.id, age: p.age });
  }

  private cmdTrain(p: Player, id: EntityId, kind: UnitKind): void {
    const b = this.getBuilding(id);
    const def = UNITS[kind];
    if (!b || !def || b.owner !== p.id || !b.done || !trainable(b.kind, p.age).includes(kind)) return;
    if (b.def.stands && this.units.filter((u) => u.home === b.id).length + b.queue.length >= b.def.stands.length) return this.notice(p.id, 'noStand', undefined, undefined, b.kind);
    if (b.queue.length >= MAX_QUEUE) return this.notice(p.id, 'queueFull');
    if (def.spy) {
      const have = this.units.filter((u) => u.owner === p.id && u.def.spy).length;
      const coming = this.solid.reduce((n, x) => n + (x.owner === p.id ? x.queue.filter((q) => UNITS[q.kind].spy).length : 0), 0);
      if (have + coming >= SPY_MAX) return this.notice(p.id, 'spyLimit');
    }
    if (def.mask && decoysOf(this, p.id, kind) >= decoyCap(kind)) return this.notice(p.id, 'decoyLimit');
    if (def.trader && tradersFull(this, p.id)) return this.notice(p.id, 'traderLimit');
    if (p.pop + def.pop > MAX_POP) return this.notice(p.id, 'popCap');
    const lack = this.canAfford(p, def.cost);
    if (lack) return this.notice(p.id, lack);
    this.pay(p, def.cost, 1);
    p.pop += def.pop;
    b.queue.push({ kind, t: p.free ? def.buildTime : 0 });
  }

  // ------------------------------------------------------------------ simulation

  step(commands: PlayerCommand[] = []): void {
    if (this.over) return;
    this.tick++;
    this.events = [];
    this.fields.beginTick(this.tick);
    this.diplomacy.update();
    for (const b of this.brains) for (const cmd of b.think(this)) this.exec({ player: b.player, cmd });
    for (const c of commands) this.exec(c);
    if (this.pathsDirty && this.tick % 40 === 0) {
      this.pathsDirty = false;
      this.map.version++;
    }
    if (this.maxAge > 1 && this.tick % 10 === 0) updatePower(this);
    if (this.maxAge > 3) {
      updateAssets(this);
      updateOrbit(this);
    }
    if (this.tick % 20 === 0) calmPrice(this);
    this.updateEconomy();
    this.grid.rebuild(this.units);
    if (this.maxAge > 1) {
      for (const b of this.solid) {
        if (!b.done || b.hp <= 0) continue;
        if (b.def.tank) updateStock(this, b);
        if (b.def.station) serveStation(this, b);
      }
    }
    if (this.maxAge > 2) this.updateJammers();
    landShells(this);
    if (this.config.icbm) updateStrikes(this);
    for (const b of this.buildings) b.builders = 0;
    // Sens de parcours alterné : aucun joueur ne tire systématiquement en premier.
    const n = this.units.length;
    for (let i = 0; i < n; i++) {
      const u = this.units[this.tick % 2 === 0 ? i : n - 1 - i];
      if (u.hp > 0) updateUnit(this, u);
    }
    for (const b of this.solid) if (b.done && b.hp > 0 && b.def.weapon && running(b)) updatePillbox(this, b);
    moveUnits(this);
    if (this.tick % 20 === 0 && !this.config.stress) this.checkDefeat();
    this.removeDead();
    if (this.tick % 5 === 0) updateVisibility(this);
  }

  private updateJammers(): void {
    this.jammers.length = 0;
    for (const u of this.units) if (u.def.jam && u.hp > 0) this.jammers.push({ owner: u.owner, x: u.x, y: u.y, r: u.def.jam });
    for (const b of this.solid) if (b.def.jam && b.done && b.hp > 0 && running(b)) this.jammers.push({ owner: b.owner, x: b.cx, y: b.cy, r: b.def.jam });
  }

  /** Cette unité est-elle sous le brouillage d'un ennemi ? */
  jammed(u: Unit): boolean {
    for (const j of this.jammers) {
      if ((j.x - u.x) ** 2 + (j.y - u.y) ** 2 < j.r * j.r && this.isEnemy(u.owner, j.owner)) return true;
    }
    return false;
  }

  /** Prévient le joueur que ses drones tombent, sans le noyer d'alertes. */
  noteJam(u: Unit): void {
    const p = this.players[u.owner];
    p.lost++;
    if (this.tick - (p.lastNotice.jammed ?? -9999) < sec(25)) return;
    p.lastNotice.jammed = this.tick;
    this.notice(u.owner, 'jammed', u.x, u.y);
  }

  /** Prévient qu'un aérodrome ou une base avancée n'a plus de quoi servir ceux qui attendent. */
  noteStock(b: Building, code: 'noFuel' | 'noParts'): void {
    const p = this.players[b.owner];
    if (this.tick - (p.lastNotice[code] ?? -9999) < sec(40)) return;
    p.lastNotice[code] = this.tick;
    this.notice(b.owner, code, b.cx, b.cy, b.kind);
  }

  /** Un véhicule vient de tomber en panne sèche. */
  noteEmpty(u: Unit): void {
    const p = this.players[u.owner];
    if (this.tick - (p.lastNotice.dryTank ?? -9999) < sec(40)) return;
    p.lastNotice.dryTank = this.tick;
    this.notice(u.owner, 'dryTank', u.x, u.y);
  }

  /** Un bâtiment vient de s'éteindre, faute de courant. */
  noteDark(b: Building): void {
    const p = this.players[b.owner];
    if (this.tick - (p.lastNotice.noPower ?? -9999) < sec(20)) return;
    p.lastNotice.noPower = this.tick;
    this.notice(b.owner, 'noPower', b.cx, b.cy, b.kind);
  }

  /** Un espion vient d'être démasqué par ces camps, un bit par camp. */
  noteSpy(u: Unit, bits: number): void {
    const foes = this.players.filter((p) => (bits >> p.id) & 1 && this.isEnemy(p.id, u.owner));
    if (foes.length === 0) return;
    const say = (id: PlayerId, code: NoticeCode, wait: number): void => {
      const p = this.players[id];
      if (this.tick - (p.lastNotice[code] ?? -9999) < sec(wait)) return;
      p.lastNotice[code] = this.tick;
      this.notice(id, code, u.x, u.y);
    };
    // Après une action, tout le monde est déjà au courant.
    if (u.cover > 0) return;
    say(u.owner, 'spySeen', 6);
    for (const p of foes) say(p.id, 'spyFound', 12);
  }

  private updateEconomy(): void {
    // Derricks que les raffineries peuvent encore servir, par camp.
    const wells = this.players.map(() => 0);
    if (this.maxAge > 1) for (const b of this.solid) if (b.kind === 'refinery' && b.done && b.hp > 0 && running(b)) wells[b.owner] += REFINERY_WELLS;
    for (const p of this.players) if (this.tick % MEN_TICKS === 0 && p.men < MEN_CAP) p.men++;
    for (const b of this.solid) {
      if (!b.done || b.hp <= 0) continue;
      if (b.hack > 0) b.hack--;
      // Saboté, il ne fait plus rien : ni formation, ni étude, ni revenu.
      if (b.sabotage > 0) {
        b.sabotage--;
        continue;
      }
      const p = this.players[b.owner];
      const on = running(b);
      if (b.charge > 0 && on && --b.charge === 0 && b.kind === 'icbm' && !p.free) this.emit({ t: 'silo', stage: 'armed', owner: b.owner, x: b.cx, y: b.cy });
      if (b.kind === 'derrick') {
        const beat = Math.round(OIL_TICKS[p.age] / yieldFactor(p) / dataYield(this, p.id));
        if ((this.tick + b.id) % beat === 0) p.oil++;
        if (wells[b.owner]-- > 0 && (this.tick + b.id) % (beat * REFINERY_GAIN) === 0) p.oil++;
      } else if (b.kind === 'hq') {
        if ((this.tick + b.id) % HQ_STEEL_TICKS === 0) p.steel++;
      } else if (b.kind === 'hospital') {
        if ((this.tick + b.id) % HOSPITAL_MEN_TICKS === 0 && p.men < MEN_CAP) p.men++;
        if ((this.tick + b.id) % HOSPITAL_HEAL_TICKS === 0) {
          this.grid.query(this.units, b.cx, b.cy, HOSPITAL_RADIUS, (u) => {
            if (this.isAlly(b.owner, u.owner) && u.def.armor === 'infantry' && u.hp > 0 && u.hp < u.def.hp) {
              u.hp = Math.min(u.def.hp, u.hp + 1);
            }
          });
        }
      }
      if (b.research > 0 && ++b.research > this.nextUp(p)!.time) {
        b.research = 0;
        this.reachAge(p);
      }
      updateStudy(this, b);
      const q = b.queue[0];
      if (!on) continue;
      // Avec du courant, un arsenal gagne un tic sur quatre.
      if (q && b.def.boost && b.powered && p.age > 1 && (this.tick + b.id) % Math.round(1 / b.def.boost) === 0) q.t++;
      if (q && b.kind === 'dronepad' && this.assets[b.owner].data && (this.tick + b.id) % DATA_BOOST === 0) q.t++;
      // Appareil terminé mais plus de place : il attend dans le hangar.
      if (q && b.def.stands && q.t + 1 >= UNITS[q.kind].buildTime && freeStand(this, b) < 0) continue;
      if (q && ++q.t >= UNITS[q.kind].buildTime) {
        b.queue.shift();
        this.players[b.owner].pop -= UNITS[q.kind].pop;
        this.deliver(b, q.kind);
      }
    }
  }

  /** Fait sortir une unité formée et l'envoie au point de ralliement. */
  private deliver(b: Building, kind: UnitKind): void {
    if (b.def.stands) {
      const stand = freeStand(this, b);
      const at = standPos(b, stand);
      const u = this.spawn(b.owner, kind, at.x, at.y);
      u.home = b.id;
      u.stand = stand;
      u.landed = true;
      u.dx = u.ax = 0;
      u.dy = u.ay = 1;
      this.players[b.owner].stats.trained++;
      this.emit({ t: 'trained', id: u.id, kind, owner: b.owner });
      return;
    }
    const c = this.config.size / 2;
    const toX = b.rally?.x ?? c;
    const toY = b.rally?.y ?? c;
    let best: [number, number] = [b.tx, b.ty + b.def.h];
    let bestD = Infinity;
    for (let y = b.ty - 1; y <= b.ty + b.def.h; y++) {
      for (let x = b.tx - 1; x <= b.tx + b.def.w; x++) {
        if (!this.map.free(x, y)) continue;
        const d = (x + 0.5 - toX) ** 2 + (y + 0.5 - toY) ** 2;
        if (d < bestD) {
          bestD = d;
          best = [x, y];
        }
      }
    }
    const u = this.spawn(b.owner, kind, best[0] + 0.5, best[1] + 0.5);
    this.players[b.owner].stats.trained++;
    this.emit({ t: 'trained', id: u.id, kind, owner: b.owner });
    if (u.def.trader) return startTrading(this, u);
    // Les pièces viennent de l'arsenal : le camion part les chercher.
    if (u.def.spares) u.ammo = 0;
    if (b.rally) {
      const node = kind === 'worker' && b.rally.node ? this.getNode(b.rally.node) : null;
      if (node) {
        const n = nearestNode(this, node.x, node.y, 4, true) ?? node;
        this.giveOrder(u, { k: 'harvest', node: n.id });
      } else {
        this.giveOrder(u, {
          k: 'move',
          x: b.rally.x,
          y: b.rally.y,
          fx: Math.floor(b.rally.x),
          fy: Math.floor(b.rally.y),
          attack: false,
        });
      }
    } else if (kind === 'worker') {
      // Sans ralliement, un nouveau sapeur part récolter au plus près.
      const n = nearestNode(this, u.x, u.y, 14, true);
      if (n) this.giveOrder(u, { k: 'harvest', node: n.id });
    }
  }

  onBuilt(b: Building): void {
    this.players[b.owner].stats.built++;
    // Un pouvoir neuf se prépare d'abord.
    const wait = b.def.power?.cooldown ?? (b.def.shield ? ABM_RELOAD : 0);
    if (wait > 0) b.charge = this.players[b.owner].free ? 0 : wait >> 1;
    if (b.def.passable) this.setOverlay(b);
    else this.notice(b.owner, 'built', b.cx, b.cy, b.kind);
  }

  takeSteel(node: SteelNode): void {
    node.amount--;
    this.dirtyNodes.add(node.id);
    if (node.amount <= 0) {
      this.map.occupied[this.map.idx(node.x, node.y)] = 0;
      this.map.version++;
    }
  }

  damageBuilding(b: Building, amount: number, by: PlayerId): void {
    if (b.hp <= 0) return;
    if (!b.def.passable && !b.def.mask) amount *= armorFactor(this.players[b.owner], 'building');
    b.hp -= amount;
    this.players[b.owner].hurt[by] += amount;
    if (!b.def.passable) this.noteAttack(b.owner, b.cx, b.cy, true);
    if (b.hp > 0 || b.def.passable) return;
    if (b.def.mask) burst(this, b, by);
    else if (by !== b.owner) this.players[by].stats.kills++;
  }

  private removeDead(): void {
    let deadUnits = false;
    if (this.units.some((u) => u.hp <= 0)) wreck(this);
    for (const u of this.units) {
      if (u.hp > 0) continue;
      deadUnits = true;
      this.clearOrders(u);
      this.entities.delete(u.id);
      const p = this.players[u.owner];
      p.pop -= u.def.pop;
      if (u.spent) continue;
      if (!u.def.auto && !u.def.mask) p.stats.losses++;
      if (u.def.tanker) blast(this, u.owner, u.x, u.y, u.ammo / u.def.tanker);
      this.emit({ t: 'death', id: u.id, kind: u.kind, x: u.x, y: u.y, dx: u.dx, dy: u.dy, owner: u.owner });
    }
    if (deadUnits) {
      const before = this.units.length;
      const dead = this.config.stress ? this.units.filter((u) => u.hp <= 0) : [];
      this.units = this.units.filter((u) => u.hp > 0);
      if (this.config.stress) for (const u of dead) this.spawnStressUnit(u.owner);
      if (this.units.length !== before) this.grid.rebuild(this.units);
    }
    let deadBuildings = false;
    for (const b of this.buildings) {
      if (b.hp > 0) continue;
      deadBuildings = true;
      this.entities.delete(b.id);
      const p = this.players[b.owner];
      for (const q of b.queue) p.pop -= UNITS[q.kind].pop;
      if (b.def.passable) {
        const i = this.map.idx(b.tx, b.ty);
        this.map.overlay[i] = OVERLAY_NONE;
        this.map.overlayId[i] = 0;
        this.pathsDirty = true;
      } else {
        for (let y = b.ty; y < b.ty + b.def.h; y++) {
          for (let x = b.tx; x < b.tx + b.def.w; x++) this.map.occupied[this.map.idx(x, y)] = 0;
        }
        this.map.version++;
      }
      if (b.kind === 'refinery' && b.done) blast(this, b.owner, b.cx, b.cy, 1.8);
      if (b.kind === 'fob' && b.done) blast(this, b.owner, b.cx, b.cy, (1.5 * b.fuel) / b.def.tank!);
      this.emit({ t: 'collapse', kind: b.kind, x: b.cx, y: b.cy, owner: b.owner });
      if (b.kind === 'icbm') this.emit({ t: 'silo', stage: 'lost', owner: b.owner, x: b.cx, y: b.cy });
    }
    if (deadBuildings) {
      this.buildings = this.buildings.filter((b) => b.hp > 0);
      this.solid = this.solid.filter((b) => b.hp > 0);
    }
  }

  /** Un camp est vaincu quand il n'a plus ni QG, ni caserne, ni arsenal. */
  private checkDefeat(): void {
    // D'abord le compte, ensuite les conséquences : deux camps peuvent tomber ensemble.
    const fallen = this.players.filter((p) => !p.defeated && !this.solid.some((b) => b.owner === p.id && b.hp > 0 && BASTIONS.includes(b.kind)));
    for (const p of fallen) p.defeated = true;
    for (const p of fallen) this.ruin(p);
    this.checkVictory();
  }

  /** Le joueur est parti : une IA prend son camp comme il l'a laissé. */
  relieve(player: PlayerId, level: Difficulty): void {
    const p = this.players[player];
    if (p.setup.ai) return;
    p.setup.ai = level;
    const at = this.brains.findIndex((b) => b.player > player);
    this.brains.splice(at < 0 ? this.brains.length : at, 0, new AiBrain(player, level, this.config));
  }

  /** Le joueur est de retour : l'IA lui rend son camp en l'état. */
  restore(player: PlayerId): void {
    this.players[player].setup.ai = null;
    const at = this.brains.findIndex((b) => b.player === player);
    if (at >= 0) this.brains.splice(at, 1);
  }

  private defeat(p: Player): void {
    if (p.defeated) return;
    p.defeated = true;
    this.ruin(p);
    this.checkVictory();
  }

  private ruin(p: Player): void {
    for (const u of this.units) if (u.owner === p.id) u.hp = 0;
    for (const b of this.buildings) if (b.owner === p.id) b.hp = 0;
    this.emit({ t: 'defeat', player: p.id });
  }

  private checkVictory(): void {
    if (this.over) return;
    const alive = this.players.filter((p) => !p.defeated);
    // Une trêve ne suffit pas à finir la partie : il faut une alliance entre tous les survivants.
    if (alive.some((a) => alive.some((b) => !this.isAlly(a.id, b.id)))) return;
    this.over = true;
    this.winners = alive.map((p) => p.id);
    this.emit({ t: 'gameover', winners: this.winners });
  }

  /** Empreinte de l'état : sert à détecter une désynchronisation. */
  hash(): number {
    let h = 0x811c9dc5;
    const f = new Float64Array(1);
    const u32 = new Uint32Array(f.buffer);
    const mix = (v: number): void => {
      f[0] = v;
      h = Math.imul(h ^ u32[0], 0x01000193);
      h = Math.imul(h ^ u32[1], 0x01000193);
    };
    mix(this.tick);
    mix(this.rng.state);
    mix(this.oilPrice);
    mix(this.menPrice);
    for (const p of this.players) {
      mix(p.steel);
      mix(p.oil);
      mix(p.men);
      mix(p.pop);
      if (p.age > 1) mix(p.age);
      for (const t of TECH_IDS) if (p.tech[t]) mix(p.tech[t]);
      if (this.config.diplomacy) for (const r of this.diplomacy.relations[p.id]) mix(r === 'enemy' ? 0 : r === 'ally' ? 1 : 2);
    }
    for (const u of this.units) {
      mix(u.id);
      mix(u.x);
      mix(u.y);
      mix(u.hp);
      mix(u.cooldown);
      mix(u.orders.length);
      if (u.def.flight) mix(u.fuel * 64 + u.ammo);
      if (u.def.engine) mix(u.fuel);
      if (u.def.tanker || u.def.spares) mix(u.ammo);
      if (u.def.trader) mix(u.carry * 2 + (u.returning ? 1 : 0));
      if (this.maxAge > 2) mix(u.jam * 1024 + u.aps * 2 + (u.fiber ? 1 : 0));
      if (u.def.spy) mix(u.inside * 1024 + u.cover + u.prep);
      else if (u.inside) mix(u.inside);
    }
    for (const s of this.scans) mix(s.x * 512 + s.y);
    for (const s of this.strikes) mix(s.x * 512 + s.y + s.land);
    for (const f of this.fallout) mix(f.x * 512 + f.y + f.until);
    for (const b of this.buildings) {
      mix(b.id);
      mix(b.hp);
      mix(b.progress);
      if (b.def.power || b.def.shield) mix(b.charge);
      if (b.down > 0 || b.hack > 0) mix(b.down * 4096 + b.hack);
      if (b.sat !== 'watch') mix(b.sat === 'nav' ? 1 : 2);
      if (b.study || b.sabotage > 0) mix(b.studied * 4096 + b.sabotage);
      if (b.def.draw && this.maxAge > 1) mix(b.powered ? 1 : 0);
      if (b.def.tank) mix(b.fuel * 1024 + b.parts);
    }
    return h >>> 0;
  }
}

/** Bâtiments à détruire pour vaincre un camp. */
const BASTIONS: BuildingKind[] = ['hq', 'barracks', 'arsenal'];

/** Fantassin de base de chaque âge. */
const FOOT: Record<AgeId, UnitKind> = { 1: 'rifle', 2: 'soldier', 3: 'assault', 4: 'ranger', 5: 'trooper' };

/** Composition des armées du test de charge. */
const STRESS_MIX: Record<AgeId, UnitKind[]> = {
  1: ['rifle', 'rifle', 'rifle', 'rifle', 'mg', 'cavalry', 'gun', 'tank'],
  2: ['soldier', 'soldier', 'soldier', 'lmg', 'bazooka', 'car', 'howitzer', 'medium'],
  3: ['assault', 'assault', 'assault', 'gpmg', 'rpg', 'apc', 'tank60', 'tank60', 'rockets', 'aav'],
  4: ['ranger', 'ranger', 'gpmg', 'atgm', 'sniper', 'ifv', 'tank90', 'tank90', 'spg', 'rockets'],
  5: ['trooper', 'trooper', 'support', 'atgm', 'operator', 'operator', 'robot', 'robot', 'ifv', 'mbt', 'spg', 'aav'],
};

const RANK: Record<UnitKind, number> = {
  dummy: 0,
  tank60: 0,
  tank90: 0,
  apc: 1,
  halftrack: 1,
  lifter: 6,
  assault: 2,
  ranger: 2,
  gpmg: 3,
  rpg: 3,
  manpads: 4,
  sniper: 5,
  rockets: 5,
  heli: 6,
  gunship: 6,
  mig: 6,
  striker: 6,
  stealth: 6,
  cruise: 6,
  heavy: 0,
  tank: 0,
  medium: 0,
  mbt: 0,
  robot: 0,
  ifv: 1,
  cavalry: 1,
  car: 1,
  rifle: 2,
  soldier: 2,
  trooper: 2,
  support: 3,
  atgm: 3,
  bazooka: 3,
  mg: 3,
  lmg: 3,
  worker: 4,
  flak: 4,
  aav: 4,
  jammer: 4,
  truck: 5,
  spares: 5,
  trader: 5,
  spy: 6,
  operator: 5,
  spg: 5,
  gun: 5,
  howitzer: 5,
  fighter: 6,
  bomber: 6,
  jet: 6,
  male: 6,
  recon: 6,
  kamikaze: 6,
  fpv: 6,
};

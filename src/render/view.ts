import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type DataTexture,
} from 'three';
import { BUILDINGS, BUILDING_KINDS, FIBER_RANGE, FOB_RANGE, PIPE_RANGE, PUMP_RANGE, RESTOCK_AT, UNITS, UNIT_KINDS, weaponOf, type BuildingKind, type UnitKind } from '../sim/data';
import { generateMap, type GameMap } from '../sim/map';
import {
  B,
  B_STRIDE,
  F_CARRYING,
  F_FIBER,
  F_FLYING,
  F_INSIDE,
  F_JAMMED,
  F_LANDING,
  F_LOW,
  F_MENDING,
  F_MOVING,
  F_TRENCH,
  F_UNMASKED,
  F_WORKING,
  U,
  U_STRIDE,
  VISIBLE,
  type PassView,
  type Snapshot,
  type SiloView,
} from '../sim/snapshot';
import type { Relation, GameConfig } from '../sim/types';
import { Bands, orbiterGeometry, type Band } from './bands';
import { Strategic } from './strategic';
import { Effects } from './effects';
import { InstancedModel } from './instanced';
import { makeFogTexture, modelMaterial, shared } from './materials';
import { buildingGeometry, mineGeometry, N_E, N_N, N_S, N_W, scaffoldGeometry, trenchGeometry, unitGeometry, wireGeometry, type SolidKind } from './models';
import { col, TEAM_COLORS } from './palette';
import { Terrain } from './terrain';

/** Tranchées, barbelés et mines se dessinent case par case. */
const isLine = (k: BuildingKind): k is Exclude<BuildingKind, SolidKind> => BUILDINGS[k].line;
const SOLID_KINDS = BUILDING_KINDS.filter((k): k is SolidKind => !isLine(k));

export interface UnitView {
  id: number;
  kind: UnitKind;
  owner: number;
  x: number;
  y: number;
  px: number;
  py: number;
  dx: number;
  dy: number;
  ax: number;
  ay: number;
  hp: number;
  flags: number;
  order: number;
  // Lissage propre à l'affichage
  rx: number;
  ry: number;
  yx: number;
  yy: number;
  phase: number;
  amp: number;
  kick: number;
  turret: number;
  sink: number;
  /** Altitude, inclinaison et assiette d'un avion. */
  alt: number;
  bank: number;
  pitch: number;
  ammo: number;
  /** Part du réservoir ou de l'autonomie qui reste, de 0 à 1. */
  fuel: number;
  seen: number;
}

export interface BuildingView {
  id: number;
  kind: BuildingKind;
  owner: number;
  tx: number;
  ty: number;
  hp: number;
  built: number;
  train: number;
  ax: number;
  ay: number;
  /** Faux si le bâtiment est arrêté faute de courant. */
  on: boolean;
  /** Part de la panne qui reste après un sabotage, 0 sinon. */
  sab: number;
  /** Part de la panne qui reste après une cyberattaque, 0 sinon. */
  hack: number;
  /** Notre leurre, reconnu par l'ennemi. */
  found: boolean;
  /** Pétrole et pièces en stock, -1 si le bâtiment n'en garde pas ou si on l'ignore. */
  fuel: number;
  parts: number;
  /** Un derrick proche remplit le réservoir. */
  piped: boolean;
  /** Angle perdu par une antenne pendant qu'elle est à l'arrêt. */
  spin: number;
  /** Faux si le bâtiment n'est plus en vue : dernière image connue. */
  live: boolean;
  seen: number;
  turret: number;
  kick: number;
}

interface Corpse {
  kind: UnitKind;
  owner: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  t: number;
  /** Altitude restante d'un avion abattu, -1 une fois au sol. */
  alt: number;
  /** Tombé faute de liaison radio : il chute sans prendre feu. */
  jammed: boolean;
}

/** Altitude de croisière, puis en approche. */
const CRUISE = 3.6;
const APPROACH = 1.1;
/** Les drones volent plus bas ; en approche, un drone kamikaze plonge sur sa cible. */
const LEVEL: Partial<Record<UnitKind, number>> = { fpv: 1.25, recon: 3, kamikaze: 2.7, male: 4.2, heli: 2.3, gunship: 2.3, lifter: 2.5, stealth: 4.2, cruise: 1.7 };
const DIVE = 0.25;
/** Au ras du sol, porte ouverte. */
const DOOR = 0.12;
const cruiseOf = (kind: UnitKind): number => LEVEL[kind] ?? CRUISE;

/** Cercle en pointillés de rayon 1 : zone de brouillage. */
function dashedRing(dashes: number, inner: number): BufferGeometry {
  const v: number[] = [];
  for (let i = 0; i < dashes; i++) {
    for (let k = 0; k < 2; k++) {
      const a = ((i + k * 0.3) / dashes) * Math.PI * 2;
      const b = ((i + (k + 1) * 0.3) / dashes) * Math.PI * 2;
      const at = (r: number, t: number): number[] => [Math.cos(t) * r, 0, Math.sin(t) * r];
      v.push(...at(inner, a), ...at(1, b), ...at(1, a), ...at(inner, a), ...at(inner, b), ...at(1, b));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v, 3));
  return g;
}

/** Hauteur d'un satellite à l'écran : bien au-dessus des avions, sans sortir du champ. */
const ORBIT = 7;
/** Jauges de carburant et de pièces. */
const FUEL_TINT = '#f0c65a';
const PARTS_TINT = '#9cc3d9';
/** Part de réservoir sous laquelle un véhicule est signalé. */
const LOW_FUEL = 0.25;
/** Vitesse des antennes tournantes, la même que dans modelMaterial. */
const DISH_SPEED = 1.1;
const BOLT: [number, number][] = [[0.12, 0.66], [-0.38, -0.08], [-0.06, -0.08], [-0.14, -0.66], [0.38, 0.1], [0.06, 0.1]];
const DROP: [number, number][] = [[0, 0.66], [-0.2, 0.28], [-0.36, -0.02], [-0.36, -0.28], [-0.2, -0.5], [0, -0.57], [0.2, -0.5], [0.36, -0.28], [0.36, -0.02], [0.2, 0.28]];
const FLAME: [number, number][] = [[0.06, 0.72], [-0.12, 0.34], [-0.3, 0.16], [-0.42, -0.14], [-0.34, -0.42], [-0.12, -0.58], [0.14, -0.58], [0.36, -0.4], [0.42, -0.1], [0.3, 0.2], [0.2, 0.06], [0.16, 0.38]];
const HAT: [number, number][] = [[0.3, 0.4], [0.1, 0.34], [-0.1, 0.44], [-0.3, 0.36], [-0.36, -0.14], [-0.7, -0.2], [-0.62, -0.36], [0.62, -0.36], [0.7, -0.2], [0.36, -0.14]];
const EYE: [number, number][] = [[0.7, 0], [0.36, 0.32], [0, 0.42], [-0.36, 0.32], [-0.7, 0], [-0.36, -0.32], [0, -0.42], [0.36, -0.32]];
/** Trois pales autour d'un disque : silo intercontinental. */
const TREFOIL: [number, number][] = [90, 210, 330].flatMap((mid) =>
  [-30, -10, 10, 30].flatMap((d, i): [number, number][] => {
    const a = ((mid + d) * Math.PI) / 180;
    const at = (r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
    return i === 0 ? [at(0.01), at(0.74)] : i === 3 ? [at(0.74), at(0.01)] : [at(0.74)];
  }),
);
/** Clé plate : manche et deux mâchoires, en morceaux convexes. */
const WRENCH: [number, number][][] = [1, -1].flatMap((s) => {
  const turn = ([x, y]: [number, number]): [number, number] => [(x * 0.8 - y * 0.6) * s, (x * 0.6 + y * 0.8) * s];
  return [
    [[-0.12, -0.02], [0.12, -0.02], [0.12, 0.3], [-0.12, 0.3]],
    [[-0.12, 0.2], [0.12, 0.2], [0.32, 0.36], [0.32, 0.44], [-0.32, 0.44], [-0.32, 0.36]],
    [[0.12, 0.43], [0.32, 0.43], [0.28, 0.74], [0.12, 0.66]],
    [[-0.32, 0.43], [-0.12, 0.43], [-0.12, 0.66], [-0.28, 0.74]],
  ].map((p) => (p as [number, number][]).map(turn));
});
const disc = (r: number): [number, number][] => Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r]);

/** Pastille sombre avec un dessin plein au centre, ou en plusieurs morceaux convexes, à montrer face à la caméra. `core` : tache sombre par-dessus. */
function badge(shape: [number, number][] | [number, number][][], css: string, core?: [number, number][]): BufferGeometry {
  const pos: number[] = [];
  const colors: number[] = [];
  const fan = (points: [number, number][], z: number, c: Color, o: [number, number] = [0, 0]): void => {
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      pos.push(o[0], o[1], z, a[0], a[1], z, b[0], b[1], z);
      for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
    }
  };
  fan(Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * Math.PI * 2), Math.sin((i / 20) * Math.PI * 2)] as [number, number]), 0, col('#1a1712'));
  if (Array.isArray(shape[0][0])) for (const p of shape as [number, number][][]) fan(p, 0.01, col(css), [(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]);
  else fan(shape as [number, number][], 0.01, col(css));
  if (core) fan(core, 0.02, col('#1a1712'));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return g;
}

const HEAD_HEIGHT: Record<UnitKind, number> = {
  worker: 1.05, rifle: 1.05, mg: 1, cavalry: 1.6, gun: 1.1, tank: 1.35,
  soldier: 1.05, lmg: 0.95, bazooka: 1.1, car: 1.15, medium: 1.25, heavy: 1.5, howitzer: 1.25, flak: 1.35, fighter: 0.95, bomber: 1.1,
  trooper: 1.05, support: 1.05, atgm: 1, operator: 1.35, robot: 1.1, ifv: 1.25, mbt: 1.35, spg: 1.45, aav: 1.5, jammer: 1.8,
  jet: 1.1, male: 0.95, recon: 0.6, kamikaze: 0.6, fpv: 0.5,
  assault: 1.05, gpmg: 1, rpg: 1.1, manpads: 1.25, apc: 1.1, tank60: 1.25, rockets: 1.45, heli: 1.25, mig: 1.15, striker: 1.15,
  ranger: 1.05, sniper: 0.7, tank90: 1.35, gunship: 1.3, stealth: 0.95, cruise: 0.5,
  truck: 1.15, spares: 1.2, dummy: 1.2, spy: 1.1, halftrack: 1.2, lifter: 1.45, trader: 1.15,
};
const ROOF: Record<SolidKind, number> = { hq: 3.3, depot: 1.4, derrick: 2.5, barracks: 1.8, arsenal: 2.3, hospital: 1.4, pillbox: 1.2, airfield: 1.6, radar: 2.6, flaktower: 1.4, dronepad: 1.7, jamtower: 2.9, sam: 1.8, heliport: 1.3, satellite: 2.2, silo: 1.7, refinery: 2.9, powerplant: 2.7, datacenter: 1.6, dummysam: 1.8, market: 2.1, icbm: 1.5, abm: 1.4, fob: 1.7 };
const SMOKE: Partial<Record<SolidKind, [number, number, number][]>> = {
  hq: [[-0.75, 2.1, -0.95]],
  barracks: [[-0.9, 1.5, -0.95]],
  arsenal: [
    [1.3, 2.4, -0.85],
    [1.3, 2, -0.35],
  ],
  refinery: [[1.62, 2.75, -1.08]],
  powerplant: [
    [-0.62, 2.35, -0.55],
    [-0.62, 2.35, -0.55],
    [1.02, 2.6, -1.02],
  ],
};

/** Bâtiment ennemi aperçu puis perdu de vue, tel qu'on le connaît. */
export type Remembered = [id: number, kind: BuildingKind, owner: number, tx: number, ty: number, hp: number, built: number];

export class WorldView {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 1, 260);
  map!: GameMap;
  units = new Map<number, UnitView>();
  buildings = new Map<number, BuildingView>();
  vis: Uint8Array | null = null;
  selected = new Set<number>();
  hovered = 0;
  /** Bâtiments où se cache un de nos espions : lequel, et s'il est prêt à agir. */
  hideouts = new Map<number, { spy: number; ready: boolean }>();
  /** Nombre de soldats à bord de chacun de nos transports. */
  cargo = new Map<number, number>();
  /** Zone visée par un satellite ou un missile, sous le curseur. */
  aim: { x: number; y: number; r: number; css: string } | null = null;
  viewer = 0;
  /** Relation de chaque camp avec le joueur ; null pour un spectateur. */
  relations: Relation[] | null = null;
  /** Point regardé par la caméra, en cases. */
  target = { x: 20, y: 20 };
  zoom = 30;
  frames = { fps: 0, cost: 0, drawn: 0 };

  private material = modelMaterial();
  private world: Group | null = null;
  private terrain!: Terrain;
  private effects!: Effects;
  private unitModels!: Record<UnitKind, InstancedModel>;
  private buildingModels!: Record<SolidKind, InstancedModel>;
  private trenches!: InstancedModel[];
  private wires!: InstancedModel;
  private mines!: InstancedModel;
  /** Passages de satellite, en cours ou annoncés, et bande proposée sous le curseur. */
  passes: PassView[] = [];
  aimBand: Band | null = null;
  private bands!: Bands;
  /** Missiles en vol et retombées. */
  doom!: Strategic;
  /** Silos de tous les camps, publics. */
  silos: SiloView[] = [];
  private armed = new Set<number>();
  private trefoils!: InstancedMesh;
  /** Ondes de cyberattaque. */
  private waves: { x: number; y: number; r: number; t: number }[] = [];
  private orbiters!: InstancedModel;
  private scaffold!: InstancedModel;
  private bars!: InstancedMesh;
  private rings!: InstancedMesh;
  private bigRings!: InstancedMesh;
  private zones!: InstancedMesh;
  private tiles!: InstancedMesh;
  /** Pictogrammes : panne de courant, panne de carburant. */
  private bolts!: InstancedMesh;
  private drops!: InstancedMesh;
  /** Bâtiment saboté, espion caché, espion démasqué. */
  private flames!: InstancedMesh;
  private hats!: InstancedMesh;
  private eyes!: InstancedMesh;
  /** Places d'un transport, occupées ou libres. */
  private seats!: InstancedMesh;
  private wrenches!: InstancedMesh;
  private hoses!: InstancedMesh;
  private rally!: Line;
  private range!: Mesh;
  private ghost: Mesh | null = null;
  private ghostKind: BuildingKind | null = null;
  private corpses: Corpse[] = [];
  private pings: { x: number; y: number; t: number; css: string }[] = [];
  private fog!: DataTexture;
  private fogNow!: Float32Array;
  private explored = 0;
  private treesTick = 0;
  private nodesDirty = false;
  private trenchDirty = true;
  private sun = new DirectionalLight('#ffe9c4', 3.1);
  private hemi = new HemisphereLight('#c9dbea', '#7d6b4c', 1.75);
  private teamRgb: Color[] = [];
  private snapAt = 0;
  private interval = 50;
  private snapNo = 0;
  /** Altitude des avions disparus dans le dernier état reçu. */
  private lost = new Map<number, { alt: number; jammed: boolean }>();
  private lastFrame = 0;
  private dirty = { bars: 0, rings: 0, bigRings: 0, tiles: 0, zones: 0, bolts: 0, drops: 0, flames: 0, hats: 0, eyes: 0, trefoils: 0, seats: 0, wrenches: 0, hoses: 0 };
  /** Tuyaux enterrés à demi, d'un derrick à un réservoir. */
  private pipes: { x: number; y: number; tx: number; ty: number }[] = [];
  private tileList: { x: number; y: number; ok: boolean }[] = [];
  private tmp = new Vector3();
  private m4 = new Matrix4();
  private geometries = new Map<string, BufferGeometry>();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = col('#1c1812');
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.hemi);
  }

  private geo(key: string, make: () => BufferGeometry): BufferGeometry {
    let g = this.geometries.get(key);
    if (!g) {
      g = make();
      this.geometries.set(key, g);
    }
    return g;
  }

  /** Prépare une nouvelle partie. */
  load(config: GameConfig, viewer: number): void {
    if (this.world) {
      this.scene.remove(this.world);
      this.terrain.dispose();
    }
    this.viewer = viewer;
    this.units.clear();
    this.buildings.clear();
    this.hideouts.clear();
    this.selected.clear();
    this.corpses = [];
    this.pings = [];
    this.vis = null;
    this.relations = null;
    this.passes = [];
    this.aimBand = null;
    this.waves = [];
    this.ghost = null;
    this.ghostKind = null;
    this.tileList = [];
    this.explored = 0;
    this.trenchDirty = true;
    this.map = generateMap(config.seed, config.size, config.players.length);
    this.teamRgb = config.players.map((p) => col(TEAM_COLORS[p.color % TEAM_COLORS.length].css));
    this.fog = makeFogTexture(config.size);
    this.fogNow = new Float32Array(config.size * config.size);
    const g = new Group();
    this.world = g;
    this.scene.add(g);
    this.terrain = new Terrain(this.map, config.seed, this.material);
    g.add(this.terrain.group);
    const model = (key: string, make: () => BufferGeometry, cap: number, shadow = true, receive = false): InstancedModel =>
      new InstancedModel(g, this.geo(key, make), this.material, cap, shadow, receive);
    this.unitModels = Object.fromEntries(
      UNIT_KINDS.map((k) => [k, model(`u:${k}`, () => unitGeometry(k), 64)]),
    ) as Record<UnitKind, InstancedModel>;
    this.buildingModels = Object.fromEntries(
      SOLID_KINDS.map((k) => [k, model(`b:${k}`, () => buildingGeometry(k), 8, true, true)]),
    ) as Record<SolidKind, InstancedModel>;
    this.trenches = Array.from({ length: 16 }, (_, m) => model(`t:${m}`, () => trenchGeometry(m), 16, true, true));
    this.wires = model('wire', wireGeometry, 32);
    this.mines = model('mines', mineGeometry, 32, false, true);
    this.scaffold = model('scaffold', scaffoldGeometry, 8);
    this.orbiters = model('orbiter', orbiterGeometry, 4);
    this.bands = new Bands(config.size, (x, y) => this.terrain.heightAt(x, y));
    g.add(this.bands.mesh);
    this.effects = new Effects(
      this.material,
      (x, y) => this.terrain.heightAt(x, y),
      (id) => {
        const u = this.units.get(id);
        return u ? { x: u.rx, y: this.terrain.heightAt(u.rx, u.ry) + u.alt + 0.45, z: u.ry } : null;
      },
    );
    g.add(this.effects.group);
    this.doom = new Strategic(this.material, this.effects, (x, y) => this.terrain.heightAt(x, y), (x, y, r) => this.terrain.scorch(x, y, r));
    g.add(this.doom.group);
    this.armed.clear();

    const overlay = (geo: BufferGeometry, cap: number, opacity: number, depth: boolean, order: number): InstancedMesh => {
      const mesh = new InstancedMesh(
        geo,
        new MeshBasicMaterial({ transparent: true, opacity, depthTest: depth, depthWrite: false, vertexColors: geo.hasAttribute('color') }),
        cap,
      );
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, col('#ffffff'));
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      g.add(mesh);
      return mesh;
    };
    this.bars = overlay(new PlaneGeometry(1, 1), 1600, 1, false, 9);
    this.bolts = overlay(badge(BOLT, '#f6cf4a'), 48, 1, false, 10);
    this.drops = overlay(badge(DROP, '#f0a03c'), 160, 1, false, 10);
    this.flames = overlay(badge(FLAME, '#ff7a3c'), 48, 1, false, 10);
    this.hats = overlay(badge(HAT, '#f3ead2'), 16, 1, false, 10);
    this.eyes = overlay(badge(EYE, '#ff8d7a', disc(0.2)), 48, 1, false, 10);
    this.trefoils = overlay(badge(TREFOIL, '#f2c53a', disc(0.17)), 8, 1, false, 10);
    this.seats = overlay(badge(disc(0.6), '#ffffff'), 480, 1, false, 10);
    this.wrenches = overlay(badge(WRENCH, '#dfe6ea'), 160, 1, false, 10);
    this.hoses = overlay(new BoxGeometry(1, 0.05, 0.05), 320, 1, true, 3);
    const ring = new RingGeometry(0.88, 1, 28);
    ring.rotateX(-Math.PI / 2);
    this.rings = overlay(ring, 700, 0.95, true, 3);
    const thin = new RingGeometry(0.965, 1, 56);
    thin.rotateX(-Math.PI / 2);
    this.bigRings = overlay(thin, 32, 0.95, true, 3);
    this.zones = overlay(dashedRing(44, 0.985), 48, 0.85, false, 4);
    const tile = new PlaneGeometry(0.94, 0.94);
    tile.rotateX(-Math.PI / 2);
    this.tiles = overlay(tile, 128, 0.45, false, 4);
    this.rally = new Line(new BufferGeometry(), new LineBasicMaterial({ color: '#f3ead2', transparent: true, opacity: 0.8, depthTest: false }));
    this.rally.renderOrder = 4;
    this.rally.frustumCulled = false;
    g.add(this.rally);
    const range = new RingGeometry(0.985, 1, 72);
    range.rotateX(-Math.PI / 2);
    this.range = new Mesh(range, new MeshBasicMaterial({ color: '#f3ead2', transparent: true, opacity: 0.5, depthTest: false }));
    this.range.renderOrder = 4;
    g.add(this.range);
    const s = this.map.starts[Math.max(0, viewer)];
    this.target = viewer < 0 ? { x: config.size / 2, y: config.size / 2 } : { x: s.x + 3, y: s.y + 3 };
  }

  /** Bâtiments ennemis hors de vue, pour la sauvegarde. */
  get remembered(): Remembered[] {
    const round = (n: number): number => Math.round(n * 1000) / 1000;
    return [...this.buildings.values()].filter((b) => !b.live).map((b) => [b.id, b.kind, b.owner, b.tx, b.ty, round(b.hp), round(b.built)]);
  }

  /** À appeler avant la première photographie de la partie rechargée. */
  remember(list: Remembered[]): void {
    for (const [id, kind, owner, tx, ty, hp, built] of list) {
      if (!BUILDINGS[kind]) continue;
      this.buildings.set(id, { id, kind, owner, tx, ty, hp, built, train: 0, ax: 1, ay: 0, on: true, sab: 0, hack: 0, found: false, fuel: -1, parts: -1, piped: false, spin: 0, live: false, seen: 0, turret: 0, kick: 0 });
    }
    this.trenchDirty = true;
  }

  /** Le joueur éliminé découvre toute la carte. */
  spectate(): void {
    this.viewer = -1;
    this.relations = null;
    this.vis = null;
    this.selected.clear();
  }

  // ------------------------------------------------------------------ données

  apply(s: Snapshot, now: number): void {
    this.snapNo++;
    if (this.snapAt > 0) this.interval = this.interval * 0.9 + Math.min(120, now - this.snapAt) * 0.1;
    this.snapAt = now;
    this.frames.cost = this.frames.cost * 0.95 + s.cost * 0.05;
    const n = s.units.length / U_STRIDE;
    for (let i = 0; i < n; i++) {
      const o = i * U_STRIDE;
      const d = s.units;
      const id = d[o + U.id];
      let v = this.units.get(id);
      const x = d[o + U.x];
      const y = d[o + U.y];
      if (!v) {
        v = {
          id,
          kind: UNIT_KINDS[d[o + U.kind]],
          owner: d[o + U.owner],
          x, y, px: x, py: y,
          dx: d[o + U.dx], dy: d[o + U.dy], ax: d[o + U.ax], ay: d[o + U.ay],
          hp: 1, flags: 0, order: 0,
          rx: x, ry: y, yx: d[o + U.dx], yy: d[o + U.dy],
          phase: (id * 1.7) % 6.28, amp: 0, kick: 0, turret: 0, sink: 0,
          alt: d[o + U.flags] & F_FLYING ? (d[o + U.kind] === FPV ? 0.5 : cruiseOf(UNIT_KINDS[d[o + U.kind]])) : 0, bank: 0, pitch: 0, ammo: 1, fuel: 1, seen: 0,
        };
        this.units.set(id, v);
      } else {
        v.px = v.x;
        v.py = v.y;
        // Rééquipement au changement d'âge.
        v.kind = UNIT_KINDS[d[o + U.kind]];
      }
      v.x = x;
      v.y = y;
      v.dx = d[o + U.dx];
      v.dy = d[o + U.dy];
      v.ax = d[o + U.ax];
      v.ay = d[o + U.ay];
      v.hp = d[o + U.hp];
      v.flags = d[o + U.flags];
      v.order = d[o + U.order];
      v.ammo = d[o + U.ammo];
      v.fuel = d[o + U.fuel];
      v.seen = this.snapNo;
    }
    this.lost.clear();
    for (const [id, v] of this.units) {
      if (v.seen === this.snapNo) continue;
      if (UNITS[v.kind].flight) this.lost.set(id, { alt: v.alt, jammed: (v.flags & F_JAMMED) !== 0 });
      this.units.delete(id);
      this.selected.delete(id);
    }

    const m = s.buildings.length / B_STRIDE;
    for (let i = 0; i < m; i++) {
      const o = i * B_STRIDE;
      const d = s.buildings;
      const id = d[o + B.id];
      let v = this.buildings.get(id);
      if (!v) {
        v = {
          id,
          kind: BUILDING_KINDS[d[o + B.kind]],
          owner: d[o + B.owner],
          tx: d[o + B.tx], ty: d[o + B.ty],
          hp: 1, built: 0, train: 0, ax: 1, ay: 0, on: true, sab: 0, hack: 0, found: false, fuel: -1, parts: -1, piped: false, spin: 0, live: true, seen: 0, turret: 0, kick: 0,
        };
        this.buildings.set(id, v);
        this.trenchDirty = true;
      }
      if (v.built < 1 && d[o + B.built] >= 1) this.trenchDirty = true;
      // Un leurre reconnu change d'apparence.
      v.kind = BUILDING_KINDS[d[o + B.kind]];
      v.hp = d[o + B.hp];
      v.built = d[o + B.built];
      v.train = d[o + B.train];
      v.ax = d[o + B.ax];
      v.ay = d[o + B.ay];
      v.on = d[o + B.on] > 0;
      v.sab = d[o + B.sab];
      v.hack = d[o + B.hack];
      v.found = d[o + B.found] > 0;
      v.fuel = d[o + B.fuel];
      v.parts = d[o + B.parts];
      v.piped = d[o + B.piped] > 0;
      v.live = true;
      v.seen = this.snapNo;
    }
    this.pipes = [];
    for (const b of this.buildings.values()) {
      const { w, h } = BUILDINGS[b.kind];
      const d = b.piped && b.owner === this.viewer ? this.wellNear(b.tx, b.ty, w, h) : null;
      if (d) this.pipes.push({ x: d.tx + BUILDINGS[d.kind].w / 2, y: d.ty + BUILDINGS[d.kind].h / 2, tx: b.tx + w / 2, ty: b.ty + h / 2 });
    }
    this.hideouts.clear();
    for (const i of s.intel) this.hideouts.set(i.building, { spy: i.spy, ready: i.prep === 0 });
    // Un état encore en route peut dater d'avant le passage en spectateur.
    if (s.vis && this.viewer >= 0) {
      this.vis = s.vis;
      let e = 0;
      for (let i = 0; i < s.vis.length; i++) if (s.vis[i] > 0) e++;
      this.explored = e;
    }
    for (const [id, v] of this.buildings) {
      if (v.seen === this.snapNo) continue;
      // Un bâtiment adverse sorti de la vue reste affiché tel qu'on l'a connu.
      if (v.owner === this.viewer || this.viewer < 0 || this.footprintVisible(v)) {
        this.buildings.delete(id);
        this.selected.delete(id);
        this.trenchDirty = true;
      } else {
        v.live = false;
      }
    }
    for (const [id, amount] of s.nodes) {
      const before = this.terrain.amounts.get(id) ?? 0;
      this.terrain.amounts.set(id, amount);
      if (amount <= 0 || Math.floor(before / 60) !== Math.floor(amount / 60)) this.nodesDirty = true;
    }

    const before = this.passes;
    this.passes = s.passes;
    this.doom.apply(s, this.interval);
    this.silos = s.silos;
    this.armed.clear();
    for (const x of s.silos) if (x.built >= 1 && x.wait === 0) this.armed.add(x.id);
    for (const e of s.events) {
      switch (e.t) {
        case 'shot': {
          const d = Math.hypot(e.tx - e.x, e.ty - e.y) || 1;
          const weapon = weaponOf(e.kind)!;
          const big = weapon.type === 'cannon' || weapon.type === 'shell' || weapon.type === 'rocket' || weapon.type === 'salvo';
          const u = this.units.get(e.from);
          const up = e.air & 1 ? (u?.alt ?? CRUISE) : 0;
          const tup = e.air & 2 ? this.altitudeAt(e.tx, e.ty) : 0;
          this.effects.muzzle(e.x, e.y, (e.tx - e.x) / d, (e.ty - e.y) / d, big, up);
          if (!big && (!weapon.suppress || Math.random() < 0.6)) this.effects.tracer(e.x, e.y, e.tx, e.ty, up, tup);
          if (tup > 0 && weapon.type === 'auto' && up === 0 && Math.random() < 0.5) this.effects.flakBurst(e.tx, e.ty, tup);
          if (u) u.kick = 1;
          const b = this.buildings.get(e.from);
          if (b) b.kick = 1;
          break;
        }
        case 'shell':
          this.effects.shell(e.x, e.y, e.tx, e.ty, (e.ticks * this.interval) / 1000, e.heavy, e.rocket, this.units.get(e.from)?.alt ?? 0);
          break;
        case 'bomb':
          this.effects.bomb(e.x, e.y, CRUISE * 0.8, e.tx, e.ty, (e.ticks * this.interval) / 1000);
          break;
        case 'missile': {
          const u = this.units.get(e.from);
          const b = this.buildings.get(e.from);
          if (u) u.kick = 1;
          if (b) b.kick = 1;
          const up = e.air & 1 ? (u?.alt ?? CRUISE) - 0.3 : b ? 0.7 : 0;
          this.effects.missile(e.x, e.y, up, e.target, e.tx, e.ty, e.air & 2 ? this.altitudeAt(e.tx, e.ty) : 0, (e.ticks * this.interval) / 1000);
          break;
        }
        case 'launch': {
          const u = this.units.get(e.from);
          if (u) u.kick = 1;
          if (e.kind === 'cruise') this.effects.liftoff(e.x, e.y);
          else this.effects.dust(e.x, e.y);
          break;
        }
        case 'asat': {
          if (e.x >= 0) this.effects.liftoff(e.x, e.y);
          if (e.x >= 0) this.effects.missile(e.x, e.y, 0.6, 0, e.x + 2.5, e.y - 2.5, ORBIT * 2.2, 1.7);
          const p = before.find((q) => q.owner === e.to && q.wait === 0);
          if (p) this.effects.airburst(p.x, this.terrain.heightAt(p.x, p.y) + ORBIT, p.y);
          break;
        }
        case 'hack':
          for (let k = 0; k < 26; k++) {
            const a = Math.random() * 6.28;
            const d = Math.sqrt(Math.random()) * e.r;
            const [x, y] = [e.x + Math.cos(a) * d, e.y + Math.sin(a) * d];
            this.effects.jammed(x, this.terrain.heightAt(x, y) + 0.4 + Math.random(), y);
          }
          this.waves.push({ x: e.x, y: e.y, r: e.r, t: 0 });
          break;
        case 'intercept': {
          const u = this.units.get(e.by);
          const x = u ? (u.x + e.x) / 2 : e.x;
          const y = u ? (u.y + e.y) / 2 : e.y;
          this.effects.intercept(x, this.terrain.heightAt(x, y) + 1.1, y);
          break;
        }
        case 'boom':
          if (e.air) this.effects.airburst(e.x, this.terrain.heightAt(e.x, e.y) + this.altitudeAt(e.x, e.y) + 0.4, e.y);
          else this.effects.explosion(e.x, e.y, e.heavy);
          break;
        case 'death': {
          const { armor, flight, mask } = UNITS[e.kind];
          const last = this.lost.get(e.id) ?? { alt: 0, jammed: false };
          this.corpses.push({ kind: e.kind, owner: e.owner, x: e.x, y: e.y, dx: e.dx, dy: e.dy, t: 0, alt: last.alt, jammed: last.jammed });
          if (mask) this.effects.dust(e.x, e.y);
          else if (armor === 'vehicle' || armor === 'light') this.effects.explosion(e.x, e.y, armor === 'vehicle');
          if (flight && !last.jammed) {
            const h = this.terrain.heightAt(e.x, e.y) + last.alt + 0.4;
            if (armor === 'drone') this.effects.spark(e.x, h, e.y);
            else this.effects.airburst(e.x, h, e.y);
          }
          break;
        }
        case 'collapse': {
          const def = BUILDINGS[e.kind];
          if (def.passable) this.effects.dust(e.x, e.y);
          else this.effects.collapse(e.x, e.y, Math.max(def.w, def.h) * 0.5);
          break;
        }
      }
    }
  }

  /** Altitude de l'appareil le plus proche de ce point. */
  private altitudeAt(x: number, y: number): number {
    let best = CRUISE;
    let bestD = 2.2;
    for (const u of this.units.values()) {
      if (u.alt <= 0) continue;
      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = u.alt;
      }
    }
    return best;
  }

  private footprintVisible(b: BuildingView): boolean {
    if (!this.vis) return true;
    const def = BUILDINGS[b.kind];
    for (let y = b.ty; y < b.ty + def.h; y++) {
      for (let x = b.tx; x < b.tx + def.w; x++) if (this.vis[this.map.idx(x, y)] === VISIBLE) return true;
    }
    return false;
  }

  isExplored(x: number, y: number): boolean {
    return this.vis === null || (this.map.inside(x, y) && this.vis[this.map.idx(x, y)] > 0);
  }

  nodeAmount(id: number): number {
    return this.terrain.amounts.get(id) ?? 0;
  }

  heightAt(x: number, y: number): number {
    return this.terrain.heightAt(x, y);
  }

  // ------------------------------------------------------------------ caméra

  /** Bords masqués par l'interface, en pixels. */
  insets = { left: 0, top: 0, bottom: 0 };

  /** Ni secousses ni éclairs, à la demande du système. */
  readonly calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  /** 0 = tout, puis moins de pixels, puis plus d'ombres. */
  quality = 0;

  setQuality(q: number): void {
    this.quality = q;
    this.sun.castShadow = q < 3;
    this.resize();
  }

  resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [2, 1.5, 1, 1, 0.75][this.quality]));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Centre l'image dans la zone laissée libre par l'interface.
    const { left, top, bottom } = this.insets;
    this.camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
  }

  clampTarget(): void {
    const S = this.map.size;
    this.target.x = Math.min(S, Math.max(0, this.target.x));
    this.target.y = Math.min(S, Math.max(0, this.target.y));
    this.zoom = Math.min(74, Math.max(13, this.zoom));
  }

  private updateCamera(): void {
    const { x, y } = this.target;
    const d = this.zoom;
    const pitch = 0.86 + Math.min(0.14, (d - 13) * 0.004);
    const flat = Math.cos(pitch) * d * Math.SQRT1_2;
    const h = this.terrain.heightAt(x, y);
    this.camera.position.set(x - flat, h + Math.sin(pitch) * d, y + flat);
    this.camera.lookAt(x, h, y);
    const s = this.calm ? 0 : this.doom.shake ** 2 * 0.5;
    if (s > 0.001) this.camera.position.add(this.tmp.set(Math.sin(shared.uTime.value * 61) * s, Math.sin(shared.uTime.value * 73) * s, 0));
    this.camera.updateMatrixWorld();
    const reach = d * 0.62 + 5;
    const cam = this.sun.shadow.camera as OrthographicCamera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = 120;
    cam.updateProjectionMatrix();
    // Position calée sur la grille de l'ombre pour éviter son scintillement.
    const texel = (reach * 2) / 2048;
    const sx = Math.round(x / texel) * texel;
    const sy = Math.round(y / texel) * texel;
    this.sun.target.position.set(sx, 0, sy);
    this.sun.position.set(sx - 34, 44, sy - 14);
    const px = this.canvas.clientHeight * this.renderer.getPixelRatio();
    this.effects.setScale(px / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  /** Point du sol sous le curseur (pixels CSS relatifs au canevas). */
  pick(px: number, py: number): { x: number; y: number } | null {
    const v = this.tmp.set((px / this.canvas.clientWidth) * 2 - 1, 1 - (py / this.canvas.clientHeight) * 2, 0.5);
    v.unproject(this.camera).sub(this.camera.position).normalize();
    if (v.y > -0.05) return null;
    const c = this.camera.position;
    let h = 0.6;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const t = (h - c.y) / v.y;
      x = c.x + v.x * t;
      y = c.z + v.z * t;
      h = this.terrain.heightAt(x, y);
    }
    return { x, y };
  }

  toScreen(x: number, y: number, up = 0.5): { x: number; y: number } {
    const v = this.tmp.set(x, this.terrain.heightAt(x, y) + up, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  /** Pixels par case au centre de l'écran. */
  get scale(): number {
    return this.canvas.clientHeight / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.zoom);
  }

  unitAt(px: number, py: number, accept: (u: UnitView) => boolean): UnitView | null {
    let best: UnitView | null = null;
    let bestD = Infinity;
    const s = this.scale;
    for (const u of this.units.values()) {
      if (u.flags & F_INSIDE || !accept(u)) continue;
      const p = this.toScreen(u.rx, u.ry, 0.45 + u.alt);
      const r = Math.max(14, (UNITS[u.kind].radius + 0.3) * s);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < r && d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  unitsIn(x0: number, y0: number, x1: number, y1: number, accept: (u: UnitView) => boolean): UnitView[] {
    const out: UnitView[] = [];
    for (const u of this.units.values()) {
      if (u.flags & F_INSIDE || !accept(u)) continue;
      const p = this.toScreen(u.rx, u.ry, 0.4 + u.alt);
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) out.push(u);
    }
    return out;
  }

  buildingAt(x: number, y: number): BuildingView | null {
    let soft: BuildingView | null = null;
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.kind];
      if (x < b.tx || y < b.ty || x >= b.tx + def.w || y >= b.ty + def.h) continue;
      if (!def.passable) return b;
      soft = b;
    }
    return soft;
  }

  // ------------------------------------------------------------------ marques

  ping(x: number, y: number, css: string): void {
    this.pings.push({ x, y, t: 0, css });
  }

  /** Aperçu du bâtiment à placer. */
  setGhost(kind: BuildingKind | null, tiles: { x: number; y: number; ok: boolean }[]): void {
    this.tileList = tiles;
    if (kind !== this.ghostKind) {
      if (this.ghost) this.world?.remove(this.ghost);
      this.ghost = null;
      this.ghostKind = kind;
      if (kind && !isLine(kind)) {
        const mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6 });
        this.ghost = new Mesh(this.geo(`b:${kind}`, () => buildingGeometry(kind)), mat);
        this.world?.add(this.ghost);
      }
    }
    if (this.ghost && kind && tiles.length > 0) {
      const def = BUILDINGS[kind];
      const x = Math.min(...tiles.map((t) => t.x)) + def.w / 2;
      const y = Math.min(...tiles.map((t) => t.y)) + def.h / 2;
      this.ghost.position.set(x, this.terrain.heightAt(x, y) + 0.02, y);
      (this.ghost.material as MeshBasicMaterial).color.set(tiles.every((t) => t.ok) ? '#ffffff' : '#ff7a6a');
    }
    if (this.ghost) this.ghost.visible = tiles.length > 0;
  }

  setRally(from: { x: number; y: number } | null, to: { x: number; y: number } | null): void {
    this.rally.visible = from !== null && to !== null;
    if (!from || !to) return;
    const pts: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const x = from.x + ((to.x - from.x) * i) / 16;
      const y = from.y + ((to.y - from.y) * i) / 16;
      pts.push(x, this.terrain.heightAt(x, y) + 0.25, y);
    }
    this.rally.geometry.setAttribute('position', new Float32BufferAttribute(pts, 3));
  }

  // ------------------------------------------------------------------ image

  render(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000 || 0.016);
    this.lastFrame = now;
    this.frames.fps = this.frames.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
    shared.uTime.value = now / 1000;
    this.updateFog(dt);
    this.updateCamera();
    const alpha = Math.min(1.15, (now - this.snapAt) / this.interval);
    for (const k in this.dirty) this.dirty[k as keyof typeof this.dirty] = 0;
    this.drawUnits(alpha, dt, now);
    this.drawBuildings(dt, now);
    this.drawMarks(dt);
    this.drawZones();
    this.drawPasses(Math.min(1, alpha), now);
    this.waves = this.waves.filter((v) => (v.t += dt) < 1.4);
    this.doom.update(dt, alpha, this.teamRgb);
    this.effects.update(dt);
    this.finish(this.bars, this.dirty.bars);
    this.finish(this.rings, this.dirty.rings);
    this.finish(this.bigRings, this.dirty.bigRings);
    this.finish(this.tiles, this.dirty.tiles);
    this.finish(this.zones, this.dirty.zones);
    this.finish(this.bolts, this.dirty.bolts);
    this.finish(this.drops, this.dirty.drops);
    for (const k of ['flames', 'hats', 'eyes', 'trefoils', 'seats', 'wrenches'] as const) this.finish(this[k], this.dirty[k]);
    this.finish(this.hoses, this.dirty.hoses);
    this.renderer.render(this.scene, this.camera);
    this.frames.drawn = this.renderer.info.render.triangles;
  }

  private finish(mesh: InstancedMesh, n: number): void {
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private updateFog(dt: number): void {
    const data = this.fog.image.data as Uint8Array;
    const k = Math.min(1, dt * 7);
    const f = this.fogNow;
    const vis = this.vis;
    for (let i = 0; i < f.length; i++) {
      const goal = vis === null ? 1 : vis[i] === 0 ? 0 : vis[i] === 1 ? 0.5 : 1;
      if (f[i] !== goal) {
        f[i] += (goal - f[i]) * k;
        if (Math.abs(goal - f[i]) < 0.004) f[i] = goal;
        data[i] = Math.round(f[i] * 255);
      }
    }
    this.fog.needsUpdate = true;
    if (++this.treesTick >= 8) {
      this.treesTick = 0;
      this.terrain.refresh(this.vis, this.vis ? this.explored : this.map.size ** 2, this.nodesDirty);
      this.nodesDirty = false;
    }
  }

  private drawUnits(alpha: number, dt: number, now: number): void {
    for (const k of UNIT_KINDS) this.unitModels[k].begin();
    const turn = 1 - Math.exp(-dt * 12);
    for (const u of this.units.values()) {
      const tx = u.px + (u.x - u.px) * alpha;
      const ty = u.py + (u.y - u.py) * alpha;
      u.rx = tx;
      u.ry = ty;
      // Caché dans un bâtiment : c'est lui qui porte la marque.
      if (u.flags & F_INSIDE) continue;
      const moving = (u.flags & F_MOVING) !== 0;
      const def = UNITS[u.kind];
      u.yx += (u.dx - u.yx) * turn;
      u.yy += (u.dy - u.yy) * turn;
      const len = Math.hypot(u.yx, u.yy) || 1;
      const cx = u.yx / len;
      const cy = u.yy / len;
      if (def.flight) {
        this.drawPlane(u, tx, ty, cx, cy, dt);
        continue;
      }
      u.amp += ((moving ? (u.kind === 'cavalry' ? 0.75 : 0.62) : 0) - u.amp) * Math.min(1, dt * 10);
      if (moving) u.phase += dt * (u.kind === 'cavalry' ? 13 : def.speed * 20 * 5.2);
      u.kick = Math.max(0, u.kick - dt * (def.weapon?.type === 'shell' ? 2.2 : def.weapon?.type === 'missile' ? 3 : 7));
      u.sink += (((u.flags & F_TRENCH) !== 0 ? 0.16 : 0) - u.sink) * Math.min(1, dt * 8);
      const lx = u.ax * cx + u.ay * cy;
      const lz = -u.ax * cy + u.ay * cx;
      let c = 0;
      let d = u.kick;
      if (def.turret) {
        let diff = Math.atan2(lz, lx) - u.turret;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        u.turret += diff * Math.min(1, dt * 6);
        c = u.turret;
      } else if (u.kind === 'worker') {
        c = (u.flags & F_CARRYING) !== 0 ? 1 : 0;
        const w = (u.flags & F_WORKING) !== 0 ? Math.sin(shared.uTime.value * 7 + u.id) : 0;
        d = w === 0 ? 0 : 0.35 + w * 0.65;
      } else if (def.trader) {
        c = (u.flags & F_CARRYING) !== 0 ? 1 : 0;
      } else if (u.kind === 'cavalry' && moving && Math.random() < dt * 4) {
        this.effects.dust(tx, ty);
      }
      const y = this.terrain.heightAt(tx, ty) - u.sink;
      const t = this.teamRgb[u.owner];
      const engine = def.armor === 'vehicle' || def.armor === 'light';
      if (engine && moving && Math.random() < dt * 9) this.effects.dust(tx - cx * 0.7, ty - cy * 0.7);
      if (u.flags & F_JAMMED && Math.random() < dt * 14) this.effects.jammed(tx, y + 0.7, ty);
      const legs = engine ? 0 : def.weapon?.setup ? u.amp * 0.7 : u.amp;
      this.unitModels[u.kind].push(tx, y, ty, cx, cy, 1, 1, 1, t.r, t.g, t.b, 1, u.phase, legs, c, d);

      const chosen = this.selected.has(u.id);
      if (chosen || this.hovered === u.id) {
        this.ring(tx, ty, def.radius + 0.16, this.tone(u.owner), chosen ? 1 : 0.6);
      }
      if (chosen || this.hovered === u.id || u.hp < 0.999) {
        this.bar(tx, y + HEAD_HEIGHT[u.kind], ty, 0.55 + def.radius * 0.7, u.hp, u.owner);
      }
      this.seatRow(u, y, chosen);
      if (def.tanker && u.flags & F_WORKING) this.drawHoses(u.rx, u.ry, y + 0.3, u.owner, PUMP_RANGE);
      // Entre les mains des mécaniciens.
      if (u.flags & F_MENDING) this.icon('wrenches', tx, y + HEAD_HEIGHT[u.kind] + (chosen ? 0.75 : 0.5), ty, 0.24, '#ffffff');
      // Notre espion est vu, ou un espion ennemi vient d'être démasqué.
      const caught = def.spy ? u.flags & F_UNMASKED || (this.viewer >= 0 && this.relations?.[u.owner] === 'enemy') : def.mask && u.flags & F_UNMASKED;
      if (caught && now % 700 < 520) this.icon('eyes', tx, y + HEAD_HEIGHT[u.kind] + 0.5, ty, 0.26, '#ffffff');
      if (u.owner === this.viewer && (def.engine || def.tanker || def.spares)) {
        if (chosen) this.fuelBar(u, y, def.engine ? u.fuel : u.ammo, def.spares ? PARTS_TINT : undefined);
        // Réservoir vide : la goutte clignote. Presque vide : elle reste fixe.
        if (def.engine && u.fuel < LOW_FUEL && !(u.flags & F_MENDING) && (u.fuel > 0 || now % 900 < 620)) this.icon('drops', tx, y + HEAD_HEIGHT[u.kind] + (chosen ? 0.75 : 0.5), ty, 0.24, u.fuel > 0 ? '#ffffff' : '#ff8d7a');
      }
    }

    this.corpses = this.corpses.filter((c) => (c.t += dt) < 7);
    for (const c of this.corpses) {
      const t = this.teamRgb[c.owner];
      const armor = UNITS[c.kind].armor;
      const small = armor === 'drone';
      if (UNITS[c.kind].flight && c.alt >= 0) {
        // Chute en vrille, traînée noire, puis l'épave au sol.
        const drift = small ? 1.4 : 3.4;
        c.alt -= dt * (1.2 + c.t * 6);
        c.x += c.dx * dt * drift;
        c.y += c.dy * dt * drift;
        const y = this.terrain.heightAt(c.x, c.y) + Math.max(0, c.alt);
        this.unitModels[c.kind].push(c.x, y, c.y, c.dx, c.dy, 1, 1, 1, t.r, t.g, t.b, 0.6, c.t * 20, 0, 0, 0, -Math.min(0.9, c.t * 1.2), c.t * 3);
        if (c.jammed) this.effects.jammed(c.x, y + 0.3, c.y);
        else if (!small || Math.random() < 0.4) this.effects.smoke(c.x, y + 0.4, c.y, true, small ? 0.45 : 0.9);
        if (!small && Math.random() < 0.5) this.effects.fire(c.x, y + 0.4, c.y);
        if (c.alt < 0) {
          c.t = small ? 2.5 : 0;
          if (!small) this.effects.explosion(c.x, c.y, true);
          else if (c.jammed) this.effects.dust(c.x, c.y);
          else this.effects.explosion(c.x, c.y, false);
        }
        continue;
      }
      if (UNITS[c.kind].mask) {
        // Crevé : la toile s'affaisse en quelques instants.
        const flat = Math.max(0.1, 1 - c.t * 0.9);
        const gone = Math.max(0, c.t - 5) * 0.06;
        this.unitModels[c.kind].push(c.x, this.terrain.heightAt(c.x, c.y) - gone, c.y, c.dx, c.dy, 1 + (1 - flat) * 0.12, flat, 1 + (1 - flat) * 0.16, t.r, t.g, t.b, 0.8, 0, 0, 0, 0);
        continue;
      }
      const heavy = armor !== 'infantry' && armor !== 'cavalry';
      const fall = Math.min(1, c.t * 3);
      const sink = Math.max(0, c.t - 5) * 0.25;
      const y = this.terrain.heightAt(c.x, c.y) - sink;
      this.unitModels[c.kind].push(
        c.x, y + (heavy ? 0 : 0.08 * fall), c.y, c.dx, c.dy, 1, 1, 1,
        t.r, t.g, t.b, heavy ? 0.28 : 0.8, 0, 0, 0, 0, heavy ? 0.06 : fall * 1.45,
      );
      if (heavy && !small && c.t < 5 && Math.random() < dt * 8) this.effects.smoke(c.x, y + 0.7, c.y, true);
    }
    for (const k of UNIT_KINDS) this.unitModels[k].end();
  }

  private drawPlane(u: UnitView, x: number, z: number, cx: number, cz: number, dt: number): void {
    const def = UNITS[u.kind];
    const flying = (u.flags & F_FLYING) !== 0;
    const high = cruiseOf(u.kind);
    const dive = def.flight!.oneWay === true;
    const quad = u.kind === 'fpv' || u.kind === 'recon' || def.flight!.hover === true;
    const goal = !flying ? 0 : (u.flags & F_LOW) !== 0 ? DOOR : (u.flags & F_LANDING) !== 0 ? (dive ? DIVE : Math.min(APPROACH, high)) : high;
    const before = u.alt;
    u.alt += (goal - u.alt) * Math.min(1, dt * (goal === high ? 1.5 : dive && flying ? 4 : 2.6));
    if (!flying && u.alt < 0.02) u.alt = 0;
    u.kick = Math.max(0, u.kick - dt * (u.kind === 'bomber' ? 1.2 : 7));
    // Écart entre le cap voulu et le cap affiché : l'avion s'incline dans le virage.
    const veer = flying ? (cx * u.dy - cz * u.dx) * (def.flight!.hover ? 0.4 : 1) : 0;
    u.bank += (Math.max(-0.9, Math.min(0.9, veer * 5)) - u.bank) * Math.min(1, dt * 5);
    const climb = dt > 0 ? (u.alt - before) / dt : 0;
    // Un quadricoptère pique du nez pour avancer.
    const lean = quad ? ((u.flags & F_MOVING) !== 0 ? -0.24 : 0) : u.kind === 'bomber' ? u.kick * 0.35 : 0;
    const nose = flying ? Math.max(dive ? -0.9 : -0.4, Math.min(0.4, climb * (quad ? 0.04 : 0.12))) + lean : 0;
    u.pitch += (nose - u.pitch) * Math.min(1, dt * 6);
    if (flying) u.phase += dt * 31;
    const ground = this.terrain.heightAt(x, z);
    const y = ground + u.alt + (flying ? 0 : 0.1);
    const t = this.teamRgb[u.owner];
    const lostLink = (u.flags & F_JAMMED) !== 0;
    if (lostLink && Math.random() < dt * 20) this.effects.jammed(x, y + 0.3, z);
    const wobble = lostLink ? Math.sin(shared.uTime.value * 23 + u.id) * 0.4 : 0;
    this.unitModels[u.kind].push(x, y, z, cx, cz, 1, 1, 1, t.r, t.g, t.b, 1, u.phase, 0, 0, 0, u.pitch, u.bank + wobble);
    if (u.kind === 'cruise') this.effects.jet(x - cx * 0.5, y + 0.16, z - cz * 0.5);
    if (flying && u.hp < 0.5 && Math.random() < dt * 22) this.effects.smoke(x - cx * 0.6, y + 0.4, z - cz * 0.6, true, 0.6);
    const chosen = this.selected.has(u.id);
    if (chosen || this.hovered === u.id) this.ring(x, z, def.radius + 0.25, this.tone(u.owner), chosen ? 1 : 0.6, y + 0.02);
    if (!def.auto && (chosen || this.hovered === u.id || u.hp < 0.999)) this.bar(x, y + HEAD_HEIGHT[u.kind], z, 0.55 + def.radius * 0.7, u.hp, u.owner);
    // Jauge de carburant de ses propres appareils, au-dessus de la vie.
    if (chosen && u.owner === this.viewer) this.fuelBar(u, y, u.fuel);
    this.seatRow(u, y, chosen);
  }

  /** Places de nos transports : une pastille claire par soldat à bord, les places libres si le véhicule est choisi. */
  private seatRow(u: UnitView, y: number, chosen: boolean): void {
    const { seats } = UNITS[u.kind];
    const taken = this.cargo.get(u.id) ?? 0;
    if (!seats || u.owner !== this.viewer || (taken === 0 && !chosen)) return;
    const e = this.camera.matrixWorld.elements;
    const k = Math.max(1, this.zoom / 30);
    const n = chosen ? seats : taken;
    const up = HEAD_HEIGHT[u.kind] + (chosen ? 0.42 : u.hp < 0.999 ? 0.24 : 0) * Math.max(1, this.zoom / 32);
    for (let i = 0; i < n; i++) {
      const s = (i - (n - 1) / 2) * 0.2 * k;
      this.icon('seats', u.rx + e[0] * s, y + up + e[1] * s, u.ry + e[2] * s, 0.1, i < taken ? '#f3ead2' : '#5b5444');
    }
  }

  /** Jauge jaune posée au-dessus de la barre de vie. */
  private fuelBar(u: UnitView, y: number, level: number, tint = level > LOW_FUEL ? FUEL_TINT : '#e5642f'): void {
    const h = 0.2 * Math.max(1, this.zoom / 32);
    this.bar(u.rx, y + HEAD_HEIGHT[u.kind] + h, u.ry, 0.55 + UNITS[u.kind].radius * 0.7, level, u.owner, tint);
  }

  /** Tuyaux tendus entre un camion-citerne ou une base avancée et les véhicules servis. Un camion seul se branche au réservoir voisin. */
  private drawHoses(x: number, y: number, height: number, owner: number, range: number): void {
    const near: [number, UnitView][] = [];
    for (const e of this.units.values()) {
      if (!UNITS[e.kind].engine || e.fuel >= 0.999 || (e.owner !== owner && this.relations?.[e.owner] !== 'ally')) continue;
      const d = (e.rx - x) ** 2 + (e.ry - y) ** 2;
      if (d < range * range) near.push([d, e]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, e] of near.slice(0, 3)) this.hose(x, height, y, e.rx, this.terrain.heightAt(e.rx, e.ry) + 0.3, e.ry, 1, '#241f19');
    if (near.length > 0 || range !== PUMP_RANGE) return;
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.kind];
      if (!def.tank || b.built < 1 || b.fuel < 0) continue;
      const bx = Math.max(b.tx + 0.3, Math.min(b.tx + def.w - 0.3, x));
      const by = Math.max(b.ty + 0.3, Math.min(b.ty + def.h - 0.3, y));
      if ((bx - x) ** 2 + (by - y) ** 2 > 9) continue;
      this.hose(x, height, y, bx, this.terrain.heightAt(bx, by) + 0.25, by, 1, '#241f19');
      return;
    }
  }

  private hose(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick: number, css: string): void {
    const n = this.dirty.hoses;
    if (n >= this.hoses.instanceMatrix.count) return;
    this.dirty.hoses++;
    const len = Math.hypot(x1 - x0, z1 - z0) || 0.01;
    const [dx, dz] = [((x1 - x0) / len) * thick, ((z1 - z0) / len) * thick];
    this.m4.set(x1 - x0, 0, -dz, (x0 + x1) / 2, y1 - y0, thick, 0, (y0 + y1) / 2, z1 - z0, 0, dx, (z0 + z1) / 2, 0, 0, 0, 1);
    this.hoses.setMatrixAt(n, this.m4);
    this.hoses.setColorAt(n, col(css));
  }

  /** Tuyau posé au sol, en équerre, du derrick au réservoir. */
  private drawPipe(p: { x: number; y: number; tx: number; ty: number }, css: string): void {
    const legs: [number, number, number, number][] = [
      [p.x, p.y, p.tx, p.y],
      [p.tx, p.y, p.tx, p.ty],
    ];
    for (const [x0, z0, x1, z1] of legs) {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5);
      for (let i = 0; i < n; i++) {
        const at = (k: number): [number, number, number] => {
          const [x, z] = [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n];
          return [x, this.terrain.heightAt(x, z) + 0.05, z];
        };
        this.hose(...at(i), ...at(i + 1), 2.2, css);
      }
    }
  }

  /** Derrick ou raffinerie le plus proche dont le tuyau atteint ce rectangle, comme dans les règles. */
  wellNear(tx: number, ty: number, w: number, h: number): BuildingView | null {
    let best: BuildingView | null = null;
    let bestD = PIPE_RANGE;
    for (const d of this.buildings.values()) {
      if ((d.kind !== 'derrick' && d.kind !== 'refinery') || d.owner !== this.viewer || d.built < 1 || d.sab > 0) continue;
      const x = d.tx + BUILDINGS[d.kind].w / 2;
      const y = d.ty + BUILDINGS[d.kind].h / 2;
      const far = Math.hypot(Math.max(tx - x, 0, x - tx - w), Math.max(ty - y, 0, y - ty - h));
      if (far > bestD) continue;
      bestD = far;
      best = d;
    }
    return best;
  }

  /** Pictogramme tourné vers la caméra. */
  private icon(kind: 'trefoils' | 'bolts' | 'drops' | 'flames' | 'hats' | 'eyes' | 'seats' | 'wrenches', x: number, y: number, z: number, size: number, css: string): void {
    const mesh = this[kind];
    const n = this.dirty[kind];
    if (n >= mesh.instanceMatrix.count) return;
    this.dirty[kind]++;
    const s = size * Math.max(1, this.zoom / 30);
    const e = this.camera.matrixWorld.elements;
    this.m4.set(e[0] * s, e[4] * s, e[8] * s, x, e[1] * s, e[5] * s, e[9] * s, y, e[2] * s, e[6] * s, e[10] * s, z, 0, 0, 0, 1);
    mesh.setMatrixAt(n, this.m4);
    mesh.setColorAt(n, col(css));
  }

  private drawBuildings(dt: number, now: number): void {
    for (const k of SOLID_KINDS) this.buildingModels[k].begin();
    this.scaffold.begin();
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.kind];
      const hideout = this.hideouts.get(b.id);
      const chosen = this.selected.has(b.id) || (hideout !== undefined && this.selected.has(hideout.spy));
      const cx = b.tx + def.w / 2;
      const cy = b.ty + def.h / 2;
      if (isLine(b.kind)) {
        // Mine ennemie repérée : la case à éviter saute aux yeux.
        if (b.kind === 'mines' && this.viewer >= 0 && b.owner !== this.viewer && (this.relations?.[b.owner] ?? 'enemy') === 'enemy') this.tile(b.tx, b.ty, '#e5402f');
        if (chosen) this.ring(cx, cy, 0.6, '#f6efda', 1);
        if (b.built < 1 && b.live) this.tile(b.tx, b.ty, '#e8d9b0');
        continue;
      }
      const y = this.terrain.heightAt(cx, cy);
      const t = this.teamRgb[b.owner];
      const roof = ROOF[b.kind];
      const site = b.built < 1;
      if (def.weapon) {
        let diff = Math.atan2(b.ay, b.ax) - b.turret;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        b.turret += diff * Math.min(1, dt * 7);
      }
      // Sans courant ou saboté : bâtiment assombri, antenne immobile.
      const works = b.on && b.sab <= 0 && b.hack <= 0;
      if (!works) b.spin -= dt * DISH_SPEED;
      this.buildingModels[b.kind].push(
        cx, y + 0.02, cy, 1, 0, 1, 1, 1, t.r, t.g, t.b,
        site ? -1 : works ? 1 : 0.62, site ? 0.06 + b.built * roof : 0, site ? 0 : b.spin, b.kind === 'icbm' ? (this.armed.has(b.id) ? 1 : 0) : b.turret, 0,
      );
      if (b.found && now % 700 < 520) this.icon('eyes', cx, y + roof + 0.5, cy, 0.34, '#ffffff');
      if (b.live && b.sab > 0) {
        this.icon('flames', cx, y + roof + 0.95, cy, 0.42, '#ffffff');
        if (Math.random() < dt * 10) {
          const sx = cx + (Math.random() - 0.5) * def.w * 0.6;
          const sz = cy + (Math.random() - 0.5) * def.h * 0.6;
          this.effects.smoke(sx, y + roof * 0.7, sz, true, 1);
          if (Math.random() < 0.5) this.effects.fire(sx, y + roof * 0.55, sz);
        }
      } else if (b.live && b.hack > 0) {
        this.icon('bolts', cx, y + roof + 0.95, cy, 0.42, '#8cff9e');
        if (Math.random() < dt * 14) this.effects.jammed(cx + (Math.random() - 0.5) * def.w * 0.8, y + Math.random() * roof, cy + (Math.random() - 0.5) * def.h * 0.8);
      } else if (!b.on && b.live) this.icon('bolts', cx, y + roof + 0.95, cy, 0.42, '#ffffff');
      if (hideout) this.icon('hats', cx, y + roof + (works ? 0.95 : 1.9), cy, 0.44, hideout.ready ? '#ffffff' : '#8d8778');
      if (site) this.scaffold.push(cx, y, cy, 1, 0, def.w * 0.96, roof * Math.min(1, 0.3 + b.built), def.h * 0.96, 1, 1, 1, 1);
      if (b.live && !site) {
        const smoking = b.train > 0 || b.kind === 'hq' || ((b.kind === 'powerplant' || b.kind === 'refinery') && works);
        const chimneys = SMOKE[b.kind];
        if (chimneys && smoking && Math.random() < dt * 3) {
          const [sx, sy, sz] = chimneys[Math.floor(Math.random() * chimneys.length)];
          this.effects.smoke(cx + sx, y + sy, cy + sz, b.kind === 'arsenal' || b.kind === 'refinery', b.kind === 'powerplant' ? 1.1 : 0.7);
        }
        // Torchère de la raffinerie
        if (b.kind === 'refinery' && works && Math.random() < dt * 16) this.effects.flare(cx + 1.62, y + 2.55, cy - 1.08);
        if (b.hp < 0.65 && Math.random() < dt * (b.hp < 0.35 ? 14 : 6)) {
          const sx = cx + (Math.random() - 0.5) * def.w * 0.7;
          const sz = cy + (Math.random() - 0.5) * def.h * 0.7;
          this.effects.smoke(sx, y + roof * 0.6, sz, true, 1.2);
          if (b.hp < 0.4) this.effects.fire(sx, y + roof * 0.5, sz);
        }
      }
      if (chosen || this.hovered === b.id) {
        this.ring(cx, cy, Math.max(def.w, def.h) * 0.66, this.tone(b.owner), chosen ? 1 : 0.6);
      }
      if (chosen || this.hovered === b.id || (b.live && b.hp < 0.999 && !site) || site) {
        this.bar(cx, y + roof + 0.35, cy, def.w * 0.6, site ? b.built : b.hp, site ? -1 : b.owner);
      }
      if (!site && b.live && b.fuel >= 0) this.drawStocks(b, cx, cy, y + roof, chosen || this.hovered === b.id, now);
    }
    for (const k of SOLID_KINDS) this.buildingModels[k].end();
    this.scaffold.end();
    if (this.trenchDirty) this.drawTrenches();
  }

  /** Stocks d'une base : jauges si elle est choisie, pastille s'il va manquer quelque chose. */
  private drawStocks(b: BuildingView, x: number, z: number, top: number, chosen: boolean, now: number): void {
    const def = BUILDINGS[b.kind];
    const h = 0.2 * Math.max(1, this.zoom / 32);
    const fuel = b.fuel / def.tank!;
    const parts = def.parts ? b.parts / def.parts : 1;
    if (chosen) {
      this.bar(x, top + 0.35 + h, z, def.w * 0.6, fuel, b.owner, fuel > LOW_FUEL ? FUEL_TINT : '#e5642f');
      if (def.parts) this.bar(x, top + 0.35 + h * 2, z, def.w * 0.6, parts, b.owner, parts > LOW_FUEL ? PARTS_TINT : '#e5642f');
    }
    if (b.kind === 'fob' && b.fuel >= 1) this.drawHoses(x, z, this.terrain.heightAt(x, z) + 0.4, b.owner, FOB_RANGE);
    if (b.owner !== this.viewer || b.sab > 0 || b.hack > 0 || !b.on) return;
    // Un réservoir relié se remplit tout seul : inutile d'alerter.
    const dry = !b.piped && fuel < RESTOCK_AT / 2;
    const bare = parts < RESTOCK_AT / 2;
    const up = top + (chosen ? 1.35 : 0.8);
    const blink = now % 900 < 620;
    if (dry && (b.fuel >= 1 || blink)) this.icon('drops', x - (bare ? 0.5 : 0), up, z, 0.36, b.fuel >= 1 ? '#ffffff' : '#ff8d7a');
    if (bare && (b.parts >= 1 || blink)) this.icon('wrenches', x + (dry ? 0.5 : 0), up, z, 0.36, b.parts >= 1 ? '#ffffff' : '#ff8d7a');
  }

  private drawTrenches(): void {
    this.trenchDirty = false;
    const S = this.map.size;
    const dug = new Set<number>();
    for (const b of this.buildings.values()) if (b.kind === 'trench' && b.built >= 1) dug.add(this.map.idx(b.tx, b.ty));
    for (const t of this.trenches) t.begin();
    this.wires.begin();
    this.mines.begin();
    for (const b of this.buildings.values()) {
      if (b.built < 1 || !isLine(b.kind)) continue;
      const y = this.terrain.heightAt(b.tx + 0.5, b.ty + 0.5);
      const c = this.teamRgb[b.owner];
      if (b.kind === 'mines') {
        const a = (b.id * 2.4) % 6.28;
        this.mines.push(b.tx + 0.5, y, b.ty + 0.5, Math.cos(a), Math.sin(a), 1, 1, 1, c.r, c.g, c.b, 1);
        continue;
      }
      if (b.kind === 'wire') {
        this.wires.push(b.tx + 0.5, y, b.ty + 0.5, 1, 0, 1, 1, 1, c.r, c.g, c.b, 1);
        continue;
      }
      const i = this.map.idx(b.tx, b.ty);
      let mask = 0;
      if (dug.has(i + 1)) mask |= N_E;
      if (dug.has(i + S)) mask |= N_S;
      if (dug.has(i - 1)) mask |= N_W;
      if (dug.has(i - S)) mask |= N_N;
      this.trenches[mask].push(b.tx + 0.5, y, b.ty + 0.5, 1, 0, 1, 1, 1, c.r, c.g, c.b, 1);
    }
    for (const t of this.trenches) t.end();
    this.wires.end();
    this.mines.end();
  }

  private drawMarks(dt: number): void {
    for (const t of this.tileList) this.tile(t.x, t.y, t.ok ? '#8fd06a' : '#e5402f');
    this.pings = this.pings.filter((p) => (p.t += dt) < 0.6);
    for (const p of this.pings) this.ring(p.x, p.y, 0.75 * (1 - p.t / 0.6) + 0.12, p.css, 1);
    // Portée de l'arme quand une seule unité est choisie.
    this.range.visible = false;
    if (this.selected.size === 1) {
      const id = this.selected.values().next().value!;
      const u = this.units.get(id);
      const b = this.buildings.get(id);
      const arm = u ? UNITS[u.kind].weapon : b ? weaponOf(b.kind) : null;
      const r = b?.kind === 'radar' ? BUILDINGS.radar.sight : u && u.flags & F_FIBER ? FIBER_RANGE : b || arm?.setup ? arm?.range : undefined;
      if (r) {
        const x = u ? u.rx : b!.tx + BUILDINGS[b!.kind].w / 2;
        const y = u ? u.ry : b!.ty + BUILDINGS[b!.kind].h / 2;
        this.range.visible = true;
        this.range.position.set(x, this.terrain.heightAt(x, y) + 0.1, y);
        this.range.scale.setScalar(r);
      }
    }
  }

  /** Zones de brouillage : celles qu'on choisit ou qu'on pose, et celles que craint la sélection. */
  private drawZones(): void {
    const placing = this.ghostKind !== null && BUILDINGS[this.ghostKind].jam !== undefined;
    let wary = false;
    for (const id of this.selected) {
      const u = this.units.get(id);
      if (!u || u.owner !== this.viewer) continue;
      const def = UNITS[u.kind];
      if (def.radio || def.gps || (def.weapon?.launch && !(u.flags & F_FIBER))) {
        wary = true;
        break;
      }
    }
    const show = (id: number, owner: number, x: number, y: number, r: number): void => {
      const mine = owner === this.viewer;
      const hostile = this.viewer >= 0 && !mine && (this.relations?.[owner] ?? 'enemy') === 'enemy';
      if (this.selected.has(id) || this.hovered === id || (placing && mine) || (wary && hostile)) this.zone(x, y, r, hostile ? '#ff6a55' : '#8fd8ff');
    };
    for (const u of this.units.values()) {
      const r = UNITS[u.kind].jam;
      if (r) show(u.id, u.owner, u.rx, u.ry, r);
    }
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.kind];
      if (def.jam && b.built >= 1) show(b.id, b.owner, b.tx + def.w / 2, b.ty + def.h / 2, def.jam);
    }
    this.drawDoom();
    this.drawPipes();
    if (this.aim) this.zone(this.aim.x, this.aim.y, this.aim.r, this.aim.css);
    for (const v of this.waves) this.zone(v.x, v.y, v.r * Math.min(1, v.t * 1.6), '#8fd8ff');
    if (placing && this.ghost?.visible) this.zone(this.ghost.position.x, this.ghost.position.z, BUILDINGS[this.ghostKind!].jam!, '#8fd8ff');
  }

  /** Tuyaux des réservoirs reliés, et ce que donnerait le bâtiment qu'on pose. */
  private drawPipes(): void {
    for (const p of this.pipes) this.drawPipe(p, '#8e9792');
    if (this.ghostKind === null || !BUILDINGS[this.ghostKind].tank) return;
    for (const b of this.buildings.values()) {
      if ((b.kind === 'derrick' || b.kind === 'refinery') && b.owner === this.viewer && b.built >= 1) this.zone(b.tx + BUILDINGS[b.kind].w / 2, b.ty + BUILDINGS[b.kind].h / 2, PIPE_RANGE, FUEL_TINT);
    }
    if (!this.ghost?.visible) return;
    const { w, h } = BUILDINGS[this.ghostKind];
    const { x, z } = this.ghost.position;
    const d = this.wellNear(x - w / 2, z - h / 2, w, h);
    if (d) this.drawPipe({ x: d.tx + BUILDINGS[d.kind].w / 2, y: d.ty + BUILDINGS[d.kind].h / 2, tx: x, ty: z }, FUEL_TINT);
  }

  /** Zones visées par un missile intercontinental, zones encore dangereuses, et couverture des antimissiles. */
  private drawDoom(): void {
    const beat = 0.5 + 0.5 * Math.sin(shared.uTime.value * 7);
    for (const s of this.doom.strikes) {
      this.zone(s.x, s.y, s.r, beat > 0.5 ? '#ff3b26' : '#ffb0a0');
      // Un second cercle se referme sur le point d'impact.
      this.zone(s.x, s.y, Math.max(0.4, s.r * (s.left / s.total)), '#ff3b26');
      this.zone(s.x, s.y, 0.5, '#ff3b26');
    }
    // Un silo est repéré par tous, même sous le brouillard. Armé, son signe rougit.
    for (const s of this.silos) {
      const seen = this.buildings.has(s.id);
      this.icon('trefoils', s.x, this.terrain.heightAt(s.x, s.y) + (seen ? 2.7 : 1.2), s.y, 0.46, s.built < 1 ? '#a89a78' : this.armed.has(s.id) && beat > 0.5 ? '#ff7a5c' : '#ffffff');
    }
    for (const f of this.doom.fallout) this.zone(f.x, f.y, f.r, '#d7e04a');
    const placing = this.ghostKind === 'abm';
    const aiming = this.aim !== null && this.aim.r === BUILDINGS.icbm.power!.radius;
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.kind];
      if (!def.shield || (b.built < 1 && !placing)) continue;
      const mine = b.owner === this.viewer;
      if (this.selected.has(b.id) || this.hovered === b.id || (placing && mine) || (aiming && !mine)) this.zone(b.tx + def.w / 2, b.ty + def.h / 2, def.shield, mine ? '#8fd8ff' : '#ff6a55');
    }
    if (placing && this.ghost?.visible) this.zone(this.ghost.position.x, this.ghost.position.z, BUILDINGS.abm.shield!, '#8fd8ff');
  }

  /** Satellites en vol, et bandes qu'ils vont photographier. */
  private drawPasses(alpha: number, now: number): void {
    const thick = 0.13 * Math.max(1, this.zoom / 26);
    this.bands.begin();
    this.orbiters.begin();
    if (this.aimBand) this.bands.add(this.aimBand, 1, thick);
    for (const p of this.passes) {
      const speed = Math.hypot(p.vx, p.vy);
      if (speed === 0) {
        this.zone(p.x, p.y, p.r, '#d9f2c4');
        continue;
      }
      const hostile = this.viewer >= 0 && p.owner !== this.viewer && (this.relations?.[p.owner] ?? 'enemy') === 'enemy';
      const css = hostile ? '#ff6a55' : '#d9f2c4';
      const [dx, dy] = [p.vx / speed, p.vy / speed];
      const lead = p.wait > 0 ? 0 : alpha;
      const [x, y] = [p.x + p.vx * lead, p.y + p.vy * lead];
      this.bands.add({ x, y, dx, dy, length: speed * (p.left - p.wait - lead), r: p.r, css }, p.wait > 0 ? 0.62 + 0.38 * Math.sin(now / 140) : 0.9, thick);
      if (p.wait > 0) continue;
      this.zone(x, y, p.r, css);
      const t = this.teamRgb[p.owner];
      const k = Math.max(1, this.zoom / 32);
      this.orbiters.push(x, this.terrain.heightAt(x, y) + ORBIT, y, dx, dy, k, k, k, t.r, t.g, t.b, 1);
    }
    this.bands.end();
    this.orbiters.end();
  }

  private zone(x: number, y: number, r: number, css: string): void {
    const n = this.dirty.zones;
    if (n >= this.zones.instanceMatrix.count) return;
    this.dirty.zones++;
    this.m4.makeRotationY(shared.uTime.value * 0.12).scale(this.tmp.set(r, 1, r)).setPosition(x, this.terrain.heightAt(x, y) + 0.14, y);
    this.zones.setMatrixAt(n, this.m4);
    this.zones.setColorAt(n, col(css));
  }

  private ring(x: number, y: number, r: number, css: string, bright: number, height?: number): void {
    const big = r > 0.95;
    const mesh = big ? this.bigRings : this.rings;
    const n = big ? this.dirty.bigRings++ : this.dirty.rings++;
    if (n >= mesh.instanceMatrix.count) {
      if (big) this.dirty.bigRings--;
      else this.dirty.rings--;
      return;
    }
    this.m4.makeScale(r, 1, r).setPosition(x, height ?? this.terrain.heightAt(x, y) + 0.09, y);
    mesh.setMatrixAt(n, this.m4);
    mesh.setColorAt(n, TMP.copy(col(css)).multiplyScalar(bright));
  }

  private tile(x: number, y: number, css: string): void {
    const n = this.dirty.tiles;
    if (n >= 128) return;
    this.dirty.tiles++;
    this.m4.makeTranslation(x + 0.5, this.terrain.heightAt(x + 0.5, y + 0.5) + 0.12, y + 0.5);
    this.tiles.setMatrixAt(n, this.m4);
    this.tiles.setColorAt(n, col(css));
  }

  /** Couleur des repères : à soi, allié, en trêve ou ennemi. */
  private tone(owner: number): string {
    if (owner === this.viewer || this.viewer < 0) return '#f6efda';
    const r = this.relations?.[owner] ?? 'enemy';
    return r === 'ally' ? '#7cc4ee' : r === 'neutral' ? '#f0c65a' : '#e0452f';
  }

  /** Barre de vie, ou d'avancement d'un chantier quand owner vaut -1. */
  private bar(x: number, y: number, z: number, w: number, frac: number, owner: number, tint?: string): void {
    if (this.dirty.bars + 2 > 1600) return;
    const h = 0.11 * Math.max(1, this.zoom / 32);
    const e = this.camera.matrixWorld.elements;
    const quad = (cx: number, width: number, height: number, color: Color): void => {
      const n = this.dirty.bars++;
      const a = this.bars.instanceMatrix.array as Float32Array;
      const o = n * 16;
      a[o] = e[0] * width;
      a[o + 1] = e[1] * width;
      a[o + 2] = e[2] * width;
      a[o + 3] = 0;
      a[o + 4] = e[4] * height;
      a[o + 5] = e[5] * height;
      a[o + 6] = e[6] * height;
      a[o + 7] = 0;
      a[o + 8] = e[8];
      a[o + 9] = e[9];
      a[o + 10] = e[10];
      a[o + 11] = 0;
      a[o + 12] = x + e[0] * cx;
      a[o + 13] = y + e[1] * cx;
      a[o + 14] = z + e[2] * cx;
      a[o + 15] = 1;
      this.bars.setColorAt(n, color);
    };
    const f = Math.min(1, Math.max(0, frac));
    quad(0, w + 0.06, h + 0.06, col('#1a1712'));
    const foreign = owner !== this.viewer && this.viewer >= 0;
    const css = tint ?? (owner < 0 ? '#e8d9b0' : foreign ? this.tone(owner) : f > 0.6 ? '#8cc152' : f > 0.3 ? '#e0a83a' : '#d8432f');
    if (f > 0) quad(-(w * (1 - f)) / 2, w * f, h, col(css));
  }

  // ------------------------------------------------------------------ vignettes

  /** Dessine un modèle dans une petite image, pour les boutons de l'interface. */
  portrait(kind: UnitKind | BuildingKind, color: number, size = 112): string {
    const isUnit = kind in UNITS;
    const geometry = isUnit
      ? this.geo(`u:${kind}`, () => unitGeometry(kind as UnitKind))
      : kind === 'trench'
        ? this.geo('t:5', () => trenchGeometry(N_E | N_W))
        : kind === 'wire'
          ? this.geo('wire', wireGeometry)
          : kind === 'mines'
          ? this.geo('mines', mineGeometry)
          : this.geo(`b:${kind}`, () => buildingGeometry(kind as SolidKind));
    const scene = new Scene();
    const fog = shared.uFog.value;
    makeFogTexture(4).image.data!.fill(255);
    const holder = new Group();
    scene.add(holder);
    const model = new InstancedModel(holder, geometry, this.material, 4, false);
    const t = col(TEAM_COLORS[color % TEAM_COLORS.length].css);
    const a = isUnit ? 0.5 : 0;
    model.begin();
    const line = !isUnit && isLine(kind as BuildingKind);
    if (line) {
      for (const x of [-1, 0, 1]) model.push(x, 0, 0, 1, 0, 1, 1, 1, t.r, t.g, t.b, 1);
    } else {
      model.push(0, 0, 0, Math.cos(a), Math.sin(a), 1, 1, 1, t.r, t.g, t.b, 1, 0, 0, kind === 'icbm' ? 1 : 0, 0);
    }
    model.end();
    const sun = new DirectionalLight('#fff2da', 3.4);
    sun.position.set(-3, 6, 4);
    scene.add(sun, new HemisphereLight('#dfeaf2', '#8a7a5c', 2.2));
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const wide = line ? 1.35 : Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * (isUnit ? 0.62 : 0.7);
    const tall = Math.max(0, box.min.y) + box.max.y;
    const half = Math.max(wide, tall * 0.62) * 1.06;
    const cam = new OrthographicCamera(-half, half, half, -half, 0.1, 50);
    const cy = Math.max(0, tall * 0.42);
    cam.position.set(-8, cy + 7, 8);
    cam.lookAt(0, cy, 0);
    const rt = new WebGLRenderTarget(size, size, { samples: 4 });
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(scene, cam);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    this.renderer.setRenderTarget(old);
    rt.dispose();
    shared.uFog.value = fog;
    if (this.map) shared.uMapSize.value = this.map.size;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const img = g.createImageData(size, size);
    // La cible de rendu est linéaire : conversion en sRGB et retournement vertical.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const a = ((size - 1 - y) * size + x) * 4;
        const b = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) img.data[b + c] = Math.round(255 * (px[a + c] / 255) ** (1 / 2.2));
        img.data[b + 3] = px[a + 3];
      }
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }
}

const TMP = new Color();
const FPV = UNIT_KINDS.indexOf('fpv');

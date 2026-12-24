import { AiBrain } from '../ai/ai';
import { BUILDINGS, UNITS, type BuildingKind, type UnitKind } from './data';
import { Building, Unit } from './entities';
import type { EntityId, GameConfig, PlayerId } from './types';
import { World, type Scan } from './world';
import type { Shell } from './combat';
import type { Fallout, Strike } from './icbm';

/**
 * Sauvegarde d'une partie : l'état complet du moteur, et non la liste des ordres
 * passés, pour qu'une partie reste lisible quand les règles changent.
 * Tout y est du JSON ordinaire. Les objets ne gardent que les champs qui
 * diffèrent d'un objet neuf : un champ ajouté plus tard prendra sa valeur par défaut.
 */
export interface WorldSave {
  v: 1;
  config: GameConfig;
  tick: number;
  nextId: number;
  rng: number;
  over: boolean;
  winners: PlayerId[];
  players: Fields[];
  vis: string[];
  diplomacy: Fields;
  units: [EntityId, PlayerId, UnitKind, number, number, Fields][];
  buildings: [EntityId, PlayerId, BuildingKind, number, number, Fields][];
  /** Acier restant dans chaque gisement, dans l'ordre de la carte. */
  steel: number[];
  shells: Shell[];
  scans: Scan[];
  /** Missiles intercontinentaux et retombées. Absents des anciennes sauvegardes. */
  strikes?: Strike[];
  fallout?: Fallout[];
  /** Prix du marché. Absents des anciennes sauvegardes. */
  oilPrice?: number;
  menPrice?: number;
  harvesters: [EntityId, number][];
  brains: Fields[];
}

type Fields = Record<string, unknown>;

// ------------------------------------------------------------------ conversion

/** Remplace Map et Set par des tableaux étiquetés, et copie tout le reste. */
function pack(v: unknown): unknown {
  if (v instanceof Map) return { $map: [...v].map(pack) };
  if (v instanceof Set) return { $set: [...v].map(pack) };
  if (Array.isArray(v)) return v.map(pack);
  if (v !== null && typeof v === 'object') return packFields(v);
  return v;
}

function packFields(o: object, skip: string[] = []): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(o)) if (!skip.includes(k) && v !== undefined) out[k] = pack(v);
  return out;
}

function unpack(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unpack);
  if (v === null || typeof v !== 'object') return v;
  const o = v as Fields;
  if (Array.isArray(o.$map)) return new Map(o.$map.map((e) => unpack(e) as [unknown, unknown]));
  if (Array.isArray(o.$set)) return new Set(o.$set.map(unpack));
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, unpack(x)]));
}

/** Recopie les champs connus de l'objet, en gardant les objets imbriqués qui ont leurs propres méthodes. */
function fill(target: object, saved: Fields): void {
  const t = target as Fields;
  for (const [k, v] of Object.entries(saved)) {
    if (!(k in t)) continue;
    const old = t[k];
    const plain = old === null || typeof old !== 'object' || Array.isArray(old) || old instanceof Map || old instanceof Set || Object.getPrototypeOf(old) === Object.prototype;
    if (plain || v === null) t[k] = unpack(v);
    else fill(old, v as Fields);
  }
}

/** Champs qui diffèrent d'un objet neuf. */
function changes(o: object, fresh: object, skip: string[]): Fields {
  const out: Fields = {};
  const base = fresh as Fields;
  for (const [k, v] of Object.entries(o)) {
    if (skip.includes(k) || v === base[k]) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = pack(v);
  }
  return out;
}

/** Brouillard : suites de cases identiques, « valeur longueur » en base 36. */
function packVis(vis: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < vis.length; ) {
    let j = i + 1;
    while (j < vis.length && vis[j] === vis[i]) j++;
    out.push(vis[i] + (j - i).toString(36));
    i = j;
  }
  return out.join(',');
}

function unpackVis(s: string, vis: Uint8Array): void {
  let i = 0;
  for (const run of s.split(',')) {
    const n = parseInt(run.slice(1), 36);
    vis.fill(Number(run[0]), i, i + n);
    i += n;
  }
  if (i !== vis.length) throw new Error('brouillard incomplet');
}

// ------------------------------------------------------------------ sauvegarde

const PLAYER_SKIP = ['id', 'setup', 'vis', 'free'];
const UNIT_SKIP = ['id', 'owner', 'kind', 'x', 'y', 'def'];
const BUILDING_SKIP = ['id', 'owner', 'kind', 'tx', 'ty', 'def'];

/**
 * Les caches (champs de déplacement, voisinage) ne sont pas enregistrés : on les
 * remet à neuf ici aussi, pour que la partie en cours et la partie rechargée
 * continuent exactement de la même façon.
 */
export function saveWorld(w: World): WorldSave {
  w.settle();
  return {
    v: 1,
    // Copie : une IA qui prend ou rend un camp change la composition de la partie en cours.
    config: structuredClone(w.config),
    tick: w.tick,
    nextId: w.nextId,
    rng: w.rng.state,
    over: w.over,
    winners: w.winners,
    players: w.players.map((p) => packFields(p, PLAYER_SKIP)),
    vis: w.players.map((p) => packVis(p.vis)),
    diplomacy: packFields(w.diplomacy, ['w']),
    units: w.units.map((u) => [u.id, u.owner, u.kind, u.x, u.y, changes(u, new Unit(u.id, u.owner, u.kind, u.x, u.y), UNIT_SKIP)]),
    buildings: w.buildings.map((b) => [b.id, b.owner, b.kind, b.tx, b.ty, changes(b, new Building(b.id, b.owner, b.kind, b.tx, b.ty), BUILDING_SKIP)]),
    steel: w.map.steel.map((n) => n.amount),
    shells: w.shells.map((s) => ({ ...s })),
    scans: w.scans.map((s) => ({ ...s })),
    strikes: w.strikes.map((s) => ({ ...s })),
    fallout: w.fallout.map((f) => ({ ...f })),
    oilPrice: w.oilPrice,
    menPrice: w.menPrice,
    harvesters: [...w.harvesters].filter(([, n]) => n > 0),
    brains: w.brains.map((b) => packFields(b, ['level'])),
  };
}

/** Reconstruit la partie. Lève une erreur si la sauvegarde est illisible. */
export function loadWorld(s: WorldSave): World {
  if (s?.v !== 1 || !s.config || !Array.isArray(s.units) || !Array.isArray(s.buildings)) throw new Error('format inconnu');
  const w = new World(s.config, true);
  w.tick = s.tick;
  w.nextId = s.nextId;
  w.rng.state = s.rng;
  w.over = s.over;
  w.winners = s.winners;
  if (s.steel.length !== w.map.steel.length) throw new Error('carte différente');
  w.map.steel.forEach((n, i) => {
    n.amount = s.steel[i];
    if (n.amount <= 0) w.map.occupied[w.map.idx(n.x, n.y)] = 0;
  });
  w.players.forEach((p, i) => {
    fill(p, s.players[i]);
    unpackVis(s.vis[i], p.vis);
  });
  fill(w.diplomacy, s.diplomacy);
  for (const [id, owner, kind, x, y, fields] of s.units) {
    if (!UNITS[kind] || !w.players[owner]) throw new Error(`unité inconnue : ${kind}`);
    const u = new Unit(id, owner, kind, x, y);
    fill(u, fields);
    w.adopt(u);
  }
  for (const [id, owner, kind, tx, ty, fields] of s.buildings) {
    if (!BUILDINGS[kind] || !w.players[owner]) throw new Error(`bâtiment inconnu : ${kind}`);
    const b = new Building(id, owner, kind, tx, ty);
    fill(b, fields);
    w.adopt(b);
  }
  w.shells = s.shells.map((x) => ({ ...x }));
  w.scans = s.scans.map((x) => ({ ...x }));
  w.strikes = (s.strikes ?? []).map((x) => ({ ...x }));
  w.fallout = (s.fallout ?? []).map((x) => ({ ...x }));
  if (s.oilPrice !== undefined) w.oilPrice = s.oilPrice;
  if (s.menPrice !== undefined) w.menPrice = s.menPrice;
  for (const [id, n] of s.harvesters) w.harvesters.set(id, n);
  w.config.players.forEach((p, id) => {
    if (p.ai) w.brains.push(new AiBrain(id, p.ai, w.config));
  });
  w.brains.forEach((b, i) => fill(b, s.brains[i] ?? {}));
  w.settle();
  return w;
}

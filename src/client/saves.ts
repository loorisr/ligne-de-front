import type { HostSave } from '../host/runner';
import type { AgeId } from '../sim/data';
import { loadWorld } from '../sim/save';
import type { Difficulty, PlayerId } from '../sim/types';
import type { Remembered } from '../render/view';

/** Partie à plusieurs : qui tenait quoi. */
export interface NetSave {
  /** Camp de celui qui garde cette sauvegarde. */
  player: PlayerId;
  /** Nom du joueur de chaque camp, ou null si l'ordinateur l'a toujours tenu. */
  was: (string | null)[];
  /** Niveau des IA qui remplacent les absents. */
  level: Difficulty;
}

/** Ce que la page ajoute à l'état du moteur : la vue du joueur. */
export interface ClientSave {
  target: { x: number; y: number };
  zoom: number;
  speed: number;
  squads: [string, number[]][];
  /** Bâtiments ennemis aperçus puis perdus de vue. */
  seen: Remembered[];
  steps: number[];
  talked: boolean;
}

export interface SaveFile {
  app: 'ligne-de-front';
  v: 1;
  /** Identifie la partie : toutes ses sauvegardes portent le même. */
  game: string;
  kind: 'play' | 'watch';
  client: ClientSave;
  host: HostSave;
  net?: NetSave;
}

/** Fiche affichée dans la liste, sans ouvrir la sauvegarde. */
export interface SaveMeta {
  id: string;
  game: string;
  date: number;
  tick: number;
  age: AgeId;
  ages: [AgeId, AgeId];
  camps: number;
  level: Difficulty | null;
  sandbox: boolean;
  watch: boolean;
  auto: boolean;
  /** Partie à plusieurs : elle se reprend dans un salon. */
  net?: { player: PlayerId; was: (string | null)[] };
}

/** Le stockage du navigateur est plein. */
export class FullError extends Error {}

const INDEX = 'ligne-de-front:saves';
const slot = (id: string): string => `ligne-de-front:save:${id}`;
/** Partie en cours, enregistrée toute seule, et celle d'avant. */
const AUTO = 'auto';
const PREVIOUS = 'auto-1';

function readIndex(): SaveMeta[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX) ?? '[]') as SaveMeta[];
    return Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string' && localStorage.getItem(slot(m.id)) !== null) : [];
  } catch {
    return [];
  }
}

/** Sauvegardes connues, la plus récente d'abord. */
export function listSaves(): SaveMeta[] {
  return readIndex().sort((a, b) => b.date - a.date);
}

export function describe(id: string, file: SaveFile, date = Date.now()): SaveMeta {
  const { world } = file.host;
  const c = world.config;
  const { net } = file;
  const mine = world.players[net?.player ?? 0] as { age?: AgeId };
  return {
    id,
    game: file.game,
    date,
    tick: world.tick,
    age: mine.age ?? c.ages?.[0] ?? 1,
    ages: c.ages ?? [1, 1],
    camps: c.players.length,
    level: c.players.find((p) => p.ai)?.ai ?? null,
    sandbox: c.sandbox === true,
    watch: file.kind === 'watch',
    auto: id === AUTO || id === PREVIOUS,
    ...(net && { net: { player: net.player, was: net.was } }),
  };
}

function put(id: string, file: SaveFile): void {
  const known = readIndex();
  const index = known.filter((m) => m.id !== id);
  try {
    localStorage.setItem(slot(id), JSON.stringify(file));
    localStorage.setItem(INDEX, JSON.stringify([...index, describe(id, file)]));
  } catch (e) {
    // Ne pas laisser derrière soi des données absentes de la liste.
    if (index.length === known.length) removeSave(id);
    throw new FullError(String(e));
  }
}

/** Sauvegarde voulue par le joueur. Ctrl + S remplace la précédente sauvegarde rapide de la même partie. */
export function writeSave(file: SaveFile, quick = false): void {
  put(quick ? `rapide-${file.game}` : `${Date.now().toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`, file);
}

/** Sauvegarde automatique. Celle d'une autre partie est gardée à côté, pas écrasée. */
export function writeAuto(file: SaveFile): void {
  const old = readIndex().find((m) => m.id === AUTO);
  if (old && old.game !== file.game) {
    try {
      const data = localStorage.getItem(slot(AUTO))!;
      localStorage.setItem(slot(PREVIOUS), data);
      const kept = readIndex().filter((m) => m.id !== AUTO && m.id !== PREVIOUS);
      localStorage.setItem(INDEX, JSON.stringify([...kept, { ...old, id: PREVIOUS }]));
    } catch {
      // Plus de place : la partie en cours passe avant.
    }
  }
  put(AUTO, file);
}

/** Camp que nous tenions dans cette partie à plusieurs, si nous en avons gardé une sauvegarde. */
export function seatIn(game: string): PlayerId | null {
  return listSaves().find((m) => m.net && m.game === game)?.net?.player ?? null;
}

/** Partie finie : sa sauvegarde automatique ne sert plus. */
export function clearAuto(game: string): void {
  for (const m of readIndex()) if (m.auto && m.game === game) removeSave(m.id);
}

export function removeSave(id: string): void {
  try {
    localStorage.removeItem(slot(id));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((m) => m.id !== id)));
  } catch {
    // Stockage refusé : rien à effacer.
  }
}

/** Texte d'une sauvegarde, pour l'exporter. */
export function rawSave(id: string): string | null {
  try {
    return localStorage.getItem(slot(id));
  } catch {
    return null;
  }
}

/** À plusieurs, chaque camp doit avoir sa ligne. */
function seated({ net, host }: SaveFile): boolean {
  const { players } = host.world.config;
  return !net || (Array.isArray(net.was) && net.was.length === players.length && players[net.player] !== undefined);
}

/** Lit et vérifie une sauvegarde. Lève une erreur si elle est abîmée ou étrangère au jeu. */
export function parseSave(text: string | null): SaveFile {
  const f = JSON.parse(text ?? 'null') as SaveFile | null;
  if (f?.app !== 'ligne-de-front' || f.v !== 1 || !f.host?.world || !f.client || !seated(f)) throw new Error('fichier étranger au jeu');
  // Reconstruit la partie une première fois ici : une erreur n'arrête pas celle en cours.
  loadWorld(f.host.world);
  return f;
}

/** Ajoute à la liste une sauvegarde venue d'un fichier. */
export function importSave(text: string): void {
  writeSave(parseSave(text));
}

type Downloads = { save(f: { filename: string; data: string }): Promise<unknown> };
type Claude = { use?(name: string): Promise<Downloads | null> };

/** Dans une page claude.ai, seul ce passage permet d'enregistrer un fichier. Ailleurs, null. */
const hosted = (): Claude | null => (window as unknown as { claude?: Claude }).claude ?? null;

/** Faux quand la page n'a pas le droit de proposer un fichier. */
export async function canExport(): Promise<boolean> {
  const host = hosted();
  if (!host) return true;
  try {
    return (await host.use?.('downloads')) != null;
  } catch {
    return false;
  }
}

/** Propose le fichier au téléchargement. Faux si le joueur ou le navigateur refuse. */
export async function exportSave(id: string): Promise<boolean> {
  const data = rawSave(id);
  const meta = readIndex().find((m) => m.id === id);
  if (!data || !meta) return false;
  const d = new Date(meta.date);
  const two = (n: number): string => String(n).padStart(2, '0');
  const filename = `ligne-de-front-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}h${two(d.getMinutes())}.json`;
  const host = hosted();
  if (host) {
    try {
      const downloads = await host.use?.('downloads');
      if (!downloads) return false;
      await downloads.save({ filename, data });
      return true;
    } catch {
      return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return true;
}

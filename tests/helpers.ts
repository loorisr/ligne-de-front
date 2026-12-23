import type { AgeId, BuildingKind, UnitKind } from '../src/sim/data';
import type { Command, Difficulty, PlayerCommand } from '../src/sim/types';
import { World } from '../src/sim/world';

export function newWorld(seed = 7, ai: (Difficulty | null)[] = [null, null], ages?: [AgeId, AgeId]): World {
  return new World({
    seed,
    ages,
    size: 96,
    players: ai.map((a, i) => ({ name: `J${i}`, color: i, ai: a })),
  });
}

/** Terrain nu avec les deux QG, sans aucune unité : pour isoler une règle. */
export function arena(seed = 7, ages?: [AgeId, AgeId]): World {
  const w = newWorld(seed, [null, null], ages);
  w.units.length = 0;
  w.players.forEach((p) => {
    p.pop = 0;
    p.vis.fill(1);
  });
  w.map.terrain.fill(0);
  w.map.version++;
  return w;
}

export const run = (w: World, ticks: number, cmds: PlayerCommand[] = []): void => {
  for (let i = 0; i < ticks; i++) w.step(i === 0 ? cmds : []);
};

export const as = (player: number, cmd: Command): PlayerCommand => ({ player, cmd });

export const put = (w: World, owner: number, kind: UnitKind, x: number, y: number) => w.spawn(owner, kind, x, y);
export const built = (w: World, owner: number, kind: BuildingKind, x: number, y: number) => w.addBuilding(owner, kind, x, y, true);

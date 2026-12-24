import { describe, expect, it } from 'vitest';
import { AiBrain } from '../src/ai/ai';
import { MAP_SIZES } from '../src/sim/map';
import type { AgeId } from '../src/sim/data';
import type { Difficulty, GameConfig } from '../src/sim/types';
import { gather, SimNet } from './reseau';

/** Minutes de jeu. Une épreuve plus longue se lance avec LONGUE=15. */
const MINUTES = Number(process.env.LONGUE ?? 3);

/**
 * Chaque joueur est mené par une IA qui passe ses ordres par le réseau : bâtir, former,
 * étudier, négocier, viser… Tout le vocabulaire du jeu fait le voyage.
 */
describe('partie complète à travers le réseau', () => {
  it.each([
    ['trois joueurs et une IA, de 1914 à nos jours', 3, 1, [1, 5]],
    ['deux joueurs et une IA, guerre des drones, missiles intercontinentaux', 2, 1, [5, 5]],
  ] as [string, number, number, [AgeId, AgeId]][])('%s', { timeout: 600_000 }, (_, humans, ai, ages) => {
    const net = new SimNet(77, (a, b, r) => (a === 'a' && b === 'b' ? 90 : 25) + r.range(0, 70));
    const ids = ['a', 'b', 'c'].slice(0, humans);
    const nodes = gather(net, ids);
    const n = humans + ai;
    const levels: Difficulty[] = ['hard', 'normal', 'hard'];
    const config: GameConfig = { seed: 19, size: MAP_SIZES[n], ages, diplomacy: true, icbm: true, players: Array.from({ length: n }, (_, i) => ({ name: `J${i}`, color: i, ai: i < humans ? null : 'normal' })) };
    const brains = nodes.map((_, i) => new AiBrain(i, levels[i], config));
    const kinds = new Set<string>();
    const seen = nodes.map(() => 0);
    for (const x of nodes) x.play(config, ids);
    net.run(MINUTES * 60_000, () => {
      nodes.forEach((x, i) => {
        if (x.world.tick === seen[i]) return;
        seen[i] = x.world.tick;
        for (const cmd of brains[i].think(x.world)) {
          kinds.add(cmd.t);
          x.order(cmd);
        }
      });
    });
    for (const x of nodes) {
      expect(x.splits).toEqual([]);
      expect(x.relieved).toEqual([]);
      if (!x.world.over) expect(x.world.tick).toBeGreaterThan(MINUTES * 1200 - 60);
    }
    // Même tic, même empreinte.
    const top = Math.max(...nodes.map((x) => x.world.tick));
    for (let i = 0; i < 200 && nodes.some((x) => x.world.tick < top); i++) net.run(4);
    const [w, ...rest] = nodes.map((x) => x.world);
    for (const x of rest) if (x.tick === w.tick) expect(x.hash()).toBe(w.hash());
    expect(kinds.size).toBeGreaterThan(6);
    if (process.env.LONGUE) process.stderr.write(`${[_, [...kinds].join(' '), 'tic', w.tick, w.over ? `finie, ${w.winners}` : '', 'retard', nodes.map((x) => x.steps!.lag).join()].join(' ')}\n`);
  });
});

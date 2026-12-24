import { describe, expect, it } from 'vitest';
import type { AgeId } from '../src/sim/data';
import { loadWorld, saveWorld, type WorldSave } from '../src/sim/save';
import { World } from '../src/sim/world';
import { newWorld, run } from './helpers';

const reload = (w: World): World => loadWorld(JSON.parse(JSON.stringify(saveWorld(w))) as WorldSave);

describe('une IA prend la suite d’un joueur', () => {
  it.each([
    ['tôt, en 1914', [1, 1], 400],
    ['tard, dans la guerre des drones', [5, 5], 4800],
  ] as [string, [AgeId, AgeId], number][])('%s : le camp laissé à l’abandon se remet au travail', (_, ages, at) => {
    const w = newWorld(3, [null, 'easy'], ages);
    run(w, at);
    expect(w.players[0].stats.built).toBe(0);
    w.relieve(0, 'normal');
    expect(w.brains.map((b) => b.player)).toEqual([0, 1]);
    run(w, 3600);
    const p = w.players[0];
    expect(p.defeated).toBe(false);
    expect(p.stats.built).toBeGreaterThan(2);
    expect(p.stats.trained).toBeGreaterThan(8);
  });

  it('se sauvegarde comme les autres camps', () => {
    const w = new World({ seed: 21, size: 96, ages: [2, 4], diplomacy: true, players: [0, 1, 2].map((i) => ({ name: `J${i}`, color: i, ai: i === 1 ? 'normal' : null })) });
    run(w, 900);
    w.relieve(2, 'hard');
    w.relieve(0, 'normal');
    // Sans effet sur un camp déjà tenu par une IA.
    w.relieve(1, 'hard');
    expect(w.brains.map((b) => b.player)).toEqual([0, 1, 2]);
    run(w, 1500);
    const copy = reload(w);
    run(w, 800);
    run(copy, 800);
    expect(copy.hash()).toBe(w.hash());
  });
});

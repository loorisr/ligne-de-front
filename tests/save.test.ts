import { describe, expect, it } from 'vitest';
import type { AgeId } from '../src/sim/data';
import { loadWorld, saveWorld, type WorldSave } from '../src/sim/save';
import type { Difficulty, GameConfig } from '../src/sim/types';
import { World } from '../src/sim/world';
import { MAP_SIZES } from '../src/sim/map';
import { arena, built, put, run } from './helpers';

const game = (camps: number, ages: [AgeId, AgeId], extra: Partial<GameConfig> = {}): World =>
  new World({
    seed: 11,
    size: MAP_SIZES[camps],
    ages,
    diplomacy: camps > 2,
    players: Array.from({ length: camps }, (_, i) => ({ name: `J${i}`, color: i, ai: (['hard', 'normal', 'hard', 'easy'] as Difficulty[])[i] })),
    ...extra,
  });

/** Passe par le texte, comme un fichier exporté. */
const reload = (w: World): World => loadWorld(JSON.parse(JSON.stringify(saveWorld(w))) as WorldSave);

describe('sauvegarde', () => {
  const cases: [string, number, [AgeId, AgeId], number][] = [
    ['deux camps, 1914-1918', 2, [1, 1], 6000],
    ['deux camps, de 1914 à nos jours', 2, [1, 5], 7000],
    ['deux camps, Guerre froide', 2, [3, 3], 6000],
    ['deux camps, Guerre de précision', 2, [4, 4], 6000],
    ['quatre camps avec diplomatie, guerre des drones', 4, [5, 5], 5000],
  ];
  it.each(cases)('%s : la partie rechargée continue exactement comme l\'originale', (_, camps, ages, ticks) => {
    const a = game(camps, ages);
    run(a, ticks);
    expect(a.over).toBe(false);
    const b = reload(a);
    expect(b.hash()).toBe(a.hash());
    for (let i = 0; i < 12; i++) {
      run(a, 100);
      run(b, 100);
      expect(b.hash(), `après ${(i + 1) * 100} tics`).toBe(a.hash());
    }
  });

  it('retrouve combats en cours, files de formation et chantiers', () => {
    const w = arena(7, [3, 5]);
    built(w, 0, 'airfield', 30, 30);
    const heli = built(w, 0, 'heliport', 40, 30);
    const site = w.addBuilding(0, 'silo', 30, 44);
    site.progress = 100;
    heli.queue.push({ kind: 'heli', t: 40 });
    put(w, 0, 'rockets', 50, 50);
    for (let i = 0; i < 5; i++) put(w, 1, 'assault', 62 + i, 50);
    run(w, 60);
    const copy = reload(w);
    // Terrain mis à nu pour le test : une vraie partie le retrouve par sa graine.
    copy.map.terrain.fill(0);
    expect(copy.shells).toEqual(w.shells);
    expect(copy.getBuilding(heli.id)!.queue).toEqual(heli.queue);
    expect(copy.getBuilding(site.id)!.progress).toBe(100);
    expect(copy.map.occupied).toEqual(w.map.occupied);
    expect(copy.map.overlay).toEqual(w.map.overlay);
    run(w, 400);
    run(copy, 400);
    expect(copy.hash()).toBe(w.hash());
  });

  it('refuse un fichier étranger ou abîmé', () => {
    expect(() => loadWorld({} as WorldSave)).toThrow();
    expect(() => loadWorld(null as unknown as WorldSave)).toThrow();
    const s = JSON.parse(JSON.stringify(saveWorld(game(2, [1, 1])))) as WorldSave;
    s.units[0][2] = 'dragon' as never;
    expect(() => loadWorld(s)).toThrow(/dragon/);
  });
});

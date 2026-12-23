import { describe, expect, it } from 'vitest';
import { UNITS } from '../src/sim/data';
import { canPlace } from '../src/sim/orders';
import { World } from '../src/sim/world';
import { as, run } from './helpers';

const world = (sandbox: boolean): World =>
  new World({
    seed: 7,
    size: 96,
    ages: [1, 5],
    sandbox,
    players: [
      { name: 'Toi', color: 0, ai: null },
      { name: 'IA', color: 1, ai: 'normal' },
    ],
  });

describe('mode test', () => {
  it('pour le joueur, tout est immédiat et gratuit', () => {
    const w = world(true);
    const hq = w.solid.find((b) => b.owner === 0 && b.kind === 'hq')!;
    const workers = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').map((u) => u.id);
    const before = w.players[0].steel;
    const build = (kind: Parameters<World['addBuilding']>[1]): void => {
      const spots: [number, number][] = [];
      for (let y = -11; y < 12; y++) for (let x = -11; x < 12; x++) if (canPlace(w, 0, kind, hq.tx + x, hq.ty + y)) spots.push([hq.tx + x, hq.ty + y]);
      w.step([as(0, { t: 'build', units: workers, kind, tiles: spots.slice(0, 1) })]);
      expect(w.solid.some((b) => b.owner === 0 && b.kind === kind && b.done), kind).toBe(true);
    };
    build('barracks');
    build('arsenal');
    w.step([as(0, { t: 'advance', building: hq.id })]);
    expect(w.players[0].age).toBe(2);
    for (const kind of ['airfield', 'heliport', 'satellite'] as const) {
      build(kind);
      w.step([as(0, { t: 'advance', building: hq.id })]);
    }
    expect(w.players[0].age).toBe(5);
    const arsenal = w.solid.find((b) => b.kind === 'arsenal' && b.owner === 0)!;
    for (let i = 0; i < 5; i++) w.step([as(0, { t: 'train', building: arsenal.id, kind: 'mbt' })]);
    run(w, 6);
    expect(w.units.filter((u) => u.kind === 'mbt').length).toBe(5);
    expect(w.players[0].steel).toBeGreaterThanOrEqual(before);
    // Les sapeurs n'ont pas quitté leur travail.
    expect(w.units.filter((u) => u.owner === 0 && u.kind === 'worker').every((u) => u.orders[0]?.k === 'harvest')).toBe(true);
  });

  it("l'ordinateur, lui, paie et attend comme d'habitude", () => {
    const [a, b] = [world(true), world(false)];
    run(a, 2400);
    run(b, 2400);
    expect(a.players[1].free).toBe(false);
    expect(a.players[1].steel).toBe(b.players[1].steel);
    expect(a.players[1].steel).toBeLessThan(5000);
    expect(b.players[0].free).toBe(false);
  });

  it("respecte la limite d'effectif", () => {
    const w = world(true);
    const hq = w.solid.find((b) => b.owner === 0)!;
    for (let i = 0; i < 400; i++) w.step([as(0, { t: 'train', building: hq.id, kind: 'worker' })]);
    expect(w.players[0].pop).toBe(120);
    expect(UNITS.worker.pop).toBe(1);
  });
});

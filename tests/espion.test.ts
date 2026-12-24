import { describe, expect, it } from 'vitest';
import { SABOTAGE_TICKS, SPY_COVER, SPY_MAX, SPY_PREP, THEFT_MAX, UNITS } from '../src/sim/data';
import { loadWorld, saveWorld } from '../src/sim/save';
import { takeSnapshot } from '../src/sim/snapshot';
import { running } from '../src/sim/supply';
import type { Unit } from '../src/sim/entities';
import { canSee } from '../src/sim/visibility';
import { World } from '../src/sim/world';
import { arena, as, built, put, run } from './helpers';

type W = ReturnType<typeof arena>;
const said = (w: W, player: number, code: string): boolean => w.events.some((e) => e.t === 'notice' && e.code === code && e.player === player);

/** Un espion du camp 0 déjà caché dans ce bâtiment du camp 1. */
function hide(w: W, building: number): Unit {
  const b = w.getBuilding(building)!;
  const u = put(w, 0, 'spy', b.tx - 1.5, b.cy);
  run(w, 200, [as(0, { t: 'infiltrate', units: [u.id], building })]);
  expect(u.inside).toBe(building);
  expect(u.prep).toBe(0);
  return u;
}

describe('espion', () => {
  it('traverse les lignes sans être vu, sauf de tout près', () => {
    const w = arena(7, [1, 5]);
    const u = put(w, 0, 'spy', 40, 48);
    const guard = put(w, 1, 'rifle', 45, 48);
    run(w, 60);
    expect(canSee(w, 1, u)).toBe(false);
    expect(u.hp).toBe(UNITS.spy.hp);
    // Son propre camp le voit toujours.
    expect(takeSnapshot(w, 0, true).units[0]).toBe(u.id);
    guard.x = 41;
    let told = [false, false];
    for (let i = 0; i < 10; i++) {
      w.step();
      told = [told[0] || said(w, 0, 'spySeen'), told[1] || said(w, 1, 'spyFound')];
    }
    expect(canSee(w, 1, u)).toBe(true);
    expect(told).toEqual([true, true]);
    run(w, 200);
    expect(w.getUnit(u.id)).toBe(null);
  });

  it("sapeurs, tireurs d'élite, espions et quartier général le démasquent de plus loin", () => {
    for (const [kind, near, far] of [['worker', 2.6, 3.6], ['sniper', 5.6, 6.6], ['spy', 4.6, 5.6], ['ranger', 1.2, 2.2]] as const) {
      for (const [d, seen] of [[near, true], [far, false]] as const) {
        const w = arena(7, [4, 5]);
        const u = put(w, 0, 'spy', 40, 48);
        const e = put(w, 1, kind, 40 + d, 48);
        e.hold = true;
        run(w, 5);
        expect(((u.spotted >> 1) & 1) === 1, `${kind} à ${d} cases`).toBe(seen);
      }
    }
    const w = arena(7, [1, 5]);
    const hq = w.solid.find((b) => b.owner === 1)!;
    const u = put(w, 0, 'spy', hq.tx - 4, hq.cy);
    const v = put(w, 0, 'spy', hq.tx - 6, hq.cy);
    run(w, 5);
    expect((u.spotted >> 1) & 1).toBe(1);
    expect((v.spotted >> 1) & 1).toBe(0);
  });

  it("à l'intérieur, il montre ce qui se forme et s'étudie, puis repart sans bruit", () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 1, 'barracks', 40, 40);
    const u = hide(w, b.id);
    w.players[1].steel = 1000;
    run(w, 40, [as(1, { t: 'train', building: b.id, kind: 'rifle' }), as(1, { t: 'study', building: b.id, tech: 'vest' })]);
    const [intel] = takeSnapshot(w, 0, true).intel;
    expect(intel).toMatchObject({ spy: u.id, building: b.id, owner: 1, prep: 0, stock: null });
    expect(intel.queue.map((q) => q.kind)).toEqual(['rifle']);
    expect(intel.study!.tech).toBe('vest');
    expect(takeSnapshot(w, 1, true).intel).toEqual([]);
    // Un sapeur devant la porte n'y peut rien.
    put(w, 1, 'worker', b.tx - 1, b.cy);
    run(w, 20);
    expect(canSee(w, 1, u)).toBe(false);
    run(w, 5, [as(0, { t: 'mission', units: [u.id], act: 'leave' })]);
    expect(u.inside).toBe(0);
    expect(u.cover).toBe(0);
    expect(b.sabotage).toBe(0);
  });

  it('le sabotage arrête le bâtiment un moment et met l’espion à découvert', () => {
    const w = arena(7, [2, 5]);
    built(w, 1, 'powerplant', 60, 40);
    const radar = built(w, 1, 'radar', 70, 40);
    const arsenal = built(w, 1, 'arsenal', 40, 40);
    const u = hide(w, arsenal.id);
    w.players[1].steel = w.players[1].oil = 1000;
    run(w, 1, [as(1, { t: 'train', building: arsenal.id, kind: 'medium' }), as(0, { t: 'mission', units: [u.id], act: 'sabotage' })]);
    const told = w.events.filter((e) => e.t === 'spy');
    expect(told).toMatchObject([{ act: 'sabotage', by: 0, to: 1, kind: 'arsenal' }]);
    expect(running(arsenal)).toBe(false);
    expect(u.inside).toBe(0);
    expect(u.cover).toBeGreaterThan(SPY_COVER - 3);
    run(w, SABOTAGE_TICKS - 10);
    expect(arsenal.queue[0].t).toBeLessThan(3);
    run(w, 40);
    expect(running(arsenal)).toBe(true);
    expect(arsenal.queue[0].t).toBeGreaterThan(10);
    expect(running(radar)).toBe(true);
  });

  it('une centrale sabotée éteint ce qu’elle alimentait, un sapeur la relance plus vite', () => {
    const w = arena(7, [2, 5]);
    const plant = built(w, 1, 'powerplant', 40, 40);
    const radars = [0, 1, 2].map((i) => built(w, 1, 'radar', 60 + i * 5, 40));
    run(w, 20);
    expect(radars.every(running)).toBe(true);
    const u = hide(w, plant.id);
    run(w, 12, [as(0, { t: 'mission', units: [u.id], act: 'sabotage' })]);
    expect(radars.some((r) => !running(r))).toBe(true);
    u.hp = 0;
    const s = put(w, 1, 'worker', plant.tx - 1, plant.cy);
    w.players[1].steel = 500;
    run(w, SABOTAGE_TICKS / 2, [as(1, { t: 'assist', units: [s.id], building: plant.id })]);
    expect(plant.sabotage).toBe(0);
    expect(radars.every(running)).toBe(true);
  });

  it('vole une amélioration en avance, sinon une part des réserves', () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 1, 'barracks', 40, 40);
    const mine = built(w, 0, 'barracks', 20, 60);
    const [me, them] = w.players;
    them.tech = { arms: 2 };
    me.steel = 500;
    const u = hide(w, b.id);
    run(w, 1, [as(0, { t: 'study', building: mine.id, tech: 'arms' })]);
    const steel = me.steel;
    run(w, 1, [as(0, { t: 'mission', units: [u.id], act: 'steal' })]);
    expect(me.tech.arms).toBe(1);
    expect(them.tech.arms).toBe(2);
    // L'étude en cours ne sert plus à rien : elle est remboursée.
    expect(mine.study).toBe(null);
    expect(me.steel).toBeGreaterThanOrEqual(steel + 150);

    const depot = built(w, 1, 'depot', 40, 60);
    const v = hide(w, depot.id);
    them.steel = 400;
    me.steel = 0;
    w.exec(as(0, { t: 'mission', units: [v.id], act: 'steal' }));
    expect([me.steel, them.steel]).toEqual([60, 340]);
    // Il doit se faire oublier avant de recommencer.
    run(w, SPY_COVER - 20, [as(0, { t: 'infiltrate', units: [v.id], building: depot.id })]);
    expect(v.inside).toBe(0);
    run(w, SPY_PREP + 40);
    expect(v.inside).toBe(depot.id);
    them.steel = 100000;
    me.steel = 0;
    w.exec(as(0, { t: 'mission', units: [v.id], act: 'steal' }));
    expect(me.steel).toBe(THEFT_MAX.steel);
  });

  it(`${SPY_MAX} espions au plus par camp, y compris en formation`, () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 0, 'barracks', 40, 40);
    w.players[0].steel = 2000;
    const train = as(0, { t: 'train', building: b.id, kind: 'spy' });
    w.step([train, train, train]);
    expect(b.queue.length).toBe(SPY_MAX);
    expect(said(w, 0, 'spyLimit')).toBe(true);
    run(w, UNITS.spy.buildTime * SPY_MAX + 10);
    w.step([train]);
    expect(b.queue.length).toBe(0);
  });

  it('agir contre un partenaire rompt l’accord, et c’est interdit entre alliés fixes', () => {
    const game = (diplomacy: boolean): World => {
      const w = new World({ seed: 5, size: 112, ages: [1, 5], diplomacy, players: [0, 1, 2].map((i) => ({ name: `J${i}`, color: i, ai: null, team: diplomacy ? undefined : Math.min(i, 1) - (i === 1 ? 1 : 0) })) });
      w.units.length = 0;
      w.map.terrain.fill(0);
      w.map.version++;
      return w;
    };
    const w = game(true);
    run(w, 2, [as(0, { t: 'diplo', to: 1, act: 'truce' }), as(1, { t: 'diplo', to: 0, act: 'truce' })]);
    expect(w.relation(0, 1)).toBe('neutral');
    const b = built(w, 1, 'barracks', 50, 50);
    const u = hide(w, b.id);
    expect(w.diplomacy.warAt[0][1]).toBe(0);
    w.exec(as(0, { t: 'mission', units: [u.id], act: 'sabotage' }));
    expect(b.sabotage).toBeGreaterThan(0);
    expect(w.diplomacy.warAt[0][1]).toBeGreaterThan(w.tick);
    expect(w.diplomacy.betrayals[0]).toBe(1);

    const f = game(false);
    expect(f.relation(0, 1)).toBe('ally');
    const c = built(f, 1, 'barracks', 50, 50);
    const v = hide(f, c.id);
    f.exec(as(0, { t: 'mission', units: [v.id], act: 'sabotage' }));
    expect(c.sabotage).toBe(0);
    expect(v.inside).toBe(c.id);
  });

  it('sort quand le bâtiment s’effondre, et survit à une sauvegarde', () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 1, 'barracks', 40, 40);
    const u = hide(w, b.id);
    b.sabotage = 300;
    const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    expect(copy.getUnit(u.id)!.inside).toBe(b.id);
    run(w, 50);
    run(copy, 50);
    expect(copy.hash()).toBe(w.hash());
    b.hp = 0;
    run(w, 3);
    expect(u.inside).toBe(0);
    expect(u.cover).toBeGreaterThan(0);
    expect(w.getUnit(u.id)).toBe(u);
  });
});

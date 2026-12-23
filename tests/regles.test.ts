import { describe, expect, it } from 'vitest';
import { BUILDINGS, MAX_POP, TPS, UNITS } from '../src/sim/data';
import { lineTiles } from '../src/sim/geometry';
import { floodFill, generateMap } from '../src/sim/map';
import { arena, as, built, newWorld, put, run } from './helpers';

describe('carte', () => {
  it('est symétrique et tous les gisements sont accessibles', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = generateMap(seed, 96);
      for (let i = 0; i < m.terrain.length; i++) {
        expect(m.terrain[i]).toBe(m.terrain[m.terrain.length - 1 - i]);
      }
      expect(m.steel.length % 2).toBe(0);
      expect(m.oil.length).toBe(8);
      const seen = floodFill(m, m.starts[0].x + 2, m.starts[0].y + 5);
      const reach = (x: number, y: number, r: number): boolean => {
        for (let dy = -1; dy <= r; dy++) for (let dx = -1; dx <= r; dx++) if (m.inside(x + dx, y + dy) && seen[m.idx(x + dx, y + dy)]) return true;
        return false;
      };
      // Chaque grappe doit offrir au moins un gisement exploitable, et chaque puits aussi.
      expect(m.steel.filter((n) => reach(n.x, n.y, 1)).length).toBeGreaterThan(m.steel.length * 0.9);
      for (const o of m.oil) expect(reach(o.x, o.y, 2)).toBe(true);
      expect(seen[m.idx(m.starts[1].x + 2, m.starts[1].y - 1)]).toBe(1);
    }
  });

  it('trace des lignes continues sans trou en diagonale', () => {
    const l = lineTiles(3, 3, 9, 7);
    expect(l[0]).toEqual([3, 3]);
    expect(l.at(-1)).toEqual([9, 7]);
    for (let i = 1; i < l.length; i++) expect(Math.abs(l[i][0] - l[i - 1][0]) + Math.abs(l[i][1] - l[i - 1][1])).toBe(1);
  });
});

describe('économie', () => {
  it("les sapeurs rapportent de l'acier dès le début", () => {
    const w = newWorld();
    run(w, 60 * TPS);
    expect(w.players[0].stats.steel).toBeGreaterThan(120);
  });

  it('un gisement épuisé libère la case et la récolte continue ailleurs', () => {
    const w = newWorld();
    for (const n of w.map.steel) if (w.map.steel.indexOf(n) < 8) n.amount = 3;
    run(w, 60 * TPS);
    expect(w.map.steel.filter((n) => n.amount <= 0).length).toBeGreaterThan(0);
    const before = w.players[0].stats.steel;
    run(w, 40 * TPS);
    expect(w.players[0].stats.steel).toBeGreaterThan(before);
  });

  it('former une unité coûte acier et hommes, annuler rembourse tout', () => {
    const w = newWorld();
    const hq = w.buildings.find((b) => b.owner === 0)!;
    const p = w.players[0];
    const before = [p.steel, p.men, p.pop];
    w.step([as(0, { t: 'train', building: hq.id, kind: 'worker' })]);
    expect(p.steel).toBe(before[0] - UNITS.worker.cost.steel);
    expect(p.men).toBe(before[1] - 1);
    w.step([as(0, { t: 'cancelTrain', building: hq.id, index: 0 })]);
    expect([p.steel, p.men, p.pop]).toEqual(before);
  });

  it('une unité formée apparaît et rejoint le ralliement', () => {
    const w = newWorld();
    const hq = w.buildings.find((b) => b.owner === 0)!;
    const n = w.units.length;
    w.step([as(0, { t: 'train', building: hq.id, kind: 'worker' }), as(0, { t: 'rally', building: hq.id, x: 24, y: 24 })]);
    run(w, UNITS.worker.buildTime + 12 * TPS);
    expect(w.units.length).toBe(n + 1);
    const u = w.units.at(-1)!;
    expect(Math.abs(u.x - 24.5) + Math.abs(u.y - 24.5)).toBeLessThan(2);
  });

  it('refuse de dépasser la population maximale', () => {
    const w = newWorld();
    const p = w.players[0];
    p.steel = 99999;
    p.pop = MAX_POP;
    const hq = w.buildings.find((b) => b.owner === 0)!;
    w.step([as(0, { t: 'train', building: hq.id, kind: 'worker' })]);
    expect(hq.queue.length).toBe(0);
    expect(w.events).toContainEqual(expect.objectContaining({ t: 'notice', code: 'popCap' }));
  });

  it('un derrick ne se pose que sur du pétrole et en produit', () => {
    const w = newWorld();
    w.players[0].steel = 1000;
    w.players[0].vis.fill(1);
    const ids = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').map((u) => u.id);
    w.step([as(0, { t: 'build', units: ids, kind: 'derrick', tiles: [[20, 20]] })]);
    expect(w.buildings.some((b) => b.kind === 'derrick')).toBe(false);
    const o = w.map.oil[0];
    w.step([as(0, { t: 'build', units: ids, kind: 'derrick', tiles: [[o.x, o.y]] })]);
    run(w, 40 * TPS);
    expect(w.players[0].oil).toBeGreaterThan(5);
  });

  it('on ne peut pas commander les unités adverses', () => {
    const w = newWorld();
    const foe = w.units.find((u) => u.owner === 1 && u.kind === 'rifle')!;
    const x = foe.x;
    w.step([as(0, { t: 'move', units: [foe.id], x: 5, y: 5 })]);
    run(w, 40);
    expect(foe.x).toBe(x);
  });
});

describe('construction', () => {
  it('plusieurs sapeurs bâtissent plus vite et reprennent la récolte', () => {
    const time = (n: number): number => {
      const w = newWorld();
      w.players[0].steel = 1000;
      const ids = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').slice(0, n).map((u) => u.id);
      w.step([as(0, { t: 'build', units: ids, kind: 'barracks', tiles: [[20, 14]] })]);
      const b = w.buildings.find((x) => x.kind === 'barracks')!;
      while (!b.done && w.tick < 4000) w.step();
      run(w, 40);
      expect(w.getUnit(ids[0])!.orders[0]?.k).toBe('harvest');
      return w.tick;
    };
    expect(time(3)).toBeLessThan(time(1) * 0.75);
  });

  it("l'arsenal exige une caserne", () => {
    const w = newWorld();
    w.players[0].steel = 1000;
    const ids = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').map((u) => u.id);
    w.step([as(0, { t: 'build', units: ids, kind: 'arsenal', tiles: [[20, 14]] })]);
    expect(w.buildings.some((b) => b.kind === 'arsenal')).toBe(false);
    expect(w.players[0].steel).toBe(1000);
  });

  it('une ligne de tranchée se construit case par case', () => {
    const w = newWorld();
    w.players[0].steel = 500;
    const ids = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').map((u) => u.id);
    const tiles = lineTiles(20, 21, 25, 21).filter(([x, y]) => w.map.free(x, y));
    w.step([as(0, { t: 'build', units: ids, kind: 'trench', tiles })]);
    expect(w.players[0].steel).toBe(500 - tiles.length * BUILDINGS.trench.cost.steel);
    run(w, 30 * TPS);
    expect(w.buildings.filter((b) => b.kind === 'trench' && b.done).length).toBe(tiles.length);
  });

  it("démolir un chantier rembourse l'acier restant", () => {
    const w = newWorld();
    w.players[0].steel = 400;
    const id = w.units.find((u) => u.owner === 0 && u.kind === 'worker')!.id;
    w.step([as(0, { t: 'build', units: [id], kind: 'barracks', tiles: [[20, 14]] })]);
    const b = w.buildings.find((x) => x.kind === 'barracks')!;
    w.step([as(0, { t: 'demolish', building: b.id })]);
    expect(w.players[0].steel).toBe(400);
    expect(w.map.free(20, 14)).toBe(true);
  });
});

describe('déplacement', () => {
  it('contourne un mur et atteint son but', () => {
    const w = arena();
    for (let y = 30; y < 60; y++) w.map.terrain[w.map.idx(45, y)] = 4;
    w.map.version++;
    const u = put(w, 0, 'rifle', 40.5, 45.5);
    w.step([as(0, { t: 'move', units: [u.id], x: 50.5, y: 45.5 })]);
    run(w, 35 * TPS);
    expect(Math.abs(u.x - 50.5) + Math.abs(u.y - 45.5)).toBeLessThan(0.6);
  });

  it('un groupe de 60 arrive sans s’empiler', () => {
    const w = arena();
    const us = Array.from({ length: 60 }, (_, i) => put(w, 0, 'rifle', 30 + (i % 10) * 0.7, 40 + Math.floor(i / 10) * 0.7));
    w.step([as(0, { t: 'move', units: us.map((u) => u.id), x: 55, y: 45 })]);
    run(w, 40 * TPS);
    expect(us.every((u) => u.orders.length === 0)).toBe(true);
    let close = 0;
    for (const a of us) for (const b of us) if (a.id < b.id && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 0.4 ** 2) close++;
    expect(close).toBeLessThan(6);
  });

  it("l'infanterie envoyée dans une tranchée s'y répartit", () => {
    const w = arena();
    for (let x = 50; x < 58; x++) built(w, 0, 'trench', x, 40);
    const us = Array.from({ length: 8 }, (_, i) => put(w, 0, 'rifle', 45 + i * 0.6, 48));
    w.step([as(0, { t: 'move', units: us.map((u) => u.id), x: 53.5, y: 40.5 })]);
    run(w, 20 * TPS);
    expect(new Set(us.map((u) => `${Math.floor(u.x)},${Math.floor(u.y)}`)).size).toBe(8);
    expect(us.every((u) => Math.floor(u.y) === 40)).toBe(true);
  });
});

describe('combat', () => {
  const duel = (a: Parameters<typeof put>[2], b: Parameters<typeof put>[2], na = 1, nb = 1, prep?: (w: ReturnType<typeof arena>) => void) => {
    const w = arena();
    prep?.(w);
    for (let i = 0; i < na; i++) put(w, 0, a, 46.5, 44 + i * 0.8);
    const foes = Array.from({ length: nb }, (_, i) => put(w, 1, b, 56.5, 44 + i * 0.8));
    w.step([as(1, { t: 'move', units: foes.map((u) => u.id), x: 40, y: 45, attack: true })]);
    for (let i = 0; i < 90 * TPS; i++) {
      w.step();
      const alive = [0, 1].map((o) => w.units.filter((u) => u.owner === o).length);
      if (alive[0] === 0 || alive[1] === 0) return { winner: alive[0] > 0 ? 0 : 1, left: alive };
    }
    return { winner: -1, left: [0, 1].map((o) => w.units.filter((u) => u.owner === o).length) };
  };

  it('la mitrailleuse en batterie arrête une charge de fusiliers', () => {
    expect(duel('mg', 'rifle', 1, 2).winner).toBe(0);
  });

  it("le char écrase l'infanterie à découvert", () => {
    expect(duel('rifle', 'tank', 5, 1).winner).toBe(1);
  });

  it('cinq fusiliers en tranchée tiennent contre huit', () => {
    const r = duel('rifle', 'rifle', 5, 8, (w) => {
      for (let y = 43; y < 49; y++) built(w, 0, 'trench', 46, y);
    });
    expect(r.winner).toBe(0);
    expect(duel('rifle', 'rifle', 5, 8).winner).toBe(1);
  });

  it('deux canons soutenus par un éclaireur détruisent un char', () => {
    const w = arena();
    put(w, 0, 'gun', 40.5, 45.5);
    put(w, 0, 'gun', 40.5, 47.5);
    put(w, 0, 'rifle', 45.5, 46.5).hold = true;
    const tank = put(w, 1, 'tank', 53.1, 46.5);
    tank.hold = true;
    run(w, 60 * TPS);
    expect(tank.hp).toBeLessThanOrEqual(0);
  });

  it("un canon ne tire pas sur ce qu'il ne voit pas", () => {
    const w = arena();
    put(w, 0, 'gun', 40.5, 45.5);
    const foe = put(w, 1, 'worker', 51.5, 45.5);
    run(w, 20 * TPS);
    expect(foe.hp).toBe(UNITS.worker.hp);
    put(w, 0, 'rifle', 45, 45.5).hold = true;
    run(w, 25 * TPS);
    expect(foe.hp).toBeLessThan(UNITS.worker.hp);
  });

  it('les barbelés freinent la troupe, les chars les écrasent', () => {
    const cross = (kind: 'rifle' | 'tank'): { t: number; wires: number } => {
      const w = arena();
      for (let y = 40; y < 52; y++) for (let x = 48; x < 50; x++) built(w, 1, 'wire', x, y);
      const u = put(w, 0, kind, 46.5, 45.5);
      w.step([as(0, { t: 'move', units: [u.id], x: 52.5, y: 45.5 })]);
      while (u.orders.length > 0 && w.tick < 2000) w.step();
      return { t: w.tick * u.def.speed, wires: w.buildings.filter((b) => b.kind === 'wire').length };
    };
    const rifle = cross('rifle');
    const tank = cross('tank');
    expect(rifle.t).toBeGreaterThan(tank.t * 1.3);
    expect(rifle.wires).toBe(24);
    expect(tank.wires).toBeLessThan(24);
  });

  it('la casemate tire seule', () => {
    const w = arena();
    built(w, 0, 'pillbox', 45, 45);
    const foe = put(w, 1, 'rifle', 50.5, 46);
    foe.hold = true;
    run(w, 15 * TPS);
    expect(foe.hp).toBeLessThanOrEqual(0);
  });

  it("l'hôpital soigne l'infanterie proche", () => {
    const w = arena();
    built(w, 0, 'hospital', 45, 45);
    const u = put(w, 0, 'rifle', 49.5, 46);
    u.hp = 10;
    run(w, 10 * TPS);
    expect(u.hp).toBeGreaterThan(25);
  });
});

describe('fin de partie', () => {
  it('perdre QG, casernes et arsenaux donne la défaite', () => {
    const w = newWorld();
    w.buildings.find((b) => b.owner === 1)!.hp = 0;
    run(w, 40);
    expect(w.over).toBe(true);
    expect(w.winners).toEqual([0]);
  });

  it("se rendre donne la victoire à l'adversaire", () => {
    const w = newWorld();
    run(w, 2, [as(0, { t: 'surrender' })]);
    expect(w.winners).toEqual([1]);
  });

  it('les parties entre IA se terminent', () => {
    const w = newWorld(301, ['hard', 'easy']);
    while (!w.over && w.tick < 30 * 60 * TPS) w.step();
    expect(w.winners).toEqual([0]);
  });
});

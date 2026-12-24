import { describe, expect, it } from 'vitest';
import { UNITS, type UnitKind } from '../src/sim/data';
import type { Unit } from '../src/sim/entities';
import { loadWorld, saveWorld } from '../src/sim/save';
import { F_INSIDE, F_LOW, takeSnapshot, U, U_STRIDE } from '../src/sim/snapshot';
import { canSee } from '../src/sim/visibility';
import type { World } from '../src/sim/world';
import { arena, as, built, put, run } from './helpers';

const ids = (l: Unit[]): number[] => l.map((u) => u.id);
const squad = (w: World, kind: UnitKind, n: number, x: number, y: number, owner = 0): Unit[] => Array.from({ length: n }, (_, i) => put(w, owner, kind, x + (i % 3) * 0.7, y + Math.floor(i / 3) * 0.7));
/** Avis reçus pendant ces tics. */
function listen(w: World, ticks: number, cmds: Parameters<typeof run>[2] = []): string[] {
  const out: string[] = [];
  for (let i = 0; i < ticks; i++) {
    w.step(i === 0 ? cmds : []);
    for (const e of w.events) if (e.t === 'notice' && e.player === 0) out.push(e.code);
  }
  return out;
}
const flagsOf = (w: World, viewer: number, id: number): number | null => {
  const s = takeSnapshot(w, viewer, true).units;
  for (let i = 0; i < s.length; i += U_STRIDE) if (s[i + U.id] === id) return s[i + U.flags];
  return null;
};

describe('transport de troupes', () => {
  it('embarque six soldats dans un blindé, les emmène et les dépose', () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    const men = squad(w, 'assault', 6, 42, 47);
    const pop = w.players[0].pop;
    run(w, 80, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    expect(car.cargo.length).toBe(6);
    expect(men.every((u) => u.inside === car.id)).toBe(true);
    expect(car.orders.length).toBe(0);
    expect(w.players[0].pop).toBe(pop);
    expect(takeSnapshot(w, 0, true).cargo).toMatchObject([{ id: car.id, crew: Array(6).fill({ kind: 'assault', hp: 1 }) }]);
    expect(takeSnapshot(w, 1, true).cargo).toEqual([]);
    expect(flagsOf(w, 0, men[0].id)! & F_INSIDE).toBeTruthy();
    run(w, 260, [as(0, { t: 'unload', units: [car.id], x: 58, y: 48 })]);
    expect(car.cargo).toEqual([]);
    expect(Math.abs(car.x - 58)).toBeLessThan(1.5);
    for (const u of men) {
      expect(u.inside).toBe(0);
      expect(Math.hypot(u.x - car.x, u.y - car.y)).toBeLessThan(4);
    }
  });

  it('va plus vite qu’à pied, et les passagers ne craignent rien tant que le véhicule tient', () => {
    expect(UNITS.apc.speed).toBeGreaterThan(UNITS.assault.speed * 1.3);
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    const men = squad(w, 'assault', 4, 41, 47);
    run(w, 60, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    car.hold = true;
    const foe = squad(w, 'assault', 3, 44, 47, 1);
    run(w, 60);
    expect(car.hp).toBeLessThan(UNITS.apc.hp);
    for (const u of men) {
      expect(u.hp).toBe(UNITS.assault.hp);
      expect(canSee(w, 1, u)).toBe(false);
    }
    expect(foe.length).toBe(3);
  });

  it('refuse les canons, les cavaliers et les espions, et ne dépasse pas ses places', () => {
    const w = arena(7, [4, 5]);
    const car = put(w, 0, 'ifv', 40, 48);
    const men = squad(w, 'ranger', 6, 41.5, 47);
    const spy = put(w, 0, 'spy', 39, 47);
    const tank = put(w, 0, 'tank90', 38, 50);
    run(w, 120, [as(0, { t: 'board', units: [...ids(men), spy.id, tank.id], carrier: car.id })]);
    expect(car.cargo.length).toBe(4);
    expect(spy.inside + tank.inside).toBe(0);
    expect(men.filter((u) => u.inside === 0 && u.orders.length === 0).length).toBe(2);
    const more = listen(w, 5, [as(0, { t: 'board', units: ids(men.filter((u) => !u.inside)), carrier: car.id })]);
    expect(more).toContain('noSeat');
  });

  it("d'un seul ordre, le véhicule appelle les soldats proches et les soldats font venir un véhicule", () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    squad(w, 'assault', 3, 44, 48);
    const worker = put(w, 0, 'worker', 41, 49);
    run(w, 100, [as(0, { t: 'board', units: [car.id] })]);
    expect(car.cargo.length).toBe(3);
    expect(worker.inside).toBe(0);
    const men = squad(w, 'rpg', 3, 60, 48);
    run(w, 200, [as(0, { t: 'board', units: ids(men) })]);
    expect(car.cargo.length).toBe(6);
    const alone = arena(7, [3, 5]);
    const lost = put(alone, 0, 'assault', 40, 48);
    expect(listen(alone, 2, [as(0, { t: 'board', units: [lost.id] })])).toContain('noCarrier');
    const empty = put(alone, 0, 'apc', 70, 70);
    expect(listen(alone, 2, [as(0, { t: 'board', units: [empty.id] })])).toContain('noRider');
  });

  it("répartit un groupe entre plusieurs véhicules, et part quand tout le monde est à bord", () => {
    const w = arena(7, [2, 5]);
    const cars = [put(w, 0, 'halftrack', 40, 46), put(w, 0, 'halftrack', 40, 51)];
    const men = squad(w, 'soldier', 9, 42, 47);
    run(w, 400, [as(0, { t: 'board', units: [...ids(cars), ...ids(men)] }), as(0, { t: 'unload', units: ids(cars), x: 62, y: 48 })]);
    expect(cars.every((c) => c.cargo.length === 0 && Math.abs(c.x - 62) < 4)).toBe(true);
    expect(men.every((u) => u.inside === 0 && u.x > 56)).toBe(true);
  });

  it("au contact pendant une marche d'attaque, l'infanterie descend et poursuit l'attaque", () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 30, 48);
    const men = squad(w, 'assault', 6, 31, 47);
    run(w, 80, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    expect(car.cargo.length).toBe(6);
    const foe = put(w, 1, 'tank60', 56, 48);
    foe.hold = true;
    run(w, 230, [as(0, { t: 'move', units: [car.id, ...ids(men)], x: 62, y: 48, attack: true })]);
    const out = men.filter((u) => u.hp > 0);
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((u) => u.inside === 0)).toBe(true);
    expect(out.every((u) => u.x > 42)).toBe(true);
    expect(out[0].orders[0]).toMatchObject({ k: 'move', attack: true });
    expect(w.getUnit(car.id)?.cargo ?? []).toEqual([]);
  });

  it("une marche simple ne les fait pas descendre", () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 30, 48);
    const men = squad(w, 'assault', 4, 31, 47);
    run(w, 80, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    put(w, 1, 'worker', 45, 50);
    run(w, 150, [as(0, { t: 'move', units: [car.id], x: 60, y: 48 })]);
    expect(car.cargo.length).toBe(4);
  });

  it('un véhicule détruit rejette ses passagers blessés, un hélicoptère abattu les perd tous', () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    const men = squad(w, 'assault', 5, 41, 47);
    run(w, 80, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    men[0].hp = 10;
    const { pop } = w.players[0];
    car.hp = 0;
    run(w, 1);
    expect(w.getUnit(men[0].id)).toBe(null);
    for (const u of men.slice(1)) {
      expect(u.inside).toBe(0);
      expect(u.hp).toBe(UNITS.assault.hp / 2);
    }
    expect(w.players[0].pop).toBe(pop - UNITS.apc.pop - UNITS.assault.pop);
    const h = built(w, 0, 'heliport', 50, 60);
    const heli = put(w, 0, 'lifter', 46, 50);
    heli.home = h.id;
    run(w, 200, [as(0, { t: 'board', units: ids(men.slice(1)), carrier: heli.id })]);
    expect(heli.cargo.length).toBe(4);
    heli.hp = 0;
    run(w, 1);
    expect(w.units.filter((u) => u.owner === 0).length).toBe(0);
    expect(w.players[0].pop).toBe(0);
  });

  it("supprimer un transport fait d'abord descendre tout le monde, sain et sauf", () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    const men = squad(w, 'assault', 3, 41, 47);
    run(w, 80, [as(0, { t: 'board', units: ids(men), carrier: car.id })]);
    run(w, 1, [as(0, { t: 'disband', units: [car.id] })]);
    expect(w.getUnit(car.id)).toBe(null);
    expect(men.map((u) => u.hp)).toEqual([UNITS.assault.hp, UNITS.assault.hp, UNITS.assault.hp]);
  });

  it("l'hélicoptère vient chercher ses soldats, se pose, les dépose par-dessus un obstacle et rentre", () => {
    const w = arena(7, [3, 5]);
    // Un mur de rochers infranchissable coupe la carte.
    for (let y = 0; y < 96; y++) for (let x = 55; x < 58; x++) w.map.terrain[w.map.idx(x, y)] = 3;
    w.map.version++;
    const h = built(w, 0, 'heliport', 30, 60);
    w.players[0].oil = 500;
    w.players[0].steel = 5000;
    run(w, UNITS.lifter.buildTime + 5, [as(0, { t: 'train', building: h.id, kind: 'lifter' })]);
    const heli = w.units.find((u) => u.kind === 'lifter')!;
    expect(heli.landed).toBe(true);
    const men = squad(w, 'assault', 8, 44, 46);
    let sank = false;
    for (let i = 0; i < 500 && heli.cargo.length < 8; i++) {
      w.step(i === 0 ? [as(0, { t: 'board', units: ids(men) })] : []);
      sank ||= (flagsOf(w, 0, heli.id)! & F_LOW) !== 0;
    }
    expect(heli.cargo.length).toBe(8);
    expect(sank).toBe(true);
    // Chargé et sans ordre, il attend au lieu de rentrer ; « Rentrer à la base » l'y ramène.
    run(w, 60);
    const at = [heli.x, heli.y];
    run(w, 60);
    expect([heli.x, heli.y]).toEqual(at);
    run(w, 500, [as(0, { t: 'unload', units: [heli.id], x: 66, y: 46 })]);
    expect(men.every((u) => u.inside === 0 && u.x > 58)).toBe(true);
    run(w, 700);
    expect(heli.landed).toBe(true);
  });

  it("se pose partout autour de lui, sans tourner autour du point", () => {
    for (let k = 0; k < 24; k++) {
      const w = arena(7, [3, 5]);
      const h = built(w, 0, 'heliport', 30, 60);
      const heli = put(w, 0, 'lifter', 48, 48);
      heli.home = h.id;
      const [man] = squad(w, 'assault', 1, 48, 48.6);
      run(w, 60, [as(0, { t: 'board', units: [man.id], carrier: heli.id })]);
      expect(heli.cargo.length).toBe(1);
      const r = 0.6 + (k % 4) * 0.7;
      run(w, 140, [as(0, { t: 'unload', units: [heli.id], x: heli.x + Math.cos(k) * r, y: heli.y + Math.sin(k) * r })]);
      expect(man.inside, `angle ${k}, distance ${r.toFixed(1)}`).toBe(0);
    }
  });

  it("rappelé, l'hélicoptère rentre avec ses passagers, qui descendent à la base", () => {
    const w = arena(7, [3, 5]);
    const h = built(w, 0, 'heliport', 30, 60);
    const heli = put(w, 0, 'lifter', 44, 50);
    heli.home = h.id;
    const men = squad(w, 'assault', 4, 45, 50);
    run(w, 120, [as(0, { t: 'board', units: ids(men), carrier: heli.id })]);
    expect(heli.cargo.length).toBe(4);
    run(w, 250, [as(0, { t: 'stop', units: [heli.id] })]);
    expect(heli.landed).toBe(true);
    expect(heli.cargo.length).toBe(4);
    run(w, 2, [as(0, { t: 'unload', units: [heli.id] })]);
    expect(men.every((u) => !u.inside && w.map.free(Math.floor(u.x), Math.floor(u.y)))).toBe(true);
  });

  it('un passager ne reçoit pas d’ordres et ne voit rien', () => {
    const w = arena(7, [3, 5]);
    const car = put(w, 0, 'apc', 40, 48);
    const [man] = squad(w, 'assault', 1, 41, 47);
    run(w, 60, [as(0, { t: 'board', units: [man.id], carrier: car.id })]);
    run(w, 40, [as(0, { t: 'move', units: [man.id], x: 60, y: 60 })]);
    expect(man.inside).toBe(car.id);
    expect(man.orders.length).toBe(0);
    expect([man.x, man.y]).toEqual([car.x, car.y]);
  });

  it('une partie rechargée en plein transport continue à l’identique', () => {
    const w = arena(7, [3, 5]);
    const h = built(w, 0, 'heliport', 30, 60);
    const heli = put(w, 0, 'lifter', 40, 50);
    heli.home = h.id;
    const car = put(w, 0, 'apc', 40, 40);
    const men = squad(w, 'assault', 10, 44, 45);
    run(w, 60, [as(0, { t: 'board', units: ids(men), carrier: undefined }), as(0, { t: 'unload', units: [car.id, heli.id], x: 60, y: 48 })]);
    const terrain = w.map.terrain.slice();
    const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    copy.map.terrain.set(terrain);
    copy.settle();
    w.settle();
    expect(copy.hash()).toBe(w.hash());
    for (let i = 0; i < 400; i++) {
      w.step();
      copy.step();
    }
    expect(copy.hash()).toBe(w.hash());
    expect(men.every((u) => u.inside === 0)).toBe(true);
  });
});

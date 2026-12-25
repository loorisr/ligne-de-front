import { describe, expect, it } from 'vitest';
import { AGE_UP, BUILDINGS, MINE_DAMAGE, nextAge, sec, trainable, UNITS, type UnitKind } from '../src/sim/data';
import type { Unit } from '../src/sim/entities';
import { ORDER_LABELS, takeSnapshot, U, U_STRIDE } from '../src/sim/snapshot';
import { canSee } from '../src/sim/visibility';
import type { World } from '../src/sim/world';
import { arena, as, built, newWorld, put, run } from './helpers';

const rich = (w: World): void => {
  for (const p of w.players) Object.assign(p, { steel: 9000, oil: 9000, men: 60 });
};
const hq = (w: World, p = 0) => w.buildings.find((b) => b.owner === p && b.kind === 'hq')!;

/** Avance en gardant toute la carte visible. */
function lit(w: World, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    for (const p of w.players) p.vis.fill(2);
    w.step();
    each?.();
  }
}

/** Appareil prêt au décollage sur sa base. */
function based(w: World, kind: UnitKind, base: ReturnType<typeof built>, stand = 0): Unit {
  const u = put(w, base.owner, kind, base.tx + base.def.stands![stand][0], base.ty + base.def.stands![stand][1]);
  u.home = base.id;
  u.stand = stand;
  u.landed = true;
  return u;
}

describe('Guerre froide et Guerre de précision', () => {
  it("chaque âge s'obtient par le précédent, avec son bâtiment", () => {
    const w = arena(7, [2, 5]);
    rich(w);
    const troops = (['soldier', 'lmg', 'bazooka'] as const).map((k, i) => put(w, 0, k, 40 + i, 40));
    const want: [Parameters<typeof built>[2], UnitKind[]][] = [
      ['airfield', ['assault', 'gpmg', 'rpg']],
      ['heliport', ['ranger', 'gpmg', 'atgm']],
      ['satellite', ['trooper', 'support', 'atgm']],
    ];
    want.forEach(([kind, kinds], i) => {
      const next = nextAge(w.players[0].age)!;
      expect(AGE_UP[next]!.requires).toBe(kind);
      w.step([as(0, { t: 'advance', building: hq(w).id })]);
      expect(hq(w).research).toBe(0);
      built(w, 0, kind, 30, 30 + i * 6);
      w.step([as(0, { t: 'advance', building: hq(w).id })]);
      run(w, AGE_UP[next]!.time + 2);
      expect(w.players[0].age).toBe(next);
      expect(troops.map((u) => u.kind)).toEqual(kinds);
    });
  });

  it('une partie peut commencer et finir à chacun de ces âges', () => {
    for (const age of [3, 4] as const) {
      const w = newWorld(3, [null, null], [age, age]);
      expect(w.units.some((u) => u.owner === 0 && u.kind === (age === 3 ? 'assault' : 'ranger'))).toBe(true);
      rich(w);
      built(w, 0, 'heliport', 30, 30);
      built(w, 0, 'satellite', 30, 40);
      w.step([as(0, { t: 'advance', building: hq(w).id })]);
      expect(hq(w).research).toBe(0);
    }
    expect(trainable('barracks', 3)).toEqual(['assault', 'gpmg', 'rpg', 'manpads', 'spy']);
    expect(trainable('arsenal', 3)).toEqual(['apc', 'tank60', 'rockets', 'aav', 'truck', 'dummy']);
    expect(trainable('airfield', 3)).toEqual(['mig', 'striker']);
    expect(trainable('heliport', 3)).toEqual(['heli', 'lifter']);
    expect(trainable('barracks', 4)).toEqual(['ranger', 'gpmg', 'atgm', 'manpads', 'sniper', 'spy']);
    expect(trainable('arsenal', 4)).toEqual(['ifv', 'tank90', 'rockets', 'spg', 'aav', 'truck', 'dummy']);
    expect(trainable('airfield', 4)).toEqual(['jet', 'stealth']);
    expect(trainable('heliport', 4)).toEqual(['gunship', 'lifter']);
  });

  it('un lance-roquettes tire douze coups puis recharge longtemps', () => {
    const w = arena(7, [3, 3]);
    const mlrs = put(w, 0, 'rockets', 30, 40);
    for (let i = 0; i < 9; i++) put(w, 1, 'assault', 42 + (i % 3), 39 + Math.floor(i / 3));
    w.step([as(1, { t: 'hold', units: w.units.filter((u) => u.owner === 1).map((u) => u.id) })]);
    const shots: number[] = [];
    lit(w, sec(12), () => w.events.forEach((e) => e.t === 'shell' && shots.push(w.tick)));
    expect(shots.length).toBe(12);
    expect(shots[11] - shots[0]).toBeLessThan(sec(4));
    expect(mlrs.cooldown).toBeGreaterThan(sec(3));
    // Le groupe serré est décimé.
    expect(w.units.filter((u) => u.owner === 1).length).toBeLessThan(5);
  });

  it("un hélicoptère s'arrête en l'air pour tirer, puis rentre se poser", () => {
    const w = arena(7, [3, 3]);
    rich(w);
    const pad = built(w, 0, 'heliport', 20, 40);
    const heli = based(w, 'heli', pad);
    const car = put(w, 1, 'rockets', 45, 42);
    w.players[0].vis.fill(2);
    w.step([as(0, { t: 'attack', units: [heli.id], target: car.id })]);
    let still = 0;
    lit(w, sec(20), () => {
      if (!heli.landed && !heli.moving && heli.ammo > 0 && heli.ammo < 16) still++;
    });
    expect(still).toBeGreaterThan(sec(1));
    expect(w.units.includes(car)).toBe(false);
    lit(w, sec(25));
    expect(heli.landed).toBe(true);
  });

  it('un tireur sol-air abat un hélicoptère, mais ne peut rien contre un char', () => {
    const w = arena(7, [3, 3]);
    const men = [0, 1, 2].map((i) => put(w, 0, 'manpads', 40 + i, 40));
    const heli = put(w, 1, 'heli', 50, 40);
    heli.orders.push({ k: 'move', x: 42, y: 40, fx: 0, fy: 0, attack: true });
    const tank = put(w, 1, 'tank60', 47, 44);
    w.step([as(1, { t: 'hold', units: [tank.id] })]);
    lit(w, sec(9));
    expect(w.units.includes(heli)).toBe(false);
    expect(tank.hp).toBe(UNITS.tank60.hp);
    expect(men.length).toBe(3);
  });
});

describe('mines', () => {
  const field = (w: World): ReturnType<typeof built>[] => Array.from({ length: 5 }, (_, i) => built(w, 0, 'mines', 45, 38 + i));

  it("sont invisibles, explosent au passage de l'ennemi et épargnent leur camp", () => {
    const w = arena(7, [3, 3]);
    const mines = field(w);
    const own = put(w, 0, 'assault', 40, 40.5);
    run(w, sec(6), [as(0, { t: 'move', units: [own.id], x: 50, y: 40.5 })]);
    expect(own.hp).toBe(UNITS.assault.hp);
    expect(mines.every((m) => m.hp > 0)).toBe(true);
    const foe = put(w, 1, 'assault', 40, 40.5);
    lit(w, 10);
    own.hp = 0;
    expect(canSee(w, 1, mines[2])).toBe(false);
    run(w, sec(6), [as(1, { t: 'move', units: [foe.id], x: 50, y: 40.5 })]);
    expect(w.units.includes(foe)).toBe(false);
    expect(w.buildings.filter((b) => b.kind === 'mines').length).toBe(4);
  });

  it('abîment un char sans le détruire', () => {
    const w = arena(7, [3, 3]);
    field(w);
    const tank = put(w, 1, 'tank60', 40, 40.5);
    run(w, sec(8), [as(1, { t: 'move', units: [tank.id], x: 50, y: 40.5 })]);
    expect(tank.hp).toBeLessThanOrEqual(UNITS.tank60.hp - MINE_DAMAGE);
    expect(tank.hp).toBeGreaterThan(UNITS.tank60.hp / 2);
  });

  it('un sapeur les repère et les désamorce en marchant dessus', () => {
    const w = arena(7, [3, 3]);
    const mines = field(w);
    const sapper = put(w, 1, 'worker', 40, 40.5);
    lit(w, 10);
    expect(canSee(w, 1, mines[2])).toBe(false);
    run(w, sec(8), [as(1, { t: 'move', units: [sapper.id], x: 50, y: 40.5 })]);
    expect(sapper.hp).toBe(UNITS.worker.hp);
    expect(w.buildings.filter((b) => b.kind === 'mines').length).toBe(4);
    // Les voisines, vues de près, restent connues.
    expect(mines[3].spotted & 2).toBe(2);
  });
});

describe('satellite, missile de croisière et avion furtif', () => {
  it('le satellite photographie une bande, puis se recharge', () => {
    const w = arena(7, [4, 4]);
    rich(w);
    const sat = built(w, 0, 'satellite', 20, 40);
    const foe = put(w, 1, 'tank90', 70, 70);
    run(w, 10);
    expect(canSee(w, 0, foe)).toBe(false);
    const oil = w.players[0].oil;
    w.step([as(0, { t: 'power', building: sat.id, x: 71, y: 69 })]);
    expect(w.players[0].oil).toBe(oil - BUILDINGS.satellite.power!.cost.oil);
    let shot = 0;
    for (let i = 0; i < sec(36); i++) {
      w.step();
      if (canSee(w, 0, foe)) shot++;
    }
    expect(shot).toBeGreaterThan(sec(2));
    expect(shot).toBeLessThan(sec(5));
    expect(canSee(w, 1, hq(w, 0))).toBe(false);
    w.step([as(0, { t: 'power', building: sat.id, x: 20, y: 70 })]);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'notReady')).toBe(true);
    expect(canSee(w, 0, foe)).toBe(false);
    run(w, sec(36));
    expect(takeSnapshot(w, 0, true).own.find((b) => b.id === sat.id)!.charge).toBe(0);
  });

  it("le missile de croisière frappe le point désigné, loin, et peut être abattu", () => {
    const shoot = (guard: boolean): number => {
      const w = arena(7, [4, 4]);
      rich(w);
      const silo = built(w, 0, 'silo', 20, 40);
      const target = built(w, 1, 'depot', 70, 40);
      if (guard) for (let i = 0; i < 4; i++) put(w, 1, 'aav', 62, 38 + i * 2);
      lit(w, sec(12), undefined);
      w.step([as(0, { t: 'power', building: silo.id, x: target.cx, y: target.cy })]);
      expect(w.units.filter((u) => u.kind === 'cruise').length).toBe(1);
      lit(w, sec(10));
      expect(w.units.some((u) => u.kind === 'cruise')).toBe(false);
      return target.def.hp - target.hp;
    };
    expect(shoot(false)).toBeGreaterThan(350);
    expect(shoot(true)).toBe(0);
  });

  it("l'avion furtif échappe à la défense, sauf sous un radar", () => {
    const damage = (radar: boolean): number => {
      const w = arena(7, [4, 4]);
      put(w, 1, 'aav', 36, 40);
      if (radar) built(w, 1, 'radar', 30, 42);
      const plane = put(w, 0, 'stealth', 41, 40);
      plane.ammo = 0;
      // Maintenu en l'air à portée du canon, mais hors de vue directe.
      lit(w, sec(4), () => Object.assign(plane, { x: 41, y: 40 }));
      expect(canSee(w, 1, plane)).toBe(radar);
      return UNITS.stealth.hp - plane.hp;
    };
    expect(damage(false)).toBe(0);
    expect(damage(true)).toBeGreaterThan(0);
  });
});

describe('carburant', () => {
  const sortie = (oil: number) => {
    const w = arena(7, [2, 2]);
    const field = built(w, 0, 'airfield', 20, 40);
    const plane = based(w, 'bomber', field);
    field.fuel = oil;
    w.step([as(0, { t: 'move', units: [plane.id], x: 45, y: 42 })]);
    let lowest = 1;
    for (let i = 0; i < sec(140) && !(plane.landed && i > sec(5)); i++) {
      w.step();
      lowest = Math.min(lowest, plane.fuel / UNITS.bomber.flight!.fuel);
    }
    return { w, field, plane, lowest };
  };

  it("baisse en vol, et l'appareil rentre de lui-même avant la panne", () => {
    const { plane, lowest } = sortie(100);
    expect(plane.landed).toBe(true);
    expect(plane.hp).toBeGreaterThan(0);
    expect(lowest).toBeGreaterThan(0.02);
    expect(lowest).toBeLessThan(0.3);
  });

  it("le plein se prend dans le réservoir de l'aérodrome, selon ce qui a été consommé", () => {
    const { w, field, plane, lowest } = sortie(80);
    run(w, UNITS.bomber.flight!.rearm + 5, [as(0, { t: 'stop', units: [plane.id] })]);
    expect(plane.fuel).toBe(UNITS.bomber.flight!.fuel);
    expect(80 - field.fuel).toBe(Math.ceil(UNITS.bomber.flight!.tank * (1 - lowest)));
  });

  it("réservoir vide, l'appareil attend au sol et le joueur est prévenu", () => {
    const { w, field, plane } = sortie(0);
    let warned = 0;
    for (let i = 0; i < sec(30); i++) {
      w.step();
      warned += w.events.filter((e) => e.t === 'notice' && e.code === 'noFuel').length;
    }
    expect(warned).toBe(1);
    expect(plane.dry).toBe(true);
    const snap = takeSnapshot(w, 0, true);
    const row = Array.from({ length: snap.units.length / U_STRIDE }, (_, i) => snap.units.subarray(i * U_STRIDE, (i + 1) * U_STRIDE)).find((r) => r[U.id] === plane.id)!;
    expect(ORDER_LABELS[row[U.order]]).toBe('Au sol, attend du pétrole');
    expect(row[U.fuel]).toBeLessThan(0.3);
    w.step([as(0, { t: 'move', units: [plane.id], x: 45, y: 42 })]);
    run(w, 40);
    expect(plane.landed).toBe(true);
    field.fuel = 50;
    run(w, 40);
    expect(plane.landed).toBe(false);
    expect(field.fuel).toBeLessThan(50);
  });

  it('est gratuit en mode test', () => {
    const { w, plane } = sortie(100);
    w.players[0].free = true;
    w.players[0].oil = 0;
    run(w, UNITS.bomber.flight!.rearm + 5);
    expect(plane.dry).toBe(false);
    expect(plane.ammo).toBe(UNITS.bomber.flight!.ammo);
    expect(w.players[0].oil).toBe(0);
  });
});

describe('supprimer une unité', () => {
  it("retire ses propres unités et libère l'effectif, sans toucher celles des autres", () => {
    const w = arena(7, [2, 2]);
    const a = put(w, 0, 'medium', 40, 40);
    const b = put(w, 0, 'soldier', 42, 40);
    const foe = put(w, 1, 'soldier', 80, 80);
    const steel = w.players[0].steel;
    expect(w.players[0].pop).toBe(UNITS.medium.pop + 1);
    w.step([as(0, { t: 'disband', units: [a.id, foe.id] })]);
    expect(w.units.includes(a)).toBe(false);
    expect(w.units.includes(b)).toBe(true);
    expect(w.units.includes(foe)).toBe(true);
    expect(w.players[0].pop).toBe(1);
    expect(w.players[0].steel - steel).toBeLessThanOrEqual(1);
    expect(w.players[1].stats.kills).toBe(0);
  });

  it('un appareil supprimé au sol libère sa place', () => {
    const w = arena(7, [2, 2]);
    rich(w);
    const field = built(w, 0, 'airfield', 20, 40);
    const planes = [0, 1, 2, 3].map((i) => based(w, 'fighter', field, i));
    w.step([as(0, { t: 'train', building: field.id, kind: 'bomber' })]);
    expect(field.queue.length).toBe(0);
    w.step([as(0, { t: 'disband', units: [planes[1].id] })]);
    w.step([as(0, { t: 'train', building: field.id, kind: 'bomber' })]);
    expect(field.queue.length).toBe(1);
  });
});

describe('missiles sol-air', () => {
  it('ne visent jamais un bâtiment', () => {
    const w = arena(7, [4, 4]);
    built(w, 0, 'powerplant', 20, 24);
    built(w, 0, 'sam', 30, 30);
    put(w, 0, 'manpads', 36, 32);
    const depot = built(w, 1, 'depot', 38, 30);
    let shots = 0;
    for (let i = 0; i < sec(12); i++) {
      for (const p of w.players) p.vis.fill(2);
      w.step();
      shots += w.events.filter((e) => e.t === 'missile').length;
    }
    expect(shots).toBe(0);
    expect(depot.hp).toBe(depot.def.hp);
  });
});

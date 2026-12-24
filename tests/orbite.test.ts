import { describe, expect, it } from 'vitest';
import { ASAT_COST, BUILDINGS, DATA_YIELD, HACK_SHIELD, HACK_TICKS, JAM_FALL_FPV, NAV_SPEED, PASS_SPEED, PASS_WARN, SAT_LAUNCH, SAT_LOST, TECHS, UNITS, sec } from '../src/sim/data';
import { passPath, passWidth } from '../src/sim/orbit';
import { loadWorld, saveWorld } from '../src/sim/save';
import { takeSnapshot } from '../src/sim/snapshot';
import { lootOf } from '../src/sim/spy';
import { running } from '../src/sim/supply';
import { canSee } from '../src/sim/visibility';
import type { World } from '../src/sim/world';
import { arena, as, built, put, run } from './helpers';

/** Camp riche et bien alimenté. */
function lab(player = 0, plants = 3): World {
  const w = arena(7, [5, 5]);
  power(w, player, plants);
  return w;
}
function power(w: World, player: number, plants: number): void {
  const p = w.players[player];
  p.steel = p.oil = 5000;
  for (let i = 0; i < plants; i++) built(w, player, 'powerplant', player ? 88 : 4, 20 + i * 5);
}
const event = (w: World, t: string): boolean => w.events.some((e) => e.t === t);
const told = (w: World, player: number, code: string): boolean => w.events.some((e) => e.t === 'notice' && e.player === player && e.code === code);

describe('passages de satellite', () => {
  it("la bande va d'un bord à l'autre et passe par la station et par le point visé", () => {
    for (const [sx, sy, x, y] of [
      [20, 40, 70, 60],
      [20, 40, 20, 80],
      [80, 80, 10, 79],
      [48, 48, 48, 48],
      [30, 10, 12, 90],
    ]) {
      const p = passPath(96, sx, sy, x, y);
      const ends = [p.x, p.y, p.x + p.dx * p.length, p.y + p.dy * p.length];
      for (const v of ends) expect(v).toBeGreaterThan(-1e-6);
      for (const v of ends) expect(v).toBeLessThan(96 + 1e-6);
      expect(p.length).toBeGreaterThan(40);
      const off = (px: number, py: number): number => Math.abs((px - p.x) * p.dy - (py - p.y) * p.dx);
      expect(off(sx, sy)).toBeLessThan(1e-6);
      expect(off(x, y)).toBeLessThan(1e-6);
    }
  });

  it('annoncé à tous, il découvre la bande au fur et à mesure, puis la perd de vue', () => {
    const w = lab();
    const sat = built(w, 0, 'satellite', 20, 46);
    run(w, 10);
    const near = put(w, 1, 'mbt', 40, 47.5);
    const far = put(w, 1, 'mbt', 85, 47.5);
    const aside = put(w, 1, 'mbt', 60, 47.5 + BUILDINGS.satellite.power!.radius + 3);
    run(w, 1, [as(0, { t: 'power', building: sat.id, x: 60, y: 47.5 })]);
    expect(event(w, 'pass')).toBe(true);
    // L'ennemi voit la bande avant le passage.
    const warned = takeSnapshot(w, 1, false);
    expect(warned.passes[0].wait).toBeGreaterThan(sec(5));
    expect(warned.events.some((e) => e.t === 'pass')).toBe(true);
    run(w, PASS_WARN - 10);
    expect(canSee(w, 0, near)).toBe(false);
    const log: string[] = [];
    for (let i = 0; i < 96 / PASS_SPEED + 40; i++) {
      w.step();
      for (const [name, u] of [
        ['near', near],
        ['far', far],
        ['aside', aside],
      ] as const)
        if (canSee(w, 0, u) && !log.includes(name)) log.push(name);
    }
    expect(log).toEqual(['near', 'far']);
    expect(canSee(w, 0, near)).toBe(false);
    expect(w.scans.length).toBe(0);
  });

  it('une troupe à bord d’un véhicule échappe aux photos', () => {
    const w = lab();
    const sat = built(w, 0, 'satellite', 20, 46);
    const ifv = put(w, 1, 'ifv', 60, 47);
    const man = put(w, 1, 'trooper', 60, 48.5);
    run(w, 60, [as(1, { t: 'board', units: [man.id], carrier: ifv.id })]);
    expect(man.inside).toBe(ifv.id);
    let [carrier, rider] = [false, false];
    w.step([as(0, { t: 'power', building: sat.id, x: 60, y: 47 })]);
    for (let i = 0; i < sec(28); i++) {
      w.step();
      carrier ||= canSee(w, 0, ifv);
      rider ||= canSee(w, 0, man);
    }
    expect([carrier, rider]).toEqual([true, false]);
  });

  it('le passage est perdu si la station s’éteint ou tombe', () => {
    for (const how of ['hp', 'hack'] as const) {
      const w = lab();
      const sat = built(w, 0, 'satellite', 20, 46);
      run(w, 10);
      run(w, 20, [as(0, { t: 'power', building: sat.id, x: 60, y: 47 })]);
      expect(w.scans.length).toBe(1);
      sat[how] = how === 'hp' ? 0 : 200;
      run(w, 12);
      expect(w.scans.length, how).toBe(0);
    }
  });
});

describe('choix du satellite', () => {
  it('changer de satellite prend du temps, et un seul sert à la fois', () => {
    const w = lab();
    const sat = built(w, 0, 'satellite', 20, 46);
    run(w, 10, [as(0, { t: 'orbit', building: sat.id, sat: 'nav' })]);
    expect(sat.sat).toBe('nav');
    expect(w.assets[0]).toEqual({ nav: false, comms: false, data: false });
    run(w, SAT_LAUNCH);
    expect(w.assets[0].nav).toBe(true);
    // Un satellite de navigation ne prend pas de photo.
    sat.charge = 0;
    run(w, 1, [as(0, { t: 'power', building: sat.id, x: 60, y: 47 })]);
    expect(w.scans.length).toBe(0);
    run(w, SAT_LAUNCH + 5, [as(0, { t: 'orbit', building: sat.id, sat: 'comms' })]);
    expect(w.assets[0]).toEqual({ nav: false, comms: true, data: false });
    // Personne ne commande la station d'un autre.
    run(w, 1, [as(1, { t: 'orbit', building: sat.id, sat: 'watch' })]);
    expect(sat.sat).toBe('comms');
  });

  it("la navigation resserre les tirs d'artillerie", () => {
    const spread = (nav: boolean): number => {
      const w = lab();
      const sat = built(w, 0, 'satellite', 20, 60);
      if (nav) sat.sat = 'nav';
      const target = put(w, 1, 'mbt', 58, 48);
      target.def = { ...target.def, weapon: null, aps: undefined, hp: 1e9 };
      target.hp = 1e9;
      const gun = put(w, 0, 'spg', 40, 48);
      let n = 0;
      let sum = 0;
      w.step([as(0, { t: 'attack', units: [gun.id], target: target.id })]);
      for (let i = 0; i < sec(120); i++) {
        w.players[0].vis.fill(2);
        w.step();
        for (const e of w.events) {
          if (e.t !== 'shell') continue;
          n++;
          sum += Math.abs(e.tx - target.x) + Math.abs(e.ty - target.y);
        }
      }
      expect(n).toBeGreaterThan(8);
      return sum / n;
    };
    const plain = spread(false);
    expect(spread(true) / plain).toBeCloseTo(0.6, 1);
  });

  it('la navigation accélère les véhicules, pas les fantassins', () => {
    const go = (nav: boolean, kind: 'mbt' | 'trooper'): number => {
      const w = lab();
      const sat = built(w, 0, 'satellite', 20, 60);
      if (nav) sat.sat = 'nav';
      const u = put(w, 0, kind, 40, 48);
      run(w, 160, [as(0, { t: 'move', units: [u.id], x: 80, y: 48, attack: false, queue: false })]);
      return u.x - 40;
    };
    expect(go(true, 'mbt') / go(false, 'mbt')).toBeCloseTo(NAV_SPEED, 1);
    expect(go(true, 'trooper')).toBeCloseTo(go(false, 'trooper'), 3);
  });

  it("guidés par satellite, les obus tombent là où sera une cible en mouvement", () => {
    const miss = (nav: boolean): number => {
      const w = lab();
      const sat = built(w, 0, 'satellite', 20, 60);
      if (nav) sat.sat = 'nav';
      const target = put(w, 1, 'mbt', 54, 30);
      target.def = { ...target.def, weapon: null, aps: undefined, hp: 1e9, engine: undefined };
      target.hp = 1e9;
      const gun = put(w, 0, 'spg', 42, 48);
      gun.hold = true;
      const falls: { at: number; x: number; y: number }[] = [];
      let [n, sum] = [0, 0];
      w.step([as(1, { t: 'move', units: [target.id], x: 54, y: 70, attack: false, queue: false })]);
      for (let i = 0; i < sec(14); i++) {
        w.players[0].vis.fill(2);
        w.step();
        for (const e of w.events) if (e.t === 'shell') falls.push({ at: w.tick + e.ticks, x: e.tx, y: e.ty });
        for (const f of falls) {
          if (f.at !== w.tick || !target.moving) continue;
          n++;
          sum += Math.hypot(f.x - target.x, f.y - target.y);
        }
      }
      expect(n).toBeGreaterThan(1);
      return sum / n;
    };
    expect(miss(true)).toBeLessThan(miss(false) * 0.5);
  });

  it('les communications font voir plus loin et tenir les drones sous le brouillage', () => {
    const test = (comms: boolean): [boolean, number] => {
      const w = lab();
      const sat = built(w, 0, 'satellite', 20, 60);
      if (comms) sat.sat = 'comms';
      put(w, 0, 'trooper', 48, 48);
      const foe = put(w, 1, 'mbt', 48, 48 + UNITS.trooper.sight + 1);
      foe.hold = true;
      foe.def = { ...foe.def, weapon: null };
      run(w, 6);
      const seen = canSee(w, 0, foe);
      power(w, 1, 2);
      built(w, 1, 'jamtower', 70, 20);
      const pad = built(w, 0, 'dronepad', 20, 20);
      const drone = put(w, 0, 'recon', 71, 21);
      drone.home = pad.id;
      drone.orders.push({ k: 'move', x: 71, y: 21, fx: 0, fy: 0, attack: true });
      let t = 0;
      while (drone.hp > 0 && t < 400) {
        w.step();
        t++;
      }
      return [seen, t];
    };
    const [near, short] = test(false);
    const [wide, long] = test(true);
    expect([near, wide]).toEqual([false, true]);
    expect(long).toBeGreaterThan(short * 2.4);
  });
});

describe('missile antisatellite', () => {
  it('abat le satellite ennemi, coupe le passage, et le remplaçant arrive tout seul', () => {
    const w = lab();
    power(w, 1, 2);
    const silo = built(w, 0, 'silo', 20, 60);
    const sat = built(w, 1, 'satellite', 70, 46);
    run(w, 10);
    run(w, 5, [as(1, { t: 'power', building: sat.id, x: 20, y: 47 })]);
    expect(w.scans.length).toBe(1);
    const steel = w.players[0].steel;
    w.step([as(0, { t: 'asat', building: silo.id, to: 1 })]);
    expect(event(w, 'asat')).toBe(true);
    // L'ennemi l'apprend sans savoir d'où venait le tir.
    w.players[1].vis.fill(1);
    expect(takeSnapshot(w, 1, false).events.find((e) => e.t === 'asat')).toMatchObject({ x: -1, y: -1, to: 1 });
    expect(w.scans.length).toBe(0);
    expect(w.players[0].steel).toBeLessThanOrEqual(steel - ASAT_COST.steel + 1);
    expect(sat.down).toBeGreaterThan(SAT_LOST - 3);
    // La rampe se recharge : pas de missile de croisière dans la foulée, ni de cible en orbite.
    expect(silo.charge).toBeGreaterThan(0);
    silo.charge = 0;
    w.step([as(0, { t: 'asat', building: silo.id, to: 1 })]);
    expect(told(w, 0, 'noSat')).toBe(true);
    sat.charge = 0;
    w.step([as(1, { t: 'power', building: sat.id, x: 20, y: 47 })]);
    expect(w.scans.length).toBe(0);
    run(w, SAT_LOST);
    expect(sat.down).toBe(0);
    w.step([as(1, { t: 'power', building: sat.id, x: 20, y: 47 })]);
    expect(w.scans.length).toBe(1);
  });

  it('ne vise ni ses propres satellites ni ceux d’un allié', () => {
    const w = lab();
    const silo = built(w, 0, 'silo', 20, 60);
    const mine = built(w, 0, 'satellite', 30, 60);
    const theirs = built(w, 1, 'satellite', 70, 46);
    run(w, 10, [as(0, { t: 'asat', building: silo.id, to: 0 })]);
    w.diplomacy.relations[0][1] = w.diplomacy.relations[1][0] = 'ally';
    run(w, 2, [as(0, { t: 'asat', building: silo.id, to: 1 })]);
    expect([mine.down, theirs.down]).toEqual([0, 0]);
  });
});

describe('datacenter', () => {
  it('accélère les études et élargit les photos', () => {
    const study = (data: boolean): number => {
      const w = lab();
      if (data) built(w, 0, 'datacenter', 20, 60);
      const barracks = built(w, 0, 'barracks', 30, 60);
      run(w, 10);
      w.step([as(0, { t: 'study', building: barracks.id, tech: 'arms' })]);
      let t = 0;
      while (!w.players[0].tech.arms && t < 5000) {
        w.step();
        t++;
      }
      return t;
    };
    const slow = study(false);
    expect(slow).toBeGreaterThan(TECHS.arms.levels[0].time - 3);
    expect(study(true) / slow).toBeCloseTo(2 / 3, 1);
    expect(passWidth(true)).toBeGreaterThan(passWidth(false));
  });

  it('rapporte plus de pétrole', () => {
    const pump = (data: boolean): number => {
      const w = lab();
      w.players[0].oil = 0;
      if (data) built(w, 0, 'datacenter', 20, 60);
      for (let i = 0; i < 3; i++) built(w, 0, 'derrick', 30 + i * 4, 60);
      run(w, sec(180));
      return w.players[0].oil;
    };
    expect(pump(true) / pump(false)).toBeCloseTo(DATA_YIELD, 1);
  });

  it('un FPV brouillé finit sa course, sauf si le datacenter est éteint', () => {
    const fly = (data: boolean, lit = true): number => {
      const w = lab();
      power(w, 1, 2);
      const d = data ? built(w, 0, 'datacenter', 20, 60) : null;
      const jam = built(w, 1, 'jamtower', 60, 47);
      run(w, 12);
      if (d && !lit) d.sabotage = 5000;
      const pilot = put(w, 0, 'operator', 60 - 13, 48);
      const start = jam.hp;
      for (let i = 0; i < sec(40); i++) {
        w.players[0].vis.fill(2);
        w.step(i === 0 ? [as(0, { t: 'attack', units: [pilot.id], target: jam.id })] : []);
      }
      return start - Math.max(0, jam.hp);
    };
    expect(JAM_FALL_FPV).toBeLessThan(sec(1));
    expect(fly(false)).toBe(0);
    expect(fly(true, false)).toBe(0);
    expect(fly(true)).toBeGreaterThan(50);
  });

  it('un espion y trouve toutes les études', () => {
    const w = lab();
    const d = built(w, 1, 'datacenter', 70, 46);
    expect(lootOf(w, 0, d)).toBe(null);
    w.players[1].tech.engines = 2;
    expect(lootOf(w, 0, d)?.tech).toBe('engines');
  });
});

describe('cyberattaque', () => {
  const setup = (shield = false) => {
    const w = lab();
    power(w, 1, 0);
    const d = built(w, 0, 'datacenter', 20, 60);
    const plant = built(w, 1, 'powerplant', 60, 46);
    const radar = built(w, 1, 'radar', 80, 70);
    if (shield) {
      built(w, 1, 'powerplant', 80, 60);
      built(w, 1, 'datacenter', 84, 80);
    }
    run(w, 11);
    return { w, d, plant, radar };
  };

  it('frapper la centrale éteint tout le réseau, puis le courant revient seul', () => {
    const { w, d, plant, radar } = setup();
    built(w, 1, 'sam', 70, 80);
    built(w, 1, 'satellite', 74, 80);
    run(w, 10);
    expect(running(radar)).toBe(true);
    w.step([as(0, { t: 'power', building: d.id, x: plant.cx, y: plant.cy })]);
    expect(told(w, 1, 'hacked')).toBe(true);
    expect(told(w, 1, 'noPower')).toBe(false);
    // Le groupe électrogène du QG n'alimente plus que le plus ancien.
    expect(w.solid.filter((b) => b.owner === 1 && b.def.draw && !running(b)).length).toBeGreaterThan(0);
    expect(w.players[1].power).toBe(4);
    run(w, HACK_TICKS + 12);
    expect(w.players[1].power).toBe(14);
    expect(w.solid.every((b) => b.owner !== 1 || running(b))).toBe(true);
  });

  it('frapper un radar n’éteint que lui, et jamais nos propres bâtiments', () => {
    const { w, d, plant, radar } = setup();
    const own = built(w, 0, 'radar', 80, 74);
    run(w, 10);
    w.step([as(0, { t: 'power', building: d.id, x: radar.cx, y: radar.cy })]);
    expect(running(radar)).toBe(false);
    expect([running(own), running(plant)]).toEqual([true, true]);
    expect(own.hack).toBe(0);
    run(w, HACK_TICKS + 12);
    expect(running(radar)).toBe(true);
  });

  it('un datacenter en service réduit la panne de moitié', () => {
    const { w, d, plant } = setup(true);
    w.step([as(0, { t: 'power', building: d.id, x: plant.cx, y: plant.cy })]);
    expect(plant.hack).toBeGreaterThan(HACK_TICKS * HACK_SHIELD - 3);
    expect(plant.hack).toBeLessThanOrEqual(HACK_TICKS * HACK_SHIELD);
  });

  it('la zone visée doit être explorée', () => {
    const { w, d, plant } = setup();
    w.players[0].vis.fill(0);
    w.step([as(0, { t: 'power', building: d.id, x: plant.cx, y: plant.cy })]);
    expect(plant.hack).toBe(0);
    expect(d.charge).toBe(0);
  });
});

it('une sauvegarde garde satellites, passages et pannes', () => {
  const w = lab();
  power(w, 1, 1);
  const sat = built(w, 0, 'satellite', 20, 46);
  const spare = built(w, 0, 'satellite', 20, 52);
  const d = built(w, 0, 'datacenter', 20, 60);
  const plant = built(w, 1, 'powerplant', 70, 46);
  run(w, 10, [as(0, { t: 'orbit', building: spare.id, sat: 'comms' })]);
  run(w, 200, [as(0, { t: 'power', building: sat.id, x: 60, y: 47 }), as(0, { t: 'power', building: d.id, x: plant.cx, y: plant.cy })]);
  expect([w.scans.length, plant.hack > 0, spare.down > 0]).toEqual([1, true, true]);
  const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
  expect(copy.hash()).toBe(w.hash());
  run(w, 900);
  run(copy, 900);
  expect(copy.hash()).toBe(w.hash());
  expect(copy.assets[0].comms).toBe(true);
});

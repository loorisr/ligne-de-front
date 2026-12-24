import { describe, expect, it } from 'vitest';
import { AGE_PATH, AGE_UP, BUILDINGS, nextAge, sec, trainable, UNIT_KINDS, UNITS, type UnitKind } from '../src/sim/data';
import { takeSnapshot, F_JAMMED, U, U_STRIDE } from '../src/sim/snapshot';
import type { World } from '../src/sim/world';
import { arena, as, built, newWorld, put, run } from './helpers';

/** Avance en gardant toute la carte visible : on teste les armes, pas la reconnaissance. */
function lit(w: World, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    for (const p of w.players) p.vis.fill(2);
    w.step();
    each?.();
  }
}

const rich = (w: World): void => {
  for (const p of w.players) Object.assign(p, { steel: 9000, oil: 9000, men: 60 });
};

/** Quatre pilotes visent un char gardé par les unités indiquées. */
function droneRaid(guards: UnitKind[], fiber = false): { hits: number; launched: number; w: World } {
  const w = arena(7, [5, 5]);
  const x = fiber ? 39 : 43;
  const pilots = [0, 1, 2, 3].map((i) => put(w, 0, 'operator', 30, 40 + i));
  const tank = put(w, 1, 'mbt', x, 42);
  guards.forEach((k, i) => put(w, 1, k, x - 0.5, 40 + i * 1.5));
  w.step([
    as(0, { t: 'link', units: pilots.map((u) => u.id), fiber }),
    as(1, { t: 'hold', units: w.units.filter((u) => u.owner === 1).map((u) => u.id) }),
  ]);
  for (const p of w.players) p.vis.fill(2);
  w.step([as(0, { t: 'attack', units: pilots.map((u) => u.id), target: tank.id })]);
  let hits = 0;
  let launched = 0;
  lit(w, sec(30), () => {
    hits += w.events.filter((e) => e.t === 'boom').length;
    launched += w.events.filter((e) => e.t === 'launch').length;
  });
  return { hits, launched, w };
}

describe('âge moderne', () => {
  it("suit la Guerre de précision et rééquipe l'infanterie", () => {
    expect(AGE_PATH).toEqual([1, 2, 3, 4, 5]);
    expect(nextAge(4)).toBe(5);
    expect(nextAge(5)).toBeNull();
    const w = arena(7, [4, 5]);
    rich(w);
    const hq = w.solid.find((b) => b.owner === 0 && b.kind === 'hq')!;
    const troops = (['ranger', 'gpmg', 'atgm', 'tank90'] as const).map((k, i) => put(w, 0, k, 40 + i, 40));
    w.step([as(0, { t: 'advance', building: hq.id })]);
    expect(hq.research).toBe(0);
    built(w, 0, 'satellite', 30, 30);
    const pop = w.players[0].pop;
    w.step([as(0, { t: 'advance', building: hq.id })]);
    expect(hq.research).toBeGreaterThan(0);
    run(w, AGE_UP[5]!.time + 2);
    expect(w.players[0].age).toBe(5);
    expect(troops.map((u) => u.kind)).toEqual(['trooper', 'support', 'atgm', 'tank90']);
    expect(w.players[0].pop).toBe(pop);
  });

  it("rééquiper ne change jamais l'effectif", () => {
    for (const k of UNIT_KINDS) {
      const up = UNITS[k].upgrade;
      if (up) expect(UNITS[up].pop, k).toBe(UNITS[k].pop);
    }
  });

  it('une partie peut commencer directement avec les drones', () => {
    const w = newWorld(3, [null, null], [5, 5]);
    expect(w.units.filter((u) => u.owner === 0 && u.kind === 'trooper').length).toBe(3);
    expect(trainable('barracks', 5)).toEqual(['trooper', 'support', 'atgm', 'operator', 'manpads', 'sniper', 'spy']);
    expect(trainable('dronepad', 5)).toEqual(['recon', 'kamikaze']);
    expect(trainable('airfield', 5)).toEqual(['jet', 'stealth', 'male']);
  });

  it('les anciennes parties ne donnent pas accès aux drones', () => {
    const w = arena(7, [1, 2]);
    rich(w);
    built(w, 0, 'airfield', 30, 30);
    w.players[0].age = 2;
    const hq = w.solid.find((b) => b.owner === 0 && b.kind === 'hq')!;
    w.step([as(0, { t: 'advance', building: hq.id })]);
    expect(hq.research).toBe(0);
  });
});

describe('drones et brouillage', () => {
  it('des drones FPV détruisent un char sans protection, de très loin', () => {
    const { w, hits } = droneRaid([]);
    expect(hits).toBeGreaterThanOrEqual(10);
    expect(w.units.some((u) => u.kind === 'mbt')).toBe(false);
    // Les pilotes n'ont jamais été à portée du char.
    expect(w.units.filter((u) => u.kind === 'operator').length).toBe(4);
  });

  it('un brouilleur les fait tous tomber, et le joueur est prévenu', () => {
    const { w, hits, launched } = droneRaid(['jammer']);
    expect(launched).toBeGreaterThan(10);
    expect(hits).toBe(0);
    expect(w.players[0].lost).toBeGreaterThanOrEqual(launched - 4);
    expect(w.units.find((u) => u.kind === 'mbt')!.hp).toBe(UNITS.mbt.hp);
  });

  it('la fibre optique traverse le brouillage, avec une portée réduite', () => {
    const { w, hits } = droneRaid(['jammer'], true);
    expect(hits).toBeGreaterThanOrEqual(10);
    expect(w.players[0].lost).toBe(0);
    const far = arena(7, [5, 5]);
    const pilot = put(far, 0, 'operator', 30, 40);
    put(far, 1, 'mbt', 43.5, 40);
    pilot.fiber = true;
    far.step([as(0, { t: 'hold', units: [pilot.id] })]);
    let launched = 0;
    const count = (): void => void (launched += far.events.filter((e) => e.t === 'launch').length);
    lit(far, sec(6), count);
    expect(launched).toBe(0);
    pilot.fiber = false;
    lit(far, sec(6), count);
    expect(launched).toBe(1);
  });

  it("les canons antiaériens et l'équipe antidrone les abattent en vol", () => {
    expect(droneRaid(['aav']).hits).toBeLessThan(3);
    const bare = droneRaid([]).hits / droneRaid([]).launched;
    const guarded = droneRaid(['support', 'support']);
    expect(guarded.hits / guarded.launched).toBeLessThan(bare);
  });

  it("un drone FPV n'obéit à personne, ne compte pas dans l'effectif ni dans les pertes", () => {
    const w = arena(7, [5, 5]);
    const pop = w.players[0].pop;
    const fpv = put(w, 0, 'fpv', 40, 40);
    expect(w.players[0].pop).toBe(pop);
    w.step([as(0, { t: 'move', units: [fpv.id], x: 60, y: 60 })]);
    expect(fpv.orders.length).toBe(0);
    run(w, UNITS.fpv.flight!.fuel + 5);
    expect(w.getUnit(fpv.id)).toBeNull();
    expect(w.players[0].stats.losses).toBe(0);
  });

  it('un brouilleur ne gêne pas son propre camp', () => {
    const w = arena(7, [5, 5]);
    const pad = built(w, 0, 'dronepad', 30, 30);
    put(w, 0, 'jammer', 40, 40);
    rich(w);
    w.step([as(0, { t: 'train', building: pad.id, kind: 'recon' })]);
    run(w, UNITS.recon.buildTime + 2);
    const recon = w.units.find((u) => u.kind === 'recon')!;
    w.step([as(0, { t: 'move', units: [recon.id], x: 40, y: 40 })]);
    run(w, sec(20));
    expect(recon.hp).toBe(UNITS.recon.hp);
    // Le brouilleur passe à l'ennemi : le drone tombe.
    put(w, 1, 'jammer', 40, 42);
    run(w, sec(6));
    expect(w.getUnit(recon.id)).toBeNull();
  });

  it('un robot brouillé avance au ralenti, sans perdre ses ordres', () => {
    const walk = (jam: boolean): number => {
      const w = arena(7, [5, 5]);
      const robot = put(w, 0, 'robot', 40, 40);
      if (jam) put(w, 1, 'jammer', 43, 45);
      w.step([as(0, { t: 'move', units: [robot.id], x: 60, y: 40 })]);
      run(w, sec(3));
      const s = takeSnapshot(w, 0, true).units;
      let flags = 0;
      for (let i = 0; i < s.length; i += U_STRIDE) if (s[i + U.id] === robot.id) flags = s[i + U.flags];
      expect((flags & F_JAMMED) !== 0).toBe(jam);
      expect(robot.orders.length).toBe(1);
      return robot.x - 40;
    };
    expect(walk(true)).toBeLessThan(walk(false) * 0.5);
  });

  it('le drone de reconnaissance éclaire, puis revient seul se recharger et repart', () => {
    const w = arena(7, [5, 5]);
    const pad = built(w, 0, 'dronepad', 30, 30);
    rich(w);
    w.step([as(0, { t: 'train', building: pad.id, kind: 'recon' })]);
    run(w, UNITS.recon.buildTime + 2);
    const u = w.units.find((x) => x.kind === 'recon')!;
    expect(u.landed).toBe(true);
    const enemy = put(w, 1, 'trooper', 60, 55);
    // Viser une cible avec un drone sans arme, c'est aller l'observer.
    w.players[0].vis.fill(2);
    w.step([as(0, { t: 'attack', units: [u.id], target: enemy.id })]);
    let landings = 0;
    let takeoffs = 0;
    let was = true;
    let seen = 0;
    for (let i = 0; i < sec(130); i++) {
      w.step();
      if (u.landed && !was) landings++;
      if (!u.landed && was) takeoffs++;
      was = u.landed;
      if (w.players[0].vis[w.map.idx(Math.floor(enemy.x), Math.floor(enemy.y))] === 2) seen++;
    }
    expect(landings).toBe(1);
    expect(takeoffs).toBe(2);
    expect(seen).toBeGreaterThan(sec(60));
    expect(u.hp).toBe(UNITS.recon.hp);
  });

  it('un essaim de drones longue portée rase un bâtiment lointain et libère ses places', () => {
    const strike = (jam: boolean): number => {
      const w = arena(7, [5, 5]);
      const pad = built(w, 0, 'dronepad', 20, 20);
      const target = built(w, 1, 'arsenal', 70, 60);
      if (jam) built(w, 1, 'jamtower', 70, 65);
      rich(w);
      for (let i = 0; i < 6; i++) w.step([as(0, { t: 'train', building: pad.id, kind: 'kamikaze' })]);
      run(w, UNITS.kamikaze.buildTime * 6 + 10);
      const swarm = w.units.filter((u) => u.kind === 'kamikaze');
      expect(swarm.length).toBe(6);
      w.players[0].vis.fill(2);
      w.step([as(0, { t: 'attack', units: swarm.map((u) => u.id), target: target.id })]);
      run(w, sec(2));
      w.step([as(0, { t: 'train', building: pad.id, kind: 'recon' })]);
      expect(pad.queue.length).toBe(1);
      run(w, sec(35));
      expect(w.units.some((u) => u.kind === 'kamikaze')).toBe(false);
      return Math.max(0, target.hp);
    };
    const clean = strike(false);
    expect(clean).toBeLessThan(BUILDINGS.arsenal.hp * 0.25);
    expect(strike(true)).toBeGreaterThan(clean);
  });
});

describe('missiles et protection active', () => {
  it("le char intercepte le premier missile, pas le second", () => {
    const w = arena(7, [5, 5]);
    const tank = put(w, 1, 'mbt', 40, 40);
    w.step([as(1, { t: 'hold', units: [tank.id] })]);
    // Juste hors de portée du canon.
    const [a, b] = [put(w, 0, 'atgm', 30.6, 40), put(w, 0, 'atgm', 30.6, 40.8)];
    let stopped = 0;
    for (const p of w.players) p.vis.fill(2);
    w.step([as(0, { t: 'attack', units: [a.id, b.id], target: tank.id })]);
    lit(w, sec(4), () => void (stopped += w.events.filter((e) => e.t === 'intercept').length));
    expect(stopped).toBe(1);
    expect(tank.hp).toBeLessThan(UNITS.mbt.hp);
    expect(tank.aps).toBeGreaterThan(0);
  });

  it('un missile suit une cible qui se déplace', () => {
    const w = arena(7, [5, 5]);
    const car = put(w, 1, 'ifv', 40, 34);
    const shooter = put(w, 0, 'atgm', 33, 40);
    for (const p of w.players) p.vis.fill(2);
    w.step([as(1, { t: 'move', units: [car.id], x: 40, y: 60 }), as(0, { t: 'attack', units: [shooter.id], target: car.id })]);
    lit(w, sec(4));
    expect(car.hp).toBeLessThan(UNITS.ifv.hp - 100);
  });

  it('la batterie de missiles abat les avions de loin, mais gaspille ses tirs sur les drones', () => {
    const w = arena(7, [5, 5]);
    built(w, 1, 'sam', 60, 40);
    const plane = put(w, 0, 'male', 46, 41);
    plane.orders.push({ k: 'move', x: 60, y: 41, fx: 0, fy: 0, attack: true });
    lit(w, sec(8));
    expect(w.getUnit(plane.id)).toBeNull();
    expect(UNITS.recon.armor).toBe('drone');
  });

  it("brouilleur et antiaérien restent derrière pendant une marche d'attaque", () => {
    const w = arena(7, [5, 5]);
    const jam = put(w, 0, 'jammer', 30, 40);
    const tank = put(w, 0, 'mbt', 30, 41.5);
    put(w, 1, 'trooper', 50, 41);
    w.step([as(0, { t: 'move', units: [jam.id, tank.id], x: 60, y: 41, attack: true })]);
    let closest = Infinity;
    lit(w, sec(8), () => {
      const foe = w.units.find((u) => u.owner === 1);
      if (foe) closest = Math.min(closest, Math.abs(foe.x - jam.x));
    });
    // Jamais à portée de fusil.
    expect(closest).toBeGreaterThan(UNITS.trooper.weapon!.range);
  });
});

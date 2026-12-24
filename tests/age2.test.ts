import { describe, expect, it } from 'vitest';
import { AGE_UP, BUILDINGS, TPS, trainable, UNITS } from '../src/sim/data';
import type { Unit } from '../src/sim/entities';
import { takeSnapshot, U, U_STRIDE } from '../src/sim/snapshot';
import type { World } from '../src/sim/world';
import { arena, as, built, newWorld, put, run } from './helpers';

const rich = (w: World, p = 0): void => {
  Object.assign(w.players[p], { steel: 5000, oil: 5000, men: 60 });
};
/** Aérodrome garni, avions prêts à décoller. */
function base(w: World, kinds: ('fighter' | 'bomber')[], x = 20, y = 40, owner = 0): { field: ReturnType<typeof built>; planes: Unit[] } {
  const field = built(w, owner, 'airfield', x, y);
  rich(w, owner);
  const planes: Unit[] = [];
  for (const kind of kinds) {
    w.step([as(owner, { t: 'train', building: field.id, kind })]);
    run(w, UNITS[kind].buildTime + 2);
    planes.push(w.units.at(-1)!);
  }
  return { field, planes };
}
const hq = (w: World, p = 0) => w.buildings.find((b) => b.owner === p && b.kind === 'hq')!;

describe("passage d'âge", () => {
  it('exige un arsenal, coûte acier et pétrole, puis change les formations', () => {
    const w = arena(7, [1, 2]);
    rich(w);
    const b = hq(w);
    w.step([as(0, { t: 'advance', building: b.id })]);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'needBuilding')).toBe(true);
    expect(w.players[0].steel).toBeGreaterThan(4990);
    built(w, 0, 'arsenal', 30, 20);
    const steel = w.players[0].steel;
    w.step([as(0, { t: 'advance', building: b.id })]);
    expect(steel - w.players[0].steel).toBeGreaterThan(AGE_UP[2]!.cost.steel - 3);
    run(w, AGE_UP[2]!.time + 5);
    expect(w.players[0].age).toBe(2);
    expect(w.players[1].age).toBe(1);
    expect(trainable('barracks', 1)).toEqual(['rifle', 'mg', 'cavalry', 'spy']);
    expect(trainable('barracks', 2)).toEqual(['soldier', 'lmg', 'bazooka', 'spy']);
    expect(trainable('arsenal', 2)).not.toContain('tank');
  });

  it("rééquipe l'infanterie en gardant ses blessures, mais pas les machines", () => {
    const w = arena(7, [1, 2]);
    rich(w);
    built(w, 0, 'arsenal', 30, 20);
    const rifle = put(w, 0, 'rifle', 25, 30);
    const tank = put(w, 0, 'tank', 28, 30);
    const foe = put(w, 1, 'rifle', 80, 70);
    rifle.hp = 30;
    run(w, AGE_UP[2]!.time + 5, [as(0, { t: 'advance', building: hq(w).id })]);
    expect(rifle.kind).toBe('soldier');
    expect(rifle.hp).toBe(35);
    expect(tank.kind).toBe('tank');
    expect(foe.kind).toBe('rifle');
  });

  it('reste impossible au-delà de la limite choisie, et annuler rembourse', () => {
    const only = arena();
    rich(only);
    built(only, 0, 'arsenal', 30, 20);
    run(only, AGE_UP[2]!.time + 5, [as(0, { t: 'advance', building: hq(only).id })]);
    expect(only.players[0].age).toBe(1);

    const w = arena(7, [1, 2]);
    rich(w);
    built(w, 0, 'arsenal', 30, 20);
    w.step([as(0, { t: 'advance', building: hq(w).id })]);
    w.step([as(0, { t: 'cancelAdvance', building: hq(w).id })]);
    expect(w.players[0].oil).toBe(5000);
    run(w, AGE_UP[2]!.time + 5);
    expect(w.players[0].age).toBe(1);
  });

  it("interdit les bâtiments et unités d'un âge non atteint", () => {
    const w = arena(7, [1, 2]);
    rich(w);
    built(w, 0, 'arsenal', 30, 20);
    const s = put(w, 0, 'worker', 22, 40);
    w.step([as(0, { t: 'build', units: [s.id], kind: 'airfield', tiles: [[20, 42]] })]);
    expect(w.buildings.some((b) => b.kind === 'airfield')).toBe(false);
    const late = arena(7, [2, 2]);
    rich(late);
    built(late, 0, 'arsenal', 30, 20);
    const s2 = put(late, 0, 'worker', 22, 40);
    late.step([as(0, { t: 'build', units: [s2.id], kind: 'airfield', tiles: [[20, 42]] })]);
    expect(late.buildings.some((b) => b.kind === 'airfield')).toBe(true);
  });

  it('une partie peut commencer en 1936', () => {
    const w = newWorld(7, [null, null], [2, 2]);
    expect(w.units.filter((u) => u.kind === 'soldier').length).toBe(6);
    expect(w.players[0].steel).toBeGreaterThan(newWorld().players[0].steel);
  });
});

describe('armes de 1936-1945', () => {
  /** Tics nécessaires à n tireurs pour détruire une cible immobile, Infinity au bout d'une minute. */
  const kill = (shooter: 'soldier' | 'bazooka' | 'medium', n: number, target: 'medium' | 'soldier'): number => {
    const w = arena(7, [2, 2]);
    const t = put(w, 1, target, 50, 50);
    t.def = { ...t.def, weapon: null };
    for (let i = 0; i < n; i++) put(w, 0, shooter, 46, 48 + i);
    for (let i = 0; i < 60 * TPS; i++) {
      w.step();
      if (t.hp <= 0) return i;
    }
    return Infinity;
  };

  it("chaque arme a sa cible : roquettes contre les chars, fusils contre l'infanterie", () => {
    expect(kill('bazooka', 4, 'medium')).toBeLessThan(kill('soldier', 4, 'medium') / 3);
    expect(kill('soldier', 2, 'soldier')).toBeLessThan(kill('bazooka', 2, 'soldier'));
  });

  it('seules les armes prévues tirent sur les avions', () => {
    const w = arena(7, [2, 2]);
    const raider = put(w, 1, 'fighter', 50, 50);
    raider.def = { ...raider.def, weapon: { ...raider.def.weapon!, damage: 0 } };
    const tank = put(w, 0, 'medium', 50, 53);
    const hp = raider.hp;
    w.step([as(1, { t: 'move', units: [raider.id], x: 50, y: 50 })]);
    w.step([as(0, { t: 'attack', units: [tank.id], target: raider.id })]);
    expect(tank.orders.length).toBe(0);
    run(w, 15 * TPS);
    expect(raider.hp).toBe(hp);
    put(w, 0, 'flak', 50, 48);
    run(w, 20 * TPS);
    expect(raider.hp).toBeLessThanOrEqual(0);
  });
});

describe('aviation', () => {
  it("l'aérodrome abrite quatre avions, pas un de plus", () => {
    const w = arena(7, [2, 2]);
    const { field, planes } = base(w, ['fighter', 'fighter', 'bomber', 'bomber']);
    expect(planes.every((u) => u.landed && u.home === field.id)).toBe(true);
    expect(new Set(planes.map((u) => u.stand)).size).toBe(4);
    w.step([as(0, { t: 'train', building: field.id, kind: 'fighter' })]);
    expect(field.queue.length).toBe(0);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'noStand')).toBe(true);
  });

  it('un bombardier frappe, rentre, se réarme et repart tant que la cible tient', () => {
    const w = arena(7, [2, 2]);
    const { planes } = base(w, ['bomber']);
    const target = built(w, 1, 'arsenal', 60, 45);
    const u = planes[0];
    w.step([as(0, { t: 'attack', units: [u.id], target: target.id })]);
    const log: string[] = [];
    let bombs = 0;
    for (let i = 0; i < 90 * TPS && target.hp > 0; i++) {
      w.step();
      for (const e of w.events) if (e.t === 'bomb') bombs++;
      const s = u.landed ? 'sol' : 'vol';
      if (log.at(-1) !== s) log.push(s);
    }
    expect(bombs).toBeGreaterThanOrEqual(4);
    expect(log.slice(0, 4)).toEqual(['vol', 'sol', 'vol', 'sol']);
    expect(target.hp).toBeLessThan(BUILDINGS.arsenal.hp - 500);
  });

  it('un avion survole forêts, eau et bâtiments, et finit toujours par se poser', () => {
    const w = newWorld(3, [null, null], [2, 2]);
    const { planes } = base(w, ['fighter', 'bomber'], w.map.starts[0].x, w.map.starts[0].y + 9);
    for (const [x, y] of [[90, 5], [5, 90], [94, 94], [48, 48]]) {
      w.step([as(0, { t: 'move', units: planes.map((u) => u.id), x, y })]);
      run(w, 8 * TPS);
      for (const u of planes) {
        expect(u.landed).toBe(false);
        expect(u.x > 0 && u.y > 0 && u.x < 96 && u.y < 96).toBe(true);
      }
    }
    w.step([as(0, { t: 'stop', units: planes.map((u) => u.id) })]);
    run(w, 30 * TPS);
    expect(planes.every((u) => u.landed && u.hp > 0)).toBe(true);
  });

  it("une patrouille s'interrompt faute de carburant puis reprend", () => {
    const w = arena(7, [2, 2]);
    const { planes } = base(w, ['fighter']);
    const u = planes[0];
    w.step([as(0, { t: 'move', units: [u.id], x: 60, y: 50 })]);
    let landings = 0;
    let was = false;
    for (let i = 0; i < 200 * TPS; i++) {
      w.step();
      if (u.landed && !was) landings++;
      was = u.landed;
    }
    expect(u.hp).toBe(u.def.hp);
    expect(landings).toBeGreaterThanOrEqual(2);
    expect(u.orders.length).toBe(1);
  });

  it('les chasseurs au sol interceptent un raid, sauf si on leur dit de rester', () => {
    for (const hold of [false, true]) {
      const w = arena(7, [2, 2]);
      const { planes } = base(w, ['fighter', 'fighter']);
      if (hold) w.step([as(0, { t: 'hold', units: planes.map((u) => u.id) })]);
      const raider = put(w, 1, 'bomber', 45, 42);
      const target = w.buildings.find((b) => b.kind === 'airfield')!;
      w.step([as(1, { t: 'attack', units: [raider.id], target: target.id })]);
      run(w, 20 * TPS);
      if (hold) expect(planes.every((u) => u.landed)).toBe(true);
      else {
        expect(raider.hp).toBeLessThanOrEqual(0);
        expect(w.players[0].stats.kills).toBe(1);
      }
    }
  });

  it("la batterie antiaérienne protège la base et l'aérodrome entraîne ses avions dans sa chute", () => {
    const w = arena(7, [2, 2]);
    const { field, planes } = base(w, ['fighter', 'bomber']);
    built(w, 0, 'flaktower', 27, 41);
    w.step([as(0, { t: 'hold', units: planes.map((u) => u.id) })]);
    const raider = put(w, 1, 'bomber', 50, 42);
    w.step([as(1, { t: 'attack', units: [raider.id], target: field.id })]);
    run(w, 25 * TPS);
    expect(raider.hp).toBeLessThanOrEqual(0);
    // Viser un avion posé revient à viser l'aérodrome.
    const gun = put(w, 1, 'medium', 40, 60);
    w.players[1].vis.fill(2);
    w.step([as(1, { t: 'attack', units: [gun.id], target: planes[0].id })]);
    expect(gun.orders[0]).toMatchObject({ k: 'attack', target: field.id });
    field.hp = 0;
    run(w, 3);
    expect(planes.every((u) => u.hp <= 0)).toBe(true);
    expect(w.players[0].pop).toBe(0);
  });

  it("un avion en vol dont la base tombe se pose sur un autre aérodrome, ou s'écrase", () => {
    const w = arena(7, [2, 2]);
    const { field, planes } = base(w, ['fighter']);
    const other = built(w, 0, 'airfield', 40, 60);
    w.step([as(0, { t: 'move', units: [planes[0].id], x: 50, y: 50 })]);
    run(w, 5 * TPS);
    field.hp = 0;
    run(w, TPS);
    w.step([as(0, { t: 'stop', units: [planes[0].id] })]);
    run(w, 25 * TPS);
    expect(planes[0].landed && planes[0].home === other.id).toBe(true);
    w.step([as(0, { t: 'move', units: [planes[0].id], x: 50, y: 50 })]);
    run(w, 15 * TPS);
    other.hp = 0;
    run(w, 80 * TPS);
    expect(planes[0].hp).toBeLessThanOrEqual(0);
  });

  it("le radar voit loin et l'affichage reçoit munitions et altitude", () => {
    const w = arena(7, [2, 2]);
    built(w, 0, 'radar', 30, 50);
    const { planes } = base(w, ['bomber']);
    const raider = put(w, 1, 'bomber', 50, 52);
    run(w, 5);
    const s = takeSnapshot(w, 0, true);
    const ids = Array.from({ length: s.units.length / U_STRIDE }, (_, i) => s.units[i * U_STRIDE + U.id]);
    expect(ids).toContain(raider.id);
    expect(s.units[ids.indexOf(planes[0].id) * U_STRIDE + U.ammo]).toBe(1);
  });
});

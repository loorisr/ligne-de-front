import { describe, expect, it } from 'vitest';
import { BUILDINGS, FOB_RANGE, HQ_STEEL_TICKS, MEND_CREWS, MEND_HP, MEND_PERIOD, PIPE_RANGE, UNITS, sec, trainable } from '../src/sim/data';
import { canPlace } from '../src/sim/orders';
import { loadWorld, saveWorld } from '../src/sim/save';
import type { World } from '../src/sim/world';
import { arena, as, built, newWorld, put, run } from './helpers';

const TANK = BUILDINGS.fob.tank!;
const PARTS = BUILDINGS.fob.parts!;

/** Le QG du premier camp est en haut à gauche ; on construit loin de lui. */
const field = (ages: [2 | 3, 5] = [2, 5]): World => {
  const w = arena(7, ages);
  w.players[0].oil = w.players[0].steel = 1000;
  return w;
};
const until = (w: World, max: number, ok: () => boolean): number => {
  let n = 0;
  while (!ok() && n++ < max) w.step();
  return n;
};

describe('base avancée', () => {
  it('fait le plein des véhicules sur son propre réservoir, pas sur la réserve du camp', () => {
    const w = field();
    const b = built(w, 0, 'fob', 50, 50);
    expect([b.fuel, b.parts]).toEqual([TANK / 2, PARTS / 2]);
    const t = put(w, 0, 'medium', 55, 51);
    t.fuel = 0;
    run(w, 200);
    expect(t.fuel).toBeGreaterThan(UNITS.medium.engine!.range * 0.85);
    expect(w.players[0].oil).toBe(1000);
    expect(b.fuel).toBeLessThanOrEqual(TANK / 2 - 11);
    b.fuel = 0;
    t.fuel = 0;
    let told = false;
    for (let i = 0; i < 60; i++) {
      w.step();
      told ||= w.events.some((e) => e.t === 'notice' && e.code === 'noFuel' && e.kind === 'fob');
    }
    expect([t.fuel, told]).toEqual([0, true]);
  });

  it('répare quelques véhicules à la fois, contre des pièces', () => {
    const w = field();
    const b = built(w, 0, 'fob', 50, 50);
    const tanks = Array.from({ length: MEND_CREWS + 2 }, (_, i) => put(w, 0, 'medium', 48 + i * 1.6, 55));
    for (const t of tanks) t.hp = 100;
    run(w, MEND_PERIOD * 5);
    expect(tanks.reduce((n, t) => n + t.hp - 100, 0)).toBe(MEND_CREWS * MEND_HP * 5);
    expect(b.parts).toBe(PARTS / 2 - MEND_CREWS * 5);
    b.parts = 0;
    const hp = tanks.map((t) => t.hp);
    run(w, 100);
    expect(tanks.map((t) => t.hp)).toEqual(hp);
  });

  it("ne répare ni l'infanterie, ni un leurre, ni un char qui roule ou qui tire, ni un ennemi", () => {
    const w = field();
    built(w, 0, 'fob', 50, 50);
    const still = [put(w, 0, 'soldier', 49, 51), put(w, 0, 'dummy', 54.5, 51), put(w, 0, 'medium', 60, 51)];
    const foe = put(w, 1, 'truck', 51, 49);
    const gun = put(w, 0, 'medium', 51, 55);
    const target = put(w, 1, 'soldier', 51, 58.5);
    target.def = { ...target.def, hp: 1e6, weapon: null };
    target.hp = 1e6;
    for (const u of [...still, foe, gun]) u.hp = 20;
    foe.def = { ...foe.def, hp: 1e6 };
    run(w, 100);
    expect(still.map((u) => u.hp)).toEqual([20, 20, 20]);
    expect(foe.hp).toBeLessThanOrEqual(20);
    expect(gun.hp).toBeLessThan(20 + MEND_HP * 2);
  });

  it('se remplit seule près d’un derrick, goutte à goutte, et plus du tout si on le détruit', () => {
    const w = field();
    const d = built(w, 0, 'derrick', 40, 50);
    const near = built(w, 0, 'fob', 41 + PIPE_RANGE, 50);
    const far = built(w, 0, 'fob', 42 + PIPE_RANGE, 60);
    run(w, sec(20));
    expect([near.piped, far.piped]).toEqual([true, false]);
    expect(near.fuel).toBe(TANK / 2 + 20);
    expect(far.fuel).toBe(TANK / 2);
    d.hp = 0;
    run(w, sec(10));
    expect(near.piped).toBe(false);
    expect(near.fuel).toBeLessThanOrEqual(TANK / 2 + 21);
  });

  it('explose avec le carburant qui lui reste', () => {
    const hurt = (fuel: number): number => {
      const w = field();
      const b = built(w, 0, 'fob', 50, 50);
      const u = put(w, 0, 'soldier', 53.4, 51.5);
      b.fuel = fuel;
      b.hp = 0;
      run(w, 4);
      return u.def.hp - Math.max(0, u.hp);
    };
    expect(hurt(0)).toBe(0);
    expect(hurt(TANK)).toBeGreaterThan(20);
  });

  it('en mode test, ses stocks sont toujours pleins', () => {
    const w = field();
    w.players[0].free = true;
    const b = built(w, 0, 'fob', 50, 50);
    const t = put(w, 0, 'heavy', 55, 51);
    t.hp = 10;
    t.fuel = 0;
    run(w, 100);
    expect([b.fuel, b.parts]).toEqual([TANK, PARTS]);
    expect(t.hp).toBeGreaterThan(50);
    expect(t.fuel).toBeGreaterThan(0);
  });
});

describe('camions de ravitaillement', () => {
  it("posté à l'arrière, un camion-citerne livre seul la base avancée, puis revient se remplir", () => {
    const w = field();
    const hq = w.solid.find((b) => b.owner === 0)!;
    const b = built(w, 0, 'fob', 50, 50);
    b.fuel = 0;
    const c = put(w, 0, 'truck', hq.cx, hq.cy + 5);
    until(w, 3000, () => b.fuel >= 60);
    expect(b.fuel).toBeGreaterThanOrEqual(60);
    until(w, 3000, () => b.fuel >= TANK * 0.95);
    expect(b.fuel).toBeGreaterThanOrEqual(TANK * 0.95);
    expect(1000 - w.players[0].oil).toBeGreaterThanOrEqual(TANK - 60);
    run(w, 900);
    expect(Math.hypot(c.x - hq.cx, c.y - hq.cy)).toBeLessThan(10);
  });

  it('posté au front, il reste avec les troupes et se remplit à la base avancée', () => {
    const w = field();
    const b = built(w, 0, 'fob', 50, 50);
    b.fuel = TANK;
    const c = put(w, 0, 'truck', 58, 51);
    c.ammo = 0;
    run(w, 400);
    expect(c.ammo).toBe(60);
    expect(b.fuel).toBe(TANK - 60);
    // Il ne rend pas ce qu'il vient de prendre.
    run(w, 400);
    expect(b.fuel).toBe(TANK - 60);
    expect(Math.hypot(c.x - 58, c.y - 51)).toBeLessThan(2.5);
    expect(w.players[0].oil).toBe(1000);
  });

  it("le camion de pièces charge à l'arsenal, contre de l'acier, et livre la base avancée", () => {
    const w = field();
    built(w, 0, 'arsenal', 26, 40);
    const b = built(w, 0, 'fob', 50, 50);
    b.parts = 0;
    const c = put(w, 0, 'spares', 28, 45);
    c.ammo = 0;
    const n = until(w, 6000, () => b.parts >= PARTS);
    expect(n).toBeLessThan(6000);
    // Le quartier général rapporte un peu d'acier pendant ce temps.
    expect(1000 + w.tick / HQ_STEEL_TICKS - w.players[0].steel).toBeGreaterThanOrEqual(PARTS - 1);
    // Le camion-citerne et le camion de pièces ne se trompent pas de chargement.
    expect(b.fuel).toBe(TANK / 2);
  });

  it("la base avancée forme son camion de pièces, qui part vide chercher son chargement", () => {
    const w = field();
    built(w, 0, 'arsenal', 26, 40);
    const b = built(w, 0, 'fob', 50, 50);
    b.parts = 0;
    expect(trainable('arsenal', 5)).not.toContain('spares');
    w.step([as(0, { t: 'train', building: b.id, kind: 'spares' })]);
    until(w, 1000, () => w.units.some((u) => u.kind === 'spares'));
    const c = w.units.find((u) => u.kind === 'spares')!;
    expect(c.ammo).toBe(0);
    expect(until(w, 6000, () => b.parts >= 40)).toBeLessThan(6000);
  });

  it('un ordre de navette continue jusqu’à nouvel ordre ; prendre, une seule fois', () => {
    const w = field();
    const hq = w.solid.find((b) => b.owner === 0)!;
    const b = built(w, 0, 'fob', 50, 50);
    b.fuel = 0;
    const c = put(w, 0, 'truck', hq.cx + 10, hq.cy + 5);
    run(w, 1, [as(0, { t: 'supply', units: [c.id], building: b.id, give: true })]);
    until(w, 4000, () => b.fuel >= TANK);
    expect(b.fuel).toBe(TANK);
    expect(c.orders[0]?.k).toBe('supply');
    b.fuel = 40;
    until(w, 3000, () => b.fuel >= TANK);
    expect(b.fuel).toBe(TANK);
    const other = put(w, 0, 'truck', 55, 51);
    other.ammo = 0;
    run(w, 200, [as(0, { t: 'supply', units: [other.id], building: b.id, give: false })]);
    expect(other.ammo).toBe(60);
    expect(other.orders).toEqual([]);
  });

  it("refuse les ordres sans objet : un char, un bâtiment sans stock, l'ennemi", () => {
    const w = field();
    const b = built(w, 0, 'fob', 50, 50);
    const foe = built(w, 1, 'fob', 60, 50);
    const depot = built(w, 0, 'depot', 40, 60);
    const air = built(w, 0, 'airfield', 40, 40);
    const tank = put(w, 0, 'medium', 55, 55);
    const c = put(w, 0, 'truck', 56, 55);
    const s = put(w, 0, 'spares', 57, 55);
    const ask = (id: number, to: number, give: boolean): boolean => {
      const u = w.getUnit(id)!;
      u.orders.length = 0;
      w.step([as(0, { t: 'supply', units: [id], building: to, give })]);
      return u.orders.length > 0;
    };
    expect([ask(tank.id, b.id, true), ask(c.id, foe.id, true), ask(c.id, foe.id, false), ask(c.id, depot.id, true), ask(s.id, air.id, true), ask(s.id, depot.id, false)]).toEqual([false, false, false, false, false, false]);
    expect([ask(c.id, b.id, true), ask(c.id, depot.id, false), ask(c.id, air.id, true), ask(s.id, b.id, true)]).toEqual([true, true, true, true]);
  });

  it("n'approche pas d'une base sous le feu", () => {
    const w = field();
    const hq = w.solid.find((b) => b.owner === 0)!;
    const b = built(w, 0, 'fob', 50, 50);
    b.fuel = 0;
    b.hp = 1e7;
    put(w, 1, 'heavy', 51, 46);
    const c = put(w, 0, 'truck', hq.cx, hq.cy + 5);
    run(w, 600);
    expect(b.fuel).toBe(0);
    expect(Math.hypot(c.x - hq.cx, c.y - hq.cy)).toBeLessThan(10);
  });
});

describe('réservoir des aérodromes', () => {
  it('un avion fait le plein sur le réservoir de sa base, et attend un camion quand il est vide', () => {
    const w = field();
    const a = built(w, 0, 'airfield', 50, 50);
    run(w, 1, [as(0, { t: 'train', building: a.id, kind: 'fighter' })]);
    until(w, 2000, () => w.units.some((u) => u.kind === 'fighter'));
    const f = w.units.find((u) => u.kind === 'fighter')!;
    const land = (): void => {
      f.fuel = 0;
      f.ammo = 0;
      f.rearm = 5;
    };
    const oil = w.players[0].oil;
    land();
    run(w, 10);
    expect(f.fuel).toBe(f.def.flight!.fuel);
    expect(a.fuel).toBe(BUILDINGS.airfield.tank! / 2 - 8);
    expect(w.players[0].oil).toBe(oil);
    a.fuel = 3;
    land();
    run(w, 40);
    expect([f.dry, f.fuel]).toEqual([true, 0]);
    const c = put(w, 0, 'truck', 57, 52);
    run(w, 200, [as(0, { t: 'supply', units: [c.id], building: a.id, give: true })]);
    expect(f.dry).toBe(false);
    expect(f.fuel).toBeGreaterThan(0);
  });

  it('une ancienne sauvegarde, sans stocks, reprend avec un demi-réservoir ; une nouvelle est exacte', () => {
    const w = newWorld(9, [null, 'hard'], [3, 5]);
    const hq = w.solid.find((b) => b.owner === 0)!;
    const spot = (kind: 'airfield' | 'fob', from: number): ReturnType<typeof built> => {
      for (let y = hq.ty - 14; y < hq.ty + 14; y++) for (let x = hq.tx + from; x < hq.tx + 40; x++) if (canPlace(w, 0, kind, x, y)) return built(w, 0, kind, x, y);
      throw new Error('pas de place');
    };
    w.players[0].vis.fill(1);
    const a = spot('airfield', 6);
    const b = spot('fob', 14);
    a.fuel = 0;
    b.fuel = 12;
    b.parts = 7;
    const c = put(w, 0, 'truck', b.cx, b.cy + 3);
    w.step([as(0, { t: 'supply', units: [c.id], building: b.id, give: true })]);
    const s = JSON.parse(JSON.stringify(saveWorld(w)));
    const v = loadWorld(s);
    for (let i = 0; i < 400; i++) {
      w.step();
      v.step();
      expect(v.hash()).toBe(w.hash());
    }
    const old = JSON.parse(JSON.stringify(s));
    for (const x of old.buildings) delete x[5].fuel;
    expect(loadWorld(old).getBuilding(a.id)!.fuel).toBe(BUILDINGS.airfield.tank! / 2);
  });

  it('portée de service plus large que celle d’un dépôt', () => expect(FOB_RANGE).toBeGreaterThan(3));
});

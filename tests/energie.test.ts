import { describe, expect, it } from 'vitest';
import { BUILDINGS, OIL_TICKS, UNITS } from '../src/sim/data';
import { loadWorld, saveWorld } from '../src/sim/save';
import { running } from '../src/sim/supply';
import { canSee } from '../src/sim/visibility';
import { arena, as, built, newWorld, put, run } from './helpers';

const seen = (w: ReturnType<typeof arena>, code: string): boolean => w.events.some((e) => e.t === 'notice' && e.code === code);

describe('carburant des véhicules', () => {
  it('un véhicule qui roule vide son réservoir, puis se traîne', () => {
    const w = arena(7, [2, 5]);
    const t = put(w, 0, 'medium', 30, 48);
    const full = UNITS.medium.engine!.range;
    expect(t.fuel).toBe(full);
    run(w, 200, [as(0, { t: 'move', units: [t.id], x: 70, y: 48 })]);
    const moved = t.x - 30;
    expect(moved).toBeGreaterThan(15);
    expect(full - t.fuel).toBeCloseTo(moved, 0);
    t.fuel = 0.05;
    const x0 = t.x;
    let warned = false;
    for (let i = 0; i < 100; i++) {
      w.step();
      warned ||= seen(w, 'dryTank');
    }
    expect(warned).toBe(true);
    expect(t.x - x0).toBeGreaterThan(1.5);
    expect(t.x - x0).toBeLessThan(5);
  });

  it("le char de 1914 et l'infanterie n'ont pas de réservoir", () => {
    const w = arena(7, [1, 5]);
    const t = put(w, 0, 'tank', 30, 48);
    run(w, 100, [as(0, { t: 'move', units: [t.id], x: 60, y: 48 })]);
    expect(t.fuel).toBe(0);
    expect(t.x).toBeGreaterThan(35);
  });

  it('le plein se fait près du quartier général, au prix du pétrole', () => {
    const w = arena(7, [2, 5]);
    const hq = w.solid.find((b) => b.owner === 0)!;
    const t = put(w, 0, 'medium', hq.tx + hq.def.w + 1.5, hq.cy);
    t.fuel = 0;
    w.players[0].oil = 100;
    run(w, 200);
    expect(t.fuel).toBeGreaterThan(UNITS.medium.engine!.range * 0.85);
    expect(100 - w.players[0].oil).toBeGreaterThanOrEqual(11);
    expect(100 - w.players[0].oil).toBeLessThanOrEqual(12);
    t.fuel = 0;
    w.players[0].oil = 0;
    run(w, 100);
    expect(t.fuel).toBe(0);
  });
});

describe('camion-citerne', () => {
  it('va seul servir un véhicule à sec, puis revient à son poste', () => {
    const w = arena(7, [2, 5]);
    const t = put(w, 0, 'medium', 48, 40);
    const c = put(w, 0, 'truck', 48, 54);
    t.fuel = 0;
    w.players[0].oil = 0;
    run(w, 420);
    expect(t.fuel).toBeGreaterThan(UNITS.medium.engine!.range * 0.85);
    expect(c.ammo).toBeLessThan(UNITS.truck.tanker!);
    expect(c.ammo).toBeGreaterThanOrEqual(UNITS.truck.tanker! - 12);
    run(w, 200);
    expect(Math.abs(c.y - 54)).toBeLessThan(2.2);
  });

  it("tient sa position si on le demande, et sert quand même ce qui passe à côté", () => {
    const w = arena(7, [2, 5]);
    const c = put(w, 0, 'truck', 48, 54);
    const far = put(w, 0, 'medium', 48, 40);
    const near = put(w, 0, 'medium', 49.5, 54);
    far.fuel = near.fuel = 0;
    run(w, 200, [as(0, { t: 'hold', units: [c.id] })]);
    expect(Math.abs(c.y - 54)).toBeLessThan(0.5);
    expect(near.fuel).toBeGreaterThan(80);
    expect(far.fuel).toBe(0);
  });

  it('presque vide, il rentre se remplir', () => {
    const w = arena(7, [2, 5]);
    const hq = w.solid.find((b) => b.owner === 0)!;
    const c = put(w, 0, 'truck', hq.cx + 14, hq.cy);
    c.ammo = 2;
    w.players[0].oil = 200;
    run(w, 700);
    expect(c.ammo).toBe(60);
    expect(w.players[0].oil).toBe(142);
    expect(c.returning).toBe(false);
  });

  it("n'approche pas d'un véhicule sous le feu", () => {
    const w = arena(7, [2, 5]);
    const t = put(w, 0, 'medium', 48, 40);
    const c = put(w, 0, 'truck', 48, 56);
    put(w, 1, 'heavy', 48, 35);
    t.fuel = 0;
    t.hp = t.def.hp = 1e6 as never;
    run(w, 120);
    expect(c.y).toBeGreaterThan(54);
    t.def.hp = 600 as never;
  });

  it('explose avec ce qu’il transporte, amis compris', () => {
    const w = arena(7, [2, 5]);
    const c = put(w, 0, 'truck', 48, 48);
    const friend = put(w, 0, 'soldier', 49, 48);
    const foe = put(w, 1, 'soldier', 47, 48);
    const h = friend.hp;
    c.hp = 0;
    run(w, 3);
    expect(friend.hp).toBeLessThan(h);
    expect(foe.hp).toBeLessThan(h);
    expect(w.players[0].stats.kills).toBe(0);
    const e = put(w, 0, 'truck', 60, 60);
    const by = put(w, 0, 'soldier', 61, 60);
    e.ammo = 0;
    e.hp = 0;
    run(w, 3);
    expect(by.hp).toBe(by.def.hp);
  });
});

describe('raffinerie et centrale', () => {
  it('la raffinerie donne moitié plus de pétrole à trois derricks', () => {
    const gain = (refinery: boolean): number => {
      const w = arena(7, [2, 5]);
      for (let i = 0; i < 4; i++) built(w, 0, 'derrick', 30 + i * 4, 60);
      if (refinery) built(w, 0, 'refinery', 40, 40);
      const before = w.players[0].oil;
      run(w, OIL_TICKS[2] * 40);
      return w.players[0].oil - before;
    };
    expect(gain(false)).toBe(160);
    expect(gain(true)).toBe(220);
  });

  it("sans courant, le dernier construit s'éteint ; une centrale le rallume", () => {
    const w = arena(7, [4, 5]);
    const radar = built(w, 0, 'radar', 40, 40);
    const sat = built(w, 0, 'satellite', 50, 40);
    sat.charge = 100;
    let warned = false;
    for (let i = 0; i < 40; i++) {
      w.step();
      warned ||= seen(w, 'noPower');
    }
    expect(warned).toBe(true);
    expect(running(radar)).toBe(true);
    expect(running(sat)).toBe(false);
    expect(sat.charge).toBeGreaterThan(85);
    sat.charge = 0;
    w.players[0].oil = 500;
    w.step([as(0, { t: 'power', building: sat.id, x: 60, y: 60 })]);
    expect(w.scans.length).toBe(0);
    built(w, 0, 'powerplant', 60, 40);
    run(w, 12);
    expect(running(sat)).toBe(true);
    w.step([as(0, { t: 'power', building: sat.id, x: 60, y: 60 })]);
    expect(w.scans.length).toBe(1);
  });

  it('détruire la centrale aveugle le radar et fait taire les missiles', () => {
    const w = arena(7, [3, 5]);
    built(w, 0, 'refinery', 34, 60);
    const plant = built(w, 0, 'powerplant', 30, 40);
    built(w, 0, 'refinery', 34, 66);
    const radar = built(w, 0, 'radar', 48, 48);
    const sam = built(w, 0, 'sam', 52, 48);
    const far = put(w, 1, 'assault', 49, 65);
    w.players[0].vis.fill(1);
    run(w, 20);
    expect(canSee(w, 0, far)).toBe(true);
    plant.hp = 0;
    run(w, 20);
    expect(running(radar)).toBe(false);
    expect(running(sam)).toBe(false);
    expect(canSee(w, 0, far)).toBe(false);
    const jet = put(w, 1, 'mig', 53, 42);
    run(w, 60);
    expect(jet.hp).toBe(jet.def.hp);
  });

  it("le courant en trop accélère l'arsenal, sans jamais priver le radar", () => {
    const time = (plant: boolean): number => {
      const w = arena(7, [3, 5]);
      const a = built(w, 0, 'arsenal', 40, 40);
      built(w, 0, 'radar', 48, 40);
      built(w, 0, 'refinery', 48, 50);
      if (plant) built(w, 0, 'powerplant', 30, 40);
      w.players[0].steel = w.players[0].oil = 5000;
      w.step([as(0, { t: 'train', building: a.id, kind: 'tank60' })]);
      let n = 1;
      while (!w.units.some((u) => u.kind === 'tank60') && n < 5000) {
        w.step();
        n++;
      }
      expect(w.solid.filter((b) => b.kind === 'radar' || b.kind === 'refinery').every(running)).toBe(true);
      return n;
    };
    const slow = time(false);
    const fast = time(true);
    expect(fast / slow).toBeGreaterThan(0.77);
    expect(fast / slow).toBeLessThan(0.83);
  });

  it('en mode test, tout est alimenté', () => {
    const w = arena(7, [5, 5]);
    w.players[0].free = true;
    const all = (['radar', 'satellite', 'silo', 'dronepad', 'jamtower', 'sam'] as const).map((k, i) => built(w, 0, k, 20 + i * 6, 40));
    run(w, 20);
    expect(all.every(running)).toBe(true);
  });

  it('une partie rechargée continue à l’identique, camions et courant compris', () => {
    const w = newWorld(9, [null, 'hard'], [3, 5]);
    const hq = w.solid.find((b) => b.owner === 0)!;
    for (const kind of ['radar', 'refinery', 'sam'] as const) {
      const { w: bw, h: bh } = BUILDINGS[kind];
      place: for (let y = hq.ty - 12; y < hq.ty + 16; y++) {
        for (let x = hq.tx - 12; x < hq.tx + 16; x++) {
          let ok = true;
          for (let dy = -1; dy <= bh; dy++) for (let dx = -1; dx <= bw; dx++) ok &&= w.map.free(x + dx, y + dy);
          if (!ok) continue;
          built(w, 0, kind, x, y);
          break place;
        }
      }
    }
    const t = put(w, 0, 'tank60', hq.cx + 9, hq.cy + 9);
    t.fuel = 10;
    put(w, 0, 'truck', hq.cx + 5, hq.cy + 5);
    w.players[0].oil = 300;
    run(w, 777);
    expect(w.solid.filter((b) => b.owner === 0 && !running(b)).length).toBe(1);
    const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    for (let i = 0; i < 900; i++) {
      w.step();
      copy.step();
      if (w.hash() !== copy.hash()) throw new Error(`écart au tic ${i}`);
    }
    expect(copy.hash()).toBe(w.hash());
  });
});

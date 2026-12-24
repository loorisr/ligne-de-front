import { describe, expect, it } from 'vitest';
import { ABM_LEAD, ABM_MAX, ABM_RELOAD, BUILDINGS, FALLOUT_TICKS, ICBM_FLIGHT, ICBM_GLOW, UNITS, sec, type AgeId, type BuildingKind } from '../src/sim/data';
import { ICBM_RADIUS } from '../src/sim/icbm';
import { loadWorld, saveWorld } from '../src/sim/save';
import { takeSnapshot } from '../src/sim/snapshot';
import type { Building } from '../src/sim/entities';
import type { PlayerCommand, SimEvent } from '../src/sim/types';
import { World } from '../src/sim/world';
import { as, put, run } from './helpers';

/** Terrain nu, camps riches, missiles autorisés. Les QG sont dans les coins. */
function field(n = 2, over: Partial<World['config']> = {}, ages: [AgeId, AgeId] = [3, 5]): World {
  const w = new World({ seed: 7, size: 96, ages, icbm: true, players: Array.from({ length: n }, (_, i) => ({ name: `J${i}`, color: i, ai: null })), ...over });
  w.units.length = 0;
  w.map.terrain.fill(0);
  w.map.version++;
  for (const p of w.players) {
    p.pop = 0;
    p.vis.fill(1);
    p.steel = p.oil = 5000;
  }
  return w;
}

/** Du tic du tir, compris, à l'impact. */
const ARRIVE = ICBM_FLIGHT + 1;

const build = (w: World, owner: number, kind: BuildingKind, x: number, y: number): Building => w.addBuilding(owner, kind, x, y, true);

/** Silo alimenté et armé, à l'écart des bases. */
function silo(w: World, owner: number, x: number, y: number): Building {
  build(w, owner, 'powerplant', x, y + 4);
  const b = build(w, owner, 'icbm', x, y);
  w.settle();
  return b;
}

const fire = (b: Building, x: number, y: number): PlayerCommand => as(b.owner, { t: 'power', building: b.id, x, y });

/** Avance jusqu'au bout et garde tous les événements. */
function watch(w: World, ticks: number, cmds: PlayerCommand[] = []): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    w.step(i === 0 ? cmds : []);
    all.push(...w.events);
  }
  return all;
}
const stages = (all: SimEvent[]): string[] => all.flatMap((e) => (e.t === 'icbm' ? [e.stage] : []));

describe('silo', () => {
  it("n'existe que si la partie l'autorise, et un seul par camp", () => {
    for (const icbm of [false, true]) {
      const w = field(2, { icbm });
      build(w, 0, 'powerplant', 40, 44);
      const u = put(w, 0, 'worker', 38, 40);
      const all = watch(w, 3, [as(0, { t: 'build', units: [u.id], kind: 'icbm', tiles: [[40, 40]] })]);
      expect(w.solid.some((b) => b.kind === 'icbm')).toBe(icbm);
      expect(all.some((e) => e.t === 'silo' && e.stage === 'start')).toBe(icbm);
      if (!icbm) continue;
      const more = watch(w, 2, [as(0, { t: 'build', units: [u.id], kind: 'icbm', tiles: [[50, 40]] })]);
      expect(w.solid.filter((b) => b.kind === 'icbm')).toHaveLength(1);
      expect(more.some((e) => e.t === 'notice' && e.code === 'siloLimit')).toBe(true);
    }
  });

  it('son chantier, son emplacement et son missile sont connus de tous', () => {
    const w = field();
    build(w, 0, 'powerplant', 20, 44);
    const crew = [0, 1, 2, 3, 4, 5].map((i) => put(w, 0, 'worker', 18, 38 + i).id);
    run(w, sec(10), [as(0, { t: 'build', units: crew, kind: 'icbm', tiles: [[20, 40]] })]);
    const seen = takeSnapshot(w, 1, false);
    expect(seen.silos).toHaveLength(1);
    expect(seen.silos[0]).toMatchObject({ owner: 0, x: 21.5, y: 41.5 });
    expect(seen.silos[0].built).toBeGreaterThan(0);
    expect(seen.silos[0].built).toBeLessThan(1);
    // Mais pas le bâtiment lui-même.
    expect(w.players[1].vis[41 * 96 + 21]).toBe(1);
    const all = watch(w, sec(260));
    expect(all.some((e) => e.t === 'silo' && e.stage === 'armed')).toBe(true);
    expect(takeSnapshot(w, 1, false).silos[0]).toMatchObject({ built: 1, wait: 0 });
    w.solid.find((b) => b.kind === 'icbm')!.hp = 0;
    expect(watch(w, 2).some((e) => e.t === 'silo' && e.stage === 'lost')).toBe(true);
  });

  it('sans courant ou en recharge, le missile ne part pas', () => {
    const w = field();
    // Le courant se répartit dans l'ordre de construction.
    build(w, 0, 'sam', 14, 40);
    build(w, 0, 'radar', 14, 44);
    build(w, 0, 'jamtower', 14, 48);
    const b = build(w, 0, 'icbm', 20, 40);
    run(w, 21);
    run(w, 1, [fire(b, 70, 20)]);
    expect(w.strikes).toHaveLength(0);
    build(w, 0, 'powerplant', 20, 50);
    build(w, 0, 'powerplant', 24, 50);
    run(w, 11);
    run(w, 1, [fire(b, 70, 20)]);
    expect(w.strikes).toHaveLength(1);
    run(w, 1, [fire(b, 60, 20)]);
    expect(w.strikes).toHaveLength(1);
  });
});

describe('tir', () => {
  it("tout le monde est prévenu quarante secondes avant l'impact, puis la zone est rasée", () => {
    const w = field();
    const b = silo(w, 0, 20, 60);
    const shop = build(w, 1, 'barracks', 60, 40);
    const edge = build(w, 1, 'barracks', 69, 40);
    const out = build(w, 1, 'barracks', 74, 40);
    const tank = put(w, 1, 'tank60', 62, 44);
    const mine = put(w, 0, 'tank60', 60, 38);
    const safe = put(w, 1, 'tank60', 62, 53);
    const first = watch(w, 1, [fire(b, 61.5, 41.5)]);
    expect(first.some((e) => e.t === 'icbm' && e.stage === 'launch')).toBe(true);
    expect(b.charge).toBeGreaterThan(BUILDINGS.icbm.power!.cooldown - 2);
    const view = takeSnapshot(w, 1, false).strikes[0];
    expect(view).toMatchObject({ owner: 0, x: 61.5, y: 41.5, r: ICBM_RADIUS, met: false });
    expect(view.left).toBe(ICBM_FLIGHT);
    // Le silo peut tomber : le missile est déjà parti.
    b.hp = 0;
    run(w, ICBM_FLIGHT - 1);
    expect(shop.hp).toBe(shop.def.hp);
    const end = watch(w, 1);
    expect(stages(end)).toEqual(['hit']);
    expect(w.getEntity(shop.id)).toBeNull();
    expect(w.getEntity(tank.id)).toBeNull();
    // Il ne choisit pas ses victimes.
    expect(w.getEntity(mine.id)).toBeNull();
    expect(edge.hp).toBeGreaterThan(0);
    expect(edge.hp).toBeLessThan(edge.def.hp);
    expect(out.hp).toBe(out.def.hp);
    expect(safe.hp).toBe(safe.def.hp);
  });

  it("un quartier général survit à un missile, pas à deux", () => {
    const w = field();
    const a = silo(w, 0, 20, 60);
    const hq = w.solid.find((x) => x.owner === 1 && x.kind === 'hq')!;
    build(w, 1, 'barracks', 60, 40);
    for (const alive of [true, false]) {
      a.charge = 0;
      run(w, ARRIVE, [fire(a, hq.cx, hq.cy)]);
      expect(hq.hp > 0).toBe(alive);
    }
  });

  it("l'infanterie enterrée survit bien mieux", () => {
    const w = field();
    const b = silo(w, 0, 20, 60);
    build(w, 1, 'trench', 66, 40);
    const deep = put(w, 1, 'assault', 66.5, 40.5);
    const bare = put(w, 1, 'assault', 66.5, 42.5);
    run(w, ARRIVE - 1, [fire(b, 61, 40)]);
    deep.hp = bare.hp = UNITS.assault.hp;
    run(w, 1);
    expect(bare.hp).toBeLessThanOrEqual(0);
    expect(deep.hp).toBeGreaterThan(0);
  });

  it('la zone reste dangereuse une minute, sauf pour les robots, et se voit de partout au début', () => {
    const w = field(2, {}, [5, 5]);
    const b = silo(w, 0, 20, 60);
    run(w, ARRIVE, [fire(b, 50, 30)]);
    expect(w.fallout).toHaveLength(1);
    const man = put(w, 1, 'trooper', 50, 30);
    const tank = put(w, 1, 'mbt', 52, 30);
    const bot = put(w, 1, 'robot', 48, 30);
    for (const u of [man, tank, bot]) u.hold = true;
    const all = watch(w, sec(10));
    expect(w.players[1].vis[30 * 96 + 50]).toBe(2);
    expect(man.hp).toBeLessThan(man.def.hp - 15);
    expect(tank.hp).toBeLessThan(tank.def.hp);
    expect(tank.def.hp - tank.hp).toBeLessThan(man.def.hp - man.hp);
    expect(bot.hp).toBe(bot.def.hp);
    expect(all.filter((e) => e.t === 'notice' && e.code === 'fallout' && e.player === 1)).toHaveLength(1);
    expect(ICBM_GLOW).toBeLessThan(sec(10));
    run(w, FALLOUT_TICKS);
    expect(w.fallout).toHaveLength(0);
  });

  it('deux camps détruits au même instant : personne ne gagne', () => {
    const w = field();
    for (const b of w.solid) b.hp = 1;
    const a = silo(w, 0, 20, 60);
    const c = silo(w, 1, 70, 60);
    const [h0, h1] = [0, 1].map((p) => w.solid.find((b) => b.owner === p && b.kind === 'hq')!);
    run(w, ICBM_FLIGHT + 25, [fire(a, h1.cx, h1.cy), fire(c, h0.cx, h0.cy)]);
    expect(w.over).toBe(true);
    expect(w.winners).toEqual([]);
  });
});

describe('batterie antimissile', () => {
  it('arrête un missile qui vise sous sa couverture, puis recharge', () => {
    const w = field(3);
    const a = silo(w, 0, 20, 60);
    const c = silo(w, 2, 30, 70);
    build(w, 1, 'powerplant', 80, 60);
    const abm = build(w, 1, 'abm', 66, 40);
    const shop = build(w, 1, 'barracks', 58, 40);
    const all = watch(w, ARRIVE, [fire(a, 59, 41)]);
    expect(all.some((e) => e.t === 'abm' && e.owner === 1 && e.ticks === ABM_LEAD)).toBe(true);
    expect(stages(all)).toEqual(['launch', 'stopped']);
    expect(shop.hp).toBe(shop.def.hp);
    expect(w.fallout).toHaveLength(0);
    expect(abm.charge).toBeGreaterThan(ABM_RELOAD - sec(5));
    // Un second missile aussitôt après passe.
    expect(stages(watch(w, ARRIVE, [fire(c, 59, 41)]))).toEqual(['launch', 'hit']);
    expect(w.getEntity(shop.id)).toBeNull();
  });

  it('hors de portée, sans courant ou sabotée, elle laisse passer', () => {
    for (const how of ['far', 'dark', 'sabotage'] as const) {
      const w = field();
      const a = silo(w, 0, 20, 60);
      if (how !== 'dark') build(w, 1, 'powerplant', 80, 60);
      else for (let i = 0; i < 2; i++) build(w, 1, 'sam', 80, 50 + i * 4);
      const abm = build(w, 1, 'abm', how === 'far' ? 76 : 66, 40);
      if (how === 'sabotage') abm.sabotage = ICBM_FLIGHT * 2;
      expect(stages(watch(w, ARRIVE, [fire(a, 59, 41)]))).toEqual(['launch', 'hit']);
    }
  });

  it(`pas plus de ${ABM_MAX} par camp`, () => {
    const w = field();
    build(w, 0, 'arsenal', 30, 60);
    const u = put(w, 0, 'worker', 40, 40);
    const all = watch(w, 4, []);
    for (let i = 0; i <= ABM_MAX; i++) all.push(...watch(w, 1, [as(0, { t: 'build', units: [u.id], kind: 'abm', tiles: [[40 + i * 4, 44]] })]));
    expect(w.solid.filter((b) => b.kind === 'abm')).toHaveLength(ABM_MAX);
    expect(all.some((e) => e.t === 'notice' && e.code === 'abmLimit')).toBe(true);
  });
});

describe('conséquences', () => {
  const pact = (w: World, a: number, b: number, kind: 'ally' | 'truce'): void => run(w, 1, [as(a, { t: 'diplo', to: b, act: kind }), as(b, { t: 'diplo', to: a, act: kind })]);

  it('tirer sans avoir été visé rompt tous ses accords et ternit sa réputation', () => {
    const w = field(4, { diplomacy: true });
    const a = silo(w, 0, 20, 60);
    build(w, 2, 'barracks', 46, 30);
    pact(w, 0, 1, 'ally');
    pact(w, 0, 3, 'truce');
    expect(w.isAlly(0, 1)).toBe(true);
    const all = watch(w, 2, [fire(a, 47, 31)]);
    expect(all.filter((e) => e.t === 'breach').map((e) => (e.t === 'breach' ? [e.from, e.to] : []))).toEqual([[1, 0], [3, 0]]);
    expect(w.diplomacy.betrayals).toEqual([1, 0, 0, 0]);
    expect(w.diplomacy.firsts).toEqual([1, 0, 0, 0]);
    run(w, ICBM_FLIGHT);
    expect(w.isEnemy(0, 1)).toBe(true);
    expect(w.isEnemy(0, 3)).toBe(true);
  });

  it('la riposte ne coûte rien, même pour un allié de la victime', () => {
    const w = field(4, { diplomacy: true });
    const a = silo(w, 0, 20, 60);
    const b = silo(w, 1, 60, 70);
    const c = silo(w, 2, 40, 80);
    build(w, 0, 'barracks', 46, 30);
    build(w, 1, 'barracks', 70, 30);
    pact(w, 1, 2, 'ally');
    pact(w, 1, 3, 'truce');
    run(w, 5, [fire(a, 71, 31)]);
    run(w, 5, [fire(b, 47, 31)]);
    run(w, 5, [fire(c, 47, 31)]);
    expect(w.strikes.map((s) => s.first)).toEqual([true, false, false]);
    expect(w.isAlly(1, 2)).toBe(true);
    expect(w.relation(1, 3)).toBe('neutral');
    expect(w.diplomacy.betrayals).toEqual([0, 0, 0, 0]);
    // Viser quelqu'un d'autre, en revanche, reste une première frappe.
    b.charge = 0;
    build(w, 3, 'barracks', 30, 20);
    run(w, 2, [fire(b, 31, 21)]);
    expect(w.strikes.at(-1)!.first).toBe(true);
    expect(w.diplomacy.betrayals[1]).toBe(1);
  });
});

it('sauvegarde : un missile en vol et des retombées reprennent à l’identique', () => {
  const w = field(2, {}, [3, 5]);
  const a = silo(w, 0, 20, 60);
  const c = silo(w, 1, 70, 70);
  for (let i = 0; i < 6; i++) put(w, 1, 'assault', 50 + i, 31);
  run(w, ICBM_FLIGHT + sec(5), [fire(a, 50, 30)]);
  put(w, 1, 'tank60', 50, 31);
  run(w, sec(5), [fire(c, 40, 40)]);
  const back = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
  expect(back.strikes).toHaveLength(1);
  expect(back.fallout).toHaveLength(1);
  run(w, sec(60));
  run(back, sec(60));
  expect(back.hash()).toBe(w.hash());
  expect(back.diplomacy.strikes).toEqual(w.diplomacy.strikes);
});

describe("l'IA face au missile", () => {
  /** Le camp 1 est tenu par l'IA difficile, seule à penser, et connaît toute la carte. */
  function match(steel = 0): World {
    const w = new World({ seed: 7, size: 96, ages: [4, 4], icbm: true, players: [{ name: 'J0', color: 0, ai: null }, { name: 'J1', color: 1, ai: 'hard' }] });
    for (const p of w.players) {
      p.vis.fill(2);
      p.steel = p.oil = steel;
    }
    return w;
  }
  const hq = (w: World, owner: number): Building => w.solid.find((b) => b.kind === 'hq' && b.owner === owner)!;
  /** Silo prêt à tirer, avec sa centrale, au large de sa base. */
  function armed(w: World, owner: number): Building {
    const h = hq(w, owner);
    const at = (d: number): [number, number] => w.map.nearestFree(h.cx + (h.cx < w.map.size / 2 ? d : -d), h.cy)!;
    const plant = at(8);
    w.addBuilding(owner, 'powerplant', plant[0], plant[1], true);
    const site = at(12);
    const b = w.addBuilding(owner, 'icbm', site[0], site[1], true);
    b.charge = 0;
    w.settle();
    return b;
  }

  it('évacue la zone visée avant l’impact', () => {
    const w = match();
    const h = hq(w, 1);
    const count = (): number => w.units.filter((u) => u.owner === 1 && !u.def.flight && Math.hypot(u.x - h.cx, u.y - h.cy) < ICBM_RADIUS).length;
    run(w, sec(5));
    const b = armed(w, 0);
    expect(count()).toBeGreaterThan(5);
    run(w, ICBM_FLIGHT - 5, [fire(b, h.cx, h.cy)]);
    expect(w.strikes).toHaveLength(1);
    expect(count()).toBeLessThanOrEqual(1);
  });

  it('riposte pendant que le missile est encore en vol', () => {
    const w = match();
    armed(w, 1);
    const b = armed(w, 0);
    const h = hq(w, 1);
    run(w, sec(3));
    expect(w.strikes).toHaveLength(0);
    run(w, sec(20), [fire(b, h.cx, h.cy)]);
    expect(w.strikes.map((s) => s.owner)).toEqual([0, 1]);
  });

  it("n'ouvre le feu que si personne ne peut lui répondre", () => {
    for (const rival of [false, true]) {
      const w = match();
      armed(w, 1);
      if (rival) armed(w, 0);
      const h = hq(w, 0);
      w.addBuilding(0, 'arsenal', ...(w.map.nearestFree(h.cx, h.cy + 5) as [number, number]), true);
      w.addBuilding(0, 'barracks', ...(w.map.nearestFree(h.cx, h.cy - 6) as [number, number]), true);
      w.addBuilding(0, 'powerplant', ...(w.map.nearestFree(h.cx - 6, h.cy) as [number, number]), true);
      // Il a déjà reconnu la base adverse, assez fournie pour mériter le missile.
      for (const b of w.solid) if (b.owner === 0) w.brains[0]['known'].set(b.id, { x: b.cx, y: b.cy, owner: 0, kind: b.kind });
      const all = watch(w, sec(60));
      expect(stages(all).includes('launch')).toBe(!rival);
    }
  });

  it('bâtit une batterie antimissile quand un silo est annoncé', () => {
    const w = match(3000);
    armed(w, 0);
    let done = false;
    for (let i = 0; i < sec(240) && !done; i++) {
      w.step();
      done = w.solid.some((b) => b.owner === 1 && b.kind === 'abm');
    }
    expect(done).toBe(true);
  });
});

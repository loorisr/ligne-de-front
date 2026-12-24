import { describe, expect, it } from 'vitest';
import { BUILDING_KINDS, TECH_IDS, TECHS, techsAt, trainable, UNITS, type AgeId, type TechId } from '../src/sim/data';
import { loadWorld, saveWorld } from '../src/sim/save';
import { arena, as, built, put, run } from './helpers';

const level = (w: ReturnType<typeof arena>, player: number, tech: TechId): number => w.players[player].tech[tech] ?? 0;

/** Coups reçus par une cible immobile pendant ce temps. */
function hurt(attacker: 'rifle' | 'gun' | 'medium', target: 'rifle' | 'heavy', tech: Partial<Record<TechId, number>>, side: 0 | 1): number {
  const w = arena(7, [2, 5]);
  w.players[side].tech = tech;
  const a = put(w, 0, attacker, 40, 48);
  const t = put(w, 1, target, attacker === 'gun' ? 48 : 44, 48);
  t.hp = 100000;
  t.def = { ...t.def, weapon: null };
  run(w, 300, [as(0, { t: 'attack', units: [a.id], target: t.id })]);
  return 100000 - t.hp;
}

describe('améliorations à rechercher', () => {
  it("chaque amélioration a sa place dans un bâtiment, et les boutons tiennent dans la grille", () => {
    for (const t of TECH_IDS) expect(TECHS[t].levels.map((l) => l.age)).toEqual([1, 2, 4]);
    for (const k of BUILDING_KINDS) {
      expect(techsAt(k).length).toBeLessThanOrEqual(3);
      // La troisième rangée est réservée aux améliorations.
      if (techsAt(k).length > 0) for (const age of [1, 2, 3, 4, 5] as AgeId[]) expect(trainable(k, age).length, `${k} à l'âge ${age}`).toBeLessThanOrEqual(8);
    }
  });

  it("l'étude se paie, prend du temps, puis ouvre le niveau suivant quand l'âge le permet", () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 0, 'barracks', 40, 40);
    w.players[0].steel = 1000;
    w.players[0].oil = 500;
    const [first, second] = TECHS.arms.levels;
    run(w, 1, [as(0, { t: 'study', building: b.id, tech: 'arms' })]);
    expect(w.players[0].steel).toBeGreaterThanOrEqual(1000 - first.cost.steel);
    expect(w.players[0].steel).toBeLessThan(1000);
    expect(b.study).toBe('arms');
    run(w, first.time - 2);
    expect(level(w, 0, 'arms')).toBe(0);
    let told = false;
    for (let i = 0; i < 3; i++) {
      w.step();
      told ||= w.events.some((e) => e.t === 'tech' && e.player === 0 && e.tech === 'arms' && e.level === 1);
    }
    expect(told).toBe(true);
    expect(level(w, 0, 'arms')).toBe(1);
    expect(b.study).toBe(null);
    // Le deuxième niveau attend la Guerre mécanisée.
    run(w, 1, [as(0, { t: 'study', building: b.id, tech: 'arms' })]);
    expect(b.study).toBe(null);
    w.players[0].age = 2;
    run(w, second.time + 1, [as(0, { t: 'study', building: b.id, tech: 'arms' })]);
    expect(level(w, 0, 'arms')).toBe(2);
  });

  it('refuse ce qui ne se fait pas ici, deux études à la fois, et rembourse une étude annulée', () => {
    const w = arena(7, [1, 5]);
    const a = built(w, 0, 'barracks', 40, 40);
    const b = built(w, 0, 'barracks', 50, 40);
    const p = w.players[0];
    p.steel = 1000;
    run(w, 1, [as(0, { t: 'study', building: a.id, tech: 'armor' })]);
    expect(a.study).toBe(null);
    run(w, 1, [as(1, { t: 'study', building: a.id, tech: 'arms' })]);
    expect(a.study).toBe(null);
    run(w, 1, [as(0, { t: 'study', building: a.id, tech: 'arms' }), as(0, { t: 'study', building: a.id, tech: 'vest' }), as(0, { t: 'study', building: b.id, tech: 'arms' })]);
    expect(a.study).toBe('arms');
    expect(b.study).toBe(null);
    const before = p.steel;
    w.exec(as(0, { t: 'cancelStudy', building: a.id }));
    expect(a.study).toBe(null);
    expect(p.steel).toBe(before + TECHS.arms.levels[0].cost.steel);
    p.steel = 0;
    run(w, 1, [as(0, { t: 'study', building: b.id, tech: 'vest' })]);
    expect(b.study).toBe(null);
  });

  it('armes, protections et blindages changent les dégâts dans les proportions annoncées', () => {
    const base = hurt('rifle', 'rifle', {}, 0);
    expect(hurt('rifle', 'rifle', { arms: 2 }, 0) / base).toBeCloseTo(1.2, 2);
    expect(hurt('rifle', 'rifle', { shells: 2 }, 0) / base).toBeCloseTo(1, 5);
    expect(hurt('rifle', 'rifle', { vest: 3 }, 1) / base).toBeCloseTo(0.76, 2);
    const tank = hurt('medium', 'heavy', {}, 0);
    expect(hurt('medium', 'heavy', { shells: 3 }, 0) / tank).toBeCloseTo(1.24, 2);
    expect(hurt('medium', 'heavy', { armor: 1 }, 1) / tank).toBeCloseTo(0.92, 2);
  });

  it('les moteurs accélèrent les véhicules et économisent le carburant, sans toucher aux piétons', () => {
    const drive = (engines: number): { x: number; used: number; foot: number } => {
      const w = arena(7, [2, 5]);
      w.players[0].tech = { engines };
      const t = put(w, 0, 'medium', 30, 48);
      const s = put(w, 0, 'soldier', 30, 60);
      run(w, 200, [as(0, { t: 'move', units: [t.id], x: 80, y: 48 }), as(0, { t: 'move', units: [s.id], x: 80, y: 60 })]);
      return { x: t.x - 30, used: UNITS.medium.engine!.range - t.fuel, foot: s.x };
    };
    const a = drive(0);
    const b = drive(2);
    expect(b.x / a.x).toBeCloseTo(1.14, 1);
    expect(b.used / b.x).toBeCloseTo(0.8, 2);
    expect(b.foot).toBeCloseTo(a.foot, 5);
  });

  it("l'extraction rapporte plus de pétrole, les optiques font voir plus loin, la fortification protège les murs", () => {
    const w = arena(7, [2, 5]);
    built(w, 0, 'derrick', 40, 40);
    built(w, 1, 'derrick', 60, 60);
    w.players[0].tech = { mining: 3, optics: 2 };
    w.players[1].tech = { concrete: 3 };
    w.players.forEach((p) => (p.oil = 0));
    const scout = put(w, 0, 'soldier', 40, 20);
    run(w, 4000);
    expect(w.players[0].oil / w.players[1].oil).toBeCloseTo(1.24, 1);
    const far = UNITS.soldier.sight + 2;
    const S = w.map.size;
    expect(w.players[0].vis[Math.floor(scout.y) * S + Math.floor(scout.x) + far]).toBe(2);
    expect(w.players[0].vis[Math.floor(scout.y) * S + Math.floor(scout.x) + far + 2]).toBeLessThan(2);
    const b = w.solid.find((x) => x.owner === 1 && x.kind === 'derrick')!;
    const hp = b.hp;
    w.damageBuilding(b, 100, 0);
    expect(hp - b.hp).toBeCloseTo(70, 5);
  });

  it("une étude en cours traverse la sauvegarde, et l'ordinateur sait s'en servir", () => {
    const w = arena(7, [1, 5]);
    const b = built(w, 0, 'arsenal', 40, 40);
    w.players[0].steel = 1000;
    w.players[0].tech = { mining: 1 };
    run(w, 100, [as(0, { t: 'study', building: b.id, tech: 'armor' })]);
    const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    expect(copy.getBuilding(b.id)!.study).toBe('armor');
    run(w, TECHS.armor.levels[0].time);
    run(copy, TECHS.armor.levels[0].time);
    expect(copy.players[0].tech).toEqual({ mining: 1, armor: 1 });
    expect(copy.hash()).toBe(w.hash());
  });
});

import { describe, expect, it } from 'vitest';
import { DECOY_MAX, MASKS, sec, UNITS, BUILDINGS, UNIT_KINDS, BUILDING_KINDS } from '../src/sim/data';
import { exposed, fooled } from '../src/sim/decoy';
import { B, B_STRIDE, F_UNMASKED, SPECTATOR, takeSnapshot, U, U_STRIDE } from '../src/sim/snapshot';
import { loadWorld, saveWorld } from '../src/sim/save';
import type { World } from '../src/sim/world';
import { arena, as, built, put, run } from './helpers';

/** Garde la carte visible pour tous pendant que le temps passe. */
function lit(w: World, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    for (const p of w.players) p.vis.fill(2);
    w.step();
    each?.();
  }
}

/** Ce que ce camp voit à cet identifiant. */
function unitSeen(w: World, viewer: number, id: number): { kind: string; flags: number } | null {
  const { units } = takeSnapshot(w, viewer, true);
  for (let o = 0; o < units.length; o += U_STRIDE) if (units[o + U.id] === id) return { kind: UNIT_KINDS[units[o + U.kind]], flags: units[o + U.flags] };
  return null;
}
function buildingSeen(w: World, viewer: number, id: number): { kind: string; found: number } | null {
  const { buildings } = takeSnapshot(w, viewer, true);
  for (let o = 0; o < buildings.length; o += B_STRIDE) if (buildings[o + B.id] === id) return { kind: BUILDING_KINDS[buildings[o + B.kind]], found: buildings[o + B.found] };
  return null;
}
const heard = (w: World, player: number, code: string, ticks: number): boolean => {
  let found = false;
  lit(w, ticks, () => {
    if (w.events.some((e) => e.t === 'notice' && e.player === player && e.code === code)) found = true;
  });
  return found;
};

describe('leurres', () => {
  it("l'ennemi voit un char de l'âge du propriétaire, celui-ci voit son leurre", () => {
    for (const age of [2, 3, 4, 5] as const) {
      const w = arena(7, [age, age]);
      const d = put(w, 1, 'dummy', 40, 40);
      lit(w, 6);
      expect(unitSeen(w, 0, d.id)?.kind).toBe(MASKS[age]);
      expect(unitSeen(w, 1, d.id)?.kind).toBe('dummy');
      expect(unitSeen(w, SPECTATOR, d.id)?.kind).toBe('dummy');
    }
  });

  it('la fausse batterie passe pour une vraie, et ne tire pas', () => {
    const w = arena(7, [4, 4]);
    const b = built(w, 1, 'dummysam', 40, 40);
    const jet = put(w, 0, 'mig', 44, 44);
    jet.landed = false;
    lit(w, 6);
    expect(buildingSeen(w, 0, b.id)?.kind).toBe('sam');
    expect(buildingSeen(w, 1, b.id)).toEqual({ kind: 'dummysam', found: 0 });
    let shots = 0;
    lit(w, 60, () => (shots += w.events.filter((e) => 'owner' in e && e.owner === 1).length));
    expect(shots).toBe(0);
  });

  it("un soldat proche reconnaît le leurre, pour toujours, et les deux camps l'apprennent", () => {
    const w = arena(7, [4, 4]);
    const d = put(w, 1, 'dummy', 40, 40);
    const b = built(w, 1, 'dummysam', 40, 44);
    const scout = put(w, 0, 'worker', 46, 42);
    lit(w, 6);
    expect(fooled(w, 0, d)).toBe(true);
    scout.x = 42;
    let told = 0;
    let warned = 0;
    lit(w, 6, () => {
      for (const e of w.events) {
        if (e.t !== 'notice') continue;
        if (e.code === 'decoyFound' && e.player === 0) told++;
        if (e.code === 'decoySeen' && e.player === 1) warned++;
      }
    });
    expect([told, warned]).toEqual([1, 1]);
    expect(unitSeen(w, 0, d.id)?.kind).toBe('dummy');
    expect(buildingSeen(w, 0, b.id)?.kind).toBe('dummysam');
    // Son propriétaire sait qu'il ne sert plus à rien, l'ennemi n'apprend rien de plus.
    expect(unitSeen(w, 1, d.id)!.flags & F_UNMASKED).toBeTruthy();
    expect(unitSeen(w, 0, d.id)!.flags & F_UNMASKED).toBe(0);
    expect(buildingSeen(w, 1, b.id)?.found).toBe(1);
    scout.x = 60;
    lit(w, 10);
    expect(exposed(0, d)).toBe(true);
  });

  it("les appareils volants et la photographie s'y trompent, sauf avec un datacenter", () => {
    const w = arena(7, [5, 5]);
    const d = put(w, 1, 'dummy', 48, 48);
    const drone = put(w, 0, 'recon', 48, 48);
    drone.landed = false;
    lit(w, 20);
    expect(fooled(w, 0, d)).toBe(true);
    const over = { owner: 0, x: 48, y: 48, r: 8, until: w.tick + 40 };
    w.scans.push({ ...over });
    lit(w, 10);
    expect(fooled(w, 0, d)).toBe(true);
    built(w, 0, 'datacenter', 20, 20);
    for (const x of [24, 28]) built(w, 0, 'powerplant', x, 20);
    lit(w, 20);
    w.scans.push({ ...over, until: w.tick + 40 });
    lit(w, 10);
    expect(fooled(w, 0, d)).toBe(false);
  });

  it('les alliés sont dans la confidence', () => {
    const w = arena(7, [4, 4]);
    const d = put(w, 1, 'dummy', 40, 40);
    w.diplomacy.relations[0][1] = w.diplomacy.relations[1][0] = 'ally';
    lit(w, 1);
    expect(unitSeen(w, 0, d.id)?.kind).toBe('dummy');
  });

  it('un canon le préfère à un fantassin, et le détruit en quelques obus', () => {
    const w = arena(7, [4, 4]);
    const tank = put(w, 0, 'tank90', 40, 40);
    const d = put(w, 1, 'dummy', 46, 40);
    const man = put(w, 1, 'ranger', 46, 43);
    man.hp = 100000;
    man.hold = tank.hold = true;
    man.cooldown = 9999;
    lit(w, 12);
    expect(tank.target).toBe(d.id);
    const lost = heard(w, 0, 'decoyFooled', sec(10));
    expect(lost).toBe(true);
    expect(w.getUnit(d.id)).toBeNull();
    // Ni victoire au compteur, ni perte.
    expect(w.players[0].stats.kills).toBe(0);
    expect(w.players[1].stats.losses).toBe(0);
  });

  it('une fois reconnu, il ne détourne plus les tirs et les pilotes de drones le laissent', () => {
    const w = arena(7, [5, 5]);
    const tank = put(w, 0, 'mbt', 40, 40);
    const pilot = put(w, 0, 'operator', 36, 40);
    const d = put(w, 1, 'dummy', 46, 40);
    const man = put(w, 1, 'trooper', 46, 43);
    man.hold = tank.hold = pilot.hold = true;
    man.cooldown = 9999;
    d.spotted = 1;
    lit(w, 12);
    expect(tank.target).toBe(man.id);
    man.hp = 0;
    lit(w, sec(14), () => expect(w.units.some((u) => u.kind === 'fpv' && u.orders[0]?.k === 'attack' && u.orders[0].target === d.id)).toBe(false));
  });

  it("un pilote gâche ses drones sur un leurre qu'il croit vrai", () => {
    const w = arena(7, [5, 5]);
    const pilot = put(w, 0, 'operator', 36, 40);
    pilot.hold = true;
    const d = put(w, 1, 'dummy', 46, 40);
    lit(w, sec(30));
    expect(w.getUnit(d.id)).toBeNull();
  });

  it('les balles aussi le percent', () => {
    const w = arena(7, [2, 2]);
    put(w, 0, 'soldier', 40, 40).hold = true;
    const d = put(w, 1, 'dummy', 44.8, 40);
    lit(w, sec(25));
    expect(w.getUnit(d.id)).toBeNull();
  });

  it('nombre limité par camp, file comprise', () => {
    const w = arena(7, [3, 3]);
    Object.assign(w.players[0], { steel: 9000, oil: 900, men: 60 });
    const shops = [built(w, 0, 'arsenal', 30, 30), built(w, 0, 'arsenal', 36, 30)];
    w.step(shops.flatMap((b) => Array.from({ length: 5 }, () => as(0, { t: 'train', building: b.id, kind: 'dummy' }))));
    expect(shops.reduce((n, b) => n + b.queue.length, 0)).toBe(DECOY_MAX.dummy);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'decoyLimit')).toBe(true);
    const crew = put(w, 0, 'worker', 40, 40);
    const before = w.players[0].steel;
    const spots = [0, 3, 6, 9].map((x) => as(0, { t: 'build', units: [crew.id], kind: 'dummysam', tiles: [[40 + x, 44]], queue: true }));
    w.step(spots);
    expect(w.solid.filter((b) => b.kind === 'dummysam').length).toBe(DECOY_MAX.dummysam);
    expect(before - w.players[0].steel).toBe(DECOY_MAX.dummysam! * BUILDINGS.dummysam.cost.steel);
  });

  it("n'occupe pas de place dans l'armée et ne sauve pas un camp vaincu", () => {
    expect(UNITS.dummy.pop).toBe(0);
    const w = arena(7, [3, 3]);
    built(w, 1, 'dummysam', 60, 60);
    put(w, 1, 'dummy', 60, 64);
    for (const b of w.solid) if (b.owner === 1 && b.kind === 'hq') b.hp = 0;
    run(w, 30);
    expect(w.over).toBe(true);
  });

  it("un espion s'aperçoit de la supercherie avant d'entrer", () => {
    const w = arena(7, [4, 4]);
    const spy = put(w, 0, 'spy', 34, 41);
    const b = built(w, 1, 'dummysam', 44, 40);
    for (const p of w.players) p.vis.fill(2);
    w.step([as(0, { t: 'infiltrate', units: [spy.id], building: b.id })]);
    expect(spy.orders[0]?.k).toBe('infiltrate');
    lit(w, sec(8));
    expect(exposed(0, b)).toBe(true);
    expect(spy.inside).toBe(0);
    expect(spy.orders.length).toBe(0);
  });

  it('la sauvegarde retient qui a reconnu quoi', () => {
    const w = arena(7, [4, 4]);
    const a = put(w, 1, 'dummy', 40, 40);
    const c = put(w, 1, 'dummy', 60, 40);
    put(w, 0, 'worker', 42, 40);
    lit(w, 6);
    const again = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    expect(exposed(0, again.getUnit(a.id)!)).toBe(true);
    expect(exposed(0, again.getUnit(c.id)!)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import type { HostSave } from '../src/host/runner';
import type { Resume } from '../src/net/salon';
import { loadWorld } from '../src/sim/save';
import { agree, Page, Room, sameWorld, start } from './salle';

const uneven = (a: string, b: string, r: { range(a: number, b: number): number }): number => (a + b === 'ab' || a + b === 'ba' ? 60 : 25) + r.range(0, 50);
const members = (p: Page): (string | null)[] => p.party.salon.state!.seats.map((s) => (s.member ? p.party.salon.nameOf(s.member) : null));

/** Partie à trois joueurs et une IA, enregistrée par `b`. */
function saved(seed: number): { save: HostSave; resume: Resume; hash: number } {
  const room = new Room(seed, uneven);
  const pages = start(room, ['a', 'b', 'c'], { camps: 4, pact: 'teams' });
  const [a, b, c] = pages;
  let n = 0;
  room.run(9000, () => {
    if (++n % 60 === 0) for (const p of pages) p.wander();
  });
  b.match!.askSave();
  room.run(1500);
  // Chacun a gardé la partie, au même instant.
  for (const p of pages) expect(p.saves.map(([, by]) => by)).toEqual([1]);
  const hashes = pages.map((p) => loadWorld(structuredClone(p.saves[0][0].world)).hash());
  expect(new Set(hashes).size).toBe(1);
  // Enregistrer n'a rien changé à la suite.
  expect(sameWorld(room, [a, b, c])).toBe(true);
  const { root } = a.match!.start;
  return { save: a.saves[0][0], hash: hashes[0], resume: { root, tick: a.saves[0][0].world.tick, age: 1, was: ['a', 'b', 'c', null] } };
}

describe('sauvegarde à plusieurs', () => {
  it('tout le monde enregistre au même tour, puis on reprend un autre jour, chacun à sa place', () => {
    const { save, resume, hash } = saved(1);
    const room = new Room(2, uneven);
    // Cette fois, c'est `c` qui ouvre le salon ; `a` a changé de nom mais se souvient de sa place.
    const c = new Page(room, 'c', { owner: true });
    room.run(1000);
    const z = new Page(room, 'z', { sits: 0 });
    const b = new Page(room, 'b');
    room.run(1500);
    c.party.resume(resume, save, 'hard', 2);
    room.run(1500);
    expect(members(c)).toEqual(['z', 'b', 'c', null]);
    expect(z.party.salon.state).toEqual(c.party.salon.state);
    expect(c.party.salon.state!.rules).toMatchObject({ camps: 4, pact: 'teams', level: 'hard' });
    // Réglages et équipes sont ceux de la sauvegarde.
    c.party.salon.setRules({ camps: 2 });
    c.party.salon.setTeam(0, 1);
    expect(c.party.salon.state!.seats.map((s) => s.team)).toEqual(save.world.config.players.map((p) => p.team));
    c.party.start();
    expect(room.until(() => [z, b, c].every((p) => p.match && p.world.tick > resume.tick + 40))).toBeGreaterThan(0);
    expect([z, b, c].map((p) => p.match!.player)).toEqual([0, 1, 2]);
    expect(c.match!.start.root).toBe(resume.root);
    expect(c.match!.start.config.players.map((p) => p.name).slice(0, 3)).toEqual(['z', 'b', 'c']);
    for (const p of [z, b, c]) expect(p.world.brains.map((x) => x.player)).toEqual([3]);
    room.run(6000);
    expect(agree([z, b, c])).toBeNull();
    expect(sameWorld(room, [z, b, c])).toBe(true);
    expect(loadWorld(structuredClone(save.world)).hash()).toBe(hash);
  });

  it('un absent est remplacé par l’ordinateur, et peut arriver en cours de route', () => {
    const { save, resume } = saved(3);
    const room = new Room(4, uneven);
    const a = new Page(room, 'a', { owner: true });
    room.run(1000);
    const c = new Page(room, 'c');
    room.run(1500);
    a.party.resume(resume, save, 'normal', 0);
    room.run(500);
    // La place qui porte son nom.
    expect(members(a)).toEqual(['a', null, 'c', null]);
    // Le camp de l'ordinateur ne se prend pas ; échanger de place est possible.
    c.party.salon.sit(3);
    room.run(300);
    expect(members(a)).toEqual(['a', null, 'c', null]);
    c.party.salon.sit(0);
    room.run(300);
    expect(members(a)).toEqual(['c', null, 'a', null]);
    a.party.salon.sit(0);
    room.run(300);
    a.party.start();
    room.until(() => a.match !== null && c.match !== null && a.world.tick > resume.tick + 60);
    expect(a.world.brains.map((x) => x.player)).toEqual([1, 3]);
    const b = new Page(room, 'b');
    room.until(() => b.party.live !== null);
    expect(b.party.live!.free).toEqual([1]);
    b.party.enter(b.party.live!.g, 1);
    expect(room.until(() => b.match !== null && !b.match.away)).toBeGreaterThan(0);
    room.run(3000);
    expect(a.world.brains.map((x) => x.player)).toEqual([3]);
    expect(agree([a, b, c])).toBeNull();
    expect(sameWorld(room, [a, b, c])).toBe(true);
  });

  it('un joueur seul peut reprendre la partie, et les autres arriver ensuite', () => {
    const { save, resume } = saved(9);
    const room = new Room(10, uneven);
    const b = new Page(room, 'b', { owner: true });
    room.run(500);
    expect(b.party.salon.hurdle).toBe('alone');
    b.party.resume(resume, save, 'normal', 1);
    expect(b.party.salon.hurdle).toBeNull();
    b.party.start();
    expect(room.until(() => b.match !== null && b.world.tick > resume.tick + 60)).toBeGreaterThan(0);
    expect(b.world.brains.map((x) => x.player)).toEqual([0, 2, 3]);
    const a = new Page(room, 'a');
    expect(room.until(() => a.party.live !== null)).toBeGreaterThan(0);
    expect(a.party.live!.free).toEqual([0, 2]);
    a.party.enter(a.party.live!.g, 0);
    expect(room.until(() => a.match !== null && !a.match.away)).toBeGreaterThan(0);
    room.run(3000);
    expect(b.world.brains.map((x) => x.player)).toEqual([2, 3]);
    expect(agree([a, b])).toBeNull();
    expect(sameWorld(room, [a, b])).toBe(true);
  });

  it('celui qui relance la partie s’en va avant d’avoir envoyé l’état : les autres ne restent pas bloqués', () => {
    const { save, resume } = saved(11);
    const room = new Room(12, uneven);
    const a = new Page(room, 'a', { owner: true });
    room.run(1000);
    const b = new Page(room, 'b');
    room.run(1500);
    a.party.resume(resume, save, 'normal', 0);
    room.run(500);
    a.party.start();
    room.run(60);
    a.close(true);
    room.run(300);
    expect(b.match).toBeNull();
    expect(b.party.loading).not.toBeNull();
    room.run(31_000);
    expect([b.party.loading, b.lost]).toEqual([null, 1]);
    expect(b.party.salon.hosting).toBe(true);
  });

  it('on peut renoncer à la reprise, et l’hôte peut partir avec la sauvegarde', () => {
    const { save, resume } = saved(5);
    const room = new Room(6, uneven);
    const a = new Page(room, 'a', { owner: true });
    room.run(1000);
    const b = new Page(room, 'b');
    room.run(1500);
    const before = structuredClone(a.party.salon.state!);
    a.party.resume(resume, save, 'normal', 0);
    room.run(500);
    expect(b.party.salon.state!.resume?.root).toBe(resume.root);
    a.party.forget();
    room.run(500);
    expect(b.party.salon.state).toMatchObject({ resume: null, rules: before.rules });
    a.party.resume(resume, save, 'normal', 0);
    room.run(500);
    a.close(true);
    room.run(1000);
    expect(b.party.salon.hosting).toBe(true);
    expect(b.party.salon.state!.resume).toBeNull();
    expect(b.party.salon.state!.seats.length).toBeGreaterThan(1);
  });

  it('la partie s’enregistre toute seule de temps en temps', () => {
    const room = new Room(7, uneven);
    const [a, b] = start(room, ['a', 'b']);
    room.run(200_000);
    expect(a.saves.length).toBe(2);
    expect(b.saves.map(([, by]) => by)).toEqual([null, null]);
    expect(b.saves.map(([s]) => s.world.tick)).toEqual(a.saves.map(([s]) => s.world.tick));
    expect(sameWorld(room, [a, b])).toBe(true);
  });
});

describe('messages', () => {
  it('arrivent même en pause, sans rien changer à la partie, et sans noyer personne', () => {
    const room = new Room(8, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    a.match!.setPaused(true);
    room.run(600);
    a.match!.say('  Bien   joué ! ', false);
    c.match!.say('x'.repeat(300), true);
    c.match!.say('   ', false);
    room.run(300);
    expect(b.said.sort((x, y) => x[0] - y[0])).toEqual([
      [0, 'Bien joué !', false],
      [2, 'x'.repeat(80), true],
    ]);
    expect(a.said).toHaveLength(1);
    for (let i = 0; i < 30; i++) c.match!.say(`n${i}`, false);
    room.run(300);
    expect(b.said.length).toBeLessThan(8);
    room.run(6000);
    c.match!.say('encore', false);
    room.run(300);
    expect(b.said.at(-1)).toEqual([2, 'encore', false]);
  });
});

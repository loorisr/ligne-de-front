import { describe, expect, it } from 'vitest';
import { agree, Page, Room, sameWorld, start } from './salle';

const uneven = (a: string, b: string, r: { range(a: number, b: number): number }): number => (a + b === 'ab' || a + b === 'ba' ? 60 : 25) + r.range(0, 50);
const crew = (p: Page): number[] => (p.match as unknown as { steps: { crew: [number, string][] } }).steps.crew.map(([x]) => x);

describe('retour dans la partie', () => {
  it('un joueur recharge sa page et retrouve son camp, sans arrêter les autres', () => {
    const room = new Room(1, uneven);
    const [a, b] = start(room, ['a', 'b']);
    const { game } = b.match!.start;
    let n = 0;
    const play = (): void => {
      if (++n % 60 === 0) for (const p of room.open) p.wander();
    };
    room.run(8000, play);
    b.close(true);
    room.run(1000, play);
    expect(a.relieved).toEqual([1]);
    expect(a.world.brains.map((x) => x.player)).toEqual([1]);
    room.run(3000, play);
    const b2 = new Page(room, 'b', { ticket: { g: game, p: 1 } });
    const took = room.until(() => b2.match !== null && !b2.match.away);
    expect(took).toBeGreaterThan(0);
    expect(took).toBeLessThan(6000);
    room.run(8000, play);
    expect(a.backs).toEqual([[1, 'b']]);
    expect(a.world.brains).toEqual([]);
    expect(b2.world.brains).toEqual([]);
    expect(b2.match!.player).toBe(1);
    expect(agree([a, b2])).toBeNull();
    // Ses ordres comptent de nouveau.
    expect([...b2.turns.values()].some((t) => t.includes('"player":1'))).toBe(true);
    expect(sameWorld(room, [a, b2])).toBe(true);
    expect(a.worst).toBeLessThan(700);
    expect(a.splits + b2.splits).toBe(0);
  });

  it('page tuée sans un mot : son retour remplace aussitôt celui que l’on attendait', () => {
    const room = new Room(2, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    room.run(3000);
    // Le premier camp aussi peut partir : un autre accueille alors le revenant.
    a.close(false);
    room.run(6000);
    expect(b.relieved).toEqual([]);
    const a2 = new Page(room, 'a', { ticket: { g: b.match!.start.game, p: 0 } });
    expect(room.until(() => a2.match !== null && !a2.match.away)).toBeGreaterThan(0);
    room.run(3000);
    expect(b.relieved).toEqual([0]);
    expect(agree([a2, b, c])).toBeNull();
    expect(sameWorld(room, [a2, b, c])).toBe(true);
    expect(crew(a2)).toEqual([0, 1, 2]);
  });

  it('coupure trop longue : la page revient d’elle-même dans la partie des autres', () => {
    const room = new Room(3, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    room.run(2000);
    room.isolate('c', false);
    room.run(75_000);
    expect(a.relieved).toEqual([2]);
    const before = a.world.tick;
    room.isolate('c', true);
    expect(room.until(() => c.starts === 2 && !c.match!.away)).toBeGreaterThan(0);
    room.run(4000);
    expect(a.world.tick).toBeGreaterThan(before + 80);
    expect(a.starts + b.starts).toBe(2);
    expect(agree([a, b, c])).toBeNull();
    expect(sameWorld(room, [a, b, c])).toBe(true);
    expect(crew(c)).toEqual([0, 1, 2]);
  });

  it('à deux, séparés et chacun contre l’ordinateur : une seule des deux parties continue', () => {
    const room = new Room(4, uneven);
    const [a, b] = start(room, ['a', 'b']);
    room.run(2000);
    room.isolate('b', false);
    room.run(80_000);
    expect([a.relieved, b.relieved]).toEqual([[1], [0]]);
    room.isolate('b', true);
    room.run(9000);
    expect([a.starts, b.starts].sort()).toEqual([1, 2]);
    expect(crew(a)).toEqual([0, 1]);
    expect(agree([a, b])).toBeNull();
    expect(sameWorld(room, [a, b])).toBe(true);
  });

  it('téléphone endormi trop longtemps : il rejoint la partie la plus avancée', () => {
    const room = new Room(5, uneven);
    const [a, b] = start(room, ['a', 'b']);
    room.run(2000);
    // Le premier camp s'endort : c'est pourtant lui qui devra suivre l'autre.
    a.asleep = true;
    room.run(100_000);
    expect(b.relieved).toEqual([0]);
    const tick = b.world.tick;
    a.asleep = false;
    room.run(9000);
    expect([a.starts, b.starts]).toEqual([2, 1]);
    expect(a.world.tick).toBeGreaterThan(tick);
    expect(agree([a, b])).toBeNull();
    expect(sameWorld(room, [a, b])).toBe(true);
  });

  it('un défaut de calcul se répare en rejoignant les autres', () => {
    const room = new Room(6, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    room.run(3000);
    b.world.players[2].steel += 500;
    room.run(16_000);
    expect([a.starts, b.starts, c.starts]).toEqual([1, 2, 1]);
    expect(crew(b)).toEqual([0, 1, 2]);
    expect(agree([a, b, c])).toBeNull();
    expect(sameWorld(room, [a, b, c])).toBe(true);
  });

  it('retour pendant une pause, et camp laissé à un ami', () => {
    const room = new Room(7, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    b.match!.setPaused(true);
    room.run(1000);
    c.close(true);
    const d = new Page(room, 'd');
    room.run(3000);
    const tick = a.world.tick;
    // Un ami arrivé après coup voit la partie, et le camp libre.
    expect(d.party.live?.free).toEqual([2]);
    d.party.enter(d.party.live!.g, 2);
    room.run(6000);
    expect(d.match!.away).toBe(false);
    expect(d.match!.paused).toBe(true);
    expect(a.world.tick).toBe(tick);
    expect(a.backs).toEqual([[2, 'd']]);
    d.match!.setPaused(false);
    room.run(3000);
    expect(a.world.tick).toBeGreaterThan(tick + 30);
    expect(agree([a, b, d])).toBeNull();
    expect(sameWorld(room, [a, b, d])).toBe(true);
  });

  it('celui qui l’accueillait s’en va pendant qu’il revient : un autre prend le relais', () => {
    for (let wait = 100; wait <= 2500; wait += 300) {
      const room = new Room(40 + wait, uneven);
      const [a, b, c] = start(room, ['a', 'b', 'c']);
      room.run(1500);
      c.close(true);
      room.run(1500);
      const c2 = new Page(room, 'c', { ticket: { g: b.match!.start.game, p: 2 } });
      room.run(wait);
      a.close(wait % 200 === 0);
      expect(room.until(() => c2.match !== null && !c2.match.away, 75_000), `départ après ${wait} ms`).toBeGreaterThan(0);
      room.run(70_000);
      expect(c2.lost).toBe(0);
      expect(crew(b)).toEqual([1, 2]);
      expect(agree([b, c2])).toBeNull();
      expect(sameWorld(room, [b, c2])).toBe(true);
    }
  });

  it('tous les autres partent pendant qu’il revient : il le sait, et rien ne s’emballe', () => {
    for (let wait = 100; wait <= 2500; wait += 300) {
      const room = new Room(70 + wait, uneven);
      const [a, b] = start(room, ['a', 'b']);
      room.run(1500);
      b.close(true);
      room.run(1500);
      const b2 = new Page(room, 'b', { ticket: { g: a.match!.start.game, p: 1 } });
      room.run(wait);
      a.close(wait % 200 === 0);
      room.run(90_000);
      // Trop tôt, il n'a rien reçu ou rien à suivre ; assez tard, il tient son camp et continue seul.
      if (b2.match && !b2.match.away && !b2.lost) expect(crew(b2)).toEqual([1]);
      else expect(b2.party.match).toBeNull();
      expect(b2.party.entering).toBe(false);
    }
  });

  it('se retrouve même si l’autre ne l’a jamais perdu de vue', () => {
    const room = new Room(90, uneven);
    const [a, b, c] = start(room, ['a', 'b', 'c']);
    room.run(1000);
    // `a` dort pendant toute l'absence de `b` : il ne saura pas que `b` l'a cru parti.
    a.asleep = true;
    room.run(1000);
    room.isolate('b', false);
    room.run(40_000);
    room.isolate('b', true);
    room.run(27_000);
    a.asleep = false;
    room.run(40_000);
    expect([a, b, c].map((p) => p.party.salon.people.size)).toEqual([3, 3, 3]);
    expect([crew(a), crew(b), crew(c)]).toEqual([[0, 1, 2], [0, 1, 2], [0, 1, 2]]);
    expect(agree([a, b, c])).toBeNull();
    expect(sameWorld(room, [a, b, c])).toBe(true);
  });

  it('un camp occupé ou vaincu ne se prend pas', () => {
    const room = new Room(8, uneven);
    const [a, b] = start(room, ['a', 'b'], { camps: 3 });
    const d = new Page(room, 'd', { ticket: { g: a.match!.start.game, p: 1 } });
    room.run(8000);
    expect(d.match).toBeNull();
    // Le camp de l'ordinateur n'attend personne.
    expect(d.party.live?.free).toEqual([]);
    b.match!.order({ t: 'surrender' });
    a.match!.defeated(1);
    room.run(500);
    b.close(true);
    room.run(8000);
    expect(d.match).toBeNull();
    expect(d.party.live?.free).toEqual([]);
  });
});

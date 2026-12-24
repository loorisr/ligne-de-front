import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameConfig } from '../src/sim/types';
import { gather, SimNet, type SimNode } from './reseau';

const game = (n: number, ai = 0): GameConfig => ({
  seed: 11,
  size: 72,
  ages: [1, 5],
  diplomacy: n + ai > 2,
  players: Array.from({ length: n + ai }, (_, i) => ({ name: `J${i}`, color: i, ai: i < n ? null : 'normal' })),
});

/** Chaque joueur promène ses unités au hasard, à peu près une fois par demi-seconde. */
function fidget(nodes: SimNode[], seed: number): () => void {
  const rngs = nodes.map((_, i) => new Rng(seed * 10 + i));
  return () => {
    nodes.forEach((n, i) => {
      const r = rngs[i];
      if (n.dead || n.asleep || !n.steps || r.range(0, 1) > 0.008) return;
      const units = n.world.units.filter((u) => u.owner === i).map((u) => u.id);
      n.order({ t: 'move', units, x: r.range(2, 70), y: r.range(2, 70) });
    });
  };
}

/** Les parties de tous les présents en sont au même point, à quelques tours près, et concordent. */
function agree(nodes: SimNode[]): void {
  const live = nodes.filter((n) => !n.dead);
  const n = Math.min(...live.map((x) => x.log.length));
  for (const x of live) {
    expect(x.log.slice(0, n), `ordres de ${x.id}`).toEqual(live[0].log.slice(0, n));
    expect(x.splits).toEqual([]);
  }
  // Même calcul : chacun est mené jusqu'au tic du plus avancé.
  const top = Math.max(...live.map((x) => x.world.tick));
  expect(top - Math.min(...live.map((x) => x.world.tick))).toBeLessThan(16);
}
const start = (nodes: SimNode[], config: GameConfig): void => {
  for (const n of nodes) n.play(config, nodes.map((x) => x.id));
};

describe('tours verrouillés', () => {
  it('deux joueurs jouent la même partie, au rythme normal', () => {
    const net = new SimNet(1, (_, __, r) => 25 + r.range(0, 15));
    const nodes = gather(net, ['a', 'b']);
    start(nodes, game(2, 1));
    net.run(30_000, fidget(nodes, 1));
    agree(nodes);
    for (const n of nodes) {
      expect(n.world.tick).toBeGreaterThan(590);
      expect(n.steps!.lag).toBeLessThanOrEqual(300);
    }
    expect(nodes[0].log.some((l) => l.includes('"player":1'))).toBe(true);
  });

  it('s’adapte à une liaison lente et irrégulière', () => {
    const net = new SimNet(2, (_, __, r) => 180 + r.range(0, 160));
    const nodes = gather(net, ['a', 'b', 'c']);
    start(nodes, game(3));
    net.run(8000, fidget(nodes, 2));
    const before = nodes.map((n) => n.world.tick);
    for (const n of nodes) n.worst = 0;
    net.run(30_000, fidget(nodes, 3));
    agree(nodes);
    nodes.forEach((n, i) => {
      // Une fois réglée, la partie ne perd presque plus de temps.
      expect(n.world.tick - before[i]).toBeGreaterThan(590);
      expect(n.worst).toBeLessThan(200);
      expect(n.steps!.lag).toBeLessThan(900);
    });
  });

  it('un joueur parti en retard rattrape les autres', () => {
    const net = new SimNet(3);
    const nodes = gather(net, ['a', 'b']);
    const [a, b] = nodes;
    a.play(game(2), ['a', 'b']);
    net.run(3000);
    expect(a.steps!.waiting()).toEqual([1]);
    b.play(game(2), ['a', 'b']);
    net.run(20_000, fidget(nodes, 4));
    agree(nodes);
    expect(Math.abs(a.world.tick - b.world.tick)).toBeLessThanOrEqual(6);
    expect(a.steps!.lag).toBeLessThanOrEqual(400);
    expect(b.steps!.lag).toBeLessThanOrEqual(400);
  });

  it('attend un joueur silencieux et reprend là où l’on en était', () => {
    const net = new SimNet(4);
    const nodes = gather(net, ['a', 'b', 'c']);
    start(nodes, game(3));
    net.run(5000, fidget(nodes, 5));
    net.isolate('c');
    net.run(20_000);
    const at = nodes[0].world.tick;
    net.run(2000);
    expect(nodes[0].world.tick).toBe(at);
    expect(nodes[0].steps!.waiting()).toEqual([2]);
    expect(nodes[2].steps!.waiting()).toEqual([0, 1]);
    net.link('a', 'c');
    net.run(10_000, fidget(nodes, 6));
    agree(nodes);
    expect(nodes[0].world.tick).toBeGreaterThan(at + 150);
    expect(nodes[0].relieved).toEqual([]);
  });

  it('met en pause pour tout le monde, et chacun peut reprendre', () => {
    const net = new SimNet(5);
    const nodes = gather(net, ['a', 'b']);
    start(nodes, game(2));
    net.run(3000);
    nodes[0].steps!.setPaused(true);
    net.run(2000);
    const at = nodes.map((n) => n.world.tick);
    expect(at[0]).toBe(at[1]);
    net.run(5000);
    expect(nodes.map((n) => n.world.tick)).toEqual(at);
    nodes[1].steps!.setPaused(false);
    net.run(3000, fidget(nodes, 7));
    agree(nodes);
    expect(nodes[0].world.tick).toBeGreaterThan(at[0] + 40);
    for (const n of nodes) expect(n.pauses).toEqual([true, false]);
  });

  it('une IA remplace au même tour chez tous celui qui s’en va', () => {
    const net = new SimNet(6, (a, b) => (a === 'c' || b === 'c' ? 150 : 20));
    const nodes = gather(net, ['a', 'b', 'c']);
    start(nodes, game(3));
    net.run(6000, fidget(nodes, 8));
    nodes[2].mesh.bye();
    net.run(4);
    nodes[2].dead = true;
    net.run(15_000, fidget(nodes, 9));
    agree(nodes);
    expect(nodes[0].relieved).toEqual([2]);
    expect(nodes[1].relieved).toEqual([2]);
    expect(nodes[0].world.brains.map((b) => b.player)).toEqual([2]);
    // Elle travaille : le camp abandonné forme de nouvelles unités.
    expect(nodes[0].world.players[2].stats.trained).toBeGreaterThan(0);
  });

  it('abandonne un joueur muet au bout du temps convenu, le dernier présent joue seul', () => {
    const net = new SimNet(7);
    const nodes = gather(net, ['a', 'b']);
    start(nodes, game(2));
    nodes[0].autoDrop = 5000;
    net.run(3000);
    net.isolate('b');
    nodes[1].dead = true;
    net.run(4000);
    expect(nodes[0].relieved).toEqual([]);
    net.run(10_000);
    expect(nodes[0].relieved).toEqual([1]);
    expect(nodes[0].world.tick).toBeGreaterThan(180);
  });

  it('deux moitiés séparées continuent chacune de leur côté, même une fois reliées', () => {
    const net = new SimNet(8);
    const nodes = gather(net, ['a', 'b', 'c', 'd']);
    start(nodes, game(4));
    for (const n of nodes) n.autoDrop = 5000;
    net.run(3000, fidget(nodes, 10));
    for (const x of ['a', 'b']) for (const y of ['c', 'd']) net.unlink(x, y);
    net.run(9000, fidget(nodes, 11));
    for (const x of ['a', 'b']) for (const y of ['c', 'd']) net.link(x, y);
    net.run(6000, fidget(nodes, 12));
    agree(nodes.slice(0, 2));
    agree(nodes.slice(2));
    expect(nodes[0].relieved).toEqual([2, 3]);
    expect(nodes[3].relieved).toEqual([0, 1]);
    expect(nodes[0].world.tick).toBeGreaterThan(200);
  });

  it('prévient celui qui revient trop tard, et le laisse finir seul', () => {
    const net = new SimNet(10);
    const nodes = gather(net, ['a', 'b', 'c']);
    start(nodes, game(3));
    nodes[0].autoDrop = nodes[1].autoDrop = 5000;
    net.run(3000);
    net.isolate('c');
    nodes[2].asleep = true;
    net.run(8000, fidget(nodes, 13));
    expect(nodes[0].relieved).toEqual([2]);
    nodes[2].asleep = false;
    net.link('a', 'c');
    net.link('b', 'c');
    net.run(6000, fidget(nodes, 14));
    agree(nodes.slice(0, 2));
    expect(nodes[2].apart).toBeGreaterThan(0);
    expect(nodes[2].relieved).toEqual([0, 1]);
    expect(nodes.map((n) => n.splits)).toEqual([[], [], []]);
    for (const n of nodes) expect(n.world.tick).toBeGreaterThan(150);
  });

  it('repère une partie qui a divergé', () => {
    const net = new SimNet(9);
    const nodes = gather(net, ['a', 'b', 'c']);
    start(nodes, game(3));
    net.run(3000);
    nodes[1].world.players[0].steel += 1;
    net.run(9000);
    expect(nodes[0].splits).toEqual([1]);
    expect(nodes[2].splits).toEqual([1]);
    // Lui sait qu'il est seul à calculer cela : il n'accuse personne.
    expect(nodes[1].splits).toEqual([]);
    expect(nodes[1].stray).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameConfig } from '../src/sim/types';
import { gather, SimNet, type SimNode } from './reseau';

const game: GameConfig = { seed: 5, size: 72, players: Array.from({ length: 4 }, (_, i) => ({ name: `J${i}`, color: i, ai: null })) };

/** Le pire du réseau : liaisons qui tombent et reviennent, puis un ou deux départs presque au même instant. */
function mishap(seed: number): { nodes: SimNode[]; from: number } {
  const r = new Rng(seed);
  const lags = new Map<string, number>();
  const net = new SimNet(seed, (a, b, x) => {
    const k = a < b ? a + b : b + a;
    if (!lags.has(k)) lags.set(k, r.range(10, 220));
    return lags.get(k)! + x.range(0, 60);
  });
  const ids = ['a', 'b', 'c', 'd'];
  const nodes = gather(net, ids, r.range(0, 1) < 0.4 ? [['a', 'c']] : []);
  for (const n of nodes) {
    n.autoDrop = 3000 + r.range(0, 1500);
    n.play(game, ids);
  }
  const orders = (): void => {
    for (const n of nodes) {
      if (n.dead || r.range(0, 1) > 0.02) continue;
      const me = ids.indexOf(n.id);
      n.order({ t: 'move', units: n.world.units.filter((u) => u.owner === me).map((u) => u.id), x: r.range(2, 70), y: r.range(2, 70) });
    }
  };
  net.run(1500 + r.range(0, 1500), orders);
  for (let i = 0; i < 2; i++) {
    const [x, y] = [ids[r.int(4)], ids[r.int(4)]];
    if (x === y) continue;
    net.unlink(x, y);
    net.run(r.range(100, 1200), orders);
    net.link(x, y);
  }
  // Un ou deux joueurs disparaissent, avec ou sans un mot ; leurs derniers ordres n'arrivent pas à tous.
  const going = r.range(0, 1) < 0.5 ? 1 : 2;
  const first = r.int(4);
  for (let i = 0; i < going; i++) {
    const n = nodes[(first + i) % 4];
    const last = nodes[(first + 2 + r.int(2)) % 4];
    if (r.range(0, 1) < 0.7) net.unlink(n.id, last.id);
    n.order({ t: 'say', to: 0, line: 'thanks' });
    net.run(r.range(0, 260), orders);
    if (r.range(0, 1) < 0.5) {
      n.mesh.bye();
      n.dead = true;
    } else {
      n.dead = true;
      net.isolate(n.id);
    }
    net.run(r.range(0, i === 0 && going === 2 ? 200 : 20), orders);
  }
  const from = Math.max(...nodes.map((n) => n.world.tick));
  net.run(13_000, orders);
  return { nodes, from };
}

describe('départs dans le désordre', () => {
  for (let block = 0; block < 4; block++) {
    it(`les présents restent d’accord, essais ${block * 10 + 1} à ${block * 10 + 10}`, () => {
      for (let i = 1; i <= 10; i++) {
        const seed = block * 10 + i;
        const { nodes, from } = mishap(seed);
        const live = nodes.filter((n) => !n.dead);
        const n = Math.min(...live.map((x) => x.log.length));
        for (const x of live) {
          expect(x.log.slice(0, n), `essai ${seed}, ordres de ${x.id}`).toEqual(live[0].log.slice(0, n));
          expect(x.splits, `essai ${seed}`).toEqual([]);
          expect([...x.relieved].sort(), `essai ${seed}`).toEqual(nodes.flatMap((y, p) => (y.dead ? [p] : [])));
          // Au pire, deux attentes de 4,5 s avant de repartir.
          expect(x.world.tick, `essai ${seed}, ${x.id} avance`).toBeGreaterThan(from + 40);
        }
      }
    });
  }
});

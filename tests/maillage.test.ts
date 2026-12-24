import { describe, expect, it } from 'vitest';
import type { LinkData } from '../src/net/link';
import { gather, SimNet, SimNode } from './reseau';

const texts = (n: SimNode, from: string): unknown[] => n.heard.filter(([m]) => m === from).map(([, d]) => d);
const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe('diffusion entre joueurs', () => {
  it('livre tout, dans l’ordre, à chacun', () => {
    const net = new SimNet(1, (_, __, r) => 10 + r.range(0, 80));
    const [a, b, c] = gather(net, ['a', 'b', 'c']);
    expect(a.mesh.others.sort()).toEqual(['b', 'c']);
    for (const i of count(50)) {
      a.mesh.send(i);
      b.mesh.send(100 + i);
      net.run(20);
    }
    net.run(500);
    expect(texts(b, 'a')).toEqual(count(50));
    expect(texts(c, 'a')).toEqual(count(50));
    expect(texts(c, 'b')).toEqual(count(50).map((i) => 100 + i));
  });

  it('fait passer par un tiers ce qui ne peut pas aller tout droit', () => {
    const net = new SimNet(2);
    const [a, , c] = gather(net, ['a', 'b', 'c'], [['a', 'c']]);
    expect(a.mesh.others.sort()).toEqual(['b', 'c']);
    expect(a.mesh.address('c')).toBeNull();
    let seen = -1;
    a.mesh.send('allô');
    net.run(200, () => {
      if (seen < 0 && texts(c, 'a').length > 0) seen = net.now;
    });
    expect(texts(c, 'a')).toEqual(['allô']);
    // Deux trajets de 30 ms, pas un renvoi tardif.
    expect(seen - 600).toBeLessThan(80);
  });

  it('en chaîne de quatre, tout le monde s’entend encore', () => {
    const net = new SimNet(3);
    const [a, , , d] = gather(net, ['a', 'b', 'c', 'd'], [['a', 'c'], ['a', 'd'], ['b', 'd']]);
    net.run(1500);
    expect(a.mesh.others.sort()).toEqual(['b', 'c', 'd']);
    for (const i of count(20)) {
      a.mesh.send(i);
      d.mesh.send(i);
      net.run(40);
    }
    net.run(2500);
    expect(texts(d, 'a')).toEqual(count(20));
    expect(texts(a, 'd')).toEqual(count(20));
  });

  it('rattrape ce qui s’est dit pendant une coupure, sans annoncer de départ', () => {
    const net = new SimNet(4);
    const [a, b] = gather(net, ['a', 'b']);
    a.mesh.send('avant');
    net.run(100);
    net.unlink('a', 'b');
    for (const i of count(30)) {
      a.mesh.send(i);
      net.run(50);
    }
    net.link('a', 'b');
    net.run(300);
    expect(texts(b, 'a')).toEqual(['avant', ...count(30)]);
    expect(b.left).toEqual([]);
  });

  it('une liaison coupée entre deux joueurs passe par le troisième', () => {
    const net = new SimNet(5);
    const [a, , c] = gather(net, ['a', 'b', 'c']);
    net.unlink('a', 'c');
    for (const i of count(10)) {
      a.mesh.send(i);
      net.run(50);
    }
    net.run(1500);
    expect(texts(c, 'a')).toEqual(count(10));
    expect(c.left).toEqual([]);
  });

  it('annonce un départ volontaire tout de suite, une disparition après quelques secondes', () => {
    const net = new SimNet(6);
    const [a, b, c] = gather(net, ['a', 'b', 'c'], [['a', 'c']]);
    a.mesh.bye();
    net.run(200);
    a.dead = true;
    expect(b.left).toEqual([['a', true]]);
    // c n'avait pas de liaison avec a : c'est b qui le lui apprend.
    net.run(500);
    expect(c.left).toEqual([['a', true]]);
    net.isolate('c');
    net.run(2000);
    expect(b.left).toHaveLength(1);
    net.run(3000);
    expect(b.left[1]).toEqual(['c', false]);
  });

  it('un nouveau venu ne reçoit que la suite', () => {
    const net = new SimNet(7);
    const [a, b] = gather(net, ['a', 'b']);
    a.mesh.send('ancien');
    net.run(200);
    const c = new SimNode(net, 'c');
    net.link('a', 'c');
    net.link('b', 'c');
    net.run(200);
    a.mesh.send('nouveau');
    b.mesh.send('aussi');
    net.run(200);
    expect(texts(c, 'a')).toEqual(['nouveau']);
    expect(texts(c, 'b')).toEqual(['aussi']);
  });

  it('n’attend pas sans fin un message que plus personne ne peut redonner', () => {
    const net = new SimNet(9);
    const b = new SimNode(net, 'b');
    b.mesh.linked('a');
    b.mesh.receive('a', { k: 's', me: 'a', topo: { a: [2, ['b']] }, have: { a: 0 }, gone: [] });
    b.mesh.receive('a', { k: 'm', o: 'a', n: 1, d: 'un' });
    for (const n of [4, 5]) b.mesh.receive('a', { k: 'm', o: 'a', n, d: `n${n}` });
    net.run(10_000);
    expect(texts(b, 'a')).toEqual(['un']);
    net.run(8000);
    expect(texts(b, 'a')).toEqual(['un', 'n4', 'n5']);
    b.mesh.receive('a', { k: 'm', o: 'a', n: 6, d: 'n6' });
    expect(texts(b, 'a')).toEqual(['un', 'n4', 'n5', 'n6']);
  });

  it('remet dans l’ordre et ignore ce qui n’a pas de sens', () => {
    const net = new SimNet(8);
    const [a, b] = gather(net, ['a', 'b']);
    b.mesh.receive('a', { k: 'm', o: 'a', n: 2, d: 'deux' });
    b.mesh.receive('a', { k: 'm', o: 'a', n: 1, d: 'un' });
    b.mesh.receive('a', { k: 'm', o: 'a', n: 1, d: 'encore' });
    expect(texts(b, 'a')).toEqual(['un', 'deux']);
    for (const junk of [null, 3, 'x', [], {}, { k: 's' }, { k: 'm', o: 4 }, { k: 'm', o: 'z', n: 1, d: 1 }]) a.mesh.receive('b', junk as LinkData);
    a.mesh.receive('inconnu', { k: 'm', o: 'b', n: 1, d: 1 });
    expect(a.heard).toEqual([]);
  });
});

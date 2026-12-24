import { describe, expect, it } from 'vitest';
import { cleanCode, freshCode } from '../src/net/code';
import { Salon, type Rules, type Start } from '../src/net/salon';
import { World } from '../src/sim/world';
import { gather, SimNet, SimNode } from './reseau';

const RULES: Rules = { from: 1, to: 5, camps: 2, pact: 'free', level: 'normal', seed: 42, icbm: true };
const starts = new Map<string, Start>();

const enter = (n: SimNode, owner = false, version = 'v1', color = 0): void => {
  n.salon = new Salon(n.id, { name: n.id === 'a' ? 'Ana' : '', color, version, busy: false }, (d) => n.mesh.send(d), { change: () => {}, resume: () => {}, start: (s) => starts.set(n.id, s) }, () => n.net.now, RULES, owner);
};
const open = (seed: number, ids: string[], apart: [string, string][] = []): [SimNet, SimNode[]] => {
  const net = new SimNet(seed);
  return [net, gather(net, ids, apart, (n) => enter(n, n.id === 'a'))];
};
/** Même salon vu par tous. */
const same = (nodes: SimNode[]): void => {
  const live = nodes.filter((n) => !n.dead);
  for (const n of live) {
    expect(n.salon!.state).toEqual(live[0].salon!.state);
    expect([...n.salon!.people].sort()).toEqual([...live[0].salon!.people].sort());
  }
};
const members = (n: SimNode): (string | null)[] => n.salon!.state!.seats.map((s) => s.member);

describe('salon', () => {
  it('lit un code tapé à la main', () => {
    expect(cleanCode(' ab-c2 3d ')).toBe('ABC23D');
    expect(cleanCode('ABC1O0')).toBeNull();
    expect(cleanCode('ABCD')).toBeNull();
    for (let i = 0; i < 50; i++) expect(cleanCode(freshCode())).not.toBeNull();
  });

  it('place chaque arrivant, avec une couleur à lui', () => {
    const [, nodes] = open(1, ['a', 'b', 'c']);
    same(nodes);
    const { seats, rules, host } = nodes[0].salon!.state!;
    expect(host).toBe('a');
    expect(rules.camps).toBe(3);
    expect(members(nodes[0]).sort()).toEqual(['a', 'b', 'c']);
    expect(new Set(seats.map((s) => s.color)).size).toBe(3);
    expect(nodes[2].salon!.nameOf('a')).toBe('Ana');
    expect(nodes[2].salon!.nameOf('b')).toMatch(/^Joueur [23]$/);
  });

  it('marche aussi quand deux joueurs ne sont pas reliés entre eux', () => {
    const [net, nodes] = open(2, ['a', 'b', 'c'], [['a', 'c']]);
    net.run(1000);
    same(nodes);
    expect(members(nodes[2])).toHaveLength(3);
  });

  it('seul celui qui a la main règle la partie, chacun choisit sa couleur et son nom', () => {
    const [net, nodes] = open(3, ['a', 'b']);
    const [a, b] = nodes;
    b.salon!.setRules({ camps: 4 });
    a.salon!.setRules({ camps: 3, seed: 7 });
    b.salon!.setCard({ name: 'Bob', color: 3 });
    net.run(200);
    same(nodes);
    expect(a.salon!.state!.rules).toMatchObject({ camps: 3, seed: 7 });
    expect(a.salon!.state!.seats.find((s) => s.member === 'b')!.color).toBe(3);
    // La couleur d'un autre joueur n'est pas à prendre.
    b.salon!.setCard({ color: a.salon!.state!.seats[0].color });
    net.run(200);
    same(nodes);
    expect(a.salon!.state!.seats.find((s) => s.member === 'b')!.color).toBe(3);
    // On ne peut pas descendre sous le nombre de joueurs, ni dépasser quatre camps.
    a.salon!.setRules({ camps: 1 });
    expect(a.salon!.state!.rules.camps).toBe(2);
  });

  it('propose les joueurs contre les IA, puis deux contre deux', () => {
    const [net, nodes] = open(4, ['a', 'b']);
    const [a, b] = nodes;
    a.salon!.setRules({ camps: 4 });
    a.salon!.setRules({ pact: 'teams' });
    net.run(200);
    const teams = (): Record<string, number> => Object.fromEntries(a.salon!.state!.seats.map((s, i) => [s.member ?? `ia${i}`, s.team]));
    expect(teams()).toEqual({ a: 0, b: 0, ia2: 1, ia3: 1 });
    expect(a.salon!.hurdle).toBeNull();
    b.salon!.setTeam(1, 1);
    net.run(200);
    expect(teams().b).toBe(1);
    // Un invité ne déplace que lui-même.
    b.salon!.setTeam(0, 1);
    net.run(200);
    expect(teams().a).toBe(0);
    a.salon!.setTeam(0, 1);
    expect(a.salon!.hurdle).toBe('teams');
    a.salon!.start('x');
    expect(starts.get('a')?.game).not.toBe('x');
  });

  it('lance la même partie chez tous', () => {
    const [net, nodes] = open(5, ['a', 'b', 'c']);
    nodes[0].salon!.setRules({ camps: 4 });
    net.run(100);
    nodes[1].salon!.start('triche');
    nodes[0].salon!.start('g1');
    net.run(200);
    const s = starts.get('a')!;
    for (const id of ['b', 'c']) expect(starts.get(id)).toEqual(s);
    expect(s.game).toBe('g1');
    expect(s.members).toHaveLength(4);
    expect(s.config.players.map((p) => p.ai)).toEqual(s.members.map((m) => (m ? null : 'normal')));
    expect(s.config.players[s.members.indexOf('a')].name).toBe('Ana');
    expect(new World(s.config).brains.map((b) => b.player)).toEqual([s.members.indexOf(null)]);
  });

  it('attend ceux qui sont encore dans une partie', () => {
    const [net, nodes] = open(6, ['a', 'b']);
    nodes[1].salon!.setCard({ busy: true });
    net.run(200);
    expect(nodes[0].salon!.hurdle).toBe('busy');
    nodes[1].salon!.setCard({ busy: false });
    net.run(200);
    expect(nodes[0].salon!.hurdle).toBeNull();
  });

  it('passe la main quand le créateur s’en va, et la garde s’il revient', () => {
    const [net, nodes] = open(7, ['a', 'b', 'c']);
    nodes[0].salon!.setRules({ seed: 99 });
    net.run(200);
    nodes[0].mesh.bye();
    net.run(100);
    nodes[0].dead = true;
    net.isolate('a');
    net.run(300);
    same(nodes);
    const host = nodes[1].salon!.state!.host;
    expect(['b', 'c']).toContain(host);
    expect(nodes[1].salon!.state!.rules.seed).toBe(99);
    expect(members(nodes[1])).not.toContain('a');
    const back = new SimNode(net, 'a2');
    enter(back, true);
    net.link('a2', 'b');
    net.link('a2', 'c');
    net.run(1500);
    same(nodes.concat(back));
    expect(back.salon!.state!.host).toBe(host);
    expect(members(back).filter(Boolean).sort()).toEqual(['a2', 'b', 'c']);
  });

  it('sans créateur, un seul des invités prend la main', () => {
    const net = new SimNet(8);
    const nodes = gather(net, ['p', 'q'], [], (n) => enter(n));
    expect(nodes[0].salon!.state).toBeNull();
    net.run(6000);
    same(nodes);
    expect(nodes[0].salon!.state!.host).toBe('p');
    const late = new SimNode(net, 'z');
    enter(late, true);
    net.link('p', 'z');
    net.link('q', 'z');
    net.run(1000);
    same(nodes.concat(late));
    expect(late.salon!.state!.host).toBe('z');
  });

  it('laisse à la porte une autre version du jeu, et un cinquième joueur', () => {
    const net = new SimNet(9);
    const nodes = gather(net, ['a', 'b', 'c', 'd', 'e', 'f'], [], (n) => enter(n, n.id === 'a', n.id === 'b' ? 'v0' : 'v1'));
    net.run(1000);
    const seated = members(nodes[0]);
    expect(seated).toHaveLength(4);
    expect(seated).toContain('a');
    expect(seated).not.toContain('b');
    expect(nodes[0].salon!.fits('b')).toBe(false);
    // Lui aussi sait que c'est sa version qui le laisse dehors.
    expect(nodes[1].salon!.fits('b')).toBe(false);
    expect(nodes[2].salon!.fits('c')).toBe(true);
    same(nodes);
  });
});

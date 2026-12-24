import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import { agree, Page, Room, sameWorld, start } from './salle';

const NAMES = ['a', 'b', 'c', 'd'];
/** Scénarios joués. Une épreuve plus longue se lance avec TEMPETE=200, à partir du numéro DEPUIS. */
const COUNT = Number(process.env.TEMPETE ?? 24);
const FIRST = Number(process.env.DEPUIS ?? 1);

/** Tout ce qui peut arriver à une page : rechargée, tuée, endormie, coupée du réseau, parfois plusieurs à la fois. */
function storm(seed: number): { room: Room; story: string[] } {
  const r = new Rng(seed * 7919);
  const lags = new Map<string, number>();
  const room = new Room(seed, (a, b, x) => {
    const k = a < b ? a + b : b + a;
    if (!lags.has(k)) lags.set(k, r.range(10, 160));
    return lags.get(k)! + x.range(0, 60);
  });
  const n = 2 + r.int(3);
  const names = NAMES.slice(0, n);
  const pages = start(room, names, { camps: Math.min(4, n + r.int(2)) });
  const { game } = pages[0].match!.start;
  const story: string[] = [`${n} joueurs`];
  const later: { at: number; act: () => void }[] = [];
  let k = 0;
  const each = (): void => {
    if (++k % 40 === 0) for (const p of room.open) if (r.range(0, 1) < 0.3) p.wander();
    for (const l of later) if (l.at <= room.now) l.act();
    for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= room.now) later.splice(i, 1);
  };
  const plan = (ms: number, act: () => void): void => void later.push({ at: room.now + ms, act });
  for (let i = 0; i < 3 + r.int(4); i++) {
    room.run(r.range(100, r.range(0, 1) < 0.4 ? 1200 : 9000), each);
    const name = names[r.int(n)];
    const p = room.open.find((x) => x.name === name);
    const what = r.int(5);
    if (what === 0 || what === 1) {
      // Toujours quelqu'un pour garder la partie en mémoire.
      if (!p || p.asleep || room.open.filter((x) => x.match && !x.match.away && !x.asleep).length < 2) continue;
      const seat = names.indexOf(name);
      const wait = r.range(300, r.range(0, 1) < 0.3 ? 70_000 : 5000);
      story.push(`${Math.round(room.now)} ${name} ${what ? 'recharge' : 'est tué'}, revient dans ${Math.round(wait)}`);
      p.close(what === 1);
      plan(wait, () => new Page(room, name, { owner: seat === 0, ticket: { g: game, p: seat } }));
    } else if (what === 2) {
      if (!p || p.asleep) continue;
      const wait = r.range(500, r.range(0, 1) < 0.3 ? 80_000 : 8000);
      story.push(`${Math.round(room.now)} ${name} dort ${Math.round(wait)}`);
      p.asleep = true;
      plan(wait, () => (p.asleep = false));
    } else {
      const other = names[r.int(n)];
      const wait = r.range(500, r.range(0, 1) < 0.3 ? 80_000 : 8000);
      story.push(`${Math.round(room.now)} ${what === 3 || other === name ? `${name} isolé` : `${name}-${other} coupés`} ${Math.round(wait)}`);
      if (what === 3 || other === name) {
        room.isolate(name, false);
        plan(wait, () => room.isolate(name, true));
      } else {
        room.wire(name, other, false);
        plan(wait, () => room.wire(name, other, true));
      }
    }
  }
  while (later.length > 0) room.run(500, each);
  room.run(45_000, each);
  return { room, story };
}

describe('tempête', () => {
  for (let block = 0; block * 6 < COUNT; block++) {
    it(`tout le monde se retrouve dans la même partie, essais ${FIRST + block * 6} à ${FIRST + block * 6 + 5}`, { timeout: 300_000 }, () => {
      for (let seed = FIRST + block * 6; seed < FIRST + block * 6 + 6; seed++) {
        const { room, story } = storm(seed);
        const pages = room.open;
        const tell = `essai ${seed} : ${story.join(' ; ')}`;
        const crews = pages.map((p) => JSON.stringify((p.match as unknown as { steps?: { crew: unknown } } | null)?.steps?.crew ?? null));
        expect(new Set(crews).size, `${tell}\n${pages.map((p, i) => `${p.name} ${crews[i]} ${p.match?.away ? 'suit' : ''} ${p.starts} entrées`).join('\n')}`).toBe(1);
        expect(pages.every((p) => p.match && !p.match.away), `${tell}, tous revenus`).toBe(true);
        expect(agree(pages), tell).toBeNull();
        // Rejoindre les autres réparerait une erreur de calcul : il ne doit pas y en avoir du tout.
        expect(room.pages.map((p) => p.splits), `${tell}, sans désaccord`).toEqual(room.pages.map(() => 0));
        expect(sameWorld(room, pages), `${tell}, même partie`).toBe(true);
      }
    });
  }
});

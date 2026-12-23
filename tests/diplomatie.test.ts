import { describe, expect, it } from 'vitest';
import { NOTICE_TICKS, OFFER_TICKS, TRUCE_TICKS } from '../src/sim/diplomacy';
import { floodFill, generateMap, MAP_SIZES } from '../src/sim/map';
import { takeSnapshot } from '../src/sim/snapshot';
import type { Difficulty, SimEvent } from '../src/sim/types';
import { World } from '../src/sim/world';
import { as, built, put, run } from './helpers';

function melee(camps: number, opts: { seed?: number; ai?: Difficulty | null; teams?: number[]; diplomacy?: boolean } = {}): World {
  return new World({
    seed: opts.seed ?? 3,
    size: MAP_SIZES[camps],
    diplomacy: opts.diplomacy ?? true,
    players: Array.from({ length: camps }, (_, i) => ({ name: `J${i}`, color: i, ai: opts.ai ?? null, team: opts.teams?.[i] })),
  });
}

/** Mêlée sans terrain ni unités, pour isoler une règle. */
function field(camps = 3, diplomacy = true): World {
  const w = melee(camps, { diplomacy });
  w.units.length = 0;
  w.map.terrain.fill(0);
  w.map.version++;
  return w;
}

describe('cartes à plusieurs camps', () => {
  for (const camps of [3, 4]) {
    it(`${camps} camps : bases identiques, tout est accessible`, () => {
      for (let seed = 1; seed <= 25; seed++) {
        const S = MAP_SIZES[camps];
        const m = generateMap(seed, S, camps);
        expect(m.starts.length).toBe(camps);
        expect(m.steel.length % camps).toBe(0);
        expect(m.oil.length).toBe(camps * 5);
        // Même acier à portée de chaque base.
        const near = m.starts.map((s) => m.steel.filter((n) => Math.hypot(n.x - s.x - 1.5, n.y - s.y - 1.5) < 12).length);
        expect(new Set(near).size).toBe(1);
        expect(near[0]).toBe(10);
        const seen = floodFill(m, m.starts[0].x + 2, m.starts[0].y + 5);
        const reach = (x: number, y: number, r: number): boolean => {
          for (let dy = -1; dy <= r; dy++) for (let dx = -1; dx <= r; dx++) if (m.inside(x + dx, y + dy) && seen[m.idx(x + dx, y + dy)]) return true;
          return false;
        };
        for (const o of m.oil) expect(reach(o.x, o.y, 2), `puits, carte ${seed}`).toBe(true);
        for (const s of m.starts) expect(reach(s.x, s.y, 4), `base, carte ${seed}`).toBe(true);
        expect(m.steel.filter((n) => reach(n.x, n.y, 1)).length).toBeGreaterThan(m.steel.length * 0.9);
      }
    });
  }

  it('la carte à 4 camps est exactement symétrique par quart de tour', () => {
    const S = MAP_SIZES[4];
    for (let seed = 1; seed <= 25; seed++) {
      const m = generateMap(seed, S, 4);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (m.terrain[m.idx(x, y)] !== m.terrain[m.idx(S - 1 - y, x)]) throw new Error(`carte ${seed}, case ${x},${y}`);
    }
  });
});

describe('accords', () => {
  it("une alliance se conclut à deux, partage la vue et arrête les tirs", () => {
    const w = field();
    const a = put(w, 0, 'rifle', 60, 60);
    const b = put(w, 1, 'rifle', 63, 60);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' })]);
    expect(w.relation(0, 1)).toBe('enemy');
    run(w, 1, [as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    expect(w.relation(0, 1)).toBe('ally');
    expect(w.relation(1, 0)).toBe('ally');
    const hp = [a.hp, b.hp];
    run(w, 200);
    expect([a.hp, b.hp]).toEqual(hp);
    const s = w.map.starts[1];
    expect(w.players[0].vis[w.map.idx(s.x + 1, s.y + 5)]).toBe(2);
    expect(w.players[2].vis[w.map.idx(s.x + 1, s.y + 5)]).toBe(0);
  });

  it('une trêve expire et la guerre reprend', () => {
    const w = field();
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'truce' }), as(1, { t: 'diplo', to: 0, act: 'truce' })]);
    expect(w.relation(0, 1)).toBe('neutral');
    run(w, TRUCE_TICKS - 1);
    expect(w.relation(0, 1)).toBe('neutral');
    run(w, 2);
    expect(w.relation(0, 1)).toBe('enemy');
  });

  it('rompre un accord laisse un préavis et entache la réputation', () => {
    const w = field(4);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' }), as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'war' })]);
    expect(w.relation(0, 1)).toBe('ally');
    expect(w.diplomacy.betrayals).toEqual([1, 0, 0, 0]);
    run(w, NOTICE_TICKS - 1);
    expect(w.relation(0, 1)).toBe('ally');
    run(w, 1);
    expect(w.relation(0, 1)).toBe('enemy');
  });

  it('une offre expire, se refuse et se retire', () => {
    const w = field();
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'truce' })]);
    run(w, OFFER_TICKS + 1);
    run(w, 1, [as(1, { t: 'diplo', to: 0, act: 'truce' })]);
    expect(w.relation(0, 1)).toBe('enemy');
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'refuse' })]);
    expect(w.diplomacy.offers[1][0]).toBeNull();
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' })]);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'withdraw' })]);
    run(w, 1, [as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    expect(w.relation(0, 1)).toBe('enemy');
  });

  it("une alliance ne peut pas supprimer le dernier adversaire", () => {
    const w = field(3);
    const pact = (a: number, b: number) => [as(a, { t: 'diplo' as const, to: b, act: 'ally' as const }), as(b, { t: 'diplo' as const, to: a, act: 'ally' as const })];
    run(w, 1, pact(0, 1));
    run(w, 1, pact(1, 2));
    expect(w.relation(1, 2)).toBe('ally');
    run(w, 1, pact(0, 2));
    expect(w.relation(0, 2)).toBe('enemy');
    expect(w.over).toBe(false);
  });

  it('les alliés gagnent ensemble, une simple trêve ne termine pas la partie', () => {
    const w = field(3);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'truce' }), as(1, { t: 'diplo', to: 0, act: 'truce' })]);
    run(w, 1, [as(2, { t: 'surrender' })]);
    expect(w.over).toBe(false);
    const v = field(3);
    run(v, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' }), as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    run(v, 1, [as(2, { t: 'surrender' })]);
    expect(v.over).toBe(true);
    expect(v.winners).toEqual([0, 1]);
  });

  it('sans diplomatie, les relations de départ sont définitives', () => {
    const w = melee(4, { teams: [0, 0, 1, 1], diplomacy: false });
    expect(w.relation(0, 1)).toBe('ally');
    expect(w.relation(1, 2)).toBe('enemy');
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'war' }), as(0, { t: 'diplo', to: 2, act: 'truce' }), as(2, { t: 'diplo', to: 0, act: 'truce' })]);
    run(w, NOTICE_TICKS + 5);
    expect(w.relation(0, 1)).toBe('ally');
    expect(w.relation(0, 2)).toBe('enemy');
  });
});

describe('coopération', () => {
  it("les dons sont limités à ce qu'on possède", () => {
    const w = field();
    const total = w.players[0].steel + w.players[1].steel;
    run(w, 1, [as(0, { t: 'gift', to: 1, steel: 9999, oil: -50 })]);
    expect(w.players[0].steel).toBe(0);
    expect(w.players[1].steel).toBe(total);
    expect(w.players[0].oil).toBe(w.players[1].oil);
    run(w, 1, [as(0, { t: 'gift', to: 0, steel: 5, oil: 0 }), as(0, { t: 'gift', to: 9, steel: 5, oil: 0 }), as(1, { t: 'gift', to: 0, steel: Number.NaN, oil: 0 })]);
    expect(w.players[1].steel).toBeGreaterThanOrEqual(total);
  });

  it('un sapeur répare et achève les bâtiments d’un allié, pas ceux d’un ennemi', () => {
    const w = field();
    const b = built(w, 1, 'barracks', 60, 60);
    const u = put(w, 0, 'worker', 59, 59);
    b.hp = 200;
    run(w, 100, [as(0, { t: 'assist', units: [u.id], building: b.id })]);
    expect(b.hp).toBe(200);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' }), as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    run(w, 100, [as(0, { t: 'assist', units: [u.id], building: b.id })]);
    expect(b.hp).toBeGreaterThan(200);
  });

  it('les offres et les signaux ne sont montrés qu’aux intéressés', () => {
    const w = field(4);
    run(w, 1, [as(0, { t: 'diplo', to: 1, act: 'ally' }), as(1, { t: 'diplo', to: 0, act: 'ally' })]);
    run(w, 1, [as(2, { t: 'diplo', to: 0, act: 'truce' }), as(0, { t: 'signal', kind: 'attack', x: 10, y: 10 })]);
    const seen = (p: number): SimEvent['t'][] => takeSnapshot(w, p, true).events.map((e) => e.t).filter((t) => t === 'offer' || t === 'signal');
    expect(seen(0)).toEqual(['offer', 'signal']);
    expect(seen(1)).toEqual(['signal']);
    expect(seen(2)).toEqual(['offer']);
    expect(seen(3)).toEqual([]);
    expect(takeSnapshot(w, 3, true).diplo!.offers).toEqual([]);
    expect(takeSnapshot(w, 0, true).diplo!.offers.length).toBe(1);
  });
});

describe('IA diplomate', () => {
  it('répond toujours aux offres, en quelques secondes', () => {
    const w = melee(4, { ai: 'normal', seed: 12 });
    let answers = 0;
    for (let i = 0; i < 260; i++) {
      w.step(i === 20 ? [1, 2, 3].map((p) => as(0, { t: 'diplo', to: p, act: 'ally' })) : []);
      for (const e of w.events) if ((e.t === 'refused' && e.to === 0) || (e.t === 'relation' && e.a === 0)) answers++;
    }
    expect(answers).toBe(3);
  });

  it('cède plus volontiers à qui lui fait des dons', () => {
    let gave = 0;
    let plain = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const bribe of [false, true]) {
        const w = melee(3, { seed, ai: 'normal' });
        w.players[0].steel += 2000;
        for (let i = 0; i < 500; i++) {
          w.step(i === 10 && bribe ? [as(0, { t: 'gift', to: 1, steel: 400, oil: 0 })] : i === 200 ? [as(0, { t: 'diplo', to: 1, act: 'truce' })] : []);
        }
        if (w.relation(0, 1) === 'neutral') bribe ? gave++ : plain++;
      }
    }
    expect(gave).toBeGreaterThan(plain);
  });

  it('envoie de l’aide à un allié qui la demande', () => {
    const w = melee(4, { ai: 'normal', teams: [0, 0, 1, 1], diplomacy: false, seed: 8 });
    run(w, 1);
    for (let i = 0; i < 8; i++) put(w, 1, 'rifle', w.map.starts[1].x + 2 + i * 0.7, w.map.starts[1].y + 6);
    const s = w.map.starts[0];
    const lines: string[] = [];
    let close = Infinity;
    for (let i = 0; i < 1400; i++) {
      w.step(i % 700 === 30 ? [as(0, { t: 'signal', kind: 'help', x: s.x + 8, y: s.y + 2 })] : []);
      for (const e of w.events) if (e.t === 'say' && e.to === 0) lines.push(e.line);
      for (const u of w.units) if (u.owner === 1 && u.kind === 'rifle') close = Math.min(close, Math.hypot(u.x - s.x - 8, u.y - s.y - 2));
    }
    expect(lines).toContain('coming');
    expect(close).toBeLessThan(25);
  });

  it('une mêlée diplomatique reste déterministe', () => {
    const a = melee(4, { ai: 'normal', seed: 21 });
    const b = melee(4, { ai: 'normal', seed: 21 });
    for (let i = 0; i < 4 * 60 * 20; i++) {
      a.step();
      b.step();
      if (i % 400 === 0) expect(a.hash()).toBe(b.hash());
    }
    expect(a.hash()).toBe(b.hash());
  });
});

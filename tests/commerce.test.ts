import { describe, expect, it } from 'vitest';
import { Diplomat } from '../src/ai/diplomat';
import { MEN_CAP, MEN_LOT, OIL_LOT, OIL_PRICE, sec, TRADER_LOOT, TRADER_MAX, UNITS } from '../src/sim/data';
import { NOTICE_TICKS } from '../src/sim/diplomacy';
import { floodFill, generateMap, MAP_SIZES } from '../src/sim/map';
import { canPlace } from '../src/sim/orders';
import { loadWorld, saveWorld } from '../src/sim/save';
import { takeSnapshot } from '../src/sim/snapshot';
import { bestRoute, purchase, sale } from '../src/sim/trade';
import type { Command, DiploAct, SimEvent } from '../src/sim/types';
import { World } from '../src/sim/world';
import { arena, as, built, newWorld, put, run } from './helpers';

/** Trois camps qui peuvent négocier, sur un terrain nu. */
function trio(diplomacy = true, teams?: number[]): World {
  const w = new World({ seed: 3, size: MAP_SIZES[3], diplomacy, players: [0, 1, 2].map((i) => ({ name: `J${i}`, color: i, ai: null, team: teams?.[i] })) });
  for (const u of w.units) u.hp = 0;
  w.map.terrain.fill(0);
  w.map.version++;
  w.step();
  return w;
}
const diplo = (from: number, to: number, act: DiploAct, terms: { steel?: number; oil?: number; against?: number } = {}) => as(from, { t: 'diplo', to, act, ...terms });
const collect = (w: World, ticks: number): SimEvent[] => {
  const out: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    w.step();
    out.push(...w.events);
  }
  return out;
};

describe('marché', () => {
  it('vend et achète du pétrole, et chaque échange pousse le cours', () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 40, 40);
    const p = w.players[0];
    p.steel = 1000;
    p.oil = 200;
    const first = sale(OIL_PRICE);
    w.step([as(0, { t: 'exchange', building: m.id, want: 'steel' })]);
    expect([p.oil, p.steel - 1000]).toEqual([200 - OIL_LOT, first]);
    expect(w.oilPrice).toBeLessThan(OIL_PRICE);
    // Racheter aussitôt coûte la commission.
    const back = purchase(w.oilPrice);
    w.step([as(0, { t: 'exchange', building: m.id, want: 'oil' })]);
    expect(p.oil).toBe(200);
    expect(p.steel).toBe(1000 + first - back);
    expect(back).toBeGreaterThan(first);
  });

  it('le cours est commun à tous et revient à la normale', () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 40, 40);
    w.players[0].oil = 5000;
    w.step(Array.from({ length: 20 }, () => as(0, { t: 'exchange', building: m.id, want: 'steel' })));
    expect(w.oilPrice).toBeLessThan(OIL_PRICE * 0.3);
    expect(takeSnapshot(w, 1, true).me!.oilPrice).toBe(w.oilPrice);
    run(w, sec(600));
    expect(w.oilPrice).toBeGreaterThan(OIL_PRICE * 0.85);
  });

  it('engage des volontaires, de plus en plus cher et sans dépasser le plafond', () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 40, 40);
    const p = w.players[0];
    p.steel = 1000;
    p.men = 10;
    const hire = as(0, { t: 'exchange', building: m.id, want: 'men' });
    w.step([hire]);
    const first = 1000 - p.steel;
    expect(p.men).toBe(10 + MEN_LOT);
    w.step([hire]);
    expect(1000 - first - p.steel).toBeGreaterThan(first);
    p.men = MEN_CAP - MEN_LOT + 1;
    const { steel } = p;
    w.step([hire]);
    expect(p.steel).toBeGreaterThanOrEqual(steel);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'menFull')).toBe(true);
  });

  it("refuse sans réserves, sans marché en service, ou au marché d'un autre", () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 40, 40);
    const p = w.players[0];
    p.oil = OIL_LOT - 1;
    p.steel = 10;
    w.step([as(0, { t: 'exchange', building: m.id, want: 'steel' }), as(0, { t: 'exchange', building: m.id, want: 'oil' })]);
    expect(w.events.filter((e) => e.t === 'notice').map((e) => e.t === 'notice' && e.code)).toEqual(['noOil', 'noSteel']);
    p.oil = 500;
    m.sabotage = 100;
    w.players[1].oil = 500;
    w.step([as(0, { t: 'exchange', building: m.id, want: 'steel' }), as(1, { t: 'exchange', building: m.id, want: 'steel' })]);
    expect([p.oil, w.players[1].oil, w.oilPrice]).toEqual([500, 500, OIL_PRICE]);
  });
});

describe('camions marchands', () => {
  it('chaque carte a un poste frontière par camp, accessible et à distance égale', () => {
    for (const camps of [2, 3, 4]) {
      for (let seed = 1; seed <= 25; seed++) {
        const m = generateMap(seed, MAP_SIZES[camps], camps);
        expect(m.posts.length).toBe(camps);
        const seen = floodFill(m, m.starts[0].x + 2, m.starts[0].y + 5);
        const far = m.starts.map((s) => Math.min(...m.posts.map((p) => Math.hypot(p.x - s.x - 1.5, p.y - s.y - 1.5))));
        expect(Math.max(...far) - Math.min(...far), `${camps} camps, carte ${seed}`).toBeLessThan(3);
        for (const p of m.posts) expect(seen[m.idx(p.x, p.y)]).toBe(1);
      }
    }
  });

  it('un camion neuf part seul au poste frontière et rapporte de l’acier', () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 20, 60);
    const p = w.players[0];
    p.steel = 80;
    w.step([as(0, { t: 'train', building: m.id, kind: 'trader' })]);
    expect(p.steel).toBeLessThan(5);
    const events = collect(w, sec(120));
    const paid = events.filter((e) => e.t === 'trade');
    expect(paid.length).toBeGreaterThan(0);
    expect(p.traded).toBe(paid.reduce((n, e) => n + (e.t === 'trade' ? e.steel : 0), 0));
    expect(p.traded).toBeGreaterThan(30);
  });

  it('à distance égale, deux camps prennent des postes différents', () => {
    const w = new World({ seed: 5, size: 96, players: [0, 1].map((i) => ({ name: `J${i}`, color: i, ai: null })) });
    const routes = [0, 1].map((i) => bestRoute(w, i, w.solid.find((b) => b.owner === i)!)!.post);
    expect(new Set(routes).size).toBe(2);
  });

  it("chez un partenaire, tout le monde y gagne ; la guerre détourne la route", () => {
    const w = trio();
    const home = built(w, 0, 'market', 40, 40);
    const guest = built(w, 1, 'market', 40, 70);
    const u = put(w, 0, 'trader', 45, 45);
    w.step([as(0, { t: 'trade', units: [u.id], market: guest.id })]);
    expect(u.orders.length, 'pas de commerce avec un ennemi').toBe(0);
    w.diplomacy.relations[0][1] = w.diplomacy.relations[1][0] = 'neutral';
    w.diplomacy.truceEnd[0][1] = w.diplomacy.truceEnd[1][0] = 99999;
    expect(bestRoute(w, 0, home)).toEqual({ market: guest.id, post: -1 });
    w.step([as(0, { t: 'trade', units: [u.id] })]);
    expect(u.orders[0]).toMatchObject({ k: 'trade', market: guest.id });
    const before = w.players[1].steel;
    run(w, sec(75));
    expect(w.players[0].traded).toBeGreaterThan(0);
    expect(w.players[1].traded).toBeGreaterThan(0);
    expect(w.players[1].steel).toBeGreaterThan(before + 10);
    expect(w.diplomacy.trade[0][1]).toBeGreaterThan(0);
    w.diplomacy.relations[0][1] = w.diplomacy.relations[1][0] = 'enemy';
    run(w, 5);
    expect(u.orders[0]).toMatchObject({ k: 'trade', market: 0 });
  });

  it("l'ennemi qui détruit un camion ramasse un butin", () => {
    const w = arena(7);
    const u = put(w, 0, 'trader', 40, 40);
    u.carry = 60;
    u.hp = 5;
    put(w, 1, 'mg', 43, 40);
    const before = w.players[1].steel;
    const events = collect(w, sec(8));
    const loot = events.find((e) => e.t === 'plunder');
    expect(loot).toMatchObject({ by: 1, to: 0, steel: TRADER_LOOT + 30 });
    expect(w.players[1].steel).toBeGreaterThanOrEqual(before + TRADER_LOOT + 30);
  });

  it('sans marché le camion attend, puis repart', () => {
    const w = arena(7);
    const u = put(w, 0, 'trader', 30, 60);
    const m = built(w, 0, 'market', 20, 60);
    w.step([as(0, { t: 'trade', units: [u.id], post: 0 })]);
    run(w, 40);
    m.hp = 0;
    run(w, 5);
    const { x, y } = u;
    run(w, 40);
    expect(Math.hypot(u.x - x, u.y - y)).toBeLessThan(0.5);
    expect(u.orders.length).toBe(1);
    built(w, 0, 'market', 24, 66);
    run(w, sec(110));
    expect(w.players[0].traded).toBeGreaterThan(0);
  });

  it('dix camions au plus, et rien ne se construit sur un poste', () => {
    const w = arena(7);
    const m = built(w, 0, 'market', 20, 60);
    w.players[0].steel = 9999;
    for (let i = 0; i < TRADER_MAX; i++) put(w, 0, 'trader', 30 + i, 30);
    w.step([as(0, { t: 'train', building: m.id, kind: 'trader' })]);
    expect(m.queue.length).toBe(0);
    expect(w.events.some((e) => e.t === 'notice' && e.code === 'traderLimit')).toBe(true);
    w.players[0].vis.fill(2);
    const p = w.map.posts[0];
    expect(canPlace(w, 0, 'depot', p.x, p.y - 2)).toBe(false);
    expect(canPlace(w, 0, 'trench', p.x + 1, p.y)).toBe(false);
    expect(UNITS.trader.weapon).toBeNull();
  });

  it('une sauvegarde garde le cours, les routes et le chargement', () => {
    // Le terrain se redessine à partir de la graine : une vraie carte.
    const w = newWorld(7);
    built(w, 0, 'market', 20, 24);
    const u = put(w, 0, 'trader', 26, 26);
    w.step([as(0, { t: 'trade', units: [u.id], post: 0 })]);
    w.oilPrice = 1.1;
    run(w, sec(30));
    const copy = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))));
    run(w, sec(40));
    run(copy, sec(40));
    expect(copy.hash()).toBe(w.hash());
    expect(copy.players[0].traded).toBe(w.players[0].traded);
  });
});

describe('négociation', () => {
  it('une trêve peut se payer, dans un sens ou dans l’autre', () => {
    const w = trio();
    const [a, b] = w.players;
    a.steel = b.steel = 300;
    w.step([diplo(0, 1, 'truce', { steel: 150 })]);
    w.step([diplo(1, 0, 'accept', { steel: 150, oil: 0 })]);
    expect(w.relation(0, 1)).toBe('neutral');
    expect(Math.round((b.steel - a.steel) / 100)).toBe(3);
    // Demander un paiement.
    const c = w.players[2];
    c.steel = 300;
    a.steel = 100;
    w.step([diplo(0, 2, 'truce', { steel: -200 })]);
    w.step([diplo(2, 0, 'accept')]);
    expect(a.steel).toBeGreaterThanOrEqual(300);
    expect(c.steel).toBeLessThan(105);
  });

  it('rien n’est conclu si l’un des deux ne peut pas payer', () => {
    const w = trio();
    const [a, b] = w.players;
    a.steel = 200;
    b.steel = 50;
    w.step([diplo(0, 1, 'truce', { steel: 500 })]);
    expect(w.diplomacy.offers[0][1]).toBeNull();
    w.step([diplo(0, 1, 'truce', { steel: -100 })]);
    w.step([diplo(1, 0, 'accept')]);
    expect(w.relation(0, 1)).toBe('enemy');
    // L'offre reste sur la table : il peut encore réunir la somme.
    expect(w.diplomacy.offers[0][1]).not.toBeNull();
    // Celui qui promettait a tout dépensé entre-temps.
    w.step([diplo(0, 1, 'withdraw'), diplo(0, 1, 'truce', { steel: 150 })]);
    a.steel = 0;
    w.step([diplo(1, 0, 'accept')]);
    expect(w.relation(0, 1)).toBe('enemy');
    expect(w.events.some((e) => e.t === 'say' && e.line === 'poor')).toBe(true);
  });

  it('une contre-offre remplace l’offre, et on n’accepte que ce qu’on a lu', () => {
    const w = trio();
    w.players[0].steel = w.players[1].steel = 400;
    w.step([diplo(0, 1, 'truce')]);
    w.step([diplo(1, 0, 'truce', { steel: -100 })]);
    expect(w.events.some((e) => e.t === 'offer' && e.counter && e.steel === -100)).toBe(true);
    expect(w.diplomacy.offers[0][1]).toBeNull();
    w.step([diplo(1, 0, 'truce', { steel: -300 })]);
    w.step([diplo(0, 1, 'accept', { steel: -100 })]);
    expect(w.relation(0, 1)).toBe('enemy');
    w.step([diplo(0, 1, 'accept', { steel: -300 })]);
    expect(w.relation(0, 1)).toBe('neutral');
  });

  it('les échanges se font entre partenaires seulement', () => {
    const w = trio();
    const [a, b] = w.players;
    a.oil = 200;
    b.steel = 400;
    w.step([diplo(0, 1, 'deal', { oil: 100, steel: -170 })]);
    expect(w.diplomacy.offers[0][1]).toBeNull();
    w.step([diplo(0, 1, 'truce'), diplo(1, 0, 'truce')]);
    w.step([diplo(0, 1, 'deal', { oil: 100, steel: -170 })]);
    w.step([diplo(1, 0, 'accept')]);
    expect([a.oil, b.oil]).toEqual([100, 100]);
    expect(w.diplomacy.trade[0][1]).toBe(370);
    // Avec des alliances définitives, il reste les échanges.
    const t = trio(false, [1, 1, 2]);
    t.players[0].oil = 100;
    t.players[1].steel = 300;
    t.step([diplo(0, 1, 'deal', { oil: 50, steel: -80 })]);
    t.step([diplo(1, 0, 'war'), diplo(1, 0, 'accept')]);
    expect(t.players[1].oil).toBe(50);
    expect(t.relation(0, 1)).toBe('ally');
  });

  it('un partenaire peut entrer en guerre à notre demande', () => {
    const w = trio();
    w.step([diplo(0, 1, 'truce'), diplo(1, 0, 'truce'), diplo(1, 2, 'truce'), diplo(2, 1, 'truce')]);
    w.players[0].steel = 300;
    w.step([diplo(0, 1, 'join', { against: 2, steel: 100 })]);
    w.step([diplo(1, 0, 'accept')]);
    expect(w.events.some((e) => e.t === 'sealed' && e.kind === 'join' && e.against === 2)).toBe(true);
    expect(w.events.some((e) => e.t === 'breach' && e.from === 1 && e.to === 2)).toBe(true);
    run(w, NOTICE_TICKS + 2);
    expect(w.relation(1, 2)).toBe('enemy');
    expect(w.relation(0, 1)).toBe('neutral');
    // On ne pousse pas contre quelqu'un avec qui l'on est soi-même en paix.
    w.step([diplo(1, 0, 'join', { against: 0 })]);
    expect(w.diplomacy.offers[1][0]).toBeNull();
  });

  it("l'opinion et la réputation se voient, les offres restent privées", () => {
    const w = trio();
    w.step([diplo(0, 1, 'truce', { steel: 50 }), as(1, { t: 'mood', to: 0, value: 4 })]);
    const mine = takeSnapshot(w, 0, true).diplo!;
    expect(mine.moods[1]).toBe(4);
    expect(mine.offers[0]).toMatchObject({ from: 0, to: 1, steel: 50 });
    const other = takeSnapshot(w, 2, true).diplo!;
    expect(other.offers).toEqual([]);
    expect(other.moods[1]).toBe(2);
    w.step([diplo(1, 0, 'accept')]);
    w.step([diplo(1, 0, 'war')]);
    expect(takeSnapshot(w, 2, true).diplo!.betrayals).toEqual([0, 1, 0]);
  });
});

describe("l'ordinateur négocie", () => {
  /** Ce que répond l'IA du camp 1 à une offre du camp 0, à ce degré d'estime. */
  function reply(opinion: number, act: DiploAct, terms: { steel?: number; oil?: number; against?: number }, prepare: (w: World) => void = () => {}): { answer: Extract<Command, { t: 'diplo' }>; ai: Diplomat; w: World } {
    const w = trio();
    for (const p of w.players) p.steel = p.oil = 1000;
    const ai = new Diplomat(1, 3, 3);
    prepare(w);
    w.step([diplo(0, 1, act, terms)]);
    for (let i = 0; i < sec(12); i++) {
      ai.opinion[0] = opinion;
      const out: Command[] = [];
      ai.think(w, 5, out);
      const answer = out.find((c) => c.t === 'diplo' && c.to === 0);
      if (answer?.t === 'diplo') return { answer, ai, w };
      w.step();
    }
    throw new Error('sans réponse');
  }
  const truce = (w: World): void => {
    w.step([diplo(0, 1, 'truce'), diplo(1, 0, 'truce')]);
    expect(w.relation(0, 1)).toBe('neutral');
  };

  it('un paiement emporte une trêve refusée, et elle dit son prix quand il en faut peu', () => {
    // Le degré d'estime où elle hésite dépend de son caractère : on le cherche.
    const free = (o: number): DiploAct => reply(o, 'truce', {}).answer.act;
    let edge = 40;
    while (edge > -90 && free(edge) === 'accept') edge -= 5;
    const priced = reply(edge, 'truce', {}).answer;
    expect(priced.act).toBe('truce');
    expect(priced.steel).toBeLessThan(0);
    // Payer ce prix suffit.
    expect(reply(edge, 'truce', { steel: -priced.steel! }).answer.act).toBe('accept');
    // La haine ne s'achète pas.
    expect(reply(-95, 'truce', { steel: 900 }).answer.act).toBe('refuse');
  });

  it('un échange juste passe, un échange un peu court est corrigé, une arnaque est refusée', () => {
    expect(reply(0, 'deal', { steel: 400, oil: -100 }, truce).answer.act).toBe('accept');
    const short = reply(0, 'deal', { steel: 90, oil: -100 }, truce).answer;
    if (short.act === 'deal') expect(-short.steel!).toBeGreaterThan(90);
    else expect(short.act).toBe('refuse');
    expect(reply(0, 'deal', { steel: 10, oil: -200 }, truce).answer.act).toBe('refuse');
  });

  it("sans de quoi payer, elle propose ce qu'elle peut", () => {
    const { answer } = reply(30, 'deal', { oil: 200, steel: -200 }, (w) => {
      truce(w);
      w.players[1].steel = 150;
      w.players[1].oil = 0;
    });
    expect(answer.act).toBe('deal');
    // Elle donne au plus ce qu'elle a, et demande moins de pétrole.
    expect(answer.steel).toBeGreaterThan(0);
    expect(answer.steel).toBeLessThan(150);
    expect(answer.oil).toBeLessThan(0);
    expect(answer.oil).toBeGreaterThan(-200);
  });

  it('un bon ami entre en guerre à notre demande, un camp hostile non', () => {
    const friend = reply(95, 'join', { against: 2, steel: 300 }, truce);
    expect(friend.answer.act).toBe('accept');
    friend.w.step([as(1, friend.answer)]);
    expect(friend.w.relation(1, 2)).toBe('enemy');
    friend.ai.think(friend.w, 5, []);
    expect(friend.ai.foe).toBe(2);
    expect(reply(-60, 'join', { against: 2 }, truce).answer.act).toBe('refuse');
  });
});

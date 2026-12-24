import { Runner, type FromHost, type HostSave } from '../src/host/runner';
import type { GameHost } from '../src/host/host';
import type { LinkData, LinkEvents } from '../src/net/link';
import type { Live, Match } from '../src/net/match';
import { Party, type Line } from '../src/net/party';
import type { Rules } from '../src/net/salon';
import { Rng } from '../src/sim/rng';
import type { PlayerId } from '../src/sim/types';
import type { World } from '../src/sim/world';

/** Salon simulé : de vraies `Party` et de vrais moteurs, sur un réseau et une horloge factices. */

export const RULES: Rules = { from: 1, to: 2, camps: 2, pact: 'war', level: 'normal', seed: 42, icbm: false };

interface Peer {
  id: string;
  on: LinkEvents;
  page: Page;
  gone: boolean;
}

export class Room {
  now = 0;
  pages: Page[] = [];
  peers: Peer[] = [];
  readonly rng: Rng;
  private queue: { at: number; from: Peer; to: Peer; fn: () => void }[] = [];
  private busy = new Map<string, number>();
  private cut = new Set<string>();

  constructor(
    seed: number,
    public delay: (a: string, b: string, rng: Rng) => number = () => 30,
  ) {
    this.rng = new Rng(seed);
  }

  private key = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  linked = (a: Peer, b: Peer): boolean => a !== b && !a.gone && !b.gone && !this.cut.has(this.key(a.page.name, b.page.name));

  post(from: Peer, to: Peer, fn: () => void): void {
    const way = `${from.id}>${to.id}`;
    const at = Math.max(this.now + this.delay(from.page.name, to.page.name, this.rng), this.busy.get(way) ?? 0);
    this.busy.set(way, at);
    this.queue.push({ at, from, to, fn });
  }

  /** Coupe ou rétablit la liaison entre deux joueurs. */
  wire(a: string, b: string, up: boolean): void {
    const k = this.key(a, b);
    if (this.cut.has(k) === !up) return;
    const of = (n: string): Peer[] => this.peers.filter((p) => p.page.name === n && !p.gone);
    if (up) this.cut.delete(k);
    for (const x of of(a)) {
      for (const y of of(b)) {
        if (!up) this.queue = this.queue.filter((q) => !((q.from === x && q.to === y) || (q.from === y && q.to === x)));
        this.post(x, y, () => (up ? y.on.join(x.id) : y.on.leave(x.id)));
        this.post(y, x, () => (up ? x.on.join(y.id) : x.on.leave(y.id)));
      }
    }
    if (!up) this.cut.add(k);
  }

  isolate(name: string, up: boolean): void {
    for (const p of new Set(this.pages.map((x) => x.name))) if (p !== name) this.wire(name, p, up);
  }

  run(ms: number, each?: () => void): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 5;
      const due = this.queue.filter((q) => q.at <= this.now && !q.to.page.asleep).sort((a, b) => a.at - b.at);
      this.queue = this.queue.filter((q) => !due.includes(q));
      for (const q of due) if (!q.to.gone) q.fn();
      for (const p of this.pages) p.tick();
      each?.();
    }
  }

  /** Avance jusqu'à ce que la condition soit vraie. Rend le temps passé, ou -1. */
  until(ok: () => boolean, max = 20_000): number {
    const from = this.now;
    while (this.now - from < max) {
      this.run(50);
      if (ok()) return this.now - from;
    }
    return -1;
  }

  get open(): Page[] {
    return this.pages.filter((p) => !p.closed);
  }
}

/** Page ouverte par un joueur. */
export class Page {
  readonly party: Party;
  asleep = false;
  closed = false;
  runner: Runner | null = null;
  match: Match | null = null;
  /** Tours donnés au moteur et empreintes, par partie. */
  turns = new Map<number, string>();
  hashes = new Map<number, number>();
  saves: [HostSave, PlayerId | null][] = [];
  said: [PlayerId, string, boolean][] = [];
  splits = 0;
  lost = 0;
  starts = 0;
  backs: [PlayerId, string][] = [];
  relieved: PlayerId[] = [];
  /** Plus longue attente pendant la partie, en ms. */
  worst = 0;
  private beat: () => void = () => {};
  private at = 0;

  constructor(
    readonly room: Room,
    readonly name: string,
    { owner = false, ticket = null, sits = null, rules = RULES }: { owner?: boolean; ticket?: { g: string; p: PlayerId } | null; sits?: PlayerId | null; rules?: Rules } = {},
  ) {
    room.pages.push(this);
    const line: Line = {
      now: () => room.now,
      every: (beat) => {
        this.beat = beat;
        return () => (this.beat = () => {});
      },
      link: (on) => {
        const me: Peer = { id: `${name}${room.peers.length}`, on, page: this, gone: false };
        const others = room.peers.filter((p) => room.linked(p, me));
        room.peers.push(me);
        for (const p of others) {
          room.post(me, p, () => p.on.join(me.id));
          room.post(p, me, () => on.join(p.id));
        }
        return {
          send: (data: LinkData, to?: string) => {
            const text = JSON.stringify(data);
            const p = room.peers.find((x) => x.id === to);
            if (p && room.linked(me, p)) room.post(me, p, () => p.on.message(me.id, JSON.parse(text) as LinkData));
          },
          route: async () => null,
          leave: async () => {
            for (const p of room.peers) if (room.linked(me, p)) room.post(me, p, () => p.on.leave(me.id));
            me.gone = true;
          },
        };
      },
    };
    this.party = new Party(
      'ABCDEF',
      { name, color: room.pages.length - 1, version: 'v1', busy: false },
      { ...rules },
      owner,
      {
        change: () => {},
        start: (m) => this.play(m),
        place: () => sits,
        comeback: (l: Live) => (ticket && l.g === ticket.g ? ticket.p : null),
        apart: () => {},
        lost: () => this.lost++,
      },
      undefined,
      line,
    );
  }

  get world(): World {
    return (this.runner as unknown as { world: World }).world;
  }

  private play(m: Match): void {
    this.match = m;
    this.starts++;
    this.turns = new Map();
    this.hashes = new Map();
    const hear = (r: FromHost): void => {
      if (r.type === 'began') {
        if (!m.away) this.worst = Math.max(this.worst, r.wait);
        m.began(r.n, r.wait);
      } else if (r.type === 'hash') {
        this.hashes.set(r.n, r.hash);
        m.hash(r.n, r.hash);
      }
      if (r.type === 'state') m.state(r.n, JSON.parse(JSON.stringify(r.save)) as HostSave);
    };
    const runner = new Runner(m.start.config, m.player, hear, m.from, m.level);
    this.runner = runner;
    const host = {
      turn: (turn) => {
        this.turns.set(turn.n, JSON.stringify(turn));
        runner.receive({ type: 'turn', turn });
      },
      setSpeed: (value) => runner.receive({ type: 'speed', value }),
    } as GameHost;
    m.attach(host, {
      hold: () => {},
      relief: (p) => this.relieved.push(p),
      back: (p, name) => this.backs.push([p, name]),
      pause: () => {},
      split: () => this.splits++,
      saved: (save, by) => this.saves.push([save, by]),
      say: (p, text, allies) => this.said.push([p, text, allies]),
    });
  }

  tick(): void {
    if (this.closed || this.asleep) return;
    this.runner?.advance(this.room.now);
    if (this.room.now - this.at < 100) return;
    this.at = this.room.now;
    if (this.match) this.match.tick = this.world.tick;
    this.beat();
  }

  /** Ferme la page, avec un au revoir ou d'un coup sec. */
  close(polite: boolean): void {
    if (polite) this.party.leave(true);
    this.closed = true;
    if (!polite) for (const p of this.room.peers) if (p.page === this) p.gone = true;
    // Les autres voient la liaison tomber, même sans au revoir.
    if (!polite) for (const p of this.room.peers) if (!p.gone) for (const me of this.room.peers) if (me.page === this) this.room.post(me, p, () => p.on.leave(me.id));
  }

  /** Déplace toutes ses unités, pour que ses ordres se voient. */
  wander(): void {
    const { match, room } = this;
    if (!match || match.away || this.closed || this.asleep) return;
    const units = this.world.units.filter((u) => u.owner === match.player).map((u) => u.id);
    match.order({ t: 'move', units, x: room.rng.range(4, 60), y: room.rng.range(4, 60) });
  }
}

/** Ouvre un salon, attend que tous se voient, et lance la partie. */
export function start(room: Room, names: string[], rules: Partial<Rules> = {}): Page[] {
  const pages: Page[] = [];
  // L'un après l'autre, pour que chacun ait le camp de son rang.
  for (const n of names) {
    pages.push(new Page(room, n, { owner: pages.length === 0, rules: { ...RULES, ...rules } }));
    if (room.until(() => pages[0].party.salon.state!.seats.filter((s) => s.member).length === pages.length) < 0) throw new Error('salon incomplet');
  }
  const [host] = pages;
  room.run(300);
  host.party.start();
  if (room.until(() => pages.every((p) => p.match && p.world.tick > 20)) < 0) throw new Error('partie non lancée');
  return pages;
}

/** Tours joués par tous : les mêmes partout. */
export function agree(pages: Page[]): string | null {
  const [a, ...rest] = pages;
  for (const b of rest) {
    let common = 0;
    for (const [n, t] of a.turns) {
      const other = b.turns.get(n);
      if (other === undefined) continue;
      common++;
      if (other !== t) return `tour ${n} : ${a.name} ${t} | ${b.name} ${other}`;
    }
    if (common < 20) return `${a.name} et ${b.name} n'ont que ${common} tours en commun`;
  }
  return null;
}

/** Même partie chez tous : les empreintes des prochains tours sont les mêmes. */
export function sameWorld(room: Room, pages: Page[]): boolean {
  const from = Math.max(...pages.map((p) => Math.max(0, ...p.hashes.keys())));
  let n = 0;
  const next = (): boolean => {
    n = Math.min(...pages.map((p) => Math.max(0, ...p.hashes.keys())));
    return n > from;
  };
  return room.until(next, 15_000) > 0 && pages.every((p) => p.hashes.get(n) === pages[0].hashes.get(n));
}

import { Runner, type FromHost } from '../src/host/runner';
import type { LinkData } from '../src/net/link';
import { Lockstep } from '../src/net/lockstep';
import { Mesh } from '../src/net/mesh';
import type { Salon } from '../src/net/salon';
import { Rng } from '../src/sim/rng';
import type { Snapshot } from '../src/sim/snapshot';
import type { Command, GameConfig, PlayerId } from '../src/sim/types';
import type { World } from '../src/sim/world';

/** Réseau simulé : liaisons coupées ou lentes, horloge commune qui avance par pas de 4 ms. */
export class SimNet {
  now = 0;
  nodes: SimNode[] = [];
  private queue: { at: number; fn: () => void }[] = [];
  private cut = new Set<string>();
  /** Arrivée du dernier message de chaque liaison : elles gardent l'ordre. */
  private busy = new Map<string, number>();
  private rng: Rng;

  constructor(
    seed: number,
    /** Délai d'un message, en ms. */
    public delay: (a: string, b: string, rng: Rng) => number = () => 30,
  ) {
    this.rng = new Rng(seed);
  }

  private key = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

  post(from: string, to: string, data: LinkData): void {
    if (this.cut.has(this.key(from, to))) return;
    const text = JSON.stringify(data);
    const way = `${from}>${to}`;
    const at = Math.max(this.now + this.delay(from, to, this.rng), this.busy.get(way) ?? 0);
    this.busy.set(way, at);
    this.queue.push({
      at,
      fn: () => {
        const n = this.nodes.find((x) => x.id === to);
        if (n && !n.dead && !this.cut.has(this.key(from, to))) n.mesh.receive(from, JSON.parse(text) as LinkData);
      },
    });
  }

  link(a: string, b: string): void {
    this.cut.delete(this.key(a, b));
    for (const [x, y] of [[a, b], [b, a]]) this.nodes.find((n) => n.id === x && !n.dead)?.mesh.linked(y);
  }

  unlink(a: string, b: string): void {
    this.cut.add(this.key(a, b));
    for (const [x, y] of [[a, b], [b, a]]) this.nodes.find((n) => n.id === x && !n.dead)?.mesh.unlinked(y);
  }

  /** Coupe un joueur de tous les autres. */
  isolate(id: string): void {
    for (const n of this.nodes) if (n.id !== id) this.unlink(id, n.id);
  }

  run(ms: number, each?: () => void): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 4;
      const due = this.queue.filter((q) => q.at <= this.now).sort((a, b) => a.at - b.at);
      this.queue = this.queue.filter((q) => q.at > this.now);
      for (const q of due) q.fn();
      for (const n of this.nodes) n.update();
      each?.();
    }
  }
}

export class SimNode {
  dead = false;
  /** Page endormie : rien ne tourne, mais rien n'est perdu. */
  asleep = false;
  readonly mesh: Mesh;
  heard: [string, LinkData][] = [];
  left: [string, boolean][] = [];
  steps: Lockstep | null = null;
  salon: Salon | null = null;
  runner: Runner | null = null;
  snap: Snapshot | null = null;
  relieved: PlayerId[] = [];
  splits: PlayerId[] = [];
  /** Fois où notre calcul était en minorité. */
  stray = 0;
  /** Fois où les autres nous ont remplacés. */
  apart = 0;
  pauses: boolean[] = [];
  /** Plus longue attente, en ms. */
  worst = 0;
  /** Tous les ordres joués, par tour : la même liste partout. */
  log: string[] = [];
  autoDrop = Infinity;
  private at = 0;

  constructor(
    readonly net: SimNet,
    readonly id: string,
  ) {
    this.mesh = new Mesh(
      id,
      { send: (d, to) => net.post(id, to, d) },
      {
        join: (m) => this.salon?.joined(m),
        leave: (m, bye) => {
          this.left.push([m, bye]);
          this.salon?.left(m);
          if (bye && this.steps) this.steps.drop([this.members.indexOf(m)]);
        },
        message: (m, d) => {
          this.heard.push([m, d]);
          this.steps?.receive(m, d);
          this.salon?.receive(m, d);
        },
      },
      () => net.now,
    );
    net.nodes.push(this);
  }

  private members: string[] = [];

  get world(): World {
    return (this.runner as unknown as { world: World }).world;
  }

  play(config: GameConfig, members: string[]): void {
    this.members = members;
    const hear = (m: FromHost): void => {
      if (m.type === 'snap') this.snap = m.snap;
      else if (m.type === 'began') {
        this.worst = Math.max(this.worst, m.wait);
        this.steps!.began(m.n, m.wait);
      } else if (m.type === 'hash') this.steps!.sign(m.n, m.hash);
    };
    this.runner = new Runner(config, members.indexOf(this.id), hear, undefined, 'normal');
    this.steps = new Lockstep(
      'essai',
      members,
      this.id,
      (d) => this.mesh.send(d),
      {
        turn: (t) => {
          this.log.push(JSON.stringify(t));
          this.runner!.receive({ type: 'turn', turn: t });
        },
        speed: (v) => this.runner!.receive({ type: 'speed', value: v }),
        relief: (p) => this.relieved.push(p),
        back: () => {},
        pause: (on) => this.pauses.push(on),
        apart: () => this.apart++,
        split: (list) => this.splits.push(...list),
        astray: () => this.stray++,
      },
      () => this.net.now,
    );
    this.steps.begin();
  }

  order(cmd: Command): void {
    this.steps!.order(cmd);
  }

  update(): void {
    if (this.dead || this.asleep) return;
    this.mesh.update();
    this.salon?.update();
    if (!this.runner || !this.steps) return;
    this.runner.advance(this.net.now);
    if (this.net.now - this.at < 200) return;
    if (this.steps.stall(this.net.now - this.at) > this.autoDrop) this.steps.drop(this.steps.waiting());
    this.at = this.net.now;
  }
}

/** Des joueurs tous reliés, sauf les paires indiquées. */
export function gather(net: SimNet, ids: string[], apart: [string, string][] = [], each?: (n: SimNode) => void): SimNode[] {
  const nodes = ids.map((id) => new SimNode(net, id));
  if (each) nodes.forEach(each);
  for (let i = 0; i < ids.length; i++)
    for (let j = 0; j < i; j++) {
      if (!apart.some(([a, b]) => (a === ids[i] && b === ids[j]) || (a === ids[j] && b === ids[i]))) net.link(ids[j], ids[i]);
    }
  net.run(600);
  return nodes;
}

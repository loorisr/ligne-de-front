import { Link, type LinkData, type Route } from './link';
import { Match } from './match';
import { Mesh } from './mesh';
import { Salon, type Card, type Rules, type Start } from './salon';

export interface PartyEvents {
  /** Le salon ou les liaisons ont changé. */
  change(): void;
  start(m: Match): void;
}

const BEAT = 100;

/** Un salon ouvert : la liaison avec les autres joueurs, et la partie en cours s'il y en a une. */
export class Party {
  readonly salon: Salon;
  match: Match | null = null;
  /** Joueur trouvé, mais avec qui la liaison directe n'a pas pu s'établir. */
  refused = false;
  /** Quelqu'un est déjà passé. */
  met = false;
  readonly opened = performance.now();
  private link: Link;
  private mesh: Mesh;
  private timer: ReturnType<typeof setInterval>;
  /** Ordres arrivés avant que l'on sache que la partie commence. */
  private early: [from: string, data: LinkData][] = [];
  private closed = false;

  constructor(
    readonly code: string,
    card: Card,
    draft: Rules,
    owner: boolean,
    private on: PartyEvents,
    relays?: string[],
  ) {
    const now = (): number => performance.now();
    const me = [...crypto.getRandomValues(new Uint8Array(8))].map((v) => v.toString(36)).join('');
    this.link = new Link(
      `salon-${code}`,
      {
        join: (peer) => {
          this.refused = false;
          this.mesh.linked(peer);
          on.change();
        },
        leave: (peer) => this.mesh.unlinked(peer),
        message: (peer, data) => this.mesh.receive(peer, data),
        refused: () => {
          this.refused = true;
          on.change();
        },
      },
      relays,
    );
    this.mesh = new Mesh(
      me,
      { send: (data, to) => this.link.send(data, to) },
      {
        join: (m) => {
          this.met = true;
          this.salon.joined(m);
        },
        leave: (m, bye) => {
          if (bye) this.match?.gone(m);
          this.salon.left(m);
        },
        message: (m, data) => this.hear(m, data),
      },
      now,
    );
    this.salon = new Salon(me, card, (d) => this.mesh.send(d), { change: () => on.change(), start: (s) => this.begin(s) }, now, draft, owner);
    this.timer = setInterval(() => this.beat(), BEAT);
  }

  private hear(from: string, data: LinkData): void {
    if (this.closed) return;
    const g = (data as { g?: string } | null)?.g;
    if (typeof g !== 'string') return this.salon.receive(from, data);
    if (this.match?.start.game === g) return this.match.receive(from, data);
    this.early.push([from, data]);
    if (this.early.length > 2000) this.early.shift();
  }

  private begin(s: Start): void {
    this.match?.leave();
    this.salon.setCard({ busy: true });
    const match = new Match(s, this.salon.me, (d) => this.mesh.send(d), () => performance.now());
    this.match = match;
    this.on.start(match);
    const early = this.early;
    this.early = [];
    for (const [from, data] of early) if ((data as { g: string }).g === s.game) match.receive(from, data);
  }

  /** Fin de partie, ou abandon : retour au salon. */
  endMatch(): void {
    if (!this.match) return;
    this.match.leave();
    this.match = null;
    this.salon.setCard({ busy: false });
  }

  /** Le battement continue quand la page est cachée : la partie des autres en dépend. */
  private beat(): void {
    this.mesh.update();
    this.salon.update();
    this.match?.update();
  }

  get alone(): boolean {
    return this.mesh.others.length === 0;
  }

  static relays(): number {
    return Link.relays();
  }

  /** Chemin vers ce joueur, ou null s'il n'y a pas de liaison directe avec lui. */
  async route(member: string): Promise<Route | null> {
    const at = this.mesh.address(member);
    return at ? this.link.route(at) : null;
  }

  /** `closing` : la page se ferme, il n'y a plus le temps d'attendre. */
  leave(closing = false): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.match?.leave();
    this.mesh.bye();
    // Laisser partir l'au revoir avant de raccrocher.
    if (closing) void this.link.leave();
    else setTimeout(() => void this.link.leave(), 400);
  }
}

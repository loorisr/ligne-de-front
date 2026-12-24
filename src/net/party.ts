import type { HostSave } from '../host/runner';
import type { GameConfig, PlayerId } from '../sim/types';
import { Link, type LinkData, type LinkEvents, type Route } from './link';
import { Match, owner, type Branch, type Crate, type Live } from './match';
import { Mesh } from './mesh';
import { Parcels } from './parcel';
import { cleanName, Salon, type Card, type Resume, type Rules, type Start } from './salon';

export interface PartyEvents {
  /** Le salon ou les liaisons ont changé. */
  change(): void;
  start(m: Match): void;
  /** Une partie sauvegardée va être reprise : le camp que nous y tenions, ou null. */
  place(root: string): PlayerId | null;
  /** Partie commencée où l'on entre d'office, après un rechargement de la page. */
  comeback(l: Live): PlayerId | null;
  /** Nous rejoignons les autres, après une séparation. */
  apart(astray: boolean): void;
  /** La partie n'a pas voulu de nous, ou n'existe plus. */
  lost(): void;
}

/** Liaison et horloge. Les tests en fournissent de simulées. */
export interface Line {
  link(on: LinkEvents): Pick<Link, 'send' | 'leave' | 'route'>;
  now(): number;
  /** Appelle `beat` dix fois par seconde. Rend de quoi arrêter. */
  every(beat: () => void): () => void;
}
const real = (code: string, relays?: string[]): Line => ({
  link: (on) => new Link(`salon-${code}`, on, relays),
  now: () => performance.now(),
  every: (beat) => {
    const t = setInterval(beat, 100);
    return () => clearInterval(t);
  },
});

/** Une partie que plus personne n'annonce est finie. */
const LIVE_LIFE = 6000;
/** Demande répétée tant que l'état de la partie n'arrive pas. */
const ASK_EVERY = 2500;
const ASK_FOR = 30_000;
/** Tant que la partie vit, on insiste : les autres attendent peut-être quelqu'un avant de pouvoir nous répondre. */
const ASK_MAX = 120_000;
/** Celui qui lance une partie reprise en envoie l'état. S'il disparaît avant, on n'attend pas sans fin. */
const LOAD_FOR = 30_000;
/** Une partie qui diverge sans cesse ne se répare pas en la rejoignant encore. */
const MAX_REJOINS = 4;

/** Un salon ouvert : la liaison avec les autres joueurs, et la partie en cours s'il y en a une. */
export class Party {
  readonly salon: Salon;
  match: Match | null = null;
  /** Joueur trouvé, mais avec qui la liaison directe n'a pas pu s'établir. */
  refused = false;
  /** Quelqu'un est déjà passé. */
  met = false;
  readonly opened: number;
  /** Partie que d'autres joueurs du salon mènent sans nous. */
  live: Live | null = null;
  /** Partie sauvegardée choisie pour la reprise. */
  private saved: { from: HostSave; config: GameConfig } | null = null;
  /** Partie reprise, dont on attend l'état. */
  loading: Start | null = null;
  private loadedAt = 0;
  private link: ReturnType<Line['link']>;
  private now: () => number;
  private mesh: Mesh;
  private parcels: Parcels;
  private stop: () => void;
  private lived = 0;
  /** Entrée demandée dans une partie en cours. */
  private seek: { game: string; player: PlayerId; id: string; since: number; asked: number; pulse: number; heard: Record<string, number> } | null = null;
  private visits = 0;
  private rejoins = new Map<string, number>();
  /** Ordres arrivés avant que l'on sache que la partie commence. */
  private early: [from: string, data: LinkData][] = [];
  private closed = false;

  constructor(
    readonly code: string,
    card: Card,
    draft: Rules,
    owns: boolean,
    private on: PartyEvents,
    relays?: string[],
    line: Line = real(code, relays),
  ) {
    const { now } = line;
    this.now = now;
    this.opened = now();
    const me = [...crypto.getRandomValues(new Uint8Array(8))].map((v) => v.toString(36)).join('');
    this.link = line.link({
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
    });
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
    this.parcels = new Parcels((d) => this.mesh.send(d));
    this.salon = new Salon(
      me,
      card,
      (d) => this.mesh.send(d),
      {
        change: () => on.change(),
        start: (s) => this.launch(s),
        resume: (r) => {
          const at = on.place(r.root);
          if (at !== null) this.salon.sit(at);
        },
      },
      now,
      draft,
      owns,
    );
    this.stop = line.every(() => this.beat());
  }

  private hear(from: string, data: LinkData): void {
    if (this.closed) return;
    const m = data as { t?: string; g?: string; to?: string } | null;
    if (m?.t === 'load') {
      const crate = this.parcels.receive(from, data) as Crate | null;
      if (crate) this.unpack(m.to!, crate);
      return;
    }
    if (typeof m?.g !== 'string') return this.salon.receive(from, data);
    if (m.t === 'live') return this.hearLive(from, data as unknown as Live);
    if (this.match?.start.game === m.g) {
      if (m.t === 'ask' && this.seek && !this.keepsBranch((data as { b?: Branch }).b)) return;
      this.match.receive(from, data);
      if (!this.seek) return;
    }
    this.early.push([from, data]);
    if (this.early.length > 3000) this.early.shift();
  }

  // ------------------------------------------------------------------ départ

  private launch(s: Start): void {
    if (!s.resumed) return this.begin({ start: s, from: undefined }, { player: s.members.indexOf(this.salon.me), id: this.salon.me, name: '' });
    if (this.salon.hosting && this.saved) {
      const crate: Crate = { start: s, from: this.saved.from };
      this.parcels.send('*', crate);
      return this.begin(JSON.parse(JSON.stringify(crate)) as Crate, { player: s.members.indexOf(this.salon.me), id: this.salon.me, name: '' });
    }
    this.loading = s;
    this.loadedAt = this.now();
    this.on.change();
  }

  private unpack(to: string, crate: Crate): void {
    const { start, from } = crate;
    if (!start?.game || !from?.world) return;
    if (crate.late) {
      const { seek } = this;
      if (!seek || seek.id !== to || seek.game !== start.game) return;
      this.begin(crate, { player: seek.player, id: seek.id, name: this.salon.card.name });
    } else if (this.loading?.game === start.game) this.begin(crate, { player: start.members.indexOf(this.salon.me), id: this.salon.me, name: '' });
  }

  private begin(crate: Omit<Crate, 'from'> & { from?: HostSave }, place: { player: PlayerId; id: string; name: string }): void {
    const { start, from, late, out } = crate;
    // Si c'est la même partie, les autres nous y ont déjà remplacés.
    if (this.match?.start.game === start.game) this.match.finish();
    else this.match?.leave();
    this.seek = this.loading = this.live = null;
    this.salon.setCard({ busy: true });
    const match = new Match(
      start,
      place,
      {
        send: (d) => this.mesh.send(d),
        sees: (m) => this.mesh.sees(m),
        covers: (missed) => this.mesh.covers(missed),
        deliver: (to, c) => this.parcels.send(to, c),
        astray: () => this.rejoin(true),
      },
      this.now,
      from && { from, late, out },
    );
    this.match = match;
    this.on.start(match);
    const early = this.early;
    this.early = [];
    for (const [who, data] of early) if ((data as { g: string }).g === start.game) match.receive(who, data);
  }

  /** Fin de partie, ou abandon : retour au salon. */
  endMatch(): void {
    if (!this.match) return;
    this.match.leave();
    this.match = null;
    this.salon.setCard({ busy: false });
  }

  // ------------------------------------------------------------------ reprise d'une sauvegarde

  resume(r: Resume, from: HostSave, level: Rules['level'], mine: PlayerId): void {
    this.saved = { from, config: from.world.config };
    this.salon.prepare(r, from.world.config, level, mine);
  }

  forget(): void {
    this.saved = null;
    this.salon.forget();
  }

  start(): void {
    const { resume } = this.salon.state ?? {};
    this.salon.start(Math.random().toString(36).slice(2, 10), resume ? this.saved?.config : undefined);
  }

  // ------------------------------------------------------------------ retour dans une partie

  /** Nous entrons dans une partie en cours. */
  get entering(): boolean {
    return this.seek !== null;
  }

  private hearLive(from: string, raw: Live): void {
    if (![raw.crew, raw.free, raw.names, raw.colors].every(Array.isArray) || !raw.crew.every(Array.isArray) || !this.salon.fits(from)) return;
    const l: Live = { ...raw, names: raw.names.map((n) => cleanName(String(n))) };
    if (this.seek?.game === l.g) {
      this.seek.pulse = this.now();
      const holder = l.crew.find(([p]) => p === this.seek!.player)?.[1];
      // Un autre a été plus rapide que nous. Au début, ce peut être notre ancien passage que l'on attend encore.
      if (holder && this.now() - this.seek.since > 12_000 && owner(holder) !== this.salon.me && this.mesh.sees(owner(holder))) return this.lose();
    }
    if (this.match) {
      if (this.match.start.game === l.g && !this.seek && this.match.prefers(l)) this.rejoin(false);
      return;
    }
    this.live = l;
    this.lived = this.now();
    const back = this.seek ? null : this.on.comeback(l);
    if (back !== null) this.enter(l.g, back);
    this.on.change();
  }

  /** La même partie continue ailleurs, ou la nôtre s'est faussée : on reprend notre camp chez les autres. */
  private rejoin(astray: boolean): void {
    const { game } = this.match!.start;
    const n = this.rejoins.get(game) ?? 0;
    const { away } = this.match!;
    // Sans camp, ou avec des ordres qui ne comptent plus chez les autres, il est inutile de continuer ici.
    if (n >= MAX_REJOINS) return astray || away ? this.lose() : undefined;
    this.rejoins.set(game, n + 1);
    if (!away) this.on.apart(astray);
    this.enter(game, this.match!.player);
  }

  /** Cette partie est perdue pour nous. */
  private lose(): void {
    this.seek = null;
    this.endMatch();
    this.on.lost();
    this.on.change();
  }

  /** Demande à prendre ce camp dans une partie en cours. */
  enter(game: string, player: PlayerId): void {
    // Un nom de passage neuf à chaque fois : les anciens sont clos chez les autres.
    const id = `${this.salon.me}~${++this.visits}`;
    // À partir de maintenant, on garde tout ce qui se dit de la partie.
    this.early = [];
    this.seek = { game, player, id, since: this.now(), asked: -Infinity, pulse: this.now(), heard: this.mesh.heard() };
    this.on.change();
  }

  /** Deux branches veulent se rejoindre l'une l'autre : une seule des deux doit céder. */
  private keepsBranch(other: Branch | undefined): boolean {
    if (!other || !this.match || this.match.yields(other)) return false;
    this.seek = null;
    return true;
  }

  private knock(now: number): void {
    const { seek } = this;
    if (!seek) return;
    if (now - seek.pulse > ASK_FOR || now - seek.since > ASK_MAX) {
      this.seek = null;
      return !this.match || this.match.away ? this.lose() : this.on.change();
    }
    if (now - seek.asked < ASK_EVERY) return;
    seek.asked = now;
    this.mesh.send({ t: 'ask', g: seek.game, i: seek.id, p: seek.player, name: this.salon.card.name, heard: seek.heard, ...(this.match?.branch && { b: { ...this.match.branch } }) });
  }

  /** Le battement continue quand la page est cachée : la partie des autres en dépend. */
  private beat(): void {
    const now = this.now();
    this.mesh.update();
    this.parcels.update();
    this.salon.update();
    if (this.live && now - this.lived > LIVE_LIFE) {
      this.live = null;
      this.on.change();
    }
    this.knock(now);
    if (this.loading && now - this.loadedAt > LOAD_FOR) {
      this.loading = null;
      this.on.lost();
    }
    // L'entrée a échoué, souvent parce que celui qui nous accueillait est parti : un autre peut le faire.
    if (this.match && !this.match.update() && !this.seek) this.rejoin(false);
  }

  get alone(): boolean {
    return this.mesh.others.length === 0;
  }

  static relays(): number {
    return Link.relays();
  }

  /** Chemin vers ce joueur, ou null s'il n'y a pas de liaison directe avec lui. */
  async route(member: string): Promise<Route | null> {
    const at = this.mesh.address(owner(member));
    return at ? this.link.route(at) : null;
  }

  /** `closing` : la page se ferme, il n'y a plus le temps d'attendre. */
  leave(closing = false): void {
    if (this.closed) return;
    this.closed = true;
    this.stop();
    this.match?.leave();
    this.mesh.bye();
    // Laisser partir l'au revoir avant de raccrocher.
    if (closing) void this.link.leave();
    else setTimeout(() => void this.link.leave(), 400);
  }
}

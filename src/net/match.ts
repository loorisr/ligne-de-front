import type { GameHost, Net } from '../host/host';
import type { HostSave } from '../host/runner';
import type { Command, Difficulty, PlayerId } from '../sim/types';
import type { LinkData } from './link';
import { AUTO, Lockstep, type Late } from './lockstep';
import { cleanName, cleanText, type Start } from './salon';

/** Joueurs que l'on attend, et temps restant avant qu'une IA les remplace, en ms. */
export interface Hold {
  players: PlayerId[];
  left: number;
  /** On peut déjà choisir de continuer sans eux. */
  skip: boolean;
}

export interface MatchEvents {
  /** Quelqu'un manque, ou null quand la partie repart. */
  hold(h: Hold | null): void;
  relief(player: PlayerId): void;
  /** Un joueur reprend un camp : nous, un revenant, ou un remplaçant. */
  back(player: PlayerId, name: string): void;
  pause(on: boolean, by: PlayerId): void;
  /** Ces joueurs ne calculent plus la même partie que les autres. */
  split(players: PlayerId[]): void;
  /** Partie enregistrée chez tous, à la demande de ce joueur ou d'office (null). */
  saved(save: HostSave, by: PlayerId | null): void;
  say(player: PlayerId, text: string, allies: boolean): void;
}

/** Ce que le reste du salon fait pour la partie. */
export interface Carrier {
  send(d: LinkData): void;
  /** Ce joueur est-il encore relié à nous ? */
  sees(member: string): boolean;
  covers(heard: Record<string, number>): boolean;
  /** Envoie l'état de la partie à un nouveau venu. */
  deliver(to: string, crate: Crate): void;
  /** Notre partie ne correspond plus à celle des autres : il faut la reprendre chez eux. */
  astray(): void;
}

/** Tout ce qu'il faut pour entrer dans une partie commencée. */
export interface Crate {
  start: Start;
  from: HostSave;
  late?: Late;
  /** Camps déjà vaincus. */
  out?: PlayerId[];
}

/** Notre place dans la partie. `id` : ce passage-ci, différent à chaque retour. */
export interface Place {
  player: PlayerId;
  id: string;
  /** Notre nom, ou rien pour garder celui du camp. */
  name: string;
}

/** Annonce régulière d'une partie en cours, pour ceux qui reviennent ou qui en ont été séparés. */
export interface Live {
  t: 'live';
  g: string;
  turn: number;
  tick: number;
  crew: [PlayerId, string][];
  /** Camps que l'ordinateur tient en attendant un joueur. */
  free: PlayerId[];
  names: string[];
  colors: number[];
}

/** Une des parties issues d'une même partie, quand les joueurs ont été séparés. */
export interface Branch {
  /** Plus petit camp tenu par un joueur. */
  low: PlayerId;
  size: number;
  turn: number;
}

/** Demande à entrer dans la partie. */
interface Ask {
  t: 'ask';
  g: string;
  i: string;
  p: PlayerId;
  name: string;
  /** Ce qu'il avait déjà entendu de chacun en commençant à écouter la partie : le récit doit reprendre au plus tôt là. */
  heard: Record<string, number>;
}

/** Une attente plus courte ne mérite pas d'être signalée. */
const NOTICE = 1500;
const SKIP = 10_000;
const PATIENCE = 60_000;
/** Un camp vaincu ne donne plus d'ordres, un nouveau venu n'en a encore donné aucun : inutile de les attendre longtemps. */
const PATIENCE_SHORT = 5000;
const LIVE_EVERY = 1500;
const SAVE_EVERY = 90_000;
/** Un visiteur répète sa demande : passé ce temps, il n'est plus là, ou un autre lui a répondu. */
const GUEST_LIFE = 3500;
/** Temps laissé à un nouveau venu pour rattraper la partie, et arrêt qu'il supporte : les autres peuvent attendre quelqu'un une minute. */
const CATCH_UP = 120_000;
const STANDSTILL = 75_000;
/** Plus aucun de ceux que l'on suivait n'est joignable. */
const DESERTED = 10_000;

/** « salon~2 » désigne le deuxième passage du même joueur, sans recharger la page. */
export const owner = (id: string): string => id.split('~')[0];

/** Partie en cours à plusieurs : relie le moteur, les ordres et les autres joueurs. */
export class Match implements Net {
  readonly level: Difficulty;
  readonly player: PlayerId;
  /** État de départ, pour une partie reprise ou rejointe. */
  readonly from: HostSave | undefined;
  private steps: Lockstep;
  private host: GameHost | null = null;
  private on: MatchEvents | null = null;
  private checked = 0;
  private held = false;
  private out: Set<PlayerId>;
  private over = false;
  private names: string[];
  private guests = new Map<string, Ask & { at: number }>();
  private asked = -Infinity;
  private lived = -Infinity;
  private saved: number;
  private opened: number;
  /** Tours enregistrés à la demande d'un joueur. */
  private wanted = new Map<number, PlayerId>();
  private heard = new Map<string, number[]>();
  /** Autre branche de la même partie : première et dernière fois où l'on en a entendu parler. */
  private rival = { since: 0, at: -Infinity };
  /** Dernier tour suivi en attendant notre camp, et depuis quand. */
  private trail = { turn: -1, at: 0 };
  /** Dernière fois où l'un de ceux que nous suivons était joignable. */
  private met = 0;

  constructor(
    readonly start: Start,
    readonly place: Place,
    private carrier: Carrier,
    private now: () => number,
    crate?: Omit<Crate, 'start'>,
  ) {
    this.level = start.level;
    this.player = place.player;
    this.from = crate?.from;
    this.out = new Set(crate?.out);
    this.names = start.config.players.map((p) => p.name);
    this.checked = this.saved = this.opened = this.met = this.trail.at = now();
    this.steps = new Lockstep(
      start.game,
      start.members,
      place.id,
      (d) => this.send(d),
      {
        turn: (t) => {
          if (t.n === 1 && start.resumed) this.seatAll(t);
          if (t.save !== null && t.save !== AUTO) this.wanted.set(t.n, t.save);
          this.host?.turn(t);
        },
        speed: (v) => this.host?.setSpeed(v),
        relief: (p) => this.on?.relief(p),
        back: (p, raw) => {
          const name = cleanName(raw) || this.names[p];
          this.names[p] = name;
          this.on?.back(p, name);
        },
        pause: (on, by) => this.on?.pause(on, by),
        // Les autres annoncent leur partie : Party décidera s'il faut les rejoindre.
        apart: () => {},
        split: (list) => this.on?.split(list),
        astray: () => carrier.astray(),
      },
      now,
      undefined,
      crate?.late,
    );
  }

  /** Partie reprise : les camps changent de main selon ceux qui sont là aujourd'hui. */
  private seatAll(t: { relief: PlayerId[]; back: PlayerId[] }): void {
    this.start.members.forEach((m, p) => {
      if (m !== null) t.back.push(p);
      else if (this.start.open[p]) t.relief.push(p);
    });
  }

  private send(d: LinkData): void {
    const { id } = this.place;
    this.carrier.send(owner(id) === id ? d : { ...(d as Record<string, LinkData>), i: id });
  }

  /** Le moteur est lancé : la partie peut commencer. */
  attach(host: GameHost, on: MatchEvents): void {
    this.host = host;
    this.on = on;
    this.steps.begin();
  }

  order(cmd: Command): void {
    this.steps.order(cmd);
  }

  get paused(): boolean {
    return this.steps.paused;
  }

  /** Nous suivons la partie en attendant de reprendre notre camp. */
  get away(): boolean {
    return this.steps.away;
  }

  setPaused(on: boolean): void {
    this.steps.setPaused(on);
  }

  /** Enregistre la partie chez tous les joueurs. */
  askSave(): void {
    this.steps.askSave(false);
  }

  say(text: string, allies: boolean): void {
    this.send({ t: 'say', g: this.start.game, text, allies });
  }

  // ------------------------------------------------------------------ moteur

  began(n: number, wait: number): void {
    this.steps.began(n, wait);
  }

  hash(n: number, hash: number): void {
    this.steps.sign(n, hash);
  }

  state(n: number, save: HostSave): void {
    this.saved = this.now();
    this.on?.saved(save, this.wanted.get(n) ?? null);
    this.wanted.delete(n);
    if (!this.steps.leading) return;
    // Seuls comptent les messages de ceux qui jouent encore.
    const playing = new Set(this.steps.crew.map(([, id]) => owner(id)));
    for (const [id, ask] of this.guests) {
      const heard = Object.fromEntries(Object.entries(ask.heard).filter(([m]) => playing.has(m)));
      if (this.steps.holder(ask.p) !== null || !this.carrier.covers(heard)) continue;
      const late = this.steps.brief(n);
      if (!late) return;
      this.guests.delete(id);
      this.carrier.deliver(id, { start: this.today(), from: save, late, out: [...this.out] });
    }
  }

  /** Description de la partie telle qu'elle est maintenant : qui tient quel camp. */
  private today(): Start {
    const players = this.start.config.players.map((p, i) => ({ ...p, name: this.names[i], ai: this.steps.holder(i) !== null ? null : (p.ai ?? this.level) }));
    return { ...this.start, resumed: false, config: { ...this.start.config, players } };
  }

  // ------------------------------------------------------------------ messages

  receive(from: string, data: LinkData): void {
    const m = data as { t?: string; i?: unknown };
    const id = typeof m.i === 'string' && owner(m.i) === from ? m.i : from;
    if (m.t === 'quit') this.steps.drop(this.steps.crew.filter(([, x]) => x === id).map(([p]) => p));
    else if (m.t === 'ask') this.hearAsk(from, data as unknown as Ask);
    else if (m.t === 'ready') {
      const { p, name } = data as unknown as Ask;
      if (this.steps.leading && this.welcome(p)) this.steps.invite(p, id, cleanName(String(name ?? '')));
    } else if (m.t === 'say') this.hearSay(id, data as { text?: unknown; allies?: unknown });
    else this.steps.receive(id, data);
  }

  private welcome(p: PlayerId): boolean {
    return this.start.open[p] === true && !this.out.has(p) && !this.over;
  }

  private hearAsk(from: string, m: Ask): void {
    if (this.steps.away || !this.welcome(m.p) || typeof m.i !== 'string' || owner(m.i) !== from || typeof m.heard !== 'object') return;
    const holder = this.steps.holder(m.p);
    if (holder === m.i) return;
    if (holder !== null) {
      // Ce camp attend encore quelqu'un qui n'est plus là : c'est lui qui revient.
      if (owner(holder) !== from && this.carrier.sees(owner(holder))) return;
      this.steps.drop([m.p]);
    }
    this.guests.set(m.i, { ...m, at: this.now() });
  }

  private hearSay(id: string, m: { text?: unknown; allies?: unknown }): void {
    const player = this.steps.crew.find(([, x]) => x === id)?.[0];
    const text = cleanText(String(m.text ?? ''));
    if (player === undefined || !text) return;
    // Pas plus de cinq messages en cinq secondes : le reste ne s'affiche pas.
    const now = this.now();
    const list = (this.heard.get(id) ?? []).filter((at) => now - at < 5000);
    if (list.length >= 5) return;
    this.heard.set(id, [...list, now]);
    this.on?.say(player, text, m.allies === true);
  }

  /** Ce joueur a quitté le salon. */
  gone(member: string): void {
    if (this.steps.away) return;
    this.steps.drop(this.steps.crew.filter(([, id]) => owner(id) === member).map(([p]) => p));
  }

  /** Ce camp est vaincu. */
  defeated(player: PlayerId): void {
    this.out.add(player);
  }

  isOut(player: PlayerId): boolean {
    return this.out.has(player);
  }

  /** Continuer sans attendre ceux qui manquent. */
  skip(): void {
    if (!this.steps.away) this.steps.drop(this.steps.waiting());
  }

  // ------------------------------------------------------------------ autre branche de la même partie

  /** Notre branche, ou null tant que nous n'y tenons pas de camp. */
  get branch(): Branch | null {
    const { crew, turn, away } = this.steps;
    return away || this.over ? null : { low: Math.min(...crew.map(([p]) => p)), size: crew.length, turn };
  }

  /** La plus peuplée l'emporte, puis la plus avancée, puis celle du premier camp. Les deux côtés arrivent à la même réponse. */
  yields(other: Branch): boolean {
    const ours = this.branch;
    if (!ours) return true;
    if (other.size !== ours.size) return other.size > ours.size;
    const ahead = other.turn - ours.turn;
    // Chacun mesure de son côté : tout près de la limite, on pourrait ne jamais s'accorder. Elle recule donc peu à peu.
    const margin = 100 + 50 * Math.floor((this.now() - this.rival.since) / 12_000);
    return Math.abs(ahead) > margin ? ahead > 0 : other.low < ours.low;
  }

  /** D'autres mènent la même partie sans nous, après une coupure. Faut-il les rejoindre ? */
  prefers(l: Live): boolean {
    if (this.over || l.crew.length === 0) return false;
    const now = this.now();
    const ours = (id: string): boolean => id === this.place.id;
    // Ceux que nous suivions pour entrer se sont tus, et d'autres continuent.
    if (this.steps.away) return now - this.trail.at > 4000 && !this.steps.crew.some(([, id]) => !ours(id) && l.crew.some(([, x]) => x === id));
    if (l.crew.some(([, id]) => ours(id))) return false;
    if (now - this.rival.at > 10_000) this.rival.since = now;
    this.rival.at = now;
    return this.yields({ low: Math.min(...l.crew.map(([p]) => p)), size: l.crew.length, turn: l.turn });
  }

  // ------------------------------------------------------------------ battement

  /** Faux si nous n'avons pas pu entrer dans la partie. */
  update(): boolean {
    const now = this.now();
    if (!this.host || this.over || now - this.checked < 200) return true;
    const stalled = this.steps.stall(now - this.checked);
    this.checked = now;
    if (this.steps.away) return this.approach(now);
    const players = this.steps.waiting();
    const patience = players.every((p) => this.out.has(p) || this.steps.silent(p)) ? PATIENCE_SHORT : PATIENCE;
    if (players.length > 0 && stalled >= patience) this.steps.drop(players);
    const hold = players.length > 0 && stalled >= NOTICE && stalled < patience;
    if (hold) this.on?.hold({ players, left: patience - stalled, skip: stalled >= SKIP });
    else if (this.held) this.on?.hold(null);
    this.held = hold;
    this.announce(now);
    if (this.steps.leading) this.lead(now);
    return true;
  }

  /** Dit aux autres membres du salon que la partie est en cours. Le premier que l'on voit encore s'en charge. */
  private announce(now: number): void {
    const { crew, turn } = this.steps;
    if (now - this.lived < LIVE_EVERY || crew.some(([p, id]) => p < this.player && this.carrier.sees(owner(id)))) return;
    this.lived = now;
    const free = this.names.map((_, p) => p).filter((p) => this.welcome(p) && this.steps.holder(p) === null);
    this.send({ t: 'live', g: this.start.game, turn, tick: this.tick, crew, free, names: this.names, colors: this.start.config.players.map((p) => p.color) } satisfies Live as unknown as LinkData);
  }

  /** Premier des présents : il fait enregistrer la partie et accueille ceux qui reviennent. */
  private lead(now: number): void {
    for (const [id, g] of this.guests) if (now - g.at > GUEST_LIFE) this.guests.delete(id);
    const due = this.guests.size > 0 ? now - this.asked > 600 : now - this.saved > SAVE_EVERY;
    if (!due || now - this.asked < 600) return;
    this.asked = now;
    this.steps.askSave(true);
  }

  /** Tic affiché, pour annoncer la durée de la partie. */
  tick = 0;

  /** Nous suivons la partie : dès que nous sommes à jour, on nous rend notre camp. */
  private approach(now: number): boolean {
    const { crew, turn } = this.steps;
    if (turn !== this.trail.turn) this.trail = { turn, at: now };
    if (crew.some(([, id]) => id !== this.place.id && this.carrier.sees(owner(id)))) this.met = now;
    if (this.steps.ready && now - this.asked > 1200) {
      this.asked = now;
      this.send({ t: 'ready', g: this.start.game, p: this.player, name: this.place.name });
    }
    return crew.length > 0 && now - this.met < DESERTED && now - this.trail.at < STANDSTILL && now - this.opened < CATCH_UP;
  }

  /** La partie est jouée. */
  finish(): void {
    this.over = true;
    this.steps.finish();
  }

  /** Quitte la partie, finie ou non. Les autres la continuent avec une IA à notre place. */
  leave(): void {
    if (this.over) return;
    this.finish();
    this.send({ t: 'quit', g: this.start.game });
  }
}

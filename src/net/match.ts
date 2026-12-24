import type { GameHost, Net } from '../host/host';
import type { Command, Difficulty, PlayerId } from '../sim/types';
import type { LinkData } from './link';
import { Lockstep } from './lockstep';
import type { Start } from './salon';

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
  pause(on: boolean, by: PlayerId): void;
  split(player: PlayerId): void;
  apart(): void;
}

/** Une attente plus courte ne mérite pas d'être signalée. */
const NOTICE = 1500;
const SKIP = 10_000;
const PATIENCE = 60_000;
/** Un camp vaincu ne donne plus d'ordres : inutile de l'attendre longtemps. */
const PATIENCE_OUT = 4000;

/** Partie en cours à plusieurs : relie le moteur, les ordres et les autres joueurs. */
export class Match implements Net {
  readonly level: Difficulty;
  readonly player: PlayerId;
  private steps: Lockstep;
  private host: GameHost | null = null;
  private on: MatchEvents | null = null;
  private checked = 0;
  private held = false;
  private out = new Set<PlayerId>();
  private over = false;

  constructor(
    readonly start: Start,
    me: string,
    private send: (d: LinkData) => void,
    private now: () => number,
  ) {
    this.level = start.level;
    this.player = start.members.indexOf(me);
    this.checked = now();
    this.steps = new Lockstep(
      start.game,
      start.members,
      me,
      send,
      {
        turn: (t) => this.host?.turn(t),
        speed: (v) => this.host?.setSpeed(v),
        relief: (p) => this.on?.relief(p),
        pause: (on, by) => this.on?.pause(on, by),
        apart: () => this.on?.apart(),
        split: (_, p) => {
          // Deux parties différentes ne peuvent pas continuer ensemble.
          this.on?.split(p);
          this.steps.drop([p]);
        },
      },
      now,
    );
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

  setPaused(on: boolean): void {
    this.steps.setPaused(on);
  }

  began(n: number, wait: number): void {
    this.steps.began(n, wait);
  }

  hash(n: number, hash: number): void {
    this.steps.sign(n, hash);
  }

  receive(from: string, data: LinkData): void {
    const m = data as { t?: string; g?: string };
    if (m.t === 'quit' && m.g === this.start.game) this.gone(from);
    else this.steps.receive(from, data);
  }

  /** Ce joueur a annoncé son départ. */
  gone(member: string): void {
    const p = this.start.members.indexOf(member);
    if (p >= 0) this.steps.drop([p]);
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
    this.steps.drop(this.steps.waiting());
  }

  update(): void {
    const now = this.now();
    if (!this.host || this.over || now - this.checked < 200) return;
    const stalled = this.steps.stall(now - this.checked);
    this.checked = now;
    const players = this.steps.waiting();
    const patience = players.every((p) => this.out.has(p)) ? PATIENCE_OUT : PATIENCE;
    if (players.length > 0 && stalled >= patience) this.steps.drop(players);
    const hold = players.length > 0 && stalled >= NOTICE && stalled < patience;
    if (hold) this.on?.hold({ players, left: patience - stalled, skip: stalled >= SKIP });
    else if (this.held) this.on?.hold(null);
    this.held = hold;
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

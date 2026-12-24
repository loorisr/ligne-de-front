import type { AgeId } from '../sim/data';
import { MAP_SIZES } from '../sim/map';
import { Rng } from '../sim/rng';
import type { Difficulty, GameConfig, PlayerId } from '../sim/types';
import type { LinkData } from './link';

/**
 * Salon : qui joue, et avec quels réglages. Un seul joueur règle la partie ; s'il
 * s'en va, le suivant prend la main. Rien n'est gardé ailleurs que chez les joueurs.
 */

/** Relations entre les camps : à négocier, équipes fixes, ou aucune entente. */
export type Pact = 'free' | 'teams' | 'war';

/** Pays imaginaires, tirés avec la carte. */
export const NATIONS = ['Valmarie', 'Karsovie', 'Nordange', 'Estravie', 'Morvanie', 'Belgarde'];

export const COLORS = 4;
export const MAX_CAMPS = 4;

export interface Rules {
  from: AgeId;
  to: AgeId;
  camps: number;
  pact: Pact;
  /** Niveau des IA, y compris celles qui remplacent un joueur parti. */
  level: Difficulty;
  seed: number;
  icbm: boolean;
}

/** Un camp : tenu par un joueur, ou par une IA si `member` est null. */
export interface Seat {
  member: string | null;
  color: number;
  team: number;
}

export interface SalonState {
  host: string;
  /** Augmente à chaque changement de main : le plus récent l'emporte. */
  reign: number;
  rev: number;
  rules: Rules;
  seats: Seat[];
}

/** Ce que chacun dit de lui. */
export interface Card {
  name: string;
  color: number;
  version: string;
  /** Encore dans une partie. */
  busy: boolean;
}

export interface Start {
  game: string;
  config: GameConfig;
  /** Joueur de chaque camp, ou null pour une IA. */
  members: (string | null)[];
  level: Difficulty;
}

type Msg = ({ t: 'card' } & Card) | { t: 'salon'; s: SalonState } | { t: 'team'; team: number } | ({ t: 'start' } & Start);

export interface SalonEvents {
  change(): void;
  start(s: Start): void;
}

/** Temps laissé au créateur du salon pour se montrer avant qu'un autre prenne la main. */
const ORPHAN = 5000;

/** Pourquoi la partie ne peut pas encore commencer. */
export type Hurdle = 'alone' | 'busy' | 'teams' | null;

export class Salon {
  state: SalonState | null = null;
  /** Les présents, nous compris. */
  readonly people = new Map<string, Card>();
  private orphan: number;

  constructor(
    readonly me: string,
    card: Card,
    private send: (d: LinkData) => void,
    private on: SalonEvents,
    private now: () => number,
    /** Réglages de départ, pour qui ouvre le salon. */
    private readonly draft: Rules,
    owner: boolean,
  ) {
    this.people.set(me, card);
    this.orphan = now();
    if (owner) this.rule(1);
  }

  get card(): Card {
    return this.people.get(this.me)!;
  }

  get hosting(): boolean {
    return this.state?.host === this.me;
  }

  // ------------------------------------------------------------------ présences

  joined(member: string): void {
    this.post({ t: 'card', ...this.card });
    if (this.hosting) this.announce();
    if (!this.people.has(member)) this.on.change();
  }

  left(member: string): void {
    this.people.delete(member);
    if (this.hosting) this.arrange();
    else if (this.state?.host === member && this.heir() === this.me) this.rule(this.state.reign + 1);
    this.on.change();
  }

  /** Si le créateur n'est pas là, quelqu'un doit prendre la main. */
  update(): void {
    if (this.state || this.now() - this.orphan < ORPHAN) return;
    if (this.heir() === this.me) this.rule(0);
  }

  /** Le premier camp encore tenu, ou à défaut le plus petit nom. */
  private heir(): string {
    const seated = this.state?.seats.map((s) => s.member).find((m) => m !== null && this.people.has(m));
    return seated ?? [...this.people.keys()].sort()[0];
  }

  private rule(reign: number): void {
    const rules = this.state?.rules ?? { ...this.draft };
    this.state = { host: this.me, reign, rev: 0, rules, seats: this.state?.seats ?? [] };
    this.arrange();
  }

  /** Deux versions différentes du jeu ne peuvent pas jouer ensemble. Pour nous, c'est celle du salon qui compte. */
  fits(member: string): boolean {
    const other = member === this.me ? (this.state?.host ?? this.me) : member;
    return this.people.get(other)?.version === this.card.version;
  }

  /** Nom affiché. Sans nom choisi, le numéro du camp en tient lieu. */
  nameOf(member: string): string {
    const name = this.people.get(member)?.name;
    if (name) return name;
    const at = this.state?.seats.findIndex((s) => s.member === member) ?? -1;
    return at < 0 ? 'Joueur' : `Joueur ${at + 1}`;
  }

  // ------------------------------------------------------------------ réglages

  setCard(patch: Partial<Card>): void {
    Object.assign(this.card, patch);
    this.post({ t: 'card', ...this.card });
    if (this.hosting) this.arrange(patch.color === undefined ? null : this.me);
    this.on.change();
  }

  setRules(patch: Partial<Rules>): void {
    if (!this.state || !this.hosting) return;
    const teams = patch.pact === 'teams' && this.state.rules.pact !== 'teams';
    Object.assign(this.state.rules, patch);
    this.arrange();
    if (teams) this.defaultTeams();
    this.announce();
    this.on.change();
  }

  /** Change un camp d'équipe : le sien, ou n'importe lequel pour qui règle la partie. */
  setTeam(player: PlayerId, team: number): void {
    const s = this.state?.seats[player];
    if (!s) return;
    if (this.hosting) {
      s.team = team;
      this.announce();
      this.on.change();
    } else if (s.member === this.me) this.post({ t: 'team', team });
  }

  /** Les joueurs ensemble contre les IA ; à quatre joueurs, deux contre deux. */
  private defaultTeams(): void {
    const { seats } = this.state!;
    const mixed = seats.some((s) => !s.member);
    seats.forEach((s, i) => (s.team = mixed ? (s.member ? 0 : 1) : Math.floor(i / 2)));
  }

  /** Met les camps en accord avec les présents et les réglages. `picky` : joueur qui vient de choisir sa couleur. */
  private arrange(picky: string | null = null): void {
    const { rules, seats } = this.state!;
    for (const s of seats) if (s.member && !this.people.has(s.member)) s.member = null;
    const waiting = [...this.people.keys()].filter((m) => this.fits(m) && !seats.some((s) => s.member === m));
    const humans = seats.filter((s) => s.member).length;
    rules.camps = Math.min(MAX_CAMPS, Math.max(rules.camps, humans + waiting.length, 2));
    // Les camps en trop sont ceux des IA, en partant du dernier.
    for (let i = seats.length - 1; i >= 0 && seats.length > rules.camps; i--) if (!seats[i].member) seats.splice(i, 1);
    while (seats.length < rules.camps) seats.push({ member: null, color: this.spare(seats), team: 1 });
    for (const m of waiting) {
      const s = seats.find((x) => !x.member);
      if (!s) break;
      s.member = m;
      s.team = 0;
      if (!seats.some((x) => x.team === 1)) s.team = 1;
      this.paint(m);
    }
    if (picky) this.paint(picky);
    this.announce();
  }

  private spare(seats: Seat[]): number {
    for (let c = 0; c < COLORS; c++) if (!seats.some((s) => s.color === c)) return c;
    return 0;
  }

  /** Donne au joueur la couleur qu'il préfère, si aucun autre joueur ne l'a. Une IA cède la sienne. */
  private paint(member: string): void {
    const { seats } = this.state!;
    const s = seats.find((x) => x.member === member);
    const want = this.people.get(member)!.color;
    if (!s || s.color === want) return;
    const other = seats.find((x) => x.color === want);
    if (other?.member) return;
    if (other) other.color = s.color;
    s.color = want;
  }

  // ------------------------------------------------------------------ échanges

  private post(m: Msg): void {
    this.send(m as unknown as LinkData);
  }

  private announce(): void {
    this.state!.rev++;
    this.post({ t: 'salon', s: structuredClone(this.state!) });
  }

  receive(from: string, data: LinkData): void {
    const m = data as unknown as Msg | null;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'card') {
      const before = this.people.get(from);
      const color = Number.isInteger(m.color) && m.color >= 0 && m.color < COLORS ? m.color : 0;
      this.people.set(from, { name: cleanName(String(m.name ?? '')), color, version: String(m.version).slice(0, 20), busy: m.busy === true });
      // Un nouveau venu a pu manquer ce que nous avons dit avant de le connaître.
      if (!before) this.post({ t: 'card', ...this.card });
      if (this.hosting) this.arrange(before && before.color !== color ? from : null);
      this.on.change();
    } else if (m.t === 'salon' && m.s?.host === from && m.s.rules && Array.isArray(m.s.seats)) this.hearState(m.s);
    else if (m.t === 'team' && this.hosting && (m.team === 0 || m.team === 1)) {
      const at = this.state!.seats.findIndex((s) => s.member === from);
      if (at >= 0) this.setTeam(at, m.team);
    } else if (m.t === 'start' && this.state?.host === from && m.members.includes(this.me)) {
      const { game, config, members, level } = m;
      for (const p of config.players) p.name = cleanName(String(p.name));
      this.on.start({ game, config, members, level });
    }
  }

  private hearState(s: SalonState): void {
    const mine = this.state;
    const newer = !mine || s.reign > mine.reign || (s.reign === mine.reign && (s.host === mine.host ? s.rev > mine.rev : !this.people.has(mine.host) || s.host < mine.host));
    if (!newer) {
      // Deux joueurs règlent la partie à la fois : celui qui a la main le rappelle.
      if (this.hosting && s.host !== this.me) this.announce();
      return;
    }
    const lost = this.hosting;
    this.state = s;
    if (lost) this.post({ t: 'card', ...this.card });
    this.on.change();
  }

  // ------------------------------------------------------------------ départ

  get hurdle(): Hurdle {
    if (!this.state) return 'alone';
    const { rules, seats } = this.state;
    const humans = seats.filter((s) => s.member);
    if (humans.length < 2) return 'alone';
    if (humans.some((s) => this.people.get(s.member!)?.busy)) return 'busy';
    if (rules.pact === 'teams' && seats.length > 2 && new Set(seats.map((s) => s.team)).size < 2) return 'teams';
    return null;
  }

  start(game: string): void {
    if (!this.state || !this.hosting || this.hurdle) return;
    const s: Start = { game, config: this.config(), members: this.state.seats.map((x) => x.member), level: this.state.rules.level };
    this.post({ t: 'start', ...s });
    this.on.start(s);
  }

  config(): GameConfig {
    const { rules, seats } = this.state!;
    const { seed, from, to, level } = rules;
    const pact = seats.length > 2 ? rules.pact : 'war';
    const nation = new Rng(seed).int(NATIONS.length);
    return {
      seed,
      size: MAP_SIZES[seats.length],
      ages: [from, to],
      players: seats.map((s, i) => ({
        name: s.member ? this.nameOf(s.member) : NATIONS[(nation + i) % NATIONS.length],
        color: s.color,
        ai: s.member ? null : level,
        ...(pact === 'teams' && { team: s.team }),
      })),
      diplomacy: pact === 'free',
      icbm: rules.icbm && to >= 3,
    };
  }
}

/** Nom court, sur une ligne, sans rien qui puisse passer pour du code dans la page. */
export const cleanName = (raw: string): string => raw.replace(/[<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

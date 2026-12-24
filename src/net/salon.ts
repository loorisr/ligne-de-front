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
  /** Partie sauvegardée que l'on s'apprête à reprendre. Ses réglages et ses camps ne changent plus. */
  resume: Resume | null;
}

export interface Resume {
  /** Partie d'origine : la même pour toutes ses sauvegardes. */
  root: string;
  tick: number;
  age: AgeId;
  /** Joueur qui tenait chaque camp, ou null pour une IA. */
  was: (string | null)[];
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
  /** Première partie de la lignée, quand elle a été sauvegardée puis reprise. */
  root: string;
  config: GameConfig;
  /** Joueur de chaque camp, ou null pour une IA. */
  members: (string | null)[];
  level: Difficulty;
  /** Camps qu'un joueur peut tenir, même si une IA s'en occupe pour l'instant. */
  open: boolean[];
  /** Partie reprise : celui qui la lance envoie l'état à tous. */
  resumed: boolean;
}

/** `who` : joueur dont nous attendons la fiche en retour. */
type Msg = ({ t: 'card'; who?: string } & Card) | { t: 'salon'; s: SalonState } | { t: 'team'; team: number } | { t: 'sit'; at: PlayerId } | ({ t: 'start' } & Start);

export interface SalonEvents {
  change(): void;
  /** Une partie à reprendre vient d'être choisie : y avions-nous une place ? */
  resume(r: Resume): void;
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
  /** Réglages mis de côté pendant que l'on prépare une reprise. */
  private aside: { rules: Rules; seats: Seat[] } | null = null;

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
    // Lui ne nous a peut-être jamais perdu de vue : sans demande, il ne se représenterait pas.
    this.post({ t: 'card', ...this.card, ...(!this.people.has(member) && { who: member }) });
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
    // La sauvegarde est restée chez celui qui l'avait choisie.
    const seats = this.state?.resume ? [] : (this.state?.seats ?? []);
    this.state = { host: this.me, reign, rev: 0, rules, seats, resume: null };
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
    if (!this.state || !this.hosting || this.state.resume) return;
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
    if (!s || this.state!.resume) return;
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
    const { rules, seats, resume } = this.state!;
    for (const s of seats) if (s.member && !this.people.has(s.member)) s.member = null;
    const waiting = [...this.people.keys()].filter((m) => this.fits(m) && !seats.some((s) => s.member === m));
    if (resume) {
      // Chacun retrouve la place qui porte son nom, sinon la première libre.
      const free = (m: string, named: boolean): Seat | undefined => seats.find((s, i) => !s.member && resume.was[i] !== null && (!named || resume.was[i] === this.people.get(m)!.name));
      for (const m of waiting) {
        const s = free(m, true) ?? free(m, false);
        if (s) s.member = m;
      }
      return this.announce();
    }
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

  // ------------------------------------------------------------------ reprise

  /** Prépare la reprise d'une partie sauvegardée, où nous tenions le camp `mine`. */
  prepare(resume: Resume, config: GameConfig, level: Difficulty, mine: PlayerId): void {
    if (!this.state || !this.hosting) return;
    this.aside ??= { rules: this.state.rules, seats: this.state.seats };
    const [from, to] = config.ages ?? [1, 1];
    const pact: Pact = config.diplomacy ? 'free' : config.players.some((p) => p.team !== undefined) ? 'teams' : 'war';
    this.state.rules = { from, to, camps: config.players.length, pact, level, seed: config.seed, icbm: config.icbm === true };
    this.state.seats = config.players.map((p, i) => ({ member: i === mine ? this.me : null, color: p.color, team: p.team ?? 0 }));
    this.state.resume = resume;
    this.arrange();
    this.on.change();
  }

  /** Finalement, on fera une nouvelle partie. */
  forget(): void {
    if (!this.state?.resume || !this.hosting) return;
    Object.assign(this.state, { resume: null, seats: [], ...this.aside });
    this.aside = null;
    this.arrange();
    this.on.change();
  }

  /** Prend ce camp de la partie à reprendre. S'il est occupé, on échange. */
  sit(at: PlayerId): void {
    if (this.hosting) this.place(this.me, at);
    else this.post({ t: 'sit', at });
  }

  private place(member: string, at: PlayerId): void {
    const { seats, resume } = this.state!;
    const s = seats[at];
    if (!s || !resume || resume.was[at] === null || s.member === member) return;
    const old = seats.find((x) => x.member === member);
    if (old) old.member = s.member;
    s.member = member;
    this.arrange();
    this.on.change();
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
      if (!before || m.who === this.me) this.post({ t: 'card', ...this.card });
      if (this.hosting) this.arrange(before && before.color !== color ? from : null);
      this.on.change();
    } else if (m.t === 'salon' && m.s?.host === from && m.s.rules && Array.isArray(m.s.seats)) this.hearState(m.s);
    else if (m.t === 'team' && this.hosting && (m.team === 0 || m.team === 1)) {
      const at = this.state!.seats.findIndex((s) => s.member === from);
      if (at >= 0) this.setTeam(at, m.team);
    } else if (m.t === 'sit' && this.hosting && Number.isInteger(m.at)) this.place(from, m.at);
    else if (m.t === 'start' && this.state?.host === from && m.members.includes(this.me)) {
      const { t: _, ...s } = m;
      for (const p of s.config.players) p.name = cleanName(String(p.name));
      this.on.start(s);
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
    const root = mine?.resume?.root;
    this.state = s;
    if (s.resume && s.resume.root !== root) this.on.resume(s.resume);
    if (lost) this.post({ t: 'card', ...this.card });
    this.on.change();
  }

  // ------------------------------------------------------------------ départ

  get hurdle(): Hurdle {
    if (!this.state) return 'alone';
    const { rules, seats, resume } = this.state;
    const humans = seats.filter((s) => s.member);
    // Une partie reprise peut commencer sans attendre : chacun arrivera quand il pourra.
    if (humans.length < (resume ? 1 : 2)) return 'alone';
    if (humans.some((s) => this.people.get(s.member!)?.busy)) return 'busy';
    if (!resume && rules.pact === 'teams' && seats.length > 2 && new Set(seats.map((s) => s.team)).size < 2) return 'teams';
    return null;
  }

  /** `saved` : composition de la partie sauvegardée, si l'on en reprend une. */
  start(game: string, saved?: GameConfig): void {
    if (!this.state || !this.hosting || this.hurdle) return;
    const { seats, rules, resume } = this.state;
    if ((resume !== null) !== (saved !== undefined)) return;
    const members = seats.map((x) => x.member);
    const { level } = rules;
    const s: Start =
      resume && saved
        ? { game, root: resume.root, config: { ...saved, players: saved.players.map((p, i) => ({ ...p, name: this.nameIn(i), ai: members[i] ? null : (p.ai ?? level) })) }, members, level, open: resume.was.map((w) => w !== null), resumed: true }
        : { game, root: game, config: this.config(), members, level, open: members.map((m) => m !== null), resumed: false };
    this.post({ t: 'start', ...s });
    this.on.start(s);
  }

  /** Nom d'un camp de la partie à reprendre : celui du joueur présent, sinon celui d'avant. */
  private nameIn(at: PlayerId): string {
    const { seats, resume, rules } = this.state!;
    const { member } = seats[at];
    if (member) return this.nameOf(member);
    return resume!.was[at] || (resume!.was[at] === null ? this.nation(rules.seed, at) : `Joueur ${at + 1}`);
  }

  private nation(seed: number, at: PlayerId): string {
    return NATIONS[(new Rng(seed).int(NATIONS.length) + at) % NATIONS.length];
  }

  config(): GameConfig {
    const { rules, seats } = this.state!;
    const { seed, from, to, level } = rules;
    const pact = seats.length > 2 ? rules.pact : 'war';
    return {
      seed,
      size: MAP_SIZES[seats.length],
      ages: [from, to],
      players: seats.map((s, i) => ({
        name: s.member ? this.nameOf(s.member) : this.nation(seed, i),
        color: s.color,
        ai: s.member ? null : level,
        ...(pact === 'teams' && { team: s.team }),
      })),
      diplomacy: pact === 'free',
      icbm: rules.icbm && to >= 3,
    };
  }
}

/** Message d'un autre joueur : une ligne, courte. L'affichage l'échappe. */
export const cleanText = (raw: string): string => raw.replace(/\s+/g, ' ').trim().slice(0, 80);

/** Nom court, sur une ligne, sans rien qui puisse passer pour du code dans la page. */
export const cleanName = (raw: string): string => raw.replace(/[<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

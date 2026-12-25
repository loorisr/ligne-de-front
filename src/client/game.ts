import { ABM_MAX, AGES, AGE_UP, ASAT_COST, BUILDINGS, CLIENT_RANGE, FALLOUT_HURT, FIBER_RANGE, FOB_RANGE, HACK_TICKS, ICBM_FLIGHT, nextAge, SABOTAGE_TICKS, SATS, SAT_KINDS, SAT_LAUNCH, SAT_LOST, MEN_LOT, OIL_LOT, PIPE_RANGE, SPY_MAX, TECHS, techsAt, TPS, TRADER_MAX, trainable, UNITS, weaponOf, type AgeId, type BuildingKind, type Cost, type TechId, type UnitKind } from '../sim/data';
import { distToRect } from '../sim/entities';
import { allowed, wayOut } from '../sim/icbm';
import { F_FIBER, F_FLYING, F_INSIDE, ORDER_LABELS, type Cargo, type Intel, type MyState, type OrbitView, type OwnBuilding, type Snapshot } from '../sim/snapshot';
import { passPath, passWidth } from '../sim/orbit';
import { loadOf } from '../sim/supply';
import { nextLevel } from '../sim/tech';
import { purchase, sale, wages } from '../sim/trade';
import type { Command, GameConfig, Good, MissionAct, NoticeCode, Relation, SignalKind, SimEvent } from '../sim/types';
import type { PlayerStats } from '../sim/world';
import type { ClientSave, SaveFile } from './saves';
import { startGame, type GameHost } from '../host/host';
import type { Hold, Match } from '../net/match';
import { WorldView, type BuildingView, type UnitView } from '../render/view';
import { Audio } from './audio';
import { DiploPanel } from './diplomacy';
import { HoldBoard } from './hold';
import { Hud, ICONS, lootText, type CommandButton, type Progress } from './hud';
import { Input, isUnit, TOUCH } from './input';
import { detectLayout } from './keys';
import { Minimap } from './minimap';
import { StrikeBoard, type Danger } from './strikes';
import { TalkPanel } from './talk';

/** play : partie normale, watch : IA contre IA, stress : test de charge, demo : fond du menu. */
export type Kind = 'play' | 'watch' | 'stress' | 'demo';

export interface EndReport {
  won: boolean | null;
  winner: string;
  surrendered: boolean;
  /** Tous les camps sont tombés en même temps. */
  nobody: boolean;
  /** Éliminé alors que les autres se battent encore. */
  early: boolean;
  tick: number;
  rows: { name: string; trained: number; losses: number; kills: number; built: number; steel: number }[];
}

/** Une rangée pour produire, une pour soutenir, une pour défendre. */
const BUILD_SLOTS: BuildingKind[] = [
  'depot', 'derrick', 'barracks', 'arsenal',
  'hospital', 'airfield', 'radar', 'hq',
  'trench', 'wire', 'pillbox', 'flaktower',
];
/** Pages suivantes, dès que la partie dépasse la Grande Guerre. */
const POWER_SLOTS: BuildingKind[] = ['market', 'powerplant', 'refinery', 'heliport', 'satellite', 'silo', 'dronepad', 'datacenter', 'fob', 'icbm'];
const GUARD_SLOTS: BuildingKind[] = ['flaktower', 'sam', 'mines', 'dummysam', 'jamtower', 'abm'];
/** Ce que chaque âge apporte : chantiers annoncés à l'arrivée, puis résumé du bouton. */
const AGE_NEWS: Record<number, string> = {
  2: "les sapeurs peuvent bâtir la centrale électrique, la raffinerie, l'aérodrome et la base avancée. Les véhicules ont désormais besoin de carburant. L'arsenal fabrique de faux chars",
  3: "les sapeurs peuvent bâtir l'héliport, la batterie de missiles, de fausses batteries et des champs de mines",
  4: 'les sapeurs peuvent bâtir la station satellite et la rampe de missiles de croisière',
  5: 'les sapeurs peuvent bâtir la base de drones, la station de brouillage et le datacenter',
};
const AGE_GAINS: Record<number, string> = {
  2: 'nouveaux blindés, avions, radar, défense antiaérienne, raffinerie, centrale électrique, camions-citernes, base avancée, faux chars',
  3: 'hélicoptères, avions à réaction, lance-roquettes multiples, missiles sol-air, mines, fausses batteries',
  4: "avion furtif, hélicoptère d'attaque, satellites, missiles de croisière, tireur d'élite",
  5: 'drones et leurs pilotes, brouillage, robots, datacenter et cyberattaques',
};
const STAND_NOUNS: Partial<Record<BuildingKind, [string, string, string]>> = {
  dronepad: ['Base pleine', 'drones', 'base'],
  airfield: ['Aérodrome plein', 'avions', 'aérodrome'],
  heliport: ['Héliport plein', 'hélicoptères', 'héliport'],
};
const SPEEDS = [1, 1.5, 2, 3];
/** Noms de bâtiments en une phrase. */
const listing = (kinds: BuildingKind[]): string => {
  const text = kinds.map((k) => BUILDINGS[k].name.toLowerCase()).join(', ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
};
const AUTOSAVE_MS = 90_000;

const NOTICES: Record<NoticeCode, string> = {
  noSteel: "Pas assez d'acier",
  noOil: 'Pas assez de pétrole',
  noMen: "Plus assez d'hommes mobilisables",
  popCap: 'Population maximale atteinte',
  badPlace: 'Impossible de construire ici',
  needBuilding: 'Bâtiment requis',
  queueFull: 'File de formation pleine',
  noStand: 'Plus de place à la base',
  noBase: "Base aérienne perdue : des appareils n'ont plus où se poser",
  jammed: 'Drones brouillés : passe les pilotes en fibre optique ou détruis le brouilleur',
  underAttack: 'Nos troupes sont attaquées',
  baseUnderAttack: 'Notre base est attaquée',
  built: 'Construction terminée',
  nodeEmpty: 'Gisement épuisé, des sapeurs sont inactifs',
  noFuel: 'Réservoir vide : envoie un camion-citerne',
  noParts: 'Plus de pièces à la base avancée : envoie un camion de pièces',
  notReady: 'Pas encore prêt',
  dryTank: "Véhicule en panne sèche : envoie un camion-citerne ou ramène-le près d'un dépôt",
  noPower: 'Courant insuffisant : construis une centrale électrique',
  spyLimit: `${SPY_MAX} espions au maximum`,
  spySeen: 'Notre espion est démasqué : éloigne-le vite',
  spyFound: 'Espion ennemi démasqué',
  spyReady: 'Espion en place : sabote, vole ou écoute',
  decoyLimit: 'Assez de leurres de cette sorte',
  decoyFound: "Leurre ennemi reconnu : ce n'est qu'une maquette",
  decoySeen: "L'ennemi a reconnu un de nos leurres",
  decoyFooled: "C'était un leurre : tirs gâchés",
  decoyLost: "Leurre détruit : l'ennemi a gâché ses tirs",
  accord: "On ne s'en prend pas à un allié",
  noCarrier: "Aucun transport à portée : forme un blindé à l'arsenal ou un hélicoptère à l'héliport",
  noRider: 'Aucun soldat à pied à proximité',
  noSeat: 'Plus de place à bord',
  noLanding: 'Pas de place pour descendre ici',
  hacked: 'Cyberattaque : le courant est coupé dans notre base',
  noSat: "Aucun satellite en service à abattre",
  menFull: "Assez d'hommes mobilisables pour l'instant",
  traderLimit: `${TRADER_MAX} camions marchands au maximum`,
  siloLimit: 'Un seul silo intercontinental par camp',
  abmLimit: `${ABM_MAX} batteries antimissiles au maximum`,
  fallout: 'Des troupes sont dans les retombées',
};

const $ = (id: string): HTMLElement => document.getElementById(id)!;
/** Ordre affiché d'un camion en pleine livraison. */
const DELIVERING = ORDER_LABELS.indexOf('Approvisionne une base');
/** Fantassins qui peuvent monter dans un véhicule. */
const rides = (k: UnitKind): boolean => UNITS[k].armor === 'infantry' && !UNITS[k].spy;

export class Game {
  readonly view: WorldView;
  readonly hud = new Hud();
  readonly audio = new Audio();
  readonly minimap: Minimap;
  readonly diplo = new DiploPanel();
  private readonly alarm = new StrikeBoard();
  private readonly banner = new HoldBoard();
  readonly talk = new TalkPanel();
  /** Partie à plusieurs en cours. */
  match: Match | null = null;
  private hold: Hold | null = null;
  private pausedBy: number | null = null;
  readonly input: Input;
  kind: Kind = 'demo';
  /** Vrai quand le joueur a la main (ni menu ni pause). */
  active = false;
  onPause: () => void = () => {};
  onEnd: (r: EndReport) => void = () => {};
  /** Ctrl + S, puis moment d'enregistrer automatiquement. */
  onQuickSave: () => void = () => {};
  onAutoSave: () => void = () => {};
  /** Partie à plusieurs enregistrée chez tous, à la demande de ce joueur ou d'office (null). */
  onMatchSave: (file: SaveFile, by: number | null) => void = () => {};
  /** Identifie la partie d'une sauvegarde à l'autre. */
  id = '';

  private host: GameHost | null = null;
  private config!: GameConfig;
  private viewer = -1;
  private me: MyState | null = null;
  private own = new Map<number, OwnBuilding>();
  private intel: Intel[] = [];
  /** Satellites de tous les camps. */
  private orbits: OrbitView[] = [];
  /** Unités déjà priées de quitter une zone, et jusqu'à quel tic ne plus les compter. */
  private fleeing = new Map<number, number>();
  /** Camps à qui l'on peut répondre par un missile sans perdre ses accords. */
  private owed: boolean[] = [];
  /** Un espion est déjà entré quelque part pendant cette partie. */
  private infiltrated = false;
  /** Passagers de nos transports, et véhicule de chaque passager. */
  private cargo = new Map<number, Cargo['crew']>();
  private aboard = new Map<number, number>();
  /** Des soldats ont déjà embarqué pendant cette partie. */
  private rode = false;
  /** Un premier chargement est déjà rentré. */
  private traded = false;
  private tick = 0;
  /** Dernière annonce d'un passage de satellite ennemi. */
  private skyWarned = -9999;
  private lastAlert: { x: number; y: number; tick: number } | null = null;
  private idleCursor = 0;
  private last = 0;
  private lastPanel = 0;
  private speedIndex = 0;
  private ended = false;
  private surrendered = false;
  private normalQuality = 0;
  private savedAt = 0;
  private perf = false;
  private foreign = new Map<string, string>();
  private talked = false;
  /** Âge affiché : celui du joueur, ou le plus avancé pour un spectateur. */
  private age: AgeId = 1;
  private slow = 0;
  private occupied = new Uint8Array(0);
  private occupiedAt = -1;
  private session = 0;
  /** Page du menu de construction. */
  private page = 0;
  /** Suppression demandée une première fois : à confirmer avant cette heure. */
  private doomed = 0;
  private firstAge: AgeId = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.view = new WorldView(canvas);
    this.minimap = new Minimap($('minimap') as HTMLCanvasElement, this.view);
    this.input = new Input(this);
    this.hud.onQueueCancel = (building, index) => this.send({ t: 'cancelTrain', building, index });
    this.hud.portraitOf = (kind, owner) => {
      const color = this.config.players[owner].color;
      const key = `${kind}:${color}`;
      let url = this.foreign.get(key);
      if (!url) this.foreign.set(key, (url = this.view.portrait(kind, color)));
      return url;
    };
    this.hud.onNarrow = (kind, remove) => {
      const keep = this.selectedUnits().filter((u) => (u.kind === kind) !== remove);
      this.select(keep.map((u) => u.id));
    };
    this.diplo.onCommand = (c) => {
      if (c.t === 'diplo') this.talked = true;
      this.send(c);
      this.audio.play('order');
    };
    this.diplo.onSignal = (kind) => this.signal(kind);
    this.alarm.onSee = (x, y) => {
      this.view.target = { x, y };
      this.view.clampTarget();
      this.audio.play('click');
    };
    this.alarm.onFlee = (d) => this.flee(d);
    this.banner.onResume = () => this.match?.setPaused(false);
    this.banner.onSkip = () => this.match?.skip();
    // Les deux panneaux occupent le même coin.
    this.talk.onOpen = () => this.diplo.toggle(false);
    this.diplo.onOpen = () => this.talk.toggle(false);
    this.talk.friends = () => this.config.players.some((p, i) => i !== this.viewer && p.ai === null && this.view.relations?.[i] === 'ally');
    this.talk.onSay = (text, allies) => {
      const { match } = this;
      if (!match) return;
      match.say(text, allies);
      this.hear(match.player, text, allies);
    };
    $('idle').addEventListener('click', () => this.nextIdle());
    $('unselect').addEventListener('click', () => this.select([]));
    $('dismiss').addEventListener('click', () => this.dismiss());
    $('pause').addEventListener('click', () => this.escape());
    $('mute').addEventListener('click', () => this.setMuted(!this.audio.muted));
    $('speed').addEventListener('click', () => {
      this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
      this.applySpeed();
    });
    $('advice-close').addEventListener('click', () => ($('advice').hidden = true));
    window.addEventListener('resize', () => this.fit());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (this.active && this.kind === 'play' && !this.match) this.escape();
      // La page peut disparaître sans prévenir, surtout sur téléphone.
      this.onAutoSave();
    });
    void detectLayout(() => this.refreshCommands());
  }

  // ------------------------------------------------------------------ partie

  /**
   * `match` : partie à plusieurs, où l'on tient un camp parmi d'autres. L'état de départ vient alors des autres,
   * et `glance` est ce que nous avions déjà vu de cette partie.
   */
  start(config: GameConfig, kind: Kind, from?: SaveFile, match?: Match, glance?: ClientSave): void {
    const client = from?.client ?? glance;
    this.host?.dispose();
    this.match = match ?? null;
    this.hold = null;
    this.pausedBy = null;
    this.banner.clear();
    // Copie : les noms et les relèves de l'affichage ne regardent pas le moteur.
    if (match) config = { ...config, players: config.players.map((p, i) => ({ ...p, name: i === match.player ? 'Toi' : match.start.open[i] && p.ai ? `${p.name} (IA)` : p.name })) };
    // Le test de charge ne doit pas dégrader les parties suivantes.
    if (this.kind === 'stress') this.view.setQuality(this.normalQuality);
    if (kind === 'stress') this.normalQuality = this.view.quality;
    this.slow = 0;
    const session = ++this.session;
    this.config = config;
    this.kind = kind;
    this.viewer = match ? match.player : kind === 'play' ? 0 : -1;
    this.me = null;
    this.own.clear();
    this.intel = [];
    this.owed = [];
    this.fleeing.clear();
    this.infiltrated = false;
    this.rode = false;
    this.traded = client !== undefined;
    this.cargo.clear();
    this.aboard.clear();
    this.view.cargo.clear();
    this.tick = 0;
    this.ended = false;
    this.surrendered = false;
    this.talked = client?.talked ?? false;
    this.id = match?.start.root ?? from?.game ?? `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
    this.savedAt = performance.now();
    this.firstAge = config.ages?.[0] ?? 1;
    this.setAge(config.ages?.[0] ?? 1);
    this.lastAlert = null;
    this.occupiedAt = -1;
    this.view.load(config, this.viewer);
    if (client) this.view.remember(client.seen);
    $('hud').hidden = kind === 'demo';
    this.fit();
    this.minimap.load();
    this.input.reset();
    this.hud.resetSteps(client?.steps);
    this.diplo.load(config, this.viewer, kind === 'play' || kind === 'watch');
    this.makePortraits(config.players[Math.max(0, this.viewer)].color);
    this.view.zoom = kind === 'play' ? 33 : kind === 'demo' ? 36 : config.players.length > 2 ? 66 : 50;
    this.speedIndex = 0;
    if (client) {
      this.input.squads = client.squads;
      this.view.target = { ...client.target };
      this.view.zoom = client.zoom;
      if (!match) this.speedIndex = Math.max(0, SPEEDS.indexOf(client.speed));
    }
    this.host = startGame(config, this.viewer, (s) => {
      if (session === this.session) this.receive(s);
    }, match?.from ?? from?.host, match);
    // À plusieurs, tout le monde joue au même rythme.
    $('speed').hidden = match !== undefined;
    this.talk.load(match !== undefined);
    if (match) this.follow(match);
    else this.applySpeed();
    $('stocks').style.visibility = kind === 'play' ? '' : 'hidden';
    $('advice').hidden = kind !== 'play';
    this.perf = kind === 'stress';
    $('perf').hidden = !this.perf;
    this.active = kind !== 'demo';
    this.hud.free = kind === 'play' && config.sandbox === true;
    this.hud.viewer = this.viewer;
    this.hud.electric = false;
    if (this.hud.free && !from) this.hud.toast("Mode test : ressources illimitées, tout se construit aussitôt. L'ordinateur, lui, joue normalement.", false, 7000);
    this.refreshCommands();
  }

  /** La partie est jouée. */
  get over(): boolean {
    return this.ended;
  }

  /** Une partie du joueur ou une observation, tant qu'elle n'est pas finie. */
  get canSave(): boolean {
    return !this.match && (this.kind === 'play' || this.kind === 'watch') && !this.ended && !this.surrendered && this.tick > 0;
  }

  /** Ce que nous savons de la partie, et que le moteur ignore. */
  get glance(): ClientSave {
    return {
      target: { ...this.view.target },
      zoom: this.view.zoom,
      speed: SPEEDS[this.speedIndex],
      squads: this.input.squads,
      seen: this.view.remembered,
      steps: this.hud.stepsSoFar,
      talked: this.talked,
    };
  }

  /** État complet de la partie en cours, prêt à être rangé. */
  async save(): Promise<SaveFile> {
    const { kind, id, session, glance: client } = this;
    const host = await this.host!.save();
    if (session !== this.session) throw new Error('partie quittée');
    this.savedAt = performance.now();
    return { app: 'ligne-de-front', v: 1, game: id, kind: kind === 'watch' ? 'watch' : 'play', client, host };
  }

  /** Recalcule la taille de l'image et la zone cachée par les panneaux. */
  private fit(): void {
    const wide = innerWidth > 900;
    this.view.insets =
      this.kind === 'demo'
        ? { left: wide ? 430 : 0, top: 0, bottom: 0 }
        : { left: 0, top: $('top').offsetHeight, bottom: $('bottom').offsetHeight };
    this.view.resize();
  }

  /** Dernier âge accessible dans cette partie. */
  private get maxAge(): AgeId {
    return this.config.ages?.[1] ?? 1;
  }

  private setAge(age: AgeId): void {
    this.age = age;
    const a = AGES.find((x) => x.id === age)!;
    $('age').textContent = `${a.name}, ${a.years}`;
  }

  private makePortraits(color: number): void {
    for (const k of [...Object.keys(UNITS), ...Object.keys(BUILDINGS)]) {
      if ((UNITS[k as UnitKind] ?? BUILDINGS[k as BuildingKind]).age > this.maxAge) continue;
      if (k in BUILDINGS && !allowed(this.config, k as BuildingKind)) continue;
      this.hud.portraits.set(k, this.view.portrait(k as UnitKind | BuildingKind, color));
    }
  }

  private applySpeed(): void {
    const v = SPEEDS[this.speedIndex];
    this.host?.setSpeed(v);
    $('speed').textContent = `×${String(v).replace('.', ',')}`;
  }

  setMuted(m: boolean): void {
    this.audio.setMuted(m);
    $('mute').textContent = m ? 'Muet' : 'Son';
  }

  setPaused(p: boolean): void {
    // À plusieurs, ouvrir le menu n'arrête pas les autres.
    if (!this.match) this.host?.setPaused(p);
    this.active = !p;
  }

  /** Suit ce qui arrive aux autres joueurs. */
  private follow(match: Match): void {
    const name = (p: number): string => this.config.players[p].name;
    match.attach(this.host!, {
      hold: (h) => {
        this.hold = h;
        this.drawHold();
      },
      pause: (on, by) => {
        this.pausedBy = on ? by : null;
        this.drawHold();
        if (!on) this.hud.toast(by === match.player ? 'Tu relances la partie' : `${name(by)} relance la partie`);
        this.audio.play('click');
      },
      split: (list) => this.hud.toast(`Défaut du jeu : ${list.map(name).join(' et ')} ne calculait plus la même partie. Sa page va reprendre la tienne.`, true, 9000),
      back: (p, called) => {
        const setup = this.config.players[p];
        if (p === match.player) {
          this.hud.toast('Tu reprends ton camp', false, 5000);
          this.drawHold();
        } else {
          const before = setup.name.replace(/ \(IA\)$/, '');
          setup.name = called;
          this.hud.toast(before === called ? `${called} est de retour` : `${called} prend la place de ${before}`, false, 6000);
        }
        setup.ai = null;
        this.audio.play('ready');
      },
      saved: (host, by) => {
        // Un camp vaincu n'a plus rien à reprendre.
        if (this.ended || match.isOut(match.player)) return;
        const { open, config: c, level } = match.start;
        const was = c.players.map((p, i) => (open[i] ? (i === match.player ? match.place.name || p.name : this.config.players[i].name.replace(/ \(IA\)$/, '')) : null));
        this.onMatchSave({ app: 'ligne-de-front', v: 1, game: this.id, kind: 'play', client: this.glance, host, net: { player: match.player, was, level } }, by);
      },
      say: (p, text, allies) => {
        if (!allies || this.view.relations?.[p] === 'ally') this.hear(p, text, allies);
      },
      relief: (p) => {
        const setup = this.config.players[p];
        // Un camp vaincu n'a plus besoin de personne.
        if (!match.isOut(p)) {
          this.hud.toast(`${setup.name} n'est plus là : l'ordinateur prend sa place`, true, 8000);
          this.audio.play('alert');
          setup.name = `${setup.name} (IA)`;
        }
        setup.ai = match.level;
      },
    });
    this.drawHold();
  }

  /** Message d'un joueur, ou le nôtre. */
  private hear(p: number, text: string, allies: boolean): void {
    const { name, color } = this.config.players[p];
    this.talk.add({ name, color, text, allies });
    if (p !== this.match?.player) this.audio.play('ready');
  }

  private drawHold(): void {
    const { match, hold, pausedBy } = this;
    if (!match || this.ended) return this.banner.clear();
    if (match.away) return this.banner.comeback();
    if (hold) {
      const others = this.config.players.filter((p, i) => i !== match.player && p.ai === null).length;
      this.banner.wait(hold.players.map((p) => this.config.players[p].name), hold.left, hold.skip, hold.players.length === others);
    } else if (pausedBy !== null) this.banner.pause(pausedBy === match.player ? null : this.config.players[pausedBy].name);
    else this.banner.clear();
  }

  escape(): void {
    if (this.kind !== 'demo' && !this.ended) this.onPause();
  }

  surrender(): void {
    this.surrendered = true;
    this.send({ t: 'surrender' });
  }

  private send(cmd: Command): void {
    if (this.viewer < 0) return;
    if (this.match) this.match.order(cmd);
    else this.host?.send(cmd);
  }

  private receive(s: Snapshot): void {
    this.tick = s.tick;
    if (this.match) this.match.tick = s.tick;
    this.view.apply(s, performance.now());
    if (s.me) this.me = s.me;
    const age = s.me?.age ?? s.diplo?.ages.reduce((a, x) => (x > a ? x : a));
    if (age && age !== this.age) this.setAge(age);
    this.own.clear();
    for (const b of s.own) this.own.set(b.id, b);
    this.intel = s.intel;
    this.orbits = s.orbits;
    this.hud.comms = s.orbits.some((o) => o.owner === this.viewer && o.sat === 'comms' && o.down === 0 && o.on);
    if (s.intel.length > 0) this.infiltrated = true;
    this.stow(s.cargo);
    if (this.kind === 'demo') return;
    if (s.diplo && this.viewer >= 0) this.view.relations = s.diplo.relations[this.viewer];
    if (s.diplo) this.owed = s.diplo.owed;
    this.diplo.update(s.diplo, s.tick, this.me?.oilPrice, s.silos);
    for (const e of s.events) {
      this.report(e, s.events);
      switch (e.t) {
        case 'shot': {
          const w = weaponOf(e.kind)!;
          this.sound(w.type === 'bullet' ? (w.suppress || w.reload < TPS / 2 ? 'mg' : 'rifle') : w.type === 'shell' ? 'gun' : w.type === 'bomb' ? 'whistle' : w.type, e.x, e.y);
          break;
        }
        case 'bomb':
          this.sound('whistle', e.tx, e.ty);
          break;
        case 'missile':
          this.sound('missile', e.x, e.y);
          break;
        case 'launch':
          this.sound(e.kind === 'cruise' ? 'cruise' : 'drone', e.x, e.y);
          break;
        case 'pass':
          this.overflown(e);
          break;
        case 'asat':
          this.shotDown(e);
          break;
        case 'hack':
          this.hacked(e);
          break;
        case 'silo':
          this.siloNews(e);
          break;
        case 'icbm':
          this.strikeNews(e);
          break;
        case 'abm':
          this.sound('missile', e.x, e.y);
          break;
        case 'intercept':
          this.sound('zap', e.x, e.y);
          break;
        case 'age':
          this.reach(e.player, e.age);
          break;
        case 'tech': {
          const t = TECHS[e.tech];
          this.hud.toast(`${t.levels[e.level - 1].name} : ${t.name.toLowerCase()}, niveau ${e.level}`, false, 5000);
          this.audio.play('ready');
          break;
        }
        case 'trade':
          this.delivered(e);
          break;
        case 'plunder':
          this.plundered(e);
          break;
        case 'spy':
          this.spied(e);
          break;
        case 'boom':
          this.sound(e.heavy ? 'bigboom' : 'boom', e.x, e.y);
          break;
        case 'collapse':
          if (!BUILDINGS[e.kind].passable) this.sound('collapse', e.x, e.y);
          break;
        case 'trained':
          if (e.owner === this.viewer) this.audio.play('ready', 0.7);
          break;
        case 'notice':
          if (e.player === this.viewer) this.notice(e.code, e.x, e.y, e.kind);
          break;
      }
    }
    if (s.tick % 8 === 0) this.engines();
    if (s.over && !this.ended) {
      this.ended = true;
      this.active = false;
      this.match?.finish();
      this.banner.clear();
      const names = this.config.players.map((p) => p.name);
      const won = this.viewer < 0 ? null : s.over.winners.includes(this.viewer);
      if (won !== null) this.audio.play(won ? 'win' : 'lose');
      const allies = s.over.winners.filter((w) => w !== this.viewer).map((w) => names[w]);
      this.finish({ won, nobody: s.over.winners.length === 0, early: false, winner: allies.join(' et '), tick: s.tick }, s.stats ?? []);
    } else if (!this.ended && s.stats && this.viewer >= 0) {
      this.ended = true;
      this.active = false;
      this.audio.play('lose');
      this.finish({ won: false, nobody: false, early: true, winner: '', tick: s.tick }, s.stats);
    }
  }

  /** Un camion marchand décharge à notre marché. */
  private delivered(e: Extract<SimEvent, { t: 'trade' }>): void {
    if (e.owner !== this.viewer) return;
    this.sound('coins', e.x, e.y);
    if (this.traded) return;
    this.traded = true;
    this.hud.toast(`Premier chargement rentré : ${e.steel} acier. Une route plus longue rapporte davantage`, false, 6000);
  }

  /** Un camion marchand détruit laisse une part de sa marchandise au vainqueur. */
  private plundered(e: Extract<SimEvent, { t: 'plunder' }>): void {
    if (e.by === this.viewer) {
      this.hud.toast(`Camion marchand ennemi détruit : ${e.steel} acier saisis`);
      this.audio.play('coins');
    } else if (e.to === this.viewer) {
      this.hud.toast(`${this.foe(e.by)} a pillé un de nos camions marchands`, true);
      this.lastAlert = { x: e.x, y: e.y, tick: this.tick };
      this.minimap.alert(e.x, e.y);
      this.audio.play('alert');
    }
  }

  /** Met à jour les passagers. Un soldat choisi qui embarque laisse la main à son véhicule. */
  private stow(cargo: Cargo[]): void {
    this.cargo.clear();
    this.aboard.clear();
    this.view.cargo.clear();
    for (const c of cargo) {
      this.cargo.set(c.id, c.crew);
      this.view.cargo.set(c.id, c.crew.length);
      for (const p of c.crew) this.aboard.set(p.id, c.id);
    }
    if (cargo.length > 0) this.rode = true;
    const chosen = [...this.view.selected];
    if (!chosen.some((id) => this.aboard.has(id))) return;
    const left = chosen.filter((id) => !this.aboard.has(id));
    this.view.selected = new Set(left.length > 0 ? left : chosen.map((id) => this.aboard.get(id)!));
    this.refreshCommands();
  }

  /** Bruit de moteur de l'hélicoptère ou du drone longue portée le plus proche. */
  private engines(): void {
    const { target } = this.view;
    let best: UnitView | null = null;
    let bestD = Infinity;
    for (const u of this.view.units.values()) {
      if (!(u.flags & F_FLYING) || (u.kind !== 'kamikaze' && !UNITS[u.kind].flight!.hover)) continue;
      const d = (u.x - target.x) ** 2 + (u.y - target.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    if (best) this.sound(best.kind === 'kamikaze' ? 'moped' : 'rotor', best.x, best.y);
  }

  private reach(player: number, age: AgeId): void {
    if (this.kind === 'stress') return;
    const mine = player === this.viewer;
    const name = AGES.find((a) => a.id === age)!.name;
    const who = this.viewer >= 0 && this.config.players.length < 3 ? "L'ennemi" : this.config.players[player].name;
    if (mine) this.hud.toast(`${name} : ton infanterie est rééquipée, ${AGE_NEWS[age]}${age === 3 && this.config.icbm ? '. Le silo intercontinental et la batterie antimissile aussi' : ''}`, false, 8000);
    else this.hud.toast(`${who} entre dans la ${name}`, this.viewer >= 0 && this.stance(player) === 'enemy', 6000);
    this.audio.play(mine ? 'age' : 'ready');
  }

  /** Un satellite va passer : utile à savoir quand il survole nos bâtiments. */
  private overflown(e: Extract<SimEvent, { t: 'pass' }>): void {
    if (e.owner === this.viewer) return this.audio.play('scan');
    if (this.viewer < 0 || this.stance(e.owner) === 'ally') return;
    const len = Math.hypot(e.tx - e.x, e.ty - e.y) || 1;
    const [dx, dy] = [(e.tx - e.x) / len, (e.ty - e.y) / len];
    let n = 0;
    let first: BuildingView | null = null;
    for (const b of this.view.buildings.values()) {
      if (b.owner !== this.viewer || BUILDINGS[b.kind].passable) continue;
      const [x, y] = [b.tx + BUILDINGS[b.kind].w / 2 - e.x, b.ty + BUILDINGS[b.kind].h / 2 - e.y];
      if (Math.abs(x * dy - y * dx) > e.r) continue;
      n++;
      first ??= b;
    }
    if (!first) return;
    this.audio.play('scan');
    this.minimap.alert(first.tx, first.ty, '#f0c65a');
    if (this.tick - this.skyWarned < 60 * TPS) return;
    this.skyWarned = this.tick;
    this.hud.toast(`${this.foe(e.owner)} va photographier notre base (${n} bâtiment${n > 1 ? 's' : ''}) dans quelques secondes`, false, 5000);
  }

  private shotDown(e: Extract<SimEvent, { t: 'asat' }>): void {
    const sat = SATS[e.sat].name.toLowerCase();
    if (e.to === this.viewer) {
      this.hud.toast(`${this.foe(e.owner)} a abattu notre satellite (${sat}). Le suivant sera en orbite dans ${SAT_LOST / TPS} s`, true, 6000);
      this.audio.play('alert');
    } else if (e.owner === this.viewer) {
      this.hud.toast(`Satellite abattu (${sat}) : ${this.foe(e.to, false)} en est privé pendant ${SAT_LOST / TPS} s`, false, 5000);
      this.audio.play('cruise');
    } else if (e.x >= 0) this.sound('cruise', e.x, e.y);
  }

  private hacked(e: Extract<SimEvent, { t: 'hack' }>): void {
    if (e.owner !== this.viewer) return this.sound('static', e.x, e.y);
    this.audio.play('static');
    this.minimap.alert(e.x, e.y, '#8fd8ff');
    this.hud.toast(e.n > 0 ? `Cyberattaque réussie : ${e.n} bâtiment${e.n > 1 ? 's' : ''} sans courant` : "Cyberattaque sans effet : aucun bâtiment électrique dans la zone", e.n === 0, 5000);
  }

  /** Les silos sont publics : tout le monde apprend leur chantier, leur armement et leur chute. */
  private siloNews(e: Extract<SimEvent, { t: 'silo' }>): void {
    if (this.kind === 'stress') return;
    const mine = e.owner === this.viewer;
    const hostile = this.viewer >= 0 && this.stance(e.owner) === 'enemy';
    const who = this.viewer >= 0 ? this.foe(e.owner) : this.config.players[e.owner].name;
    if (e.stage === 'start') {
      if (mine) this.hud.toast('Silo en chantier : tous les camps le savent déjà', false, 5000);
      else this.hud.toast(`${who} bâtit un silo intercontinental.${hostile ? ' Détruis-le, ou protège ta base avec une batterie antimissile' : ''}`, hostile, 9000);
    } else if (e.stage === 'armed') {
      this.hud.toast(mine ? 'Ton missile intercontinental est armé. Tous les camps le savent' : `${who} a armé son missile intercontinental`, hostile, 7000);
    } else this.hud.toast(mine ? 'Notre silo intercontinental est détruit' : `Le silo intercontinental ${this.config.players.length < 3 && this.viewer >= 0 ? 'ennemi' : `de ${this.config.players[e.owner].name}`} est détruit`, mine, 6000);
    if (!mine) this.minimap.alert(e.x, e.y, hostile ? undefined : '#fff6dd');
    if (hostile && e.stage !== 'lost') this.lastAlert = { x: e.x, y: e.y, tick: this.tick };
    this.audio.play(hostile && e.stage !== 'lost' ? 'alert' : 'ready');
  }

  /** Départ, impact ou interception d'un missile intercontinental : on l'entend de partout. */
  private strikeNews(e: Extract<SimEvent, { t: 'icbm' }>): void {
    if (this.kind === 'stress') return;
    const mine = e.owner === this.viewer;
    if (e.stage === 'launch') {
      this.audio.play('siren');
      this.sound('cruise', e.sx, e.sy);
      this.minimap.alert(e.x, e.y);
      this.lastAlert = { x: e.x, y: e.y, tick: this.tick };
    } else if (e.stage === 'hit') {
      const d = Math.hypot(e.x - this.view.target.x, e.y - this.view.target.y);
      this.audio.play('nuke', Math.max(0.35, 1 - d / 90));
    } else {
      this.audio.play('sky');
      this.hud.toast(mine ? 'Notre missile a été arrêté par une batterie antimissile' : `Missile ${this.config.players.length < 3 && this.viewer >= 0 ? 'ennemi' : `de ${this.config.players[e.owner].name}`} arrêté en vol`, mine, 6000);
    }
  }

  /** Ce qui se trouve dans une zone, à notre connaissance. */
  private within(x: number, y: number, r: number): { mine: number; troops: UnitView[]; others: Map<number, number> } {
    let mine = 0;
    const others = new Map<number, number>();
    for (const b of this.view.buildings.values()) {
      const { w, h, passable } = BUILDINGS[b.kind];
      if (passable || distToRect(x, y, b.tx, b.ty, w, h) > r) continue;
      if (b.owner === this.viewer) mine++;
      else others.set(b.owner, (others.get(b.owner) ?? 0) + 1);
    }
    const troops: UnitView[] = [];
    for (const u of this.view.units.values()) {
      if (u.owner === this.viewer && !UNITS[u.kind].flight && !(u.flags & F_INSIDE) && (u.x - x) ** 2 + (u.y - y) ** 2 < (r + 0.4) ** 2) troops.push(u);
    }
    return { mine, troops, others };
  }

  /** Batterie antimissile connue qui couvre ce point : la nôtre ou celle d'un allié, sinon celle d'un autre camp. */
  private shielded(x: number, y: number, ours: boolean): boolean {
    for (const b of this.view.buildings.values()) {
      const { shield, w, h } = BUILDINGS[b.kind];
      if (!shield || b.built < 1 || !b.on || b.sab > 0 || Math.hypot(b.tx + w / 2 - x, b.ty + h / 2 - y) > shield) continue;
      if ((this.stance(b.owner) === 'ally') !== ours || (this.own.get(b.id)?.charge ?? 0) > 0) continue;
      return true;
    }
    return false;
  }

  /** Missiles en vol et retombées, pour le bandeau d'alerte. */
  private dangers(): Danger[] {
    const { strikes, fallout } = this.view.doom;
    if (strikes.length === 0 && fallout.length === 0) return [];
    const duel = this.config.players.length < 3 && this.viewer >= 0;
    const plural = (n: number, noun: string): string => `${n} ${noun}${n > 1 ? 's' : ''}`;
    const leaving = (us: UnitView[]): number[] => us.filter((u) => (this.fleeing.get(u.id) ?? 0) < this.tick).map((u) => u.id);
    const list: Danger[] = [];
    for (const s of strikes) {
      const { mine, troops, others } = this.within(s.x, s.y, s.r);
      const ours = mine > 0 || troops.length > 0;
      const names = [...others.keys()].map((p) => (duel ? "l'ennemi" : this.config.players[p].name));
      const from = s.owner === this.viewer ? 'Notre missile' : duel ? 'Missile ennemi' : `Missile de ${this.config.players[s.owner].name}`;
      const at = mine > 0 ? 'sur notre base' : troops.length > 0 ? 'sur nos troupes' : names.length > 0 ? `sur ${names.join(' et ')}` : 'sur une zone mal connue';
      const cover = s.met ? 'Un antimissile part à sa rencontre.' : this.shielded(s.x, s.y, true) ? 'Un antimissile couvre ce point.' : 'Aucun antimissile prêt.';
      const facts = [mine > 0 && plural(mine, 'bâtiment'), troops.length > 0 && plural(troops.length, 'unité')].filter(Boolean).join(', ');
      list.push({ id: s.id, x: s.x, y: s.y, left: s.left, title: `${from} ${at}`, detail: ours ? `${facts} dans la zone. ${cover}` : '', ours, units: leaving(troops) });
    }
    for (const f of fallout) {
      if (this.viewer < 0) break;
      const troops = this.within(f.x, f.y, f.r).troops.filter((u) => FALLOUT_HURT[UNITS[u.kind].armor] && !UNITS[u.kind].radio);
      if (troops.length === 0) continue;
      list.push({ id: 0, x: f.x, y: f.y, left: f.left, title: 'Retombées', detail: `${plural(troops.length, 'unité')} ${troops.length > 1 ? 'perdent' : 'perd'} de la vie dans cette zone.`, ours: true, units: leaving(troops) });
    }
    return list;
  }

  /** Fait sortir chaque unité de la zone par le chemin le plus court. */
  private flee(d: Danger): void {
    const { strikes, fallout } = this.view.doom;
    const zones = [...strikes, ...fallout];
    const r = BUILDINGS.icbm.power!.radius;
    const hot = (x: number, y: number): boolean => zones.some((z) => (z.x - x) ** 2 + (z.y - y) ** 2 < (r + 0.8) ** 2);
    let n = 0;
    for (const id of d.units) {
      const u = this.view.units.get(id);
      const to = u && wayOut(this.view.map, d, u.x, u.y, r + 2.5, hot);
      if (!to) continue;
      n++;
      this.fleeing.set(id, this.tick + 8 * TPS);
      this.send({ t: 'move', units: [id], x: to.x, y: to.y, attack: false, queue: false });
    }
    if (n === 0) return this.refuse('Aucune issue trouvée');
    this.hud.toast(n > 1 ? `${n} unités quittent la zone` : 'Une unité quitte la zone');
    this.audio.play('order');
  }

  /** Nom d'un adversaire, en tête de phrase ou non. */
  private foe(p: number, first = true): string {
    return this.config.players.length < 3 ? (first ? "L'ennemi" : "l'ennemi") : this.config.players[p].name;
  }

  /** Un sabotage ou un vol, vu par son auteur ou par sa victime. */
  private spied(e: Extract<SimEvent, { t: 'spy' }>): void {
    const mine = e.by === this.viewer;
    const place = BUILDINGS[e.kind].name.toLowerCase();
    const who = this.config.players.length < 3 ? "l'ennemi" : this.config.players[mine ? e.to : e.by].name;
    const secs = SABOTAGE_TICKS / TPS;
    // Le procédé volé est annoncé avec son nom par l'amélioration elle-même.
    const loot = e.loot.tech ? (mine ? "un procédé de fabrication" : `le secret : ${TECHS[e.loot.tech].name.toLowerCase()}`) : lootText(e.loot, {});
    if (mine) this.hud.toast(e.act === 'sabotage' ? `Sabotage réussi : ${place} à l'arrêt pendant ${secs} s. Fais fuir l'espion !` : `Vol réussi : ${loot}. Fais fuir l'espion !`, false, 6000);
    else this.hud.toast(e.act === 'sabotage' ? `Sabotage par ${who} : ${place} à l'arrêt pendant ${secs} s. Envoie un sapeur réparer` : `Un espion de ${who} a volé ${loot}`.replace("de l'ennemi a", 'ennemi a'), true, 8000);
    this.lastAlert = { x: e.x, y: e.y, tick: this.tick };
    this.minimap.alert(e.x, e.y, mine ? '#fff6dd' : undefined);
    this.audio.play(mine ? 'ready' : 'alert');
  }

  private finish(r: Omit<EndReport, 'rows' | 'surrendered'>, stats: PlayerStats[]): void {
    const session = this.session;
    const rows = stats.map((x, i) => ({ name: this.config.players[i].name, ...x }));
    setTimeout(() => {
      if (session === this.session) this.onEnd({ ...r, surrendered: this.surrendered, rows });
    }, 1600);
  }

  /** Suit la fin de la partie après une élimination. */
  spectate(): void {
    this.viewer = this.hud.viewer = -1;
    this.kind = 'watch';
    this.me = null;
    this.ended = false;
    this.active = true;
    this.view.spectate();
    this.diplo.watch();
    this.host?.spectate();
    $('stocks').style.visibility = 'hidden';
    $('advice').hidden = true;
    this.refreshCommands();
  }

  /** Dépêches diplomatiques, appels des alliés. */
  private report(e: SimEvent, all: SimEvent[]): void {
    if (this.kind === 'stress') return;
    if (e.t === 'defeat') this.match?.defeated(e.player);
    const n = this.diplo.news(e, all);
    if (n) {
      // Une offre a déjà son encadré, ou sa place dans le panneau.
      if (e.t !== 'offer') this.hud.toast(n.text, n.bad, 6000);
      this.audio.play(n.sound);
    }
    if (e.t === 'signal' && e.kind !== 'steel') {
      this.minimap.alert(e.x, e.y, '#7cc4ee');
      this.view.ping(e.x, e.y, '#7cc4ee');
      if (e.from !== this.viewer) this.lastAlert = { x: e.x, y: e.y, tick: this.tick };
    }
  }

  private signal(kind: SignalKind): void {
    if (kind === 'attack') {
      this.input.setMode({ t: 'signal' });
      return;
    }
    const hq = [...this.view.buildings.values()].find((b) => b.owner === this.viewer && b.kind === 'hq');
    // L'endroit attaqué s'il est récent, sinon le quartier général.
    const recent = this.lastAlert && this.tick - this.lastAlert.tick < 30 * TPS ? this.lastAlert : null;
    const at = recent ?? (hq ? { x: hq.tx + 2, y: hq.ty + 2 } : this.view.target);
    this.send({ t: 'signal', kind, x: at.x, y: at.y });
    this.audio.play('order');
  }

  signalAt(x: number, y: number): void {
    this.send({ t: 'signal', kind: 'attack', x, y });
    this.audio.play('order');
  }

  /** Camp du joueur, -1 pour un spectateur. */
  get ownerId(): number {
    return this.viewer;
  }

  stance(owner: number): Relation {
    if (owner === this.viewer) return 'ally';
    return this.view.relations?.[owner] ?? 'enemy';
  }

  private tag(owner: number): string {
    const name = this.config.players[owner].name;
    if (this.viewer < 0) return name;
    if (this.config.players.length < 3) return 'Ennemi';
    return `${name}, ${{ ally: 'allié', neutral: 'en trêve', enemy: 'ennemi' }[this.stance(owner)]}`;
  }

  private sound(v: Parameters<Audio['play']>[0], x: number, y: number): void {
    const { target, zoom } = this.view;
    const dx = x - target.x;
    const dy = y - target.y;
    const d = Math.hypot(dx, dy);
    const vol = Math.max(0, 1 - d / (zoom * 0.9 + 8)) * Math.min(1, 26 / zoom + 0.15);
    this.audio.play(v, vol, Math.max(-0.8, Math.min(0.8, (dx + dy) / (zoom * 0.8))));
  }

  private notice(code: NoticeCode, x?: number, y?: number, kind?: BuildingKind): void {
    // Le bandeau d'alerte le dit déjà, avec le bouton pour les faire sortir.
    if (code === 'fallout') {
      if (x !== undefined && y !== undefined) {
        this.lastAlert = { x, y, tick: this.tick };
        this.minimap.alert(x, y, '#f0c65a');
      }
      return this.audio.play('alert');
    }
    let text = NOTICES[code];
    if (code === 'needBuilding' && kind) text = `Il faut d'abord : ${BUILDINGS[kind].name.toLowerCase()}`;
    if (code === 'built' && kind) text = `${BUILDINGS[kind].name} : construction terminée`;
    if (code === 'noStand' && kind) {
      const [full, craft, base] = STAND_NOUNS[kind]!;
      text = `${full} : ${BUILDINGS[kind].stands!.length} ${craft} au maximum par ${base}`;
    }
    if (code === 'noFuel' && kind) text = `${BUILDINGS[kind].name} à sec : ${this.has('derrick') || this.has('refinery') ? 'envoie un camion-citerne' : 'il te faut du pétrole'}`;
    if (code === 'noPower' && kind) text = `Courant insuffisant, à l'arrêt : ${BUILDINGS[kind].name.toLowerCase()}. Construis une centrale électrique`;
    const alarm = code === 'underAttack' || code === 'baseUnderAttack' || code === 'noBase' || code === 'spySeen' || code === 'spyFound' || code === 'hacked';
    if (code === 'spyReady' && kind) text = `Espion en place (${BUILDINGS[kind].name.toLowerCase()}) : sabote, vole ou écoute`;
    const lack = code === 'noSteel' ? 'steel' : code === 'noOil' ? 'oil' : code === 'noMen' ? 'men' : code === 'popCap' ? 'pop' : null;
    if (lack) this.hud.flashLack(lack);
    this.hud.toast(text, alarm || lack !== null || code === 'badPlace' || code === 'noFuel' || code === 'noParts' || code === 'dryTank' || code === 'noPower');
    if (x !== undefined && y !== undefined) {
      this.lastAlert = { x, y, tick: this.tick };
      if (alarm) this.minimap.alert(x, y);
      if (code === 'built' || code === 'spyReady' || code === 'decoyFound' || code === 'decoyLost') this.minimap.alert(x, y, '#fff6dd');
      if (code === 'dryTank' || code === 'noPower') this.minimap.alert(x, y, '#f0c65a');
    }
    if (code === 'hacked') this.audio.play('static');
    this.audio.play(alarm ? 'alert' : code === 'built' || code === 'spyReady' || code === 'decoyFound' || code === 'decoyLost' ? 'ready' : code === 'jammed' ? 'static' : 'deny');
  }

  // ------------------------------------------------------------------ sélection

  select(ids: number[]): void {
    // Un soldat à bord d'un véhicule se commande par son véhicule.
    this.view.selected = new Set(ids.map((id) => this.aboard.get(id) ?? id));
    this.page = 0;
    this.doomed = 0;
    if (this.input.mode) this.input.setMode(null);
    this.refreshCommands();
  }

  ownSelection(): number[] {
    return [...this.view.selected].filter((id) => this.isMine(id));
  }

  private isMine(id: number): boolean {
    const e = this.view.units.get(id) ?? this.view.buildings.get(id);
    return e !== undefined && e.owner === this.viewer;
  }

  private selectedUnits(): UnitView[] {
    const out: UnitView[] = [];
    for (const id of this.view.selected) {
      const u = this.view.units.get(id);
      if (u) out.push(u);
    }
    return out;
  }

  private commandable(): UnitView[] {
    return this.selectedUnits().filter((u) => u.owner === this.viewer);
  }

  private selectedBuilding(): BuildingView | null {
    if (this.view.selected.size !== 1) return null;
    return this.view.buildings.get(this.view.selected.values().next().value!) ?? null;
  }

  hitAt(px: number, py: number): UnitView | BuildingView | null {
    const u = this.view.unitAt(px, py, (x) => !UNITS[x.kind].auto);
    if (u) return u;
    const p = this.view.pick(px, py);
    return p && this.view.buildingAt(p.x, p.y);
  }

  /** Toucher le bâtiment où se cache un de nos espions, c'est choisir cet espion. */
  private lurking(hit: UnitView | BuildingView | null): number | null {
    return hit && !isUnit(hit) && hit.owner !== this.viewer ? (this.view.hideouts.get(hit.id)?.spy ?? null) : null;
  }

  selectHit(hit: UnitView | BuildingView | null, add: boolean): void {
    if (!hit) {
      if (!add) this.select([]);
      return;
    }
    if (add && isUnit(hit) && hit.owner === this.viewer) {
      const ids = new Set(this.commandable().map((u) => u.id));
      if (ids.has(hit.id)) ids.delete(hit.id);
      else ids.add(hit.id);
      this.select([...ids]);
      return;
    }
    this.select([this.lurking(hit) ?? hit.id]);
    this.audio.play('click');
  }

  selectBox(x0: number, y0: number, x1: number, y1: number, add: boolean): void {
    let found = this.view.unitsIn(x0, y0, x1, y1, (u) => u.owner === this.viewer && !UNITS[u.kind].auto);
    // Un cadre qui contient des combattants laisse les sapeurs à leur travail.
    if (found.some((u) => u.kind !== 'worker')) found = found.filter((u) => u.kind !== 'worker');
    // De même, des troupes au sol laissent les avions à leur aérodrome.
    if (found.some((u) => !UNITS[u.kind].flight)) found = found.filter((u) => !UNITS[u.kind].flight);
    // Un espion ne part pas à l'assaut avec les autres.
    if (found.some((u) => u.kind !== 'spy')) found = found.filter((u) => u.kind !== 'spy');
    // Un camion marchand garde sa route.
    if (found.some((u) => !UNITS[u.kind].trader)) found = found.filter((u) => !UNITS[u.kind].trader);
    // Un camion de pièces fait ses tournées tout seul.
    if (found.some((u) => !UNITS[u.kind].spares)) found = found.filter((u) => !UNITS[u.kind].spares);
    // Un leurre reste où on l'a posé.
    if (found.some((u) => !UNITS[u.kind].mask)) found = found.filter((u) => !UNITS[u.kind].mask);
    const ids = found.map((u) => u.id);
    this.select(add ? [...new Set([...this.commandable().map((u) => u.id), ...ids])] : ids);
    if (ids.length > 0) this.audio.play('click');
  }

  selectSameKind(kind: UnitKind, add: boolean): void {
    const c = this.view.canvas;
    const ids = this.view
      .unitsIn(0, 0, c.clientWidth, c.clientHeight, (u) => u.owner === this.viewer && u.kind === kind)
      .map((u) => u.id);
    this.select(add ? [...new Set([...this.commandable().map((u) => u.id), ...ids])] : ids);
  }

  selectArmy(): void {
    this.select([...this.view.units.values()].filter((u) => u.owner === this.viewer && u.kind !== 'worker' && !(u.flags & F_INSIDE) && !UNITS[u.kind].spy && !UNITS[u.kind].mask && !UNITS[u.kind].trader && !UNITS[u.kind].flight && !UNITS[u.kind].spares && u.order !== DELIVERING).map((u) => u.id));
  }

  /** Tous les appareils, ou seulement certains modèles. Les FPV en vol restent à leurs pilotes. */
  selectPlanes(kinds?: UnitKind[]): void {
    const ids = [...this.view.units.values()]
      .filter((u) => u.owner === this.viewer && UNITS[u.kind].flight && !UNITS[u.kind].auto && (!kinds || kinds.includes(u.kind)))
      .map((u) => u.id);
    if (ids.length > 0) this.select(ids);
  }

  /** Choisit les espions un par un, là où ils sont. */
  selectSpy(): void {
    const spies = [...this.view.units.values()].filter((u) => u.owner === this.viewer && UNITS[u.kind].spy);
    if (spies.length === 0) return;
    const u = spies[this.idleCursor++ % spies.length];
    this.select([u.id]);
    this.view.target = { x: u.x, y: u.y };
    this.audio.play('click');
  }

  /** Vrai si la sélection ne contient que des espions. */
  private spyOnly(): boolean {
    const units = this.commandable();
    return units.length > 0 && units.every((u) => UNITS[u.kind].spy);
  }

  /** Envoie les espions choisis dans le bâtiment sous ce point. Faux s'il n'y en a pas. */
  infiltrateAt(px: number, py: number, queue: boolean): boolean {
    const p = this.view.pick(px, py);
    const b = p && this.view.buildingAt(p.x, p.y);
    if (!b || b.owner === this.viewer || BUILDINGS[b.kind].passable || b.built < 1) return false;
    const { w, h } = BUILDINGS[b.kind];
    this.send({ t: 'infiltrate', units: this.commandable().map((u) => u.id), building: b.id, queue });
    this.view.ping(b.tx + w / 2, b.ty + h / 2, '#f3ead2');
    this.audio.play('order');
    return true;
  }

  /** Camions-citernes et camions de pièces de la sélection. */
  private haulers(): UnitView[] {
    return this.commandable().filter((u) => loadOf(UNITS[u.kind]) > 0);
  }

  /** Ce bâtiment intéresse-t-il un des camions choisis ? `give` : y livrer, sinon s'y remplir. */
  private depotFor(b: BuildingView, units: UnitView[], give: boolean): UnitView[] {
    const d = BUILDINGS[b.kind];
    if (b.built < 1 || (give ? this.stance(b.owner) !== 'ally' : b.owner !== this.viewer)) return [];
    return units.filter(({ kind }) => {
      const store = UNITS[kind].tanker ? d.tank !== undefined : d.parts !== undefined;
      return store || (!give && (UNITS[kind].tanker ? d.station === true : b.kind === 'arsenal'));
    });
  }

  /** Envoie les camions choisis livrer le bâtiment sous ce point, ou s'y remplir. Faux s'ils n'ont rien à y faire. */
  supplyAt(px: number, py: number, give: boolean, queue: boolean): boolean {
    const p = this.view.pick(px, py);
    const b = p && this.view.buildingAt(p.x, p.y);
    const trucks = b ? this.depotFor(b, this.haulers(), give) : [];
    if (!b || trucks.length === 0) return false;
    this.send({ t: 'supply', units: trucks.map((u) => u.id), building: b.id, give, queue });
    this.view.ping(b.tx + BUILDINGS[b.kind].w / 2, b.ty + BUILDINGS[b.kind].h / 2, '#f0c65a');
    this.audio.play('order');
    return true;
  }

  /** Consigne pendant qu'on pose un bâtiment à réservoir : relié à un derrick, ou livré par camion. */
  pipeHint(kind: BuildingKind, tiles: { x: number; y: number }[]): string | null {
    const { name, tank, w, h } = BUILDINGS[kind];
    if (!tank || tiles.length === 0) return null;
    return this.view.wellNear(tiles[0].x, tiles[0].y, w, h) ? `${name} : un derrick proche remplira son réservoir par tuyau` : `${name} : pas de derrick à moins de ${PIPE_RANGE} cases, il faudra des camions-citernes`;
  }

  /** Un de nos transports sous ce point, s'il n'est pas lui-même choisi. */
  private carrierAt(px: number, py: number): UnitView | null {
    return this.view.unitAt(px, py, (u) => u.owner === this.viewer && UNITS[u.kind].seats !== undefined && !this.view.selected.has(u.id));
  }

  /** Fait monter les fantassins choisis dans ce véhicule. Faux s'il n'y a ni l'un ni les autres. */
  private boardInto(c: UnitView | null, queue: boolean): boolean {
    const riders = this.commandable().filter((u) => rides(u.kind));
    if (!c || riders.length === 0) return false;
    this.send({ t: 'board', units: riders.map((u) => u.id), carrier: c.id, queue });
    this.view.ping(c.x, c.y, '#f3ead2');
    this.audio.play('order');
    return true;
  }

  /** Embarquement : dans le véhicule touché, sinon au plus simple. */
  boardAt(px: number, py: number, queue: boolean): void {
    if (!this.boardInto(this.carrierAt(px, py), queue)) this.board(queue);
  }

  private board(queue = false): void {
    this.send({ t: 'board', units: this.commandable().map((u) => u.id), queue });
    this.audio.play('order');
  }

  /** Dépose les passagers des transports choisis à cet endroit. */
  unloadAt(x: number, y: number, queue: boolean): void {
    const units = this.commandable().filter((u) => UNITS[u.kind].seats).map((u) => u.id);
    if (units.length === 0) return;
    this.send({ t: 'unload', units, x, y, queue });
    this.view.ping(x, y, '#f3ead2');
    this.audio.play('order');
  }

  /** Vrai si la sélection ne contient que des avions. */
  airOnly(): boolean {
    const units = this.commandable();
    return units.length > 0 && units.every((u) => UNITS[u.kind].flight);
  }

  private idleWorkers(): UnitView[] {
    return [...this.view.units.values()].filter((u) => u.owner === this.viewer && u.kind === 'worker' && u.order === 0);
  }

  nextIdle(): void {
    const list = this.idleWorkers();
    if (list.length === 0) return;
    const u = list[this.idleCursor++ % list.length];
    this.select([u.id]);
    this.centerOnSelection();
  }

  centerOnSelection(): void {
    const us = this.selectedUnits();
    const b = this.selectedBuilding();
    if (b) this.view.target = { x: b.tx + 1, y: b.ty + 1 };
    if (us.length === 0) return;
    this.view.target = {
      x: us.reduce((n, u) => n + u.x, 0) / us.length,
      y: us.reduce((n, u) => n + u.y, 0) / us.length,
    };
  }

  gotoAlert(): void {
    if (this.lastAlert) this.view.target = { x: this.lastAlert.x, y: this.lastAlert.y };
  }

  gotoHq(): void {
    const hq = [...this.view.buildings.values()].find((b) => b.owner === this.viewer && b.kind === 'hq');
    if (hq) {
      this.select([hq.id]);
      this.view.target = { x: hq.tx + 2, y: hq.ty + 2 };
    }
  }

  togglePerf(): void {
    this.perf = !this.perf;
    $('perf').hidden = !this.perf;
  }

  // ------------------------------------------------------------------ ordres

  /** Clic droit : l'ordre dépend de ce qui se trouve sous le curseur. */
  contextOrder(px: number, py: number, queue: boolean): void {
    const p = this.view.pick(px, py);
    if (!p || this.viewer < 0) return;
    const units = this.commandable();
    const ids = units.map((u) => u.id);
    const node = this.nodeAt(p.x, p.y);
    if (ids.length === 0) {
      const b = this.selectedBuilding();
      if (b && b.owner === this.viewer && BUILDINGS[b.kind].trains.length > 0 && !BUILDINGS[b.kind].stands) {
        this.send({ t: 'rally', building: b.id, x: p.x, y: p.y, node: node ?? undefined });
        this.view.ping(p.x, p.y, '#f3ead2');
        this.audio.play('order');
      }
      return;
    }
    if (this.spyOnly()) {
      if (!this.infiltrateAt(px, py, queue)) this.orderMove(p.x, p.y, false, queue);
      return;
    }
    if (units.every((u) => UNITS[u.kind].trader)) return this.route(ids, p, queue);
    const foe = this.view.unitAt(px, py, (u) => this.stance(u.owner) === 'enemy' && !UNITS[u.kind].auto) ?? this.foeBuilding(p.x, p.y);
    if (foe) {
      const x = isUnit(foe) ? foe.x : foe.tx + BUILDINGS[foe.kind].w / 2;
      const y = isUnit(foe) ? foe.y : foe.ty + BUILDINGS[foe.kind].h / 2;
      this.send({ t: 'attack', units: ids, target: foe.id, queue });
      this.view.ping(x, y, '#e5402f');
      this.audio.play('attack');
      return;
    }
    if (this.boardInto(this.carrierAt(px, py), queue)) return;
    const under = this.view.buildingAt(p.x, p.y);
    if (this.airOnly() && under?.owner === this.viewer && BUILDINGS[under.kind].stands) {
      this.send({ t: 'stop', units: ids });
      this.view.ping(p.x, p.y, '#f0c65a');
      this.audio.play('order');
      return;
    }
    // Des camions seuls : livrer une base, ou se remplir là où l'on fait le plein.
    if (units.every((u) => loadOf(UNITS[u.kind]) > 0) && (this.supplyAt(px, py, true, queue) || this.supplyAt(px, py, false, queue))) return;
    const workers = units.filter((u) => u.kind === 'worker').map((u) => u.id);
    if (workers.length > 0) {
      const others = units.filter((u) => u.kind !== 'worker').map((u) => u.id);
      let handled = false;
      const b = this.view.buildingAt(p.x, p.y);
      const oil = this.view.map.oil.find((o) => p.x >= o.x && p.y >= o.y && p.x < o.x + 2 && p.y < o.y + 2);
      if (node !== null) {
        this.send({ t: 'harvest', units: workers, node, queue });
        handled = true;
      } else if (b && this.stance(b.owner) === 'ally' && (b.built < 1 || b.sab > 0 || (b.hp < 0.999 && b.kind !== 'trench'))) {
        this.send({ t: 'assist', units: workers, building: b.id, queue });
        handled = true;
      } else if (!b && oil && this.view.isExplored(oil.x, oil.y)) {
        this.send({ t: 'build', units: workers, kind: 'derrick', tiles: [[oil.x, oil.y]], queue });
        handled = true;
      }
      if (handled) {
        this.view.ping(p.x, p.y, '#f0c65a');
        this.audio.play('build');
        if (others.length > 0) this.send({ t: 'move', units: others, x: p.x, y: p.y, queue });
        return;
      }
    }
    this.orderMove(p.x, p.y, false, queue);
  }

  /** Camions marchands : un marché partenaire ou un poste frontière fixe la route, notre marché les remet au travail. */
  private route(ids: number[], p: { x: number; y: number }, queue: boolean): void {
    const b = this.view.buildingAt(p.x, p.y);
    const post = this.postAt(p.x, p.y);
    if (b?.kind === 'market' && b.owner !== this.viewer && this.stance(b.owner) === 'enemy') return this.refuse("Ce marché est à l'ennemi : une trêve l'ouvrirait");
    if (b?.kind === 'market' && b.built < 1) return this.refuse('Ce marché est encore en chantier');
    if (b?.kind === 'market') this.send(b.owner === this.viewer ? { t: 'trade', units: ids } : { t: 'trade', units: ids, market: b.id, queue });
    else if (post >= 0) this.send({ t: 'trade', units: ids, post, queue });
    else return this.orderMove(p.x, p.y, false, queue);
    this.view.ping(p.x, p.y, '#f0c65a');
    this.audio.play('order');
  }

  private postAt(x: number, y: number): number {
    return this.view.map.posts.findIndex((o) => Math.hypot(o.x + 0.5 - x, o.y + 0.5 - y) < 1.8);
  }

  private foeBuilding(x: number, y: number): BuildingView | null {
    const b = this.view.buildingAt(x, y);
    return b && this.stance(b.owner) === 'enemy' && !(BUILDINGS[b.kind].passable && b.kind === 'trench') ? b : null;
  }

  private nodeAt(x: number, y: number): number | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best: number | null = null;
    let bestD = 0.95;
    for (const n of this.view.map.steel) {
      if (this.view.nodeAmount(n.id) <= 0 || Math.abs(n.x - cx) > 1 || Math.abs(n.y - cy) > 1) continue;
      if (!this.view.isExplored(n.x, n.y)) continue;
      const d = Math.hypot(n.x + 0.5 - x, n.y + 0.5 - y);
      if (d < bestD) {
        bestD = d;
        best = n.id;
      }
    }
    return best;
  }

  orderMove(x: number, y: number, attack: boolean, queue: boolean): void {
    const all = this.commandable();
    if (all.length === 0) return;
    // Un hélicoptère chargé va là pour y déposer ses hommes.
    const full = all.filter((u) => UNITS[u.kind].flight && this.cargo.has(u.id)).map((u) => u.id);
    const units = all.map((u) => u.id).filter((id) => !full.includes(id));
    if (full.length > 0) this.send({ t: 'unload', units: full, x, y, queue });
    if (units.length > 0) this.send({ t: 'move', units, x, y, attack, queue });
    this.view.ping(x, y, attack ? '#e5402f' : '#9fd66e');
    this.audio.play(attack ? 'attack' : 'order');
  }

  attackMoveAt(px: number, py: number, queue: boolean): void {
    const units = this.commandable().map((u) => u.id);
    const p = this.view.pick(px, py);
    const foe = this.view.unitAt(px, py, (u) => this.stance(u.owner) === 'enemy' && !UNITS[u.kind].auto) ?? (p && this.airOnly() ? this.foeBuilding(p.x, p.y) : null);
    if (foe) this.send({ t: 'attack', units, target: foe.id, queue });
    else if (p) return this.orderMove(p.x, p.y, true, queue);
    this.audio.play('attack');
  }

  /** Écran tactile : toucher ses troupes les choisit, toucher ailleurs donne l'ordre. */
  tap(px: number, py: number): void {
    const hit = this.hitAt(px, py);
    const mine = hit !== null && hit.owner === this.viewer;
    // Un chantier ou un bâtiment saboté se touche pour y envoyer les sapeurs choisis.
    const site = mine && !isUnit(hit) && (hit.built < 1 || hit.sab > 0) && this.commandable().some((u) => u.kind === 'worker');
    // Les sapeurs n'ont pas de bouton pour embarquer : il suffit de toucher le véhicule.
    const ride = mine && isUnit(hit) && UNITS[hit.kind].seats !== undefined && this.view.selected.size > 0 && this.commandable().every((u) => u.kind === 'worker');
    // Au marché, des camions marchands reprennent la route.
    const depot = mine && !isUnit(hit) && hit.kind === 'market' && this.view.selected.size > 0 && this.commandable().length > 0 && this.commandable().every((u) => UNITS[u.kind].trader);
    // De même, des camions livrent la base touchée, ou s'y remplissent.
    const load = mine && !isUnit(hit) && this.haulers().length > 0 && this.haulers().length === this.commandable().length && this.depotFor(hit, this.haulers(), true).length > 0;
    if ((mine && !site && !ride && !depot && !load) || this.view.selected.size === 0) this.selectHit(hit, false);
    else this.contextOrder(px, py, false);
  }

  canPlaceTile(kind: BuildingKind, x: number, y: number): boolean {
    const { map } = this.view;
    if (!map.terrainFree(x, y) || !this.view.isExplored(x, y)) return false;
    if (this.occupiedAt !== this.tick || this.occupied.length !== map.terrain.length) {
      this.occupiedAt = this.tick;
      this.occupied = new Uint8Array(map.terrain.length);
      for (const n of map.steel) if (this.view.nodeAmount(n.id) > 0) this.occupied[map.idx(n.x, n.y)] = 1;
      for (const o of map.oil) for (let k = 0; k < 4; k++) this.occupied[map.idx(o.x + (k & 1), o.y + (k >> 1))] = 2;
      for (const b of this.view.buildings.values()) {
        const d = BUILDINGS[b.kind];
        for (let yy = b.ty; yy < b.ty + d.h; yy++) for (let xx = b.tx; xx < b.tx + d.w; xx++) this.occupied[map.idx(xx, yy)] = 1;
      }
    }
    const o = this.occupied[map.idx(x, y)];
    return o === 0 || (o === 2 && kind === 'derrick');
  }

  placeBuilding(kind: BuildingKind, tiles: { x: number; y: number; ok: boolean }[], queue: boolean): boolean {
    if (tiles.some((t) => !t.ok)) {
      this.notice('badPlace');
      return false;
    }
    const units = this.commandable()
      .filter((u) => u.kind === 'worker')
      .map((u) => u.id);
    const def = BUILDINGS[kind];
    const cells: [number, number][] = def.line
      ? tiles.map((t) => [t.x, t.y])
      : [[Math.min(...tiles.map((t) => t.x)), Math.min(...tiles.map((t) => t.y))]];
    this.send({ t: 'build', units, kind, tiles: cells, queue });
    this.audio.play('build');
    return true;
  }

  /** Rappelle à quoi sert un poste frontière touché sans rien d'autre. */
  signpost(px: number, py: number): void {
    const p = this.kind === 'play' && this.view.selected.size === 0 ? this.view.pick(px, py) : null;
    if (p && this.postAt(p.x, p.y) >= 0) this.hud.toast('Poste frontière, terrain neutre : les camions marchands de tous les camps viennent y charger', false, 5000);
  }

  /** Supprime les unités choisies ou démolit le bâtiment choisi, après confirmation. */
  dismiss(): void {
    const units = this.commandable();
    const b = this.selectedBuilding();
    const mine = b !== null && b.owner === this.viewer;
    if (units.length === 0 && !mine) return;
    const now = performance.now();
    // Annuler un chantier se fait d'un coup : l'acier est rendu.
    if (now > this.doomed && !(mine && b.built < 1)) {
      this.doomed = now + 3500;
      this.audio.play('click');
      this.panels();
      return;
    }
    this.doomed = 0;
    if (mine) this.send({ t: 'demolish', building: b.id });
    else {
      this.send({ t: 'disband', units: units.map((u) => u.id) });
      this.hud.toast(units.length > 1 ? `${units.length} unités supprimées` : `${UNITS[units[0].kind].name} : unité supprimée`);
      this.audio.play('deny');
    }
    this.panels();
  }

  /** Bande que notre satellite balaierait en passant par ce point. */
  bandTo(building: number, x: number, y: number): { x: number; y: number; dx: number; dy: number; length: number; r: number } | null {
    const b = this.view.buildings.get(building);
    if (!b) return null;
    const { w, h } = BUILDINGS[b.kind];
    return { ...passPath(this.config.size, b.tx + w / 2, b.ty + h / 2, x, y), r: passWidth(this.has('datacenter', true)) };
  }

  /** Utilise le satellite, la rampe de missiles ou le datacenter. Faux si le point ne convient pas. */
  usePower(building: number, kind: BuildingKind, x: number, y: number): boolean {
    const { kind: what, radius } = BUILDINGS[kind].power!;
    const strike = what === 'strike';
    if (what !== 'scan' && !this.view.isExplored(Math.floor(x), Math.floor(y))) {
      this.refuse("Zone inconnue : envoie d'abord un éclaireur ou un satellite");
      return false;
    }
    if (what === 'icbm') {
      // Un premier geste vise, un second dans la zone tire : l'arme est trop lourde pour un doigt qui glisse.
      const at = this.input.locked;
      if (!at || Math.hypot(at.x - x, at.y - y) > radius) {
        this.input.lock({ x, y }, this.verdict(x, y, radius));
        this.audio.play('click');
        return false;
      }
      this.send({ t: 'power', building, x: at.x, y: at.y });
      return true;
    }
    // Sur un bâtiment, le missile vise son centre.
    const b = strike ? this.view.buildingAt(x, y) : null;
    if (b) {
      x = b.tx + BUILDINGS[b.kind].w / 2;
      y = b.ty + BUILDINGS[b.kind].h / 2;
    }
    this.send({ t: 'power', building, x, y });
    this.view.ping(x, y, strike ? '#e5402f' : what === 'cyber' ? '#8fd8ff' : '#d9f2c4');
    if (strike) this.audio.play('attack');
    return true;
  }

  /** Ce que donnerait un tir ici : cibles connues, défense, accords perdus. */
  private verdict(x: number, y: number, r: number): string {
    const { mine, others } = this.within(x, y, r);
    const names = (list: number[]): string => list.map((p) => (this.config.players.length < 3 ? "l'ennemi" : this.config.players[p].name)).join(' et ');
    const n = [...others.values()].reduce((a, v) => a + v, 0);
    const parts = [n > 0 ? `${n} bâtiment${n > 1 ? 's' : ''} de ${names([...others.keys()])} dans la zone.`.replace("de l'ennemi", n > 1 ? 'ennemis' : 'ennemi') : 'Aucun bâtiment connu dans la zone.'];
    if (mine > 0) parts.push(n > 0 ? `Attention : ${mine} des tiens aussi !` : `Attention : ${mine} des tiens !`);
    if (this.shielded(x, y, false)) parts.push('Une batterie antimissile couvre ce point.');
    if (this.config.diplomacy) {
      const answer = others.size > 0 ? [...others.keys()].every((p) => this.owed[p]) : this.owed.some(Boolean);
      const friends = this.config.players.map((_, i) => i).filter((i) => i !== this.viewer && this.stance(i) !== 'enemy' && (!answer || others.has(i)));
      if (friends.length > 0) parts.push(`${answer ? 'Ce tir' : 'Tirer le premier'} rompt tes accords avec ${names(friends)}.`);
    }
    return `${parts.join(' ')} ${TOUCH ? 'Touche encore la zone pour tirer.' : 'Clique encore dans la zone pour tirer.'}`;
  }

  // ------------------------------------------------------------------ panneaux

  /** `lit` : il doit aussi avoir du courant. */
  private has(kind: BuildingKind, lit = false): boolean {
    for (const b of this.view.buildings.values()) if (b.owner === this.viewer && b.kind === kind && b.built >= 1 && (!lit || (b.on && b.sab <= 0))) return true;
    return false;
  }

  refreshCommands(): void {
    this.hud.commands(this.active ? this.buildCommands() : [], this.me);
  }

  private buildCommands(): CommandButton[] {
    if (this.viewer < 0) return [];
    const units = this.commandable();
    const list: CommandButton[] = [];
    const lack = (c: Cost): boolean => {
      if (this.hud.free) return false;
      const m = this.me;
      if (!m) return true;
      const code = m.steel < c.steel ? 'noSteel' : m.oil < c.oil ? 'noOil' : m.men < c.men ? 'noMen' : null;
      if (code) this.notice(code);
      return code !== null;
    };
    if (units.length > 0) {
      const ids = units.map((u) => u.id);
      if (units.every((u) => u.kind === 'worker')) {
        // La douzième case tourne les pages : les autres gardent leur touche.
        const pages = this.buildPages();
        this.page %= pages.length;
        pages[this.page].slots.forEach((kind, slot) => {
          const d = BUILDINGS[kind];
          const early = d.age > this.age ? `Il faut d'abord entrer dans la ${AGES[d.age - 1].name} (quartier général)` : undefined;
          const locked = early ?? (d.requires && !this.has(d.requires) ? `Il faut d'abord : ${BUILDINGS[d.requires].name.toLowerCase()}` : undefined);
          list.push({
            slot,
            title: d.name,
            desc: d.desc,
            cost: d.cost,
            image: this.hud.portrait(kind),
            locked,
            active: this.input.mode?.t === 'build' && this.input.mode.kind === kind,
            run: () => {
              if (early) this.refuse(early);
              else if (locked) this.notice('needBuilding', undefined, undefined, d.requires!);
              else if (!lack(d.cost)) this.input.toggleMode({ t: 'build', kind });
            },
          });
        });
        if (pages.length === 1) list.push(this.stopButton(11, ids));
        else {
          const last = this.page === pages.length - 1;
          const next = pages[last ? 0 : this.page + 1];
          list.push({
            slot: 11,
            title: next.title,
            desc: last ? 'Revient à la première page.' : listing(next.slots),
            icon: last ? ICONS.back : ICONS.next,
            run: () => {
              this.page = last ? 0 : this.page + 1;
              this.audio.play('click');
              this.refreshCommands();
            },
          });
        }
        return list;
      }
      if (this.airOnly()) {
        const eyes = units.every((u) => !UNITS[u.kind].weapon);
        const lift = units.every((u) => UNITS[u.kind].seats);
        const oneWay = units.every((u) => UNITS[u.kind].flight!.oneWay);
        list.push({
          slot: 0,
          title: lift ? 'Aller sur place' : eyes ? 'Observer' : oneWay ? 'Frapper' : 'Attaquer ou patrouiller',
          desc: lift
            ? "Va attendre à cet endroit, ou y déposer ses hommes s'il en porte. Il rentre seul avant de manquer de carburant."
            : eyes
            ? 'Clique sur un point à surveiller ou sur un ennemi à suivre. Le drone revient seul changer de batterie.'
            : oneWay
              ? 'Clique sur la cible, ou sur une zone où chercher une proie. Le drone ne revient pas.'
              : 'Clique sur une cible pour la frapper jusqu’à sa destruction, ou sur un point à surveiller. Les appareils rentrent seuls se réarmer et faire le plein.',
          icon: lift ? ICONS.rotor : ICONS.attack,
          active: this.input.mode?.t === 'attack',
          run: () => this.input.toggleMode({ t: 'attack' }),
        });
        list.push(...this.transportButtons(units));
        if (oneWay) return list;
        list.push({ ...this.stopButton(1, ids), title: 'Rentrer à la base', desc: lift ? 'Annule la mission et ramène tout le monde.' : 'Annule la mission. Les chasseurs au sol décollent seuls si un avion ennemi approche.', icon: ICONS.land });
        if (!lift) list.push({
          slot: 2,
          title: 'Rester au sol',
          desc: 'Rentre et ne décolle plus sans ordre, même en cas de raid.',
          icon: ICONS.hold,
          run: () => {
            this.send({ t: 'hold', units: ids });
            this.audio.play('order');
          },
        });
        return list;
      }
      if (this.spyOnly()) return this.spyButtons(units, ids);
      if (units.every((u) => UNITS[u.kind].mask)) return [this.stopButton(1, ids)];
      if (units.every((u) => UNITS[u.kind].trader)) {
        return [
          {
            slot: 0,
            title: 'Reprendre la route',
            desc: `Va charger chez un partenaire, sinon au poste frontière le plus proche, puis rentre au marché. Pour choisir : ${TOUCH ? 'touche' : 'clic droit sur'} le marché d'un partenaire ou un poste frontière.`,
            icon: ICONS.route,
            run: () => {
              if (!this.has('market')) return this.refuse("Il faut d'abord : marché");
              this.send({ t: 'trade', units: ids });
              this.audio.play('order');
            },
          },
          this.stopButton(1, ids),
        ];
      }
      const trucks = units.every((u) => loadOf(UNITS[u.kind]) > 0);
      const parts = units.every((u) => UNITS[u.kind].spares);
      if (trucks) list.push(...this.haulButtons(units, parts));
      if (!trucks) list.push({
        slot: 0,
        title: "Marche d'attaque",
        desc: 'Avance en combattant tout ce qui se présente. Clique ensuite sur la destination.',
        icon: ICONS.attack,
        active: this.input.mode?.t === 'attack',
        run: () => this.input.toggleMode({ t: 'attack' }),
      });
      list.push(trucks ? { ...this.stopButton(1, ids), title: parts ? 'Tournée automatique' : 'Ravitailler tout seul', icon: ICONS.tanker, desc: parts ? "Charge à l'arsenal et livre les bases avancées qui manquent de pièces." : `Sert les véhicules à court dans un rayon de ${CLIENT_RANGE} cases. À l'arrière, livre aussi les bases sans derrick ; au front, se remplit à la base avancée.` } : this.stopButton(1, ids));
      list.push({
        slot: 2,
        title: trucks ? 'Rester sur place' : 'Tenir la position',
        desc: trucks ? (parts ? 'Ne bouge plus.' : "Ne bouge plus : fait le plein des véhicules qui s'approchent.") : 'Tire sur ce qui passe à portée, sans jamais poursuivre.',
        icon: ICONS.hold,
        run: () => {
          this.send({ t: 'hold', units: ids });
          this.audio.play('order');
        },
      });
      const motors = units.filter((u) => UNITS[u.kind].engine || (trucks && !parts && UNITS[u.kind].tanker));
      if (motors.length > 0 || parts) {
        list.push({
          slot: 4,
          title: parts ? 'Charger des pièces' : trucks ? 'Remplir la citerne' : 'Aller faire le plein',
          desc: parts ? "Conduit les camions à l'arsenal le plus proche. Une pièce coûte 1 acier." : `Conduit ${trucks ? 'les camions' : 'les véhicules'} au plus proche point de ravitaillement : quartier général, dépôt, arsenal, raffinerie ou base avancée.`,
          icon: parts ? ICONS.crate : ICONS.fuel,
          run: () => (trucks ? this.fill(units) : this.refuel(motors)),
        });
      }
      list.push(...this.transportButtons(units));
      const hurt = units.filter((u) => this.repairable(u) && u.hp < 0.999);
      const shop = hurt.length > 0 && [...this.view.buildings.values()].some((b) => b.owner === this.viewer && b.kind === 'fob' && b.built >= 1);
      if (shop) {
        list.push({
          slot: 8,
          title: 'Aller se faire réparer',
          desc: `Conduit les véhicules et canons abîmés à la base avancée la plus proche. À l'arrêt à moins de ${FOB_RANGE} cases, ils y sont réparés tant qu'il reste des pièces.`,
          icon: ICONS.wrench,
          run: () => this.repair(hurt),
        });
      }
      const pilots = units.filter((u) => UNITS[u.kind].weapon?.launch);
      if (pilots.length > 0) {
        const fiber = pilots.every((u) => u.flags & F_FIBER);
        list.push({
          slot: 3,
          title: fiber ? 'Repasser en radio' : 'Passer en fibre optique',
          desc: fiber
            ? `Retrouve la portée de ${UNITS.operator.weapon!.range} cases, mais le brouillage fait de nouveau tomber les drones.`
            : `Le drone déroule un fil : le brouillage ne peut plus rien. Portée réduite à ${FIBER_RANGE} cases et vol plus lent.`,
          icon: fiber ? ICONS.radio : ICONS.fiber,
          run: () => {
            this.send({ t: 'link', units: pilots.map((u) => u.id), fiber: !fiber });
            this.audio.play('order');
          },
        });
      }
      return list;
    }
    if (this.view.selected.size === 0) return this.shortcuts(lack);
    const b = this.selectedBuilding();
    if (!b || b.owner !== this.viewer) return list;
    const d = BUILDINGS[b.kind];
    if (b.built >= 1) {
      trainable(b.kind, this.age).forEach((kind, slot) => {
        const u = UNITS[kind];
        list.push({
          slot,
          title: u.name,
          desc: u.desc,
          cost: u.cost,
          image: this.hud.portrait(kind),
          run: () => {
            if (!lack(u.cost)) {
              this.send({ t: 'train', building: b.id, kind });
              this.audio.play('click');
            }
          },
        });
      });
    }
    if (b.built >= 1) techsAt(b.kind).forEach((t, i) => list.push(this.techButton(8 + i, t, b.id, lack)));
    if (b.built >= 1 && b.kind === 'hq' && this.age < this.maxAge) list.push(this.advanceButton(b, lack));
    if (b.built >= 1 && d.stands) {
      const pad = b.kind === 'dronepad';
      const heli = b.kind === 'heliport';
      list.push({
        slot: 4,
        title: pad ? 'Choisir les drones' : heli ? 'Choisir les hélicoptères' : "Choisir l'aviation",
        desc: pad ? 'Sélectionne tous tes drones de reconnaissance et longue portée.' : heli ? 'Sélectionne tous tes hélicoptères, en vol ou au sol.' : 'Sélectionne tous tes appareils, en vol ou au sol (touche B).',
        icon: pad ? ICONS.drone : heli ? ICONS.rotor : ICONS.wings,
        run: () => this.selectPlanes(pad || heli ? d.trains : undefined),
      });
    }
    if (b.built >= 1 && d.power) list.push(this.powerButton(0, b.kind, b.id, lack));
    if (b.built >= 1 && b.kind === 'market') list.push(...this.marketButtons(b, lack));
    if (b.built >= 1 && b.kind === 'satellite') list.push(...this.orbitButtons(b));
    if (b.built >= 1 && b.kind === 'silo') list.push(...this.asatButtons(b, lack));
    const sure = performance.now() < this.doomed;
    list.push({
      slot: 11,
      title: b.built < 1 ? 'Annuler le chantier' : sure ? 'Confirmer la démolition' : 'Démolir',
      desc: b.built < 1 ? "Rend l'acier non utilisé." : 'Détruit ce bâtiment sans remboursement. À confirmer par un second clic.',
      icon: ICONS.demolish,
      alarm: sure,
      run: () => this.dismiss(),
    });
    return list;
  }

  /** Niveau suivant d'une amélioration : l'étudier, ou annuler l'étude en cours. */
  private techButton(slot: number, id: TechId, building: number, lack: (c: Cost) => boolean): CommandButton {
    const t = TECHS[id];
    const tech = this.me?.tech ?? {};
    const level = tech[id] ?? 0;
    const next = nextLevel({ tech }, id);
    const base = { slot, icon: ICONS[id] };
    const at = [...this.own.values()].find((o) => o.study?.tech === id);
    if (at && next) {
      return {
        ...base,
        title: `Annuler : ${next.name}`,
        desc: "Arrête l'étude et rembourse son coût.",
        active: true,
        wait: Math.ceil(((1 - at.study!.frac) * next.time) / TPS),
        run: () => {
          this.send({ t: 'cancelStudy', building: at.id });
          this.audio.play('click');
        },
      };
    }
    if (!next || next.age > this.maxAge) {
      const locked = level > 0 ? `Déjà au plus haut niveau : ${t.levels[level - 1].name.toLowerCase()}` : 'Hors de cette époque';
      return { ...base, title: t.name, desc: t.desc, locked, done: true, run: () => this.refuse(locked) };
    }
    const busy = this.own.get(building)?.study;
    const locked =
      next.age > this.age
        ? `Il faut d'abord entrer dans la ${AGES[next.age - 1].name} (quartier général)`
        : busy
          ? `Une étude à la fois ici : ${TECHS[busy.tech].name.toLowerCase()} en cours`
          : undefined;
    return {
      ...base,
      title: `${next.name}`,
      desc: `${t.name}, niveau ${level + 1} sur ${t.levels.length}. ${t.desc} Étude : ${Math.round(next.time / TPS)} s.`,
      cost: next.cost,
      locked,
      level: level + 1,
      run: () => {
        if (locked) this.refuse(locked);
        else if (!lack(next.cost)) {
          this.send({ t: 'study', building, tech: id });
          this.audio.play('build');
        }
      },
    };
  }

  /** Embarquer, déposer plus loin, faire descendre sur place. */
  private transportButtons(units: UnitView[]): CommandButton[] {
    const list: CommandButton[] = [];
    const room = (u: UnitView): number => (UNITS[u.kind].seats ?? 0) - (this.cargo.get(u.id)?.length ?? 0);
    const cars = units.filter((u) => UNITS[u.kind].seats);
    const foot = units.some((u) => rides(u.kind));
    const free = [...this.view.units.values()].filter((u) => u.owner === this.viewer && room(u) > 0);
    if (cars.some((u) => room(u) > 0) || (foot && cars.length === 0 && free.length > 0)) {
      const pick = cars.length === 0 && free.length > 1;
      list.push({
        slot: 5,
        title: foot ? 'Embarquer' : 'Faire monter des soldats',
        desc: pick
          ? `${TOUCH ? 'Touche' : 'Clique'} ensuite le véhicule où monter, ou n'importe où ailleurs pour laisser venir le plus proche.`
          : foot
            ? "Le véhicule vient à la rencontre des soldats. À l'abri dans un blindé, ils vont plus vite et ne craignent plus les balles."
            : 'Appelle les soldats à pied des environs, tant qu’il reste de la place.',
        icon: ICONS.board,
        active: this.input.mode?.t === 'board',
        run: () => (pick ? this.input.toggleMode({ t: 'board' }) : this.board()),
      });
    }
    if (!cars.some((u) => this.cargo.has(u.id))) return list;
    list.push(
      {
        slot: 6,
        title: 'Déposer plus loin',
        desc: `${TOUCH ? 'Touche' : 'Clique'} ensuite l'endroit où faire descendre les soldats, sur la carte ou la mini-carte. Pendant une marche d'attaque, les blindés le font seuls au contact.`,
        icon: ICONS.drop,
        active: this.input.mode?.t === 'unload',
        run: () => this.input.toggleMode({ t: 'unload' }),
      },
      {
        slot: 7,
        title: 'Débarquer ici',
        desc: 'Fait descendre tout le monde sur place.',
        icon: ICONS.leave,
        run: () => {
          this.send({ t: 'unload', units: cars.map((u) => u.id) });
          this.audio.play('order');
        },
      },
    );
    return list;
  }

  /** Espions : dehors, entrer quelque part ; dedans, agir ou ressortir. */
  private spyButtons(units: UnitView[], ids: number[]): CommandButton[] {
    const inside = this.intel.filter((i) => ids.includes(i.spy));
    const list: CommandButton[] = [
      {
        slot: 0,
        title: "S'infiltrer",
        desc: `${TOUCH ? 'Touche' : 'Clique'} ensuite un bâtiment ennemi. L'espion y entre et montre ce qui s'y prépare. Il se fait démasquer s'il croise quelqu'un de trop près.`,
        icon: ICONS.infiltrate,
        active: this.input.mode?.t === 'infiltrate',
        run: () => this.input.toggleMode({ t: 'infiltrate' }),
      },
    ];
    if (inside.length === 0) {
      list.push(this.stopButton(1, ids));
      return list;
    }
    const act = (what: MissionAct) => (): void => {
      this.send({ t: 'mission', units: inside.map((i) => i.spy), act: what });
      this.audio.play('order');
    };
    const wait = Math.ceil(Math.min(...inside.map((i) => i.prep)) / TPS);
    const i = inside[0];
    const stance = this.stance(i.owner);
    const fixed = stance === 'ally' && !this.config.diplomacy;
    const early = fixed ? "On ne s'en prend pas à un allié" : wait > 0 ? `Prêt dans ${wait} s` : undefined;
    const breach = stance !== 'enemy' && !fixed ? ` Attention : cela rompt l'accord avec ${this.config.players[i.owner].name}.` : '';
    const place = BUILDINGS[i.kind].name.toLowerCase();
    const flee = " L'espion est ensuite à découvert pendant 10 s.";
    const steal = early ?? (i.loot ? undefined : 'Rien à voler ici');
    list[0] = { slot: 2, title: 'Ressortir', desc: 'Quitte le bâtiment sans bruit. Donner un autre ordre fait la même chose.', icon: ICONS.leave, run: act('leave') };
    list.push(
      {
        slot: 0,
        title: 'Saboter',
        desc: `Met ce bâtiment à l'arrêt pendant ${SABOTAGE_TICKS / TPS} s : ${place}.${flee}${breach}`,
        icon: ICONS.sabotage,
        wait,
        locked: early,
        run: () => (early ? this.refuse(early) : act('sabotage')()),
      },
      {
        slot: 1,
        title: 'Voler',
        desc: `${i.loot ? `Rapporte ${lootText(i.loot, this.me?.tech ?? {})}.` : 'Rapporte une amélioration que tu n’as pas, ou une part des réserves : quartier général, dépôt, raffinerie, derrick.'}${i.loot ? flee + breach : ''}`,
        icon: ICONS.steal,
        wait,
        locked: steal,
        run: () => (steal ? this.refuse(steal) : act('steal')()),
      },
    );
    return list;
  }

  /** Échanges au cours du jour, le même pour tous les camps. */
  private marketButtons(b: BuildingView, lack: (c: Cost) => boolean): CommandButton[] {
    const m = this.me;
    if (!m) return [];
    const shut = b.on ? undefined : "Le marché est à l'arrêt";
    const offers: [Good, string, string, Cost, string, string | undefined][] = [
      ['steel', `Vendre ${OIL_LOT} pétrole`, `Rapporte ${sale(m.oilPrice)} acier au cours du jour. Chaque vente fait baisser le cours, pour tous les camps. Il remonte ensuite.`, { steel: 0, oil: OIL_LOT, men: 0 }, ICONS.oilOut, `+${sale(m.oilPrice)}`],
      ['oil', `Acheter ${OIL_LOT} pétrole`, 'Au cours du jour. Chaque achat fait monter le cours, pour tous les camps. Il redescend ensuite.', { steel: purchase(m.oilPrice), oil: 0, men: 0 }, ICONS.oilIn, undefined],
      ['men', `Engager ${MEN_LOT} volontaires`, `Ajoute ${MEN_LOT} hommes à tes réserves. Le prix monte à chaque fois, puis redescend lentement.`, { steel: wages(m.menPrice), oil: 0, men: 0 }, ICONS.recruit, undefined],
    ];
    return offers.map(([want, title, desc, cost, icon, gain], i) => ({
      slot: 1 + i,
      title,
      desc,
      cost,
      icon,
      gain,
      locked: shut,
      run: () => {
        if (shut) return this.refuse(shut);
        if (lack(cost)) return;
        this.send({ t: 'exchange', building: b.id, want });
        this.audio.play('coins');
      },
    }));
  }

  /** Les trois satellites qu'une station peut mettre en orbite. */
  private orbitButtons(b: BuildingView): CommandButton[] {
    const o = this.orbits.find((x) => x.station === b.id);
    const dark = !b.on || b.sab > 0 || b.hack > 0;
    return SAT_KINDS.map((sat, i) => {
      const here = o?.sat === sat;
      const wait = here ? Math.ceil(o.down / TPS) : 0;
      return {
        slot: 1 + i,
        title: `Satellite : ${SATS[sat].name.toLowerCase()}`,
        desc: `${SATS[sat].desc} ${here ? (wait > 0 ? `En orbite dans ${wait} s.` : dark ? 'En orbite, mais la station est arrêtée.' : 'En orbite.') : `Le changement prend ${SAT_LAUNCH / TPS} s et ne coûte rien.`}`,
        icon: ICONS[sat],
        active: here,
        wait,
        locked: here || !dark ? undefined : 'La station est arrêtée',
        run: () => {
          if (here) return this.refuse(wait > 0 ? `En orbite dans ${wait} s` : 'Ce satellite est déjà en orbite');
          if (dark) return this.refuse('La station est arrêtée');
          this.send({ t: 'orbit', building: b.id, sat });
          this.hud.toast(`${SATS[sat].name} : en orbite dans ${Math.max(SAT_LAUNCH, o?.down ?? 0) / TPS} s`);
          this.audio.play('cruise');
        },
      };
    });
  }

  /** Un bouton par camp ennemi qui a une station. */
  private asatButtons(b: BuildingView, lack: (c: Cost) => boolean): CommandButton[] {
    const wait = Math.ceil((this.own.get(b.id)?.charge ?? 0) / TPS);
    const foes = this.config.players.map((_, i) => i).filter((i) => i !== this.viewer && this.stance(i) === 'enemy' && this.orbits.some((o) => o.owner === i));
    const solo = this.config.players.length < 3;
    const list = foes.slice(0, 3).map((to, i): CommandButton => {
      const up = this.orbits.filter((o) => o.owner === to && o.down === 0);
      const names = up.map((o) => SATS[o.sat].name.toLowerCase()).join(', ');
      const locked = !b.on ? 'Pas de courant : construis une centrale électrique' : up.length === 0 ? 'Son satellite est déjà hors service' : wait > 0 ? `Prêt dans ${wait} s` : undefined;
      return {
        slot: 1 + i,
        title: solo ? 'Abattre le satellite ennemi' : `Abattre le satellite de ${this.config.players[to].name}`,
        desc: `${names ? `En orbite : ${names}. ` : ''}Tire vers le ciel au lieu de tirer sur la carte. Le remplaçant arrive seul après ${SAT_LOST / TPS} s.`,
        cost: ASAT_COST,
        icon: ICONS.asat,
        wait,
        locked,
        run: () => {
          if (locked) this.refuse(locked);
          else if (!lack(ASAT_COST)) this.send({ t: 'asat', building: b.id, to });
        },
      };
    });
    if (list.length === 0) {
      const locked = "Aucun camp ennemi n'a de station satellite";
      list.push({ slot: 1, title: 'Abattre un satellite', desc: `Prive un camp ennemi de son satellite pendant ${SAT_LOST / TPS} s.`, cost: ASAT_COST, icon: ICONS.asat, locked, run: () => this.refuse(locked) });
    }
    return list;
  }

  /** Satellite, rampe de missiles ou datacenter : délai de recharge, puis choix du point visé. */
  private powerButton(slot: number, kind: BuildingKind, id: number, lack: (c: Cost) => boolean): CommandButton {
    const p = BUILDINGS[kind].power!;
    const scan = p.kind === 'scan';
    const cyber = p.kind === 'cyber';
    const doom = p.kind === 'icbm';
    const sky = scan ? this.orbits.find((o) => o.station === id) : undefined;
    const wait = Math.ceil((this.own.get(id)?.charge ?? 0) / TPS);
    const dark = this.view.buildings.get(id)?.on === false;
    const absent = sky && sky.sat !== 'watch' ? "Il faut le satellite d'observation" : sky && sky.down > 0 ? `Satellite en orbite dans ${Math.ceil(sky.down / TPS)} s` : undefined;
    const locked = dark ? 'Pas de courant : construis une centrale électrique' : (absent ?? (wait > 0 ? `Prêt dans ${wait} s` : undefined));
    return {
      slot,
      title: scan ? 'Photographier une bande' : cyber ? 'Lancer une cyberattaque' : doom ? 'Tirer le missile intercontinental' : 'Tirer un missile de croisière',
      desc: scan
        ? `Le satellite traverse toute la carte en ligne droite, au-dessus de la station puis du point choisi, et montre tout sur ${2 * passWidth(this.has('datacenter', true))} cases de large. L'ennemi voit sa trajectoire quelques secondes avant.`
        : cyber
          ? `Coupe pendant ${HACK_TICKS / TPS} s le courant de tous les bâtiments ennemis à moins de ${p.radius} cases du point visé. Moitié moins si l'ennemi a son propre datacenter.`
          : doom
            ? `Rase tout à moins de ${p.radius} cases d'un point déjà exploré, ${ICBM_FLIGHT / TPS} s après le tir : tous les camps voient la zone et peuvent fuir ou riposter. ${this.config.diplomacy ? "Tirer sans avoir été visé rompt tous tes accords. " : ''}Le suivant est prêt ${p.cooldown / TPS / 60} minutes plus tard.`
          : `Frappe un point déjà exploré, à n'importe quelle distance. L'ennemi peut l'abattre en vol.`,
      cost: doom ? undefined : p.cost,
      icon: scan ? ICONS.satellite : cyber ? ICONS.cyber : doom ? ICONS.icbm : ICONS.cruise,
      wait,
      locked,
      active: this.input.mode?.t === 'power' && this.input.mode.kind === kind,
      run: () => {
        if (locked) this.refuse(locked);
        else if (!lack(p.cost)) this.input.toggleMode({ t: 'power', building: id, kind });
      },
    };
  }

  /** Camions : livrer une base au choix, ou s'y remplir. */
  private haulButtons(units: UnitView[], parts: boolean): CommandButton[] {
    const what = parts ? 'des pièces' : 'du carburant';
    const where = parts ? 'une base avancée' : 'un aérodrome, un héliport ou une base avancée';
    const list: CommandButton[] = [];
    const can = (give: boolean): boolean => [...this.view.buildings.values()].some((b) => (BUILDINGS[b.kind].tank ?? 0) > 0 && this.depotFor(b, units, give).length > 0);
    if (can(true))
      list.push({
        slot: 0,
        title: 'Livrer une base',
        desc: `${TOUCH ? 'Touche' : 'Clique'} ensuite ${where} : le camion y dépose ${what} et fait la navette jusqu'à nouvel ordre.`,
        icon: ICONS.give,
        active: this.input.mode?.t === 'supply' && this.input.mode.give,
        run: () => this.input.toggleMode({ t: 'supply', give: true }),
      });
    if (can(false))
      list.push({
        slot: 3,
        title: 'Prendre à une base',
        desc: `${TOUCH ? 'Touche' : 'Clique'} ensuite ${where} : le camion y prend ${what}, à porter ailleurs.`,
        icon: ICONS.take,
        active: this.input.mode?.t === 'supply' && !this.input.mode.give,
        run: () => this.input.toggleMode({ t: 'supply', give: false }),
      });
    return list;
  }

  /** Véhicules, canons et robots : ce que répare une base avancée. */
  private repairable(u: UnitView): boolean {
    const { armor, mask } = UNITS[u.kind];
    return (armor === 'vehicle' || armor === 'light' || armor === 'gun') && !mask;
  }

  /** Remplit chaque camion au plus près : réserve du camp, ou base avancée assez garnie. */
  private fill(units: UnitView[]): void {
    let sent = 0;
    for (const b of this.view.buildings.values()) {
      const list = units.filter((u) => this.closest(u, (x) => this.depotFor(x, [u], false).length > 0 && (!BUILDINGS[x.kind].tank || (x.kind === 'fob' && (UNITS[u.kind].tanker ? x.fuel : x.parts) * 3 >= loadOf(UNITS[u.kind])))) === b);
      if (list.length === 0) continue;
      this.send({ t: 'supply', units: list.map((u) => u.id), building: b.id, give: false });
      this.view.ping(b.tx + BUILDINGS[b.kind].w / 2, b.ty + BUILDINGS[b.kind].h / 2, '#f0c65a');
      sent += list.length;
    }
    if (sent === 0) return this.refuse('Aucun endroit où se remplir');
    this.audio.play('order');
  }

  /** Bâtiment terminé du joueur le plus proche, parmi ceux qui conviennent. */
  private closest(u: UnitView, fits: (b: BuildingView) => boolean): BuildingView | null {
    let best: BuildingView | null = null;
    let bestD = Infinity;
    for (const b of this.view.buildings.values()) {
      if (b.owner !== this.viewer || b.built < 1 || b.sab > 0 || !fits(b)) continue;
      const d = Math.hypot(b.tx + BUILDINGS[b.kind].w / 2 - u.x, b.ty + BUILDINGS[b.kind].h / 2 - u.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  /** Envoie chaque véhicule au point de ravitaillement le plus proche. Une base avancée à sec ne compte pas. */
  private refuel(units: UnitView[]): void {
    this.converge(units, (b) => BUILDINGS[b.kind].station === true && (b.kind !== 'fob' || b.fuel >= 5), 'Plus aucun point de ravitaillement');
  }

  private repair(units: UnitView[]): void {
    this.converge(units, (b) => b.kind === 'fob' && b.parts >= 1, 'Plus de pièces : envoie un camion de pièces à la base avancée');
  }

  /** Conduit chaque véhicule au bord du bâtiment le plus proche qui convient. */
  private converge(units: UnitView[], fits: (b: BuildingView) => boolean, none: string): void {
    const groups = new Map<BuildingView, UnitView[]>();
    for (const u of units) {
      const best = this.closest(u, fits);
      if (best) groups.set(best, [...(groups.get(best) ?? []), u]);
    }
    if (groups.size === 0) return this.refuse(none);
    for (const [b, list] of groups) {
      // Un point libre devant la façade tournée vers le groupe.
      const { w, h } = BUILDINGS[b.kind];
      const cx = b.tx + w / 2;
      const cy = b.ty + h / 2;
      const dx = list.reduce((n, u) => n + u.x, 0) / list.length - cx;
      const dy = list.reduce((n, u) => n + u.y, 0) / list.length - cy;
      const k = Math.min((w / 2 + 1.2) / Math.max(0.01, Math.abs(dx)), (h / 2 + 1.2) / Math.max(0.01, Math.abs(dy)));
      const x = cx + dx * k;
      const y = cy + dy * k;
      this.send({ t: 'move', units: list.map((u) => u.id), x, y, attack: false, queue: false });
      this.view.ping(x, y, '#f0c65a');
    }
    this.audio.play('order');
  }

  /** Pages de construction utiles dans cette partie. */
  private buildPages(): { title: string; slots: BuildingKind[] }[] {
    const open = (list: BuildingKind[]): BuildingKind[] => list.filter((k) => BUILDINGS[k].age <= this.maxAge && allowed(this.config, k));
    const first = { title: 'Premiers bâtiments', slots: BUILD_SLOTS.slice(0, 11) };
    if (this.maxAge < 2) return [{ title: 'Bâtiments', slots: [...open(BUILD_SLOTS), 'market'] }];
    if (this.maxAge < 3) return [first, { title: 'Commerce, énergie et défense antiaérienne', slots: open([...POWER_SLOTS, ...GUARD_SLOTS]) }];
    return [first, { title: 'Commerce, énergie et technologie', slots: open(POWER_SLOTS) }, { title: 'Défenses et leurres', slots: open(GUARD_SLOTS) }];
  }

  /** Sans sélection : retrouver ses troupes d'un geste, utile surtout au doigt. */
  private shortcuts(lack: (c: Cost) => boolean): CommandButton[] {
    if (this.kind !== 'play') return [];
    let army = false;
    let air = false;
    let spy = false;
    for (const u of this.view.units.values()) {
      if (u.owner !== this.viewer || u.kind === 'worker' || UNITS[u.kind].auto) continue;
      if (UNITS[u.kind].flight) air = true;
      else if (UNITS[u.kind].spy) spy = true;
      else if (UNITS[u.kind].mask || UNITS[u.kind].trader) continue;
      else army = true;
    }
    const list: CommandButton[] = [{ slot: 0, title: 'Quartier général', desc: 'Le choisit et centre la vue sur lui (touche H).', image: this.hud.portrait('hq'), run: () => this.gotoHq() }];
    if (army) list.push({ slot: 1, title: "Toute l'armée", desc: 'Choisit tous tes combattants au sol (touche G).', icon: ICONS.attack, run: () => this.selectArmy() });
    if (air) list.push({ slot: 2, title: "Toute l'aviation", desc: 'Choisit tous tes avions et drones (touche B).', icon: ICONS.wings, run: () => this.selectPlanes() });
    if (spy) list.push({ slot: 3, title: 'Espions', desc: 'Choisit un espion et centre la vue sur lui, puis le suivant.', image: this.hud.portrait('spy'), run: () => this.selectSpy() });
    // Pouvoirs utilisables sans aller chercher le bâtiment : le plus tôt prêt répond.
    (['satellite', 'silo', 'datacenter', 'icbm'] as const).forEach((kind, i) => {
      let best: BuildingView | null = null;
      for (const b of this.view.buildings.values()) {
        if (b.owner !== this.viewer || b.kind !== kind || b.built < 1) continue;
        if (!best || (this.own.get(b.id)?.charge ?? 0) < (this.own.get(best.id)?.charge ?? 0)) best = b;
      }
      if (best) list.push(this.powerButton(kind === 'icbm' ? 8 : 4 + i, kind, best.id, lack));
    });
    const market = [...this.view.buildings.values()].find((b) => b.owner === this.viewer && b.kind === 'market' && b.built >= 1);
    if (market) {
      list.push({
        slot: 7,
        title: 'Marché',
        desc: 'Vendre ou acheter du pétrole, engager des volontaires, former des camions marchands.',
        image: this.hud.portrait('market'),
        run: () => {
          this.select([market.id]);
          this.audio.play('click');
        },
      });
    }
    return list;
  }

  private refuse(text: string): void {
    this.hud.toast(text, true);
    this.audio.play('deny');
  }

  /** Passage à l'âge suivant, étudié au quartier général. */
  private advanceButton(b: BuildingView, lack: (c: Cost) => boolean): CommandButton {
    const next = AGES[nextAge(this.age)! - 1];
    const up = AGE_UP[next.id]!;
    const running = [...this.own.values()].find((o) => o.research > 0);
    if (running) {
      return {
        slot: 4,
        title: `Annuler le passage à la ${next.name}`,
        desc: 'Arrête la modernisation et rembourse son coût.',
        icon: ICONS.age,
        active: true,
        run: () => {
          this.send({ t: 'cancelAdvance', building: running.id });
          this.audio.play('click');
        },
      };
    }
    const locked = this.has(up.requires) ? undefined : `Il faut d'abord : ${BUILDINGS[up.requires].name.toLowerCase()}`;
    return {
      slot: 4,
      title: `${next.name}, ${next.years}`,
      desc:
        `Change d'âge en ${Math.round(up.time / TPS)} s : infanterie rééquipée sur place, ${AGE_GAINS[next.id]}${next.id === 3 && this.config.icbm ? ', missile intercontinental et antimissile' : ''}. Acier et pétrole rentrent plus vite.`,
      cost: up.cost,
      icon: ICONS.age,
      locked,
      run: () => {
        if (locked) this.notice('needBuilding', undefined, undefined, up.requires);
        else if (!lack(up.cost)) {
          this.send({ t: 'advance', building: b.id });
          this.audio.play('build');
        }
      },
    };
  }

  private stopButton(slot: number, units: number[]): CommandButton {
    return {
      slot,
      title: 'Arrêter',
      desc: 'Annule les ordres en cours.',
      icon: ICONS.stop,
      run: () => {
        this.send({ t: 'stop', units });
        this.audio.play('order');
      },
    };
  }

  private panels(): void {
    if (this.kind === 'demo') return;
    const units = this.selectedUnits();
    const building = this.selectedBuilding();
    const mine = building ? building.owner === this.viewer : units.length > 0 && units[0].owner === this.viewer;
    const owner = building?.owner ?? units[0]?.owner;
    const empty =
      this.kind === 'play'
        ? TOUCH
          ? '<h2>Aucune sélection</h2><p>Touche une unité, deux fois pour toutes celles du même modèle, puis la carte pour donner l’ordre.</p>'
          : '<h2>Aucune sélection</h2><p>Clic gauche pour choisir, clic droit pour ordonner. Trace un cadre pour prendre un groupe.</p><p class="desc">Flèches ou bords de l’écran pour bouger la vue, molette pour zoomer, Échap pour le menu.</p>'
        : `<h2>${this.kind === 'stress' ? 'Test de charge' : 'Observation'}</h2><p>${this.kind === 'stress' ? 'Deux armées se battent sans fin. Les pertes sont remplacées pour garder le même nombre d’unités.' : 'Les IA s’affrontent. Accélère avec le bouton de vitesse en haut à droite.'}</p>`;
    this.hud.info({ units, building, own: building ? (this.own.get(building.id) ?? null) : null, intel: this.intel.find((i) => i.building === building?.id || (units.length === 1 && i.spy === units[0].id)) ?? null, cargo: this.cargo, orbit: this.orbits.find((o) => o.station === building?.id) ?? null, silo: this.view.silos.find((x) => x.id === building?.id) ?? null, mine, tag: owner === undefined ? '' : this.tag(owner) }, empty);
    this.hud.clock(this.tick);
    $('unselect').hidden = this.view.selected.size === 0;
    const n = this.commandable().length;
    const sure = performance.now() < this.doomed;
    const kill = $('dismiss');
    kill.hidden = n === 0;
    kill.classList.toggle('sure', sure);
    const label = !sure ? 'Supprimer' : n > 1 ? `Supprimer ${n} ?` : 'Confirmer ?';
    if (kill.textContent !== label) kill.textContent = label;
    if (this.me) this.hud.stocks(this.me);
    this.alarm.update(this.ended ? [] : this.dangers());
    this.hud.idle(this.viewer < 0 ? 0 : this.idleWorkers().length);
    this.refreshCommands();
    if (this.kind === 'play' && !$('advice').hidden) this.hud.steps(this.progress());
    const own = building ? this.own.get(building.id) : null;
    this.view.setRally(
      building && own?.rally ? { x: building.tx + BUILDINGS[building.kind].w / 2, y: building.ty + BUILDINGS[building.kind].h / 2 } : null,
      own?.rally ?? null,
    );
    if (this.perf) {
      const f = this.view.frames;
      $('perf').textContent =
        `${Math.round(f.fps)} images/s\n${this.view.units.size} unités\nmoteur ${f.cost.toFixed(1).replace('.', ',')} ms par tic (max 50)\n` +
        `${Math.round(f.drawn / 1000)} k triangles, qualité ${['maximale', 'haute', 'moyenne', 'basse', 'minimale'][this.view.quality]}`;
    }
  }

  private progress(): Progress {
    const p: Progress = { talks: this.config.diplomacy ? this.talked : null, workers: 0, army: 0, barracks: false, derrick: false, trench: 0, arsenal: false, age: this.age, first: this.firstAge, last: this.maxAge, airfield: false, heliport: false, satellite: false, datacenter: false, doom: this.config.icbm === true, abm: false, pilots: 0, jammer: false, trucks: 0, traders: this.me?.traders ?? 0, powerplant: false, refinery: false, fob: false, techs: Object.values(this.me?.tech ?? {}).reduce((n, l) => n + l, 0), hidden: this.infiltrated, rode: this.rode };
    for (const u of this.view.units.values()) {
      if (u.owner !== this.viewer) continue;
      if (u.kind === 'worker') p.workers++;
      else if (UNITS[u.kind].tanker) p.trucks++;
      else if (UNITS[u.kind].spares) continue;
      else if (UNITS[u.kind].spy || UNITS[u.kind].mask || UNITS[u.kind].trader) continue;
      else if (!UNITS[u.kind].auto) p.army++;
      if (u.kind === 'operator') p.pilots++;
      if (u.kind === 'jammer') p.jammer = true;
    }
    p.army -= Math.min(3, p.army);
    for (const b of this.view.buildings.values()) {
      if (b.owner !== this.viewer || b.built < 1) continue;
      if (b.kind === 'barracks') p.barracks = true;
      if (b.kind === 'derrick') p.derrick = true;
      if (b.kind === 'arsenal') p.arsenal = true;
      if (b.kind === 'airfield') p.airfield = true;
      if (b.kind === 'heliport') p.heliport = true;
      if (b.kind === 'satellite') p.satellite = true;
      if (b.kind === 'datacenter') p.datacenter = true;
      if (b.kind === 'abm') p.abm = true;
      if (b.kind === 'powerplant') p.powerplant = true;
      if (b.kind === 'refinery') p.refinery = true;
      if (b.kind === 'fob') p.fob = true;
      if (b.kind === 'jamtower') p.jammer = true;
      if (b.kind === 'trench') p.trench++;
    }
    return p;
  }

  // ------------------------------------------------------------------ boucle

  frame(now: number): void {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.kind === 'demo') {
      // Lent survol du front derrière le menu.
      const c = this.config.size / 2;
      const t = now / 1000;
      this.view.target = { x: c + Math.sin(t * 0.05) * 14, y: c - Math.sin(t * 0.05) * 14 };
    } else if (this.active) {
      this.input.update(dt);
    }
    // Avant le dessin : changer la qualité efface l'image, qui clignoterait en noir.
    this.adapt(dt);
    this.view.render(now);
    if (this.active && now - this.savedAt > AUTOSAVE_MS) {
      this.savedAt = now;
      this.onAutoSave();
    }
    if (now - this.lastPanel > 80) {
      this.lastPanel = now;
      this.panels();
    }
    if (this.kind !== 'demo') this.minimap.draw(now, this.config);
  }

  /** Baisse la qualité par paliers si l'ordinateur peine durablement. */
  private adapt(dt: number): void {
    if (document.hidden || dt <= 0) return;
    this.slow = Math.max(0, this.slow + (dt > 1 / 32 ? dt : -dt * 0.6));
    if (this.slow > 3 && this.view.quality < 4) {
      this.slow = 0;
      this.view.setQuality(this.view.quality + 1);
    }
  }
}

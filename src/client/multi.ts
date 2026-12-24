import { cleanCode, freshCode } from '../net/code';
import { owner, type Live, type Match } from '../net/match';
import { Party } from '../net/party';
import { cleanName, COLORS, MAX_CAMPS, type Pact, type Rules } from '../net/salon';
import { TEAM_COLORS } from '../render/palette';
import { AGE_PATH, AGES, type AgeId } from '../sim/data';
import type { Difficulty, PlayerId } from '../sim/types';
import { eraHint, LEVELS, PACTS, randomSeed, savePrefs, year } from './choices';
import { esc, morph } from './hud';
import { describe, listSaves, seatIn, type ClientSave, type SaveFile } from './saves';
import { clock, type Screens } from './screens';

/** Empreinte des règles, calculée à la compilation : deux versions différentes ne peuvent pas jouer ensemble. */
declare const __RULES__: string | undefined;
const VERSION = typeof __RULES__ === 'undefined' ? 'essai' : __RULES__;

const HOME = 'https://loorisr.github.io/ligne-de-front/';
const OWNER = 'ligne-de-front-salon';
const TICKET = 'ligne-de-front-place';
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const RELATIONS: Record<Pact, string> = {
  free: 'Tous ennemis au départ. Trêves, alliances et trahisons se négocient en jeu.',
  teams: 'Alliances définitives et victoire commune.',
  war: 'Chacun pour soi, aucun accord possible.',
};
const seg = (id: string, label: string, list: [value: string | number, text: string, off?: boolean][], chosen: string | number): string =>
  `<div class="seg" role="group" aria-label="${label}">${list.map(([v, t, off]) => `<button type="button" data-set="${id}" data-v="${v}" aria-pressed="${v === chosen}"${off ? ' disabled' : ''}>${t}</button>`).join('')}</div>`;

/** Notre place dans la partie en cours, gardée le temps que vit l'onglet : elle nous y ramène après un rechargement. */
interface Ticket {
  code: string;
  game: string;
  root: string;
  player: PlayerId;
  /** Notre nom dans le réseau, pour nous reconnaître si les autres nous attendent encore. */
  me: string;
  client?: ClientSave;
}

/** Jouer à plusieurs : ouvrir ou rejoindre un salon, régler la partie, la lancer. */
export class Multi {
  private party: Party | null = null;
  private owner = false;
  private timer = 0;
  /** Le salon est à l'écran, plutôt que la partie. */
  private shown = false;
  /** Mauvaise nouvelle à lire au salon. */
  private note = '';
  private canResume = false;

  constructor(private ui: Screens) {
    window.addEventListener('hashchange', () => {
      const code = Multi.invited();
      if (code && code !== this.party?.code && !this.party?.match) this.enter(code, false);
    });
    window.addEventListener('pagehide', () => {
      this.stamp();
      this.party?.leave(true);
    });
    // Page ressortie telle quelle de l'historique : sa liaison est morte.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.party) location.reload();
    });
    window.addEventListener('beforeunload', (e) => {
      if (this.party?.match && !this.ui.game.over) e.preventDefault();
    });
    // L'écran d'un téléphone qui s'éteint couperait la liaison.
    document.addEventListener('visibilitychange', () => {
      this.stamp();
      this.stayAwake();
    });
  }

  // ------------------------------------------------------------------ place gardée

  private get ticket(): Ticket | null {
    try {
      return JSON.parse(sessionStorage.getItem(TICKET) ?? 'null') as Ticket | null;
    } catch {
      return null;
    }
  }

  /** Note notre place, et ce que nous avons vu de la partie. */
  private stamp(): void {
    const { party } = this;
    const m = party?.match;
    if (!party || !m || m.away || m.isOut(m.player) || this.ui.game.over) return;
    const t: Ticket = { code: party.code, game: m.start.game, root: m.start.root, player: m.player, me: party.salon.me, client: this.ui.game.glance };
    try {
      sessionStorage.setItem(TICKET, JSON.stringify(t));
    } catch {
      // Stockage refusé : il faudra reprendre sa place depuis le salon.
    }
  }

  /** Nous n'avons plus à revenir dans cette partie. */
  tear(): void {
    try {
      sessionStorage.removeItem(TICKET);
    } catch {
      // Rien n'avait été gardé.
    }
  }

  /** Partie en cours que nous venons de quitter malgré nous : le camp à reprendre. */
  private comeback(l: Live): PlayerId | null {
    const t = this.ticket;
    if (!t || t.game !== l.g || t.code !== this.party?.code) return null;
    const holder = l.crew.find(([p]) => p === t.player)?.[1];
    // Un autre a pris la place entre-temps.
    if (holder && owner(holder) !== t.me && this.party.salon.people.has(owner(holder))) return null;
    return holder || l.free.includes(t.player) ? t.player : null;
  }

  /** Ce que nous avions déjà vu de la partie où nous entrons. */
  private glance(m: Match): ClientSave | undefined {
    const { game } = this.ui;
    if (!m.from) return undefined;
    if (game.kind === 'play' && game.id === m.start.root) return game.glance;
    const t = this.ticket;
    if (t?.root === m.start.root && t.player === m.player && t.client) return t.client;
    return seatIn(m.start.root) === m.player ? this.ui.lastGlance(m.start.root) : undefined;
  }

  /** Code du salon dans l'adresse de la page. */
  static invited(): string | null {
    const m = /^#salon=(.+)$/.exec(location.hash);
    return m && cleanCode(m[1]);
  }

  get match(): Match | null {
    return this.party?.match ?? null;
  }

  private stayAwake(): void {
    if (this.party && !document.hidden) void navigator.wakeLock?.request('screen').catch(() => {});
  }

  // ------------------------------------------------------------------ entrée

  /** Pourquoi cette page ne peut pas se relier aux autres. */
  private static get stuck(): 'framed' | 'old' | null {
    return window.top !== window ? 'framed' : typeof RTCPeerConnection === 'undefined' ? 'old' : null;
  }

  door(note = ''): void {
    const { stuck } = Multi;
    const framed = stuck === 'framed';
    this.ui.show(
      `<div class="card mid" role="dialog" aria-label="Jouer à plusieurs">
        <h1>À plusieurs</h1>
        <p class="lead">De 2 à 4 joueurs, chacun sur son appareil, sans inscription. L'ordinateur peut tenir les autres camps.</p>
        ${
          stuck
            ? `<p class="note bad">${framed ? 'Cette page ne permet pas de se relier à un autre joueur. Ouvre le jeu à son adresse :' : 'Ce navigateur ne permet pas de liaison directe. Essaie avec une version récente de Chrome, Firefox ou Edge.'}</p>${framed ? `<p class="home"><a href="${HOME}" target="_blank" rel="noopener">${HOME.slice(8, -1)}</a></p>` : ''}`
            : `<button type="button" class="go" id="open">Ouvrir un salon</button>
        <form class="field code" id="join"><label class="t" for="other">J'ai reçu un code</label>
          <div class="seg"><input id="other" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="6 caractères"><button type="submit">Rejoindre</button></div>
        </form>
        <p class="note${note ? ' bad' : ''}" id="door-note" role="status">${esc(note)}</p>
        <p class="hint">Vos appareils se parlent directement et échangent donc leurs adresses IP : joue avec des gens que tu connais. En cas de souci, <a href="connexion.html" target="_blank" rel="noopener">teste la connexion</a>.</p>`
        }
        <button type="button" class="alt" id="back">Retour</button>
      </div>`,
      true,
    );
    this.ui.on('back', () => this.ui.menu());
    if (stuck) return;
    this.ui.on('open', () => this.enter(freshCode(), true));
    $('join').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = cleanCode($<HTMLInputElement>('other').value);
      if (code) this.enter(code, false);
      else $('door-note').textContent = 'Un code a 6 lettres ou chiffres, sans I, L, O, 0 ni 1.';
    });
  }

  /** Entre dans le salon de ce code, et le crée s'il n'existe pas. */
  enter(code: string, created: boolean): void {
    this.party?.leave();
    const { prefs } = this.ui;
    try {
      if (created) sessionStorage.setItem(OWNER, code);
      // Rechargement de la page par celui qui a ouvert le salon.
      this.owner = sessionStorage.getItem(OWNER) === code;
    } catch {
      this.owner = created;
    }
    history.replaceState(null, '', `#salon=${code}`);
    const draft: Rules = { from: prefs.from, to: prefs.to, camps: 2, pact: prefs.pact, level: prefs.level, seed: randomSeed(), icbm: prefs.icbm };
    const relays = new URLSearchParams(location.search).getAll('relais');
    this.party = new Party(
      code,
      { name: prefs.name, color: prefs.color, version: VERSION, busy: false },
      draft,
      this.owner,
      {
        change: () => this.refresh(),
        start: (m) => this.launch(m),
        place: (root) => seatIn(root),
        comeback: (l) => this.comeback(l),
        apart: (astray) =>
          this.ui.game.hud.toast(astray ? 'Défaut de calcul sur cet appareil : tu vas reprendre la partie des autres' : 'Les autres ont continué la partie : tu vas les rejoindre', true, 7000),
        lost: () => this.lost(),
      },
      relays.length > 0 ? relays : undefined,
    );
    this.stayAwake();
    this.lobby();
  }

  /** Ouvre un salon pour reprendre une partie sauvegardée. */
  reopen(file: SaveFile): void {
    if (Multi.stuck) return this.door();
    this.enter(freshCode(), true);
    this.prepare(file);
  }

  private prepare(file: SaveFile): void {
    const { net, host, game } = file;
    const { tick, age } = describe('', file);
    this.party!.resume({ root: game, tick, age, was: net!.was }, host, net!.level, net!.player);
  }

  /** Choix de la sauvegarde à reprendre dans ce salon. */
  private choose(): void {
    this.hide();
    this.ui.saves(
      () => this.lobby(),
      '',
      false,
      (file) => {
        this.prepare(file);
        this.lobby();
      },
    );
  }

  private launch(m: Match): void {
    const glance = this.glance(m);
    this.hide();
    this.note = '';
    this.ui.launchMatch(m, glance);
    this.stamp();
  }

  /** La partie que nous voulions rejoindre n'a pas voulu de nous, ou s'est arrêtée. */
  private lost(): void {
    this.tear();
    this.note = "Impossible de revenir dans la partie : elle est finie, ou la liaison n'a pas tenu.";
    if (!this.shown) this.lobby();
    else this.refresh();
  }

  private hide(): void {
    this.shown = false;
    clearInterval(this.timer);
  }

  /** Fin ou abandon de la partie : on se retrouve au salon. */
  back(): void {
    this.tear();
    this.party?.endMatch();
    if (this.party) this.lobby();
    else this.ui.menu();
  }

  /** Quitte le salon pour de bon. */
  leave(): void {
    this.hide();
    this.tear();
    this.party?.leave();
    this.party = null;
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ------------------------------------------------------------------ salon

  private lobby(): void {
    this.shown = true;
    this.canResume = listSaves().some((m) => m.net);
    if (this.ui.game.kind !== 'demo') this.ui.demo();
    const { prefs } = this.ui;
    this.ui.show(
      `<main class="card side salon">
        <h1>Salon</h1>
        <p class="lead" id="salon-state" role="status"></p>
        <p class="note bad" id="salon-note" role="alert" hidden></p>
        <div id="salon-live"></div>
        <div class="invite">
          <p id="salon-code" aria-label="Code du salon">${this.party!.code}</p>
          <div class="acts"><button type="button" class="yes" id="salon-share">Envoyer le lien</button><button type="button" id="salon-copy">Copier le lien</button></div>
        </div>
        <div class="pair">
          <div class="field"><label class="t" for="salon-name">Ton nom</label><div class="seg"><input id="salon-name" maxlength="16" value="${esc(prefs.name)}" placeholder="Joueur" autocomplete="off" spellcheck="false"></div></div>
          <fieldset class="field"><legend>Ta couleur</legend><div class="seg colors" id="salon-colors"></div></fieldset>
        </div>
        <section class="field" aria-labelledby="salon-camps"><h2 id="salon-camps">Camps</h2><div id="salon-seats"></div></section>
        <div id="salon-rules"></div>
        <button type="button" class="go" id="salon-go">Commencer</button>
        <p class="hint" id="salon-why" role="status"></p>
        <button type="button" class="alt" id="salon-quit">Quitter le salon</button>
      </main>`,
      false,
    );
    const name = $<HTMLInputElement>('salon-name');
    name.addEventListener('input', () => {
      prefs.name = cleanName(name.value);
      savePrefs(prefs);
      this.party!.salon.setCard({ name: prefs.name });
    });
    if (!navigator.share) $('salon-share').hidden = true;
    this.ui.on('salon-share', () => void navigator.share({ title: 'Ligne de front', text: `Rejoins ma partie, code ${this.party!.code}`, url: this.address() }).catch(() => {}));
    this.ui.on('salon-copy', () => void this.copyLink());
    this.ui.on('salon-go', () => this.party!.start());
    this.ui.on('salon-quit', () => {
      this.leave();
      this.ui.menu();
    });
    document.querySelector('.salon')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-set]');
      if (!b) return;
      this.ui.game.audio.play('click');
      this.set(b.dataset.set!, b.dataset.v!);
    });
    $('salon-rules').addEventListener('input', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.id === 'salon-seed') {
        box.value = box.value.replace(/\D/g, '');
        this.party!.salon.setRules({ seed: Number(box.value) || 1 });
      } else if (box.id === 'salon-icbm') this.party!.salon.setRules({ icbm: box.checked });
    });
    clearInterval(this.timer);
    // L'état des relais n'est annoncé par aucun événement.
    this.timer = window.setInterval(() => this.refresh(), 500);
    this.refresh();
  }

  private set(id: string, v: string): void {
    const { salon } = this.party!;
    const { prefs } = this.ui;
    const age = Number(v) as AgeId;
    const rules = salon.state?.rules;
    if (id === 'color') {
      prefs.color = Number(v);
      savePrefs(prefs);
      salon.setCard({ color: prefs.color });
    } else if (id === 'team') {
      const at = Number(v);
      const seat = salon.state?.seats[at];
      if (seat) salon.setTeam(at, 1 - seat.team);
    } else if (id === 'enter') {
      this.note = '';
      if (this.party!.live) this.party!.enter(this.party!.live.g, Number(v));
    } else if (id === 'sit') salon.sit(Number(v));
    else if (id === 'saved') this.choose();
    else if (id === 'forget') this.party!.forget();
    else if (!rules) return;
    else if (id === 'from') salon.setRules({ from: age, to: Math.max(age, rules.to) as AgeId });
    else if (id === 'to') salon.setRules({ from: Math.min(age, rules.from) as AgeId, to: age });
    else if (id === 'camps') salon.setRules({ camps: Number(v) });
    else if (id === 'pact') salon.setRules({ pact: v as Pact });
    else if (id === 'level') salon.setRules({ level: v as Difficulty });
    else if (id === 'dice') {
      const seed = randomSeed();
      salon.setRules({ seed });
      $<HTMLInputElement>('salon-seed').value = String(seed);
    }
  }

  private address(): string {
    const here = location.protocol.startsWith('http') ? location.origin + location.pathname + location.search : HOME;
    return `${here}#salon=${this.party!.code}`;
  }

  private async copyLink(): Promise<void> {
    const b = $('salon-copy');
    try {
      await navigator.clipboard.writeText(this.address());
      b.textContent = 'Lien copié';
    } catch {
      b.textContent = `Code : ${this.party!.code}`;
    }
    setTimeout(() => (b.textContent = 'Copier le lien'), 2500);
  }

  private refresh(): void {
    if (!this.shown || !this.party) return;
    const [cls, line] = this.status();
    const state = $('salon-state');
    if (state.textContent !== line) state.textContent = line;
    state.className = `lead ${cls}`;
    const note = $('salon-note');
    note.hidden = !this.note;
    if (note.textContent !== this.note) note.textContent = this.note;
    $('salon-colors').closest('fieldset')!.hidden = this.party.salon.state?.resume != null;
    this.fill('salon-live', this.live());
    this.fill('salon-colors', this.colors());
    this.fill('salon-seats', this.seats());
    this.fill('salon-rules', this.rules());
    this.startButton();
  }

  private fill(id: string, html: string): void {
    const next = document.createElement('div');
    next.innerHTML = html;
    morph($(id), next);
  }

  private status(): [cls: string, text: string] {
    const { salon, alone, refused, met, opened, entering, loading } = this.party!;
    const waited = performance.now() - opened;
    if (loading) return ['', 'La partie se charge…'];
    // Juste après un rechargement, le temps de retrouver les autres.
    if (entering || (this.ticket?.code === this.party!.code && waited < 12_000)) return ['', 'Retour dans la partie…'];
    if (!alone) {
      const n = salon.people.size;
      const host = salon.state && !salon.hosting ? ` ${salon.nameOf(salon.state.host)} règle la partie.` : '';
      return ['', `Vous êtes ${n}.${host}`];
    }
    if (met) return ['', "Il n'y a plus que toi ici. Renvoie le lien pour qu'on te rejoigne."];
    if (refused) return ['bad', "Quelqu'un a trouvé le salon, mais vos réseaux refusent la liaison directe. L'un de vous peut passer du Wi-Fi à la 4G, ou l'inverse, puis recharger la page."];
    if (Party.relays() === 0) return waited > 10_000 ? ['bad', 'Aucun relais public ne répond. Ce réseau les bloque peut-être : essaie en 4G ou sur un autre Wi-Fi.'] : ['', 'Ouverture du salon…'];
    if (this.owner) return ['', "En attente d'un joueur. Envoie-lui le lien, ou dicte-lui le code."];
    return ['', waited > 12_000 ? "Personne d'autre ici. Vérifie le code avec ton ami, et qu'il a bien la page ouverte." : 'Recherche des autres joueurs…'];
  }

  private colors(): string {
    const { salon } = this.party!;
    const seats = salon.state?.seats ?? [];
    const mine = seats.find((s) => s.member === salon.me)?.color ?? salon.card.color;
    return Array.from({ length: COLORS }, (_, c) => {
      const taken = seats.some((s) => s.member && s.member !== salon.me && s.color === c);
      return `<button type="button" data-set="color" data-v="${c}" aria-pressed="${c === mine}" aria-label="${TEAM_COLORS[c].name}"${taken ? ' disabled' : ''}><span style="background:${TEAM_COLORS[c].css}"></span></button>`;
    }).join('');
  }

  /** Partie que d'autres mènent dans ce salon : on peut y prendre un camp laissé à l'ordinateur. */
  private live(): string {
    const { live, entering, salon } = this.party!;
    if (!live) return '';
    const names = (list: PlayerId[]): string => list.map((p) => esc(live.names[p] ?? '')).join(' et ');
    const free = live.free
      .filter((p) => typeof live.names[p] === 'string')
      .map((p) => `<button type="button" class="alt" data-set="enter" data-v="${Number(p)}"${entering ? ' disabled' : ''}><i class="flag" style="background:${TEAM_COLORS[live.colors[p]]?.css}"></i>${live.names[p] === salon.card.name ? 'Reprendre ta place' : `Prendre la place de ${esc(live.names[p])}`}</button>`);
    return `<section class="now"><h2>Partie en cours</h2><p>${names(live.crew.map(([p]) => p))}, depuis ${clock(Number(live.tick) || 0)}. ${free.length > 0 ? "L'ordinateur garde les places libres en attendant." : 'Il n’y a pas de place libre.'}</p>${free.join('')}</section>`;
  }

  private seats(): string {
    const { salon } = this.party!;
    const { state } = salon;
    if (!state) return '<p class="hint">Recherche de celui qui a ouvert le salon…</p>';
    const { resume } = state;
    const teams = state.rules.pact === 'teams' && state.seats.length > 2;
    const level = LEVELS.find((l) => l.id === state.rules.level)!.name.toLowerCase();
    const rows = state.seats.map((s, i) => {
      const m = s.member;
      const was = resume?.was[i];
      const about = m
        ? [m === salon.me && 'toi', m === state.host && 'règle la partie', salon.people.get(m)?.busy && 'encore dans une partie', was && was !== salon.nameOf(m) && `place de ${esc(was)}`].filter(Boolean).join(', ')
        : was ? `en attendant ${esc(was)}` : `niveau ${level}`;
      const free = !resume && (salon.hosting || m === salon.me);
      const sit = typeof was === 'string' && m !== salon.me ? `<button type="button" class="team" data-set="sit" data-v="${i}">${m ? 'Échanger' : 'Prendre'}</button>` : '';
      const team = teams ? `<button type="button" class="team t${s.team}" data-set="team" data-v="${i}"${free ? '' : ' disabled'}>Équipe ${s.team + 1}</button>` : '';
      return `<article><i class="flag" style="background:${TEAM_COLORS[s.color].css}"></i><p><b>${m ? esc(salon.nameOf(m)) : 'Ordinateur'}</b> <small>${about}</small></p>${team}${sit}</article>`;
    });
    const out = [...salon.people.keys()].filter((m) => !state.seats.some((s) => s.member === m));
    const why = (m: string): string => (salon.fits(m) ? (resume ? 'tous les camps de cette partie sont pris' : `le salon est complet, ${MAX_CAMPS} joueurs au plus`) : "n'a pas la même version du jeu. Rechargez tous la page");
    return rows.join('') + out.map((m) => `<p class="note bad">${m === salon.me ? 'Toi' : esc(salon.people.get(m)?.name || 'Un joueur')} : ${why(m)}.</p>`).join('');
  }

  /** Réglages : à modifier pour qui a la main, à lire pour les autres. */
  private rules(): string {
    const { salon } = this.party!;
    if (!salon.state) return '';
    const { rules, seats } = salon.state;
    const { from, to, camps, pact, level, seed, icbm } = rules;
    const many = seats.length > 2;
    const { resume } = salon.state;
    if (resume) {
      const age = AGES.find((a) => a.id === resume.age)?.name ?? '';
      return (
        `<section class="now"><h2>Partie sauvegardée</h2><p>${age}, à ${clock(Number(resume.tick) || 0)}. Chacun reprend sa place. L'ordinateur joue pour les absents, qui pourront arriver en cours de partie.</p>` +
        (salon.hosting ? '<button type="button" class="alt" data-set="forget">Faire plutôt une nouvelle partie</button>' : '') +
        '</section>'
      );
    }
    if (!salon.hosting) {
      const facts: [string, string][] = [
        ['Époque', eraHint(from, to)],
        ['Relations', many ? `${PACTS.find((p) => p.id === pact)!.name}. ${RELATIONS[pact]}${pact === 'teams' ? ' Touche ton équipe pour en changer.' : ''}` : 'Un contre un.'],
        ['Ordinateur', `Niveau ${LEVELS.find((l) => l.id === level)!.name.toLowerCase()}. Il remplace aussi un joueur qui s'en va, jusqu'à son retour.`],
        ['Carte', `n° ${seed}${to >= 3 ? `, ${icbm ? 'avec' : 'sans'} missiles intercontinentaux` : ''}`],
      ];
      return `<dl class="keys">${facts.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`;
    }
    const humans = seats.filter((s) => s.member).length;
    return (
      (this.canResume ? '<button type="button" class="alt" data-set="saved">Reprendre une partie sauvegardée</button>' : '') +
      `<fieldset class="field"><legend>Nombre de camps</legend>${seg('camps', 'Nombre de camps', [2, 3, 4].map((n) => [n, String(n), n < humans]), camps)}</fieldset>` +
      (many ? `<fieldset class="field"><legend>Relations</legend>${seg('pact', 'Relations', PACTS.map((p) => [p.id, p.name]), pact)}<p class="hint">${RELATIONS[pact]}${pact === 'teams' ? ' Touche une équipe, plus haut, pour en changer.' : ''}</p></fieldset>` : `<p class="hint field">Un contre un. Ajoute un camp pour jouer ensemble contre l'ordinateur, ou pour négocier.</p>`) +
      `<fieldset class="field"><legend>Époque</legend><div class="span"><b>De</b>${seg('from', 'Époque de départ', AGE_PATH.map((a) => [a, year(a, false)]), from)}<b>à</b>${seg('to', 'Dernière époque', AGE_PATH.map((a) => [a, year(a, true)]), to)}</div><p class="hint">${eraHint(from, to)}</p></fieldset>` +
      `<fieldset class="field"><legend>Ordinateur</legend>${seg('level', "Niveau de l'ordinateur", LEVELS.map((l) => [l.id, l.name]), level)}<p class="hint">Il tient les camps libres et remplace un joueur qui s'en va, jusqu'à son retour.</p></fieldset>` +
      `<div class="field"><label class="t" for="salon-seed">Numéro de carte</label><div class="seg"><input id="salon-seed" inputmode="numeric" maxlength="6" value="${seed}" autocomplete="off"><button type="button" data-set="dice" data-v="0">Autre carte</button></div></div>` +
      `<label class="check"${to < 3 ? ' hidden' : ''}><input type="checkbox" id="salon-icbm"${icbm ? ' checked' : ''}><span><b>Missiles intercontinentaux</b><small>Un silo par camp, annoncé à tous. Dès la Guerre froide.</small></span></label>`
    );
  }

  private startButton(): void {
    const { salon } = this.party!;
    const go = $<HTMLButtonElement>('salon-go');
    const { hurdle, hosting, state } = salon;
    const seated = state?.seats.some((s) => s.member === salon.me) ?? false;
    go.disabled = !hosting || hurdle !== null;
    go.textContent = hosting || !state ? (state?.resume ? 'Reprendre la partie' : 'Commencer') : seated ? `${salon.nameOf(state.host)} lance la partie` : 'En attente';
    const why = { alone: 'Il faut au moins deux joueurs.', busy: 'Un joueur est encore dans une partie.', teams: 'Il faut au moins un camp dans chaque équipe.' };
    $('salon-why').textContent = hurdle ? why[hurdle] : '';
  }
}

import { cleanCode, freshCode } from '../net/code';
import type { Match } from '../net/match';
import { Party } from '../net/party';
import { cleanName, COLORS, MAX_CAMPS, type Pact, type Rules } from '../net/salon';
import { TEAM_COLORS } from '../render/palette';
import { AGE_PATH, type AgeId } from '../sim/data';
import type { Difficulty } from '../sim/types';
import { eraHint, LEVELS, PACTS, randomSeed, savePrefs, year } from './choices';
import { esc, morph } from './hud';
import type { Screens } from './screens';

/** Empreinte des règles, calculée à la compilation : deux versions différentes ne peuvent pas jouer ensemble. */
declare const __RULES__: string | undefined;
const VERSION = typeof __RULES__ === 'undefined' ? 'essai' : __RULES__;

const HOME = 'https://loorisr.github.io/ligne-de-front/';
const OWNER = 'ligne-de-front-salon';
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const RELATIONS: Record<Pact, string> = {
  free: 'Tous ennemis au départ. Trêves, alliances et trahisons se négocient en jeu.',
  teams: 'Alliances définitives et victoire commune.',
  war: 'Chacun pour soi, aucun accord possible.',
};
const seg = (id: string, label: string, list: [value: string | number, text: string, off?: boolean][], chosen: string | number): string =>
  `<div class="seg" role="group" aria-label="${label}">${list.map(([v, t, off]) => `<button type="button" data-set="${id}" data-v="${v}" aria-pressed="${v === chosen}"${off ? ' disabled' : ''}>${t}</button>`).join('')}</div>`;

/** Jouer à plusieurs : ouvrir ou rejoindre un salon, régler la partie, la lancer. */
export class Multi {
  private party: Party | null = null;
  private owner = false;
  private timer = 0;
  /** Le salon est à l'écran, plutôt que la partie. */
  private shown = false;

  constructor(private ui: Screens) {
    window.addEventListener('hashchange', () => {
      const code = Multi.invited();
      if (code && code !== this.party?.code && !this.party?.match) this.enter(code, false);
    });
    window.addEventListener('pagehide', () => this.party?.leave(true));
    window.addEventListener('beforeunload', (e) => {
      if (this.party?.match && !this.ui.game.over) e.preventDefault();
    });
    // L'écran d'un téléphone qui s'éteint couperait la liaison.
    document.addEventListener('visibilitychange', () => this.stayAwake());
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

  door(note = ''): void {
    const framed = window.top !== window;
    const able = typeof RTCPeerConnection !== 'undefined';
    this.ui.show(
      `<div class="card mid" role="dialog" aria-label="Jouer à plusieurs">
        <h1>À plusieurs</h1>
        <p class="lead">De 2 à 4 joueurs, chacun sur son appareil, sans inscription. L'ordinateur peut tenir les autres camps.</p>
        ${
          framed || !able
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
    if (framed || !able) return;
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
      { change: () => this.refresh(), start: (m) => this.launch(m) },
      relays.length > 0 ? relays : undefined,
    );
    this.stayAwake();
    this.lobby();
  }

  private launch(m: Match): void {
    this.hide();
    this.ui.launchMatch(m);
  }

  private hide(): void {
    this.shown = false;
    clearInterval(this.timer);
  }

  /** Fin ou abandon de la partie : on se retrouve au salon. */
  back(): void {
    this.party?.endMatch();
    if (this.party) this.lobby();
    else this.ui.menu();
  }

  /** Quitte le salon pour de bon. */
  leave(): void {
    this.hide();
    this.party?.leave();
    this.party = null;
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ------------------------------------------------------------------ salon

  private lobby(): void {
    this.shown = true;
    if (this.ui.game.kind !== 'demo') this.ui.demo();
    const { prefs } = this.ui;
    this.ui.show(
      `<main class="card side salon">
        <h1>Salon</h1>
        <p class="lead" id="salon-state" role="status"></p>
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
    this.ui.on('salon-go', () => this.party!.salon.start(Math.random().toString(36).slice(2, 10)));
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
    } else if (!rules) return;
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
    const { salon, alone, refused, met, opened } = this.party!;
    const waited = performance.now() - opened;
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

  private seats(): string {
    const { salon } = this.party!;
    const { state } = salon;
    if (!state) return '<p class="hint">Recherche de celui qui a ouvert le salon…</p>';
    const teams = state.rules.pact === 'teams' && state.seats.length > 2;
    const level = LEVELS.find((l) => l.id === state.rules.level)!.name.toLowerCase();
    const rows = state.seats.map((s, i) => {
      const m = s.member;
      const about = m
        ? [m === salon.me && 'toi', m === state.host && 'règle la partie', salon.people.get(m)?.busy && 'encore dans une partie'].filter(Boolean).join(', ')
        : `niveau ${level}`;
      const free = salon.hosting || m === salon.me;
      const team = teams ? `<button type="button" class="team t${s.team}" data-set="team" data-v="${i}"${free ? '' : ' disabled'}>Équipe ${s.team + 1}</button>` : '';
      return `<article><i class="flag" style="background:${TEAM_COLORS[s.color].css}"></i><p><b>${m ? esc(salon.nameOf(m)) : 'Ordinateur'}</b> <small>${about}</small></p>${team}</article>`;
    });
    const out = [...salon.people.keys()].filter((m) => !state.seats.some((s) => s.member === m));
    const why = (m: string): string => (salon.fits(m) ? `le salon est complet, ${MAX_CAMPS} joueurs au plus` : "n'a pas la même version du jeu. Rechargez tous la page");
    return rows.join('') + out.map((m) => `<p class="note bad">${m === salon.me ? 'Toi' : esc(salon.people.get(m)?.name || 'Un joueur')} : ${why(m)}.</p>`).join('');
  }

  /** Réglages : à modifier pour qui a la main, à lire pour les autres. */
  private rules(): string {
    const { salon } = this.party!;
    if (!salon.state) return '';
    const { rules, seats } = salon.state;
    const { from, to, camps, pact, level, seed, icbm } = rules;
    const many = seats.length > 2;
    if (!salon.hosting) {
      const facts: [string, string][] = [
        ['Époque', eraHint(from, to)],
        ['Relations', many ? `${PACTS.find((p) => p.id === pact)!.name}. ${RELATIONS[pact]}${pact === 'teams' ? ' Touche ton équipe pour en changer.' : ''}` : 'Un contre un.'],
        ['Ordinateur', `Niveau ${LEVELS.find((l) => l.id === level)!.name.toLowerCase()}. Il remplace aussi un joueur qui s'en va.`],
        ['Carte', `n° ${seed}${to >= 3 ? `, ${icbm ? 'avec' : 'sans'} missiles intercontinentaux` : ''}`],
      ];
      return `<dl class="keys">${facts.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`;
    }
    const humans = seats.filter((s) => s.member).length;
    return (
      `<fieldset class="field"><legend>Nombre de camps</legend>${seg('camps', 'Nombre de camps', [2, 3, 4].map((n) => [n, String(n), n < humans]), camps)}</fieldset>` +
      (many ? `<fieldset class="field"><legend>Relations</legend>${seg('pact', 'Relations', PACTS.map((p) => [p.id, p.name]), pact)}<p class="hint">${RELATIONS[pact]}${pact === 'teams' ? ' Touche une équipe, plus haut, pour en changer.' : ''}</p></fieldset>` : `<p class="hint field">Un contre un. Ajoute un camp pour jouer ensemble contre l'ordinateur, ou pour négocier.</p>`) +
      `<fieldset class="field"><legend>Époque</legend><div class="span"><b>De</b>${seg('from', 'Époque de départ', AGE_PATH.map((a) => [a, year(a, false)]), from)}<b>à</b>${seg('to', 'Dernière époque', AGE_PATH.map((a) => [a, year(a, true)]), to)}</div><p class="hint">${eraHint(from, to)}</p></fieldset>` +
      `<fieldset class="field"><legend>Ordinateur</legend>${seg('level', "Niveau de l'ordinateur", LEVELS.map((l) => [l.id, l.name]), level)}<p class="hint">Il tient les camps libres et remplace un joueur qui s'en va.</p></fieldset>` +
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
    go.textContent = hosting || !state ? 'Commencer' : seated ? `${salon.nameOf(state.host)} lance la partie` : 'En attente';
    const why = { alone: 'Il faut au moins deux joueurs.', busy: 'Un joueur est encore dans une partie.', teams: 'Il faut au moins un camp dans chaque équipe.' };
    $('salon-why').textContent = hurdle ? why[hurdle] : '';
  }
}

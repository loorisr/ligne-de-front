import { TEAM_COLORS } from '../render/palette';
import { AGES, AGE_PATH, MAX_AGE, TPS, type AgeId } from '../sim/data';
import { MAP_SIZES } from '../sim/map';
import { Rng } from '../sim/rng';
import type { Difficulty, GameConfig, PlayerSetup } from '../sim/types';
import type { EndReport, Game } from './game';
import { keyLabel } from './keys';

const LEVELS: { id: Difficulty; name: string; hint: string }[] = [
  { id: 'easy', name: 'Facile', hint: 'Première attaque après 5 minutes, petites vagues. Idéal pour apprendre.' },
  { id: 'normal', name: 'Normal', hint: "L'adversaire se retranche, s'étend et attaque dès 3 ou 4 minutes." },
  { id: 'hard', name: 'Difficile', hint: 'Économie poussée et assauts combinés de fantassins, canons et chars.' },
];

/** « 1914-1918 » donne 1914 au départ et 1918 à l'arrivée. */
const year = (age: AgeId, end: boolean): string => {
  const y = AGES[age - 1].years;
  return y.includes('-') ? y.split('-')[end ? 1 : 0] : "Aujourd'hui";
};

const ERA_HINTS: Record<string, string> = {
  '1-1': 'La Grande Guerre seulement : tranchées, mitrailleuses, premiers chars.',
  '1-2': 'Commence dans les tranchées, puis passe à la Guerre mécanisée depuis le quartier général.',
  '1-5': "Des tranchées aux drones, en changeant deux fois d'âge au quartier général.",
  '2-2': 'Tout de suite les blindés rapides, les lance-roquettes, les avions et le radar.',
  '2-5': 'Commence avec les blindés et les avions, puis passe à la Guerre des drones.',
  '5-5': 'Tout de suite les drones, le brouillage, les robots et les missiles guidés.',
};

type Pact = 'free' | 'teams' | 'war';

const PACTS: { id: Pact; name: string; hint: (camps: number) => string }[] = [
  { id: 'free', name: 'Diplomatie', hint: () => 'Tous ennemis au départ. Trêves, alliances et trahisons se négocient en jeu.' },
  {
    id: 'teams',
    name: 'Équipes',
    hint: (n) => (n === 4 ? 'Toi et une IA contre deux autres. Alliances définitives, victoire commune.' : 'Toi et une IA contre une troisième. Alliance définitive, victoire commune.'),
  },
  { id: 'war', name: 'Guerre totale', hint: () => 'Chacun pour soi, aucun accord possible.' },
];

/** Pays imaginaires, tirés avec la carte. */
const NATIONS = ['Valmarie', 'Karsovie', 'Nordange', 'Estravie', 'Morvanie', 'Belgarde'];

interface Prefs {
  camps: number;
  pact: Pact;
  level: Difficulty;
  color: number;
  from: AgeId;
  to: AgeId;
  /** Mode test : ressources illimitées et construction instantanée pour le joueur. */
  sandbox: boolean;
}

const KEY = 'ligne-de-front';

function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const from = AGE_PATH.includes(p.from!) ? p.from! : 1;
    return {
      camps: MAP_SIZES[p.camps ?? 0] ? p.camps! : 2,
      pact: PACTS.some((x) => x.id === p.pact) ? p.pact! : 'free',
      level: LEVELS.some((l) => l.id === p.level) ? p.level! : 'easy',
      color: Number.isInteger(p.color) && p.color! >= 0 && p.color! < TEAM_COLORS.length ? p.color! : 0,
      from,
      to: AGE_PATH.includes(p.to!) && p.to! >= from ? p.to! : MAX_AGE,
      sandbox: p.sandbox === true,
    };
  } catch {
    return { camps: 2, pact: 'free', level: 'easy', color: 0, from: 1, to: MAX_AGE, sandbox: false };
  }
}

const randomSeed = (): number => 1 + Math.floor(Math.random() * 9998);

/** Menu principal, pause, aide et bilan. */
export class Screens {
  private el = document.getElementById('screen')!;
  private prefs = loadPrefs();
  private seed = randomSeed();
  private current: { config: GameConfig; kind: 'play' | 'watch' | 'stress' } | null = null;

  constructor(private game: Game) {
    game.onPause = () => this.pause();
    game.onEnd = (r) => this.end(r);
  }

  private show(html: string, veil: boolean): void {
    this.el.className = veil ? 'veil' : '';
    this.el.innerHTML = html;
  }

  private on(id: string, fn: () => void): void {
    document.getElementById(id)!.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.play('click');
      fn();
    });
  }

  close(): void {
    this.el.innerHTML = '';
    this.el.className = '';
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      // Stockage refusé : les choix ne seront pas retenus.
    }
  }

  demo(): void {
    this.game.start(
      {
        seed: 7,
        size: 96,
        ages: [this.prefs.from, this.prefs.from],
        stress: 170,
        players: [
          { name: 'Ouest', color: 0, ai: null },
          { name: 'Est', color: 1, ai: null },
        ],
      },
      'demo',
    );
  }

  menu(): void {
    if (this.game.kind !== 'demo') this.demo();
    this.current = null;
    this.show(
      `<main class="card side">
        <h1>Ligne de front</h1>
        <p class="lead">Des tranchées de 1914 aux drones d'aujourd'hui. Bâtis ta base, modernise ton armée, perce le front.</p>
        <fieldset class="field"><legend>Époque</legend>
          <div class="span">
            <b>De</b><div class="seg" id="from" role="group" aria-label="Époque de départ">${AGE_PATH.map((a) => `<button type="button" data-v="${a}">${year(a, false)}</button>`).join('')}</div>
            <b>à</b><div class="seg" id="to" role="group" aria-label="Dernière époque">${AGE_PATH.map((a) => `<button type="button" data-v="${a}">${year(a, true)}</button>`).join('')}</div>
          </div>
          <p class="hint" id="era-hint"></p>
        </fieldset>
        <fieldset class="field"><legend>Adversaire</legend>
          <div class="seg" id="levels">${LEVELS.map((l) => `<button type="button" data-v="${l.id}">${l.name}</button>`).join('')}</div>
          <p class="hint" id="level-hint"></p>
        </fieldset>
        <div class="pair">
          <fieldset class="field"><legend>Camps</legend>
            <div class="seg" id="camps">${[2, 3, 4].map((n) => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div>
          </fieldset>
          <fieldset class="field"><legend>Ta couleur</legend>
            <div class="seg colors" id="colors">${TEAM_COLORS.map((c, i) => `<button type="button" data-v="${i}" aria-label="${c.name}"><span style="background:${c.css}"></span></button>`).join('')}</div>
          </fieldset>
        </div>
        <fieldset class="field" id="pact-field"><legend>Relations</legend>
          <div class="seg" id="pacts">${PACTS.map((p) => `<button type="button" data-v="${p.id}">${p.name}</button>`).join('')}</div>
          <p class="hint" id="pact-hint"></p>
        </fieldset>
        <div class="field"><label class="t" for="seed">Numéro de carte</label>
          <div class="seg"><input id="seed" inputmode="numeric" maxlength="6" value="${this.seed}" autocomplete="off"><button type="button" id="dice">Autre carte</button></div>
        </div>
        <label class="check"><input type="checkbox" id="sandbox"${this.prefs.sandbox ? ' checked' : ''}><span><b>Mode test</b><small>Ressources illimitées et construction immédiate, pour toi seul.</small></span></label>
        <button type="button" class="go" id="play">Commencer</button>
        <div class="pair">
          <button type="button" class="alt" id="help">Commandes</button>
          <button type="button" class="alt" id="watch">Observer les IA</button>
        </div>
        <button type="button" class="alt" id="stress">Test à 1 000 unités</button>
      </main>`,
      false,
    );
    this.syncMenu();
    const pick = (id: string, set: (v: string) => void): void =>
      document.getElementById(id)!.addEventListener('click', (e) => {
        const v = (e.target as HTMLElement).closest('button')?.dataset.v;
        if (v) set(v);
        this.syncMenu();
      });
    const span = (from: AgeId, to: AgeId): void => {
      const before = this.prefs.from;
      Object.assign(this.prefs, { from, to });
      // Le décor derrière le menu suit l'époque de départ.
      if (from !== before) this.demo();
    };
    const age = (v: string): AgeId => Number(v) as AgeId;
    pick('from', (v) => span(age(v), Math.max(age(v), this.prefs.to) as AgeId));
    pick('to', (v) => span(Math.min(age(v), this.prefs.from) as AgeId, age(v)));
    const test = document.getElementById('sandbox') as HTMLInputElement;
    test.addEventListener('change', () => (this.prefs.sandbox = test.checked));
    pick('levels', (v) => (this.prefs.level = v as Difficulty));
    pick('colors', (v) => (this.prefs.color = Number(v)));
    pick('camps', (v) => (this.prefs.camps = Number(v)));
    pick('pacts', (v) => (this.prefs.pact = v as Pact));
    const input = document.getElementById('seed') as HTMLInputElement;
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
      this.seed = Number(input.value) || 1;
    });
    this.on('dice', () => {
      this.seed = randomSeed();
      input.value = String(this.seed);
    });
    this.on('play', () => {
      this.savePrefs();
      this.launch('play', this.setup(true));
    });
    this.on('watch', () => this.launch('watch', this.setup(false)));
    this.on('stress', () =>
      this.launch('stress', {
        seed: this.seed,
        size: 96,
        ages: [this.prefs.to, this.prefs.to],
        stress: 1000,
        players: [
          { name: 'Ouest', color: 0, ai: null },
          { name: 'Est', color: 1, ai: null },
        ],
      }),
    );
    this.on('help', () => this.help(() => this.menu()));
  }

  /** Partie choisie au menu, avec ou sans le joueur. */
  private setup(human: boolean): GameConfig {
    const { camps, color, level } = this.prefs;
    const pact = camps > 2 ? this.prefs.pact : 'war';
    const from = new Rng(this.seed).int(NATIONS.length);
    const players = Array.from({ length: camps }, (_, i): PlayerSetup => {
      const mine = human && i === 0;
      const duel = human ? `IA (${LEVELS.find((l) => l.id === level)!.name.toLowerCase()})` : i === 0 ? 'IA ouest' : 'IA est';
      return {
        name: mine ? 'Toi' : camps === 2 ? duel : NATIONS[(from + i) % NATIONS.length],
        color: (color + i) % TEAM_COLORS.length,
        ai: mine ? null : level,
        team: pact === 'teams' ? Math.floor(i / 2) : undefined,
      };
    });
    return { seed: this.seed, size: MAP_SIZES[camps], ages: [this.prefs.from, this.prefs.to], players, diplomacy: pact === 'free', sandbox: human && this.prefs.sandbox };
  }

  private syncMenu(): void {
    const { level, color, camps, pact, from, to } = this.prefs;
    for (const [id, v] of Object.entries({ from, to, levels: level, colors: color, camps, pacts: pact })) {
      for (const b of document.querySelectorAll<HTMLElement>(`#${id} button`)) b.setAttribute('aria-pressed', String(b.dataset.v === String(v)));
    }
    document.getElementById('pact-field')!.hidden = camps < 3;
    document.getElementById('pact-hint')!.textContent = PACTS.find((p) => p.id === pact)!.hint(camps);
    document.getElementById('era-hint')!.textContent = ERA_HINTS[`${from}-${to}`];
    document.getElementById('level-hint')!.textContent = LEVELS.find((l) => l.id === this.prefs.level)!.hint;
  }

  launch(kind: 'play' | 'watch' | 'stress', config: GameConfig): void {
    this.current = { config, kind };
    this.close();
    this.game.start(config, kind);
  }

  pause(): void {
    if (this.el.innerHTML) {
      // Échap referme aussi le menu de pause.
      if (document.getElementById('resume')) this.resume();
      return;
    }
    this.game.setPaused(true);
    this.game.refreshCommands();
    const play = this.game.kind === 'play';
    this.show(
      `<div class="card mid" role="dialog" aria-label="Pause">
        <h1>Pause</h1>
        <p class="lead">Carte n° ${this.current?.config.seed ?? ''}. ${play && this.current?.config.sandbox ? 'Mode test, ressources illimitées.' : 'La partie est arrêtée.'}</p>
        <button type="button" class="go" id="resume">Reprendre</button>
        <button type="button" class="alt" id="help">Commandes</button>
        ${play ? '<button type="button" class="alt" id="giveup">Capituler</button>' : ''}
        <button type="button" class="alt" id="restart">Recommencer cette carte</button>
        <button type="button" class="alt" id="quit">Quitter vers le menu</button>
      </div>`,
      true,
    );
    this.on('resume', () => this.resume());
    this.on('help', () =>
      this.help(() => {
        this.close();
        this.pause();
      }),
    );
    if (play)
      this.on('giveup', () => {
        this.resume();
        this.game.surrender();
      });
    this.on('restart', () => this.launch(this.current!.kind, this.current!.config));
    this.on('quit', () => this.menu());
  }

  private resume(): void {
    this.close();
    this.game.setPaused(false);
    this.game.refreshCommands();
  }

  private help(back: () => void): void {
    const k = keyLabel;
    this.show(
      `<div class="card mid" role="dialog" aria-label="Commandes">
        <h1>Commandes</h1>
        <p class="lead">But : détruire le quartier général, les casernes et les arsenaux adverses.</p>
        <dl class="keys">
          <dt>Clic gauche</dt><dd>Choisir une unité ou un bâtiment. Tracer un cadre pour un groupe, double-clic pour toutes les unités du même type.</dd>
          <dt>Clic droit</dt><dd>Aller, attaquer, récolter, aider un chantier ou fixer le ralliement d'un bâtiment. Maj pour enchaîner les ordres.</dd>
          <dt>${k('KeyQ')} ${k('KeyW')} ${k('KeyE')} ${k('KeyR')}<br>${k('KeyA')} ${k('KeyS')} ${k('KeyD')} ${k('KeyF')}<br>${k('KeyZ')} ${k('KeyX')} ${k('KeyC')} ${k('KeyV')}</dt><dd>Les 12 boutons en bas à droite, dans le même ordre que sur ton clavier.</dd>
          <dt>Flèches, molette</dt><dd>Bouger et zoomer. Le bord de l'écran et le clic molette déplacent aussi la vue.</dd>
          <dt>Ctrl + 1 à 9</dt><dd>Enregistrer un groupe (ou Alt + chiffre). Le chiffre seul le rappelle, deux fois pour centrer la vue.</dd>
          <dt>N</dt><dd>À trois camps ou plus : trêves, alliances, dons et signaux aux alliés.</dd>
          <dt>Tab, G, B, H</dt><dd>Sapeur inactif suivant, toute l'armée, toute l'aviation, quartier général.</dd>
          <dt>Au doigt</dt><dd>Toucher une unité la choisit, deux touches rapides prennent toutes celles du même modèle. Toucher la carte donne l'ordre. Glisser déplace la vue, pincer zoome.</dd>
          <dt>Avions</dt><dd>Clic droit sur une cible pour la frapper, ailleurs pour patrouiller. Ils rentrent seuls se réarmer à leur aérodrome, quatre par aérodrome.</dd>
          <dt>Drones</dt><dd>Un pilote frappe à 15 cases, si quelqu'un voit la cible : envoie un drone de reconnaissance au-dessus. Équipes antidrones et antiaériens les abattent.</dd>
          <dt>Brouillage</dt><dd>Cercle rouge : la radio ennemie y est coupée. Les drones y tombent, les robots s'y traînent. La fibre optique et les missiles passent.</dd>
          <dt>Espace</dt><dd>Aller à la dernière alerte.</dd>
          <dt>Échap, I</dt><dd>Annuler ou mettre en pause, afficher les performances.</dd>
        </dl>
        <button type="button" class="go" id="back">Retour</button>
      </div>`,
      true,
    );
    this.on('back', back);
  }

  private end(r: EndReport): void {
    const m = Math.floor(r.tick / TPS / 60);
    const s = String(Math.floor(r.tick / TPS) % 60).padStart(2, '0');
    const title = r.won === null ? 'Fin des combats' : r.won ? 'Victoire' : 'Défaite';
    const lead =
      r.won === null
        ? `${r.winner} ${r.winner.includes(' et ') ? "l'emportent" : "l'emporte"} en ${m} min ${s}.`
        : r.won
          ? r.winner
            ? `Victoire partagée avec ${r.winner} après ${m} min ${s}.`
            : `Le front adverse a cédé après ${m} min ${s}.`
          : r.surrendered
            ? `Tu as capitulé après ${m} min ${s}.`
            : `Notre dernier bastion est tombé après ${m} min ${s}.`;
    this.show(
      `<div class="card mid" role="dialog" aria-label="${title}">
        <h1>${title}</h1><p class="lead">${lead}</p>
        <table><thead><tr><th>Camp</th><th>Formées</th><th>Perdues</th><th>Détruits</th><th>Bâtis</th><th>Acier</th></tr></thead>
        <tbody>${r.rows.map((x) => `<tr><td>${x.name}</td><td>${x.trained}</td><td>${x.losses}</td><td>${x.kills}</td><td>${x.built}</td><td>${x.steel}</td></tr>`).join('')}</tbody></table>
        ${r.early ? '<button type="button" class="go" id="stay">Observer la suite</button>' : ''}
        <button type="button" class="${r.early ? 'alt' : 'go'}" id="again">Rejouer cette carte</button>
        <button type="button" class="alt" id="quit">Menu principal</button>
      </div>`,
      true,
    );
    if (r.early)
      this.on('stay', () => {
        this.close();
        this.game.spectate();
      });
    this.on('again', () => this.launch(this.current!.kind, this.current!.config));
    this.on('quit', () => this.menu());
  }
}

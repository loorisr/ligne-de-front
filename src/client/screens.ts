import { TEAM_COLORS } from '../render/palette';
import { ABM_RELOAD, AGES, AGE_PATH, BUILDINGS, FOB_RANGE, ICBM_FLIGHT, PIPE_RANGE, TPS, type AgeId } from '../sim/data';
import { MAP_SIZES } from '../sim/map';
import { Rng } from '../sim/rng';
import type { Difficulty, GameConfig, PlayerSetup } from '../sim/types';
import type { Match } from '../net/match';
import { NATIONS, type Pact } from '../net/salon';
import { eraHint, LEVELS, loadPrefs, PACTS, randomSeed, savePrefs, year } from './choices';
import { credits, SOURCE } from './credits';
import type { EndReport, Game } from './game';
import { esc } from './hud';
import { TOUCH } from './input';
import { keyLabel } from './keys';
import { Multi } from './multi';
import { canExport, clearAuto, exportSave, FullError, importSave, listSaves, parseSave, rawSave, removeSave, writeAuto, writeSave, type ClientSave, type SaveFile, type SaveMeta } from './saves';

export const clock = (tick: number): string => {
  const s = Math.floor(tick / TPS);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const saveTitle = (m: SaveMeta): string => `${AGES.find((a) => a.id === m.age)?.name ?? 'Partie'}, ${clock(m.tick)}`;
const saveDetail = (m: SaveMeta): string =>
  [
    new Date(m.date).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
    m.net ? `à plusieurs, avec ${m.net.was.filter((w, i) => w && i !== m.net!.player).join(' et ')}` : '',
    m.camps > 2 ? `${Number(m.camps)} camps` : '',
    m.net ? '' : (LEVELS.find((l) => l.id === m.level)?.name ?? '').toLowerCase(),
    m.sandbox ? 'mode test' : '',
    m.watch ? 'observation' : '',
    m.auto ? 'enregistrée automatiquement' : '',
  ]
    .filter(Boolean)
    .join(', ');

/** Menu principal, pause, aide et bilan. */
export class Screens {
  private el = document.getElementById('screen')!;
  readonly prefs = loadPrefs();
  private readonly multi = new Multi(this);
  private seed = randomSeed();
  private current: { config: GameConfig; kind: 'play' | 'watch' | 'stress' } | null = null;

  constructor(readonly game: Game) {
    game.onPause = () => this.pause();
    game.onEnd = (r) => this.end(r);
    game.onAutoSave = () => void this.autosave();
    game.onQuickSave = () => {
      if (game.match) return game.over ? undefined : game.match.askSave();
      if (game.canSave)
        this.store(true).then(
          () => game.hud.toast('Partie sauvegardée'),
          (e) => game.hud.toast(this.why(e), true, 6000),
        );
    };
    game.onMatchSave = (file, by) => this.keep(file, by);
  }

  show(html: string, veil: boolean): void {
    this.el.className = veil ? 'veil' : '';
    this.el.innerHTML = html;
  }

  on(id: string, fn: () => void): void {
    document.getElementById(id)!.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.play('click');
      fn();
    });
  }

  /** Enregistre la partie en cours à la demande du joueur. */
  private async store(quick: boolean): Promise<void> {
    writeSave(await this.game.save(), quick);
  }

  private why(e: unknown): string {
    return e instanceof FullError
      ? "Sauvegarde impossible : ce navigateur refuse d'enregistrer ou n'a plus de place. Supprime une ancienne sauvegarde."
      : 'Sauvegarde impossible : le moteur ne répond pas.';
  }

  /** Partie à plusieurs : chacun en garde une copie, et n'importe lequel pourra la reprendre. */
  private keep(file: SaveFile, by: number | null): void {
    const { hud, match } = this.game;
    try {
      if (by === null) return writeAuto(file);
      writeSave(file, true);
      hud.toast(by === match?.player ? 'Partie sauvegardée chez tous les joueurs' : `${file.net!.was[by] || 'Un joueur'} a sauvegardé la partie : tu en as une copie`);
    } catch (e) {
      if (by !== null || !this.autoFailed) hud.toast(this.why(e), true, 6000);
      this.autoFailed ||= by === null;
    }
  }

  /** Ce que la dernière sauvegarde de cette partie retient de notre vue. */
  lastGlance(game: string): ClientSave | undefined {
    try {
      return parseSave(rawSave(listSaves().find((m) => m.game === game)!.id)).client;
    } catch {
      return undefined;
    }
  }

  private autoFailed = false;

  private async autosave(): Promise<void> {
    if (this.game.kind !== 'play' || !this.game.canSave) return;
    try {
      writeAuto(await this.game.save());
    } catch (e) {
      // Prévenir une seule fois : la partie continue.
      if (!this.autoFailed && e instanceof FullError) this.game.hud.toast(this.why(e), true, 6000);
      this.autoFailed = true;
    }
  }

  /** Quitte la partie en cours après l'avoir enregistrée. */
  private leave(then: () => void): void {
    void this.autosave().then(then);
  }

  /** Reprend une sauvegarde. Faux si elle est illisible. */
  private restore(id: string): boolean {
    try {
      const file = parseSave(rawSave(id));
      if (file.net) {
        this.multi.reopen(file);
        return true;
      }
      const config = file.host.world.config;
      this.current = { config, kind: file.kind };
      this.close();
      this.game.start(config, file.kind, file);
      this.game.hud.toast(`Partie reprise à ${clock(file.host.world.tick)}`);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  }

  /** Liste des sauvegardes. `pick` : celle que l'on reprend au salon, parmi les parties à plusieurs. */
  saves(back: () => void, note = '', bad = false, pick?: (file: SaveFile) => void): void {
    const list = listSaves().filter((m) => !pick || m.net);
    this.show(
      `<div class="card mid" role="dialog" aria-label="Charger une partie">
        <h1>Sauvegardes</h1>
        <p class="lead">${list.length ? 'Elles restent dans ce navigateur. Un fichier exporté peut être rouvert sur un autre appareil.' : 'Aucune sauvegarde pour le moment. Ta partie en cours est enregistrée toute seule toutes les 90 secondes.'}${pick ? ' Une partie à plusieurs est gardée chez chaque joueur : un seul suffit pour la reprendre.' : ''}</p>
        <div id="saves">${list
          .map(
            (m) => `<article data-id="${esc(m.id)}"><p><b>${esc(saveTitle(m))}</b><small>${esc(saveDetail(m))}</small></p>
              <div class="acts"><button type="button" class="yes" data-act="load">${pick ? 'Choisir' : 'Charger'}</button><button type="button" data-act="export" hidden>Exporter</button><button type="button" data-act="remove">Supprimer</button></div></article>`,
          )
          .join('')}</div>
        <p class="note${bad ? ' bad' : ''}" id="save-note" role="status">${esc(note)}</p>
        <label class="alt file"><input type="file" id="import" accept=".json,application/json">Importer un fichier</label>
        <button type="button" class="go" id="back">Retour</button>
      </div>`,
      true,
    );
    // L'export n'apparaît que si cette page a le droit de proposer un fichier.
    void canExport().then((ok) => {
      for (const b of document.querySelectorAll<HTMLElement>('[data-act=export]')) b.hidden = !ok;
    });
    const say = (text: string, wrong = false): void => {
      const n = document.getElementById('save-note');
      if (!n) return;
      n.textContent = text;
      n.className = wrong ? 'note bad' : 'note';
    };
    document.getElementById('saves')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const id = b?.closest<HTMLElement>('article')?.dataset.id;
      if (!b || !id) return;
      this.game.audio.unlock();
      this.game.audio.play('click');
      const broken = 'Sauvegarde illisible : elle est abîmée ou vient d’une autre version du jeu.';
      if (b.dataset.act === 'load' && pick) {
        try {
          pick(parseSave(rawSave(id)));
        } catch (err) {
          console.error(err);
          say(broken, true);
        }
      } else if (b.dataset.act === 'load') {
        this.leave(() => {
          if (!this.restore(id)) say(broken, true);
        });
      } else if (b.dataset.act === 'export') {
        void exportSave(id).then((ok) => say(ok ? 'Fichier enregistré.' : "Le fichier n'a pas été enregistré.", !ok));
      } else if (b.classList.contains('no')) {
        removeSave(id);
        this.saves(back, 'Sauvegarde supprimée.', false, pick);
      } else {
        b.classList.add('no');
        b.textContent = 'Confirmer ?';
        setTimeout(() => {
          b.classList.remove('no');
          b.textContent = 'Supprimer';
        }, 3500);
      }
    });
    const input = document.getElementById('import') as HTMLInputElement;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        importSave(await file.text());
        this.saves(back, 'Sauvegarde importée.', false, pick);
      } catch (e) {
        say(e instanceof FullError ? this.why(e) : "Ce fichier n'est pas une sauvegarde du jeu, ou il est abîmé.", true);
        input.value = '';
      }
    });
    this.on('back', back);
  }

  close(): void {
    this.el.innerHTML = '';
    this.el.className = '';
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
    const last = listSaves().find((m) => m.auto || m.net);
    this.show(
      `<main class="card side">
        <h1>Ligne de front</h1>
        <p class="lead">Des tranchées de 1914 aux drones d'aujourd'hui. Bâtis ta base, modernise ton armée, perce le front.</p>
        ${last ? `<button type="button" class="alt last" id="last"><b>Reprendre ta partie${last.net ? ' à plusieurs' : ''}</b><small>${esc(saveTitle(last))}</small></button>` : ''}
        <button type="button" class="alt last" id="multi"><b>Jouer à plusieurs</b><small>De 2 à 4 joueurs, chacun sur son appareil</small></button>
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
        <label class="check" id="icbm-field"><input type="checkbox" id="icbm"${this.prefs.icbm ? ' checked' : ''}><span><b>Missiles intercontinentaux</b><small>Un silo par camp, annoncé à tous. Dès la Guerre froide.</small></span></label>
        <label class="check"><input type="checkbox" id="sandbox"${this.prefs.sandbox ? ' checked' : ''}><span><b>Mode test</b><small>Ressources illimitées et construction immédiate, pour toi seul.</small></span></label>
        <button type="button" class="go" id="play">Commencer</button>
        <div class="pair">
          <button type="button" class="alt" id="load">Sauvegardes</button>
          <button type="button" class="alt" id="help">Commandes</button>
        </div>
        <div class="pair">
          <button type="button" class="alt" id="watch">Observer les IA</button>
          <button type="button" class="alt" id="stress">Test à 1 000 unités</button>
        </div>
        <p class="legal">Logiciel libre, licence AGPL v3. <a href="${SOURCE}" target="_blank" rel="noopener">Code source</a> <button type="button" id="credits">Crédits et licences</button></p>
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
    const doom = document.getElementById('icbm') as HTMLInputElement;
    doom.addEventListener('change', () => (this.prefs.icbm = doom.checked));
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
      savePrefs(this.prefs);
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
    this.on('multi', () => this.multi.door());
    this.on('help', () => this.help(() => this.menu()));
    this.on('credits', () => this.credits());
    this.on('load', () => this.saves(() => this.menu()));
    if (last)
      this.on('last', () => {
        if (!this.restore(last.id)) this.saves(() => this.menu(), 'Cette sauvegarde est illisible.', true);
      });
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
    return { seed: this.seed, size: MAP_SIZES[camps], ages: [this.prefs.from, this.prefs.to], players, diplomacy: pact === 'free', sandbox: human && this.prefs.sandbox, icbm: this.prefs.icbm && this.prefs.to >= 3 };
  }

  private syncMenu(): void {
    const { level, color, camps, pact, from, to } = this.prefs;
    for (const [id, v] of Object.entries({ from, to, levels: level, colors: color, camps, pacts: pact })) {
      for (const b of document.querySelectorAll<HTMLElement>(`#${id} button`)) b.setAttribute('aria-pressed', String(b.dataset.v === String(v)));
    }
    document.getElementById('pact-field')!.hidden = camps < 3;
    document.getElementById('icbm-field')!.hidden = to < 3;
    document.getElementById('pact-hint')!.textContent = PACTS.find((p) => p.id === pact)!.hint(camps);
    document.getElementById('era-hint')!.textContent = eraHint(from, to);
    document.getElementById('level-hint')!.textContent = LEVELS.find((l) => l.id === this.prefs.level)!.hint;
  }

  launch(kind: 'play' | 'watch' | 'stress', config: GameConfig): void {
    this.current = { config, kind };
    this.close();
    this.game.start(config, kind);
  }

  /** Partie lancée depuis un salon. */
  launchMatch(m: Match, glance?: ClientSave): void {
    this.current = { config: m.start.config, kind: 'play' };
    this.close();
    this.game.audio.play('ready');
    this.game.start(m.start.config, 'play', undefined, m, glance);
  }

  /** Suit le lien d'une invitation. Faux s'il n'y en a pas. */
  invited(): boolean {
    const code = Multi.invited();
    if (code) this.multi.enter(code, false);
    return code !== null;
  }

  /** Menu d'une partie à plusieurs, qui continue pendant ce temps. */
  private matchMenu(m: Match): void {
    const play = this.game.kind === 'play';
    this.show(
      `<div class="card mid" role="dialog" aria-label="Menu">
        <h1>Menu</h1>
        <p class="lead">${m.paused ? 'La partie est en pause pour tous.' : 'La partie continue pendant ce temps.'}</p>
        <button type="button" class="go" id="resume">Revenir à la partie</button>
        <button type="button" class="alt" id="hold-all">${m.paused ? 'Reprendre pour tous' : 'Mettre en pause pour tous'}</button>
        ${play ? '<button type="button" class="alt" id="save">Sauvegarder pour tous</button>' : ''}
        <button type="button" class="alt" id="help">Commandes</button>
        ${play ? '<button type="button" class="alt" id="giveup">Capituler</button>' : ''}
        <button type="button" class="alt" id="quit">Quitter la partie</button>
        <p class="note" id="menu-note" role="status"></p>
      </div>`,
      true,
    );
    this.on('resume', () => this.resume());
    this.on('hold-all', () => {
      m.setPaused(!m.paused);
      this.resume();
    });
    this.on('help', () =>
      this.help(() => {
        this.close();
        this.pause();
      }),
    );
    // Un geste sans retour, sur un petit écran : à confirmer.
    const sure = (id: string, text: string, note: string, act: () => void): void => {
      this.on(id, () => {
        const b = document.getElementById(id)!;
        if (b.classList.contains('sure')) return act();
        for (const x of document.querySelectorAll('.alt.sure')) x.classList.remove('sure');
        b.classList.add('sure');
        b.textContent = text;
        document.getElementById('menu-note')!.textContent = note;
      });
    };
    if (play)
      this.on('save', () => {
        m.askSave();
        this.resume();
      });
    if (play)
      sure('giveup', 'Confirmer la capitulation', 'Ton camp sera détruit et tu pourras regarder la suite.', () => {
        this.resume();
        this.game.surrender();
      });
    sure('quit', 'Confirmer le départ', play ? "L'ordinateur prendra ta place. Tu pourras la reprendre depuis le salon." : 'Tu retrouveras le salon.', () => this.multi.back());
  }

  pause(): void {
    if (this.el.innerHTML) {
      // Échap referme aussi le menu de pause.
      if (document.getElementById('resume')) this.resume();
      return;
    }
    this.game.setPaused(true);
    this.game.refreshCommands();
    if (this.multi.match) return this.matchMenu(this.multi.match);
    const play = this.game.kind === 'play';
    this.show(
      `<div class="card mid" role="dialog" aria-label="Pause">
        <h1>Pause</h1>
        <p class="lead">Carte n° ${this.current?.config.seed ?? ''}. ${play && this.current?.config.sandbox ? 'Mode test, ressources illimitées.' : 'La partie est arrêtée.'}</p>
        <button type="button" class="go" id="resume">Reprendre</button>
        <div class="pair">
          <button type="button" class="alt" id="save">Sauvegarder</button>
          <button type="button" class="alt" id="load">Charger</button>
        </div>
        <button type="button" class="alt" id="help">Commandes</button>
        ${play ? '<button type="button" class="alt" id="giveup">Capituler</button>' : ''}
        <button type="button" class="alt" id="restart">Recommencer cette carte</button>
        <button type="button" class="alt" id="quit">Quitter vers le menu</button>
      </div>`,
      true,
    );
    this.on('resume', () => this.resume());
    const again = (): void => {
      this.close();
      this.pause();
    };
    this.on('help', () => this.help(again));
    this.on('load', () => this.saves(again));
    const save = document.getElementById('save') as HTMLButtonElement;
    save.disabled = !this.game.canSave;
    this.on('save', () => {
      save.disabled = true;
      this.store(false).then(
        () => (save.textContent = 'Partie sauvegardée'),
        (e) => {
          save.textContent = 'Échec de la sauvegarde';
          document.querySelector('#screen .lead')!.textContent = this.why(e);
        },
      );
    });
    if (play)
      this.on('giveup', () => {
        this.resume();
        this.game.surrender();
      });
    this.on('restart', () => this.leave(() => this.launch(this.current!.kind, this.current!.config)));
    this.on('quit', () => this.leave(() => this.menu()));
  }

  private resume(): void {
    this.close();
    this.game.setPaused(false);
    this.game.refreshCommands();
  }

  credits(): void {
    this.show(
      `<div class="card mid credits" role="dialog" aria-label="Crédits et licences">
        <h1>Crédits</h1>${credits()}
        <button type="button" class="go" id="back">Retour</button>
      </div>`,
      true,
    );
    this.on('back', () => this.menu());
  }

  private help(back: () => void): void {
    const k = keyLabel;
    const keyboard: [string, string][] = [
      ['Clic gauche', 'Choisir une unité ou un bâtiment. Tracer un cadre pour un groupe, double-clic pour toutes les unités du même type.'],
      ['Clic droit', "Aller, attaquer, récolter, aider un chantier ou fixer le ralliement d'un bâtiment. Maj pour enchaîner les ordres."],
      [
        ['QWER', 'ASDF', 'ZXCV'].map((row) => [...row].map((c) => k(`Key${c}`)).join(' ')).join('<br>'),
        'Les 12 boutons en bas à droite, dans le même ordre que sur ton clavier.',
      ],
      ['Flèches, molette', "Bouger et zoomer. Le bord de l'écran et le clic molette déplacent aussi la vue."],
      ['Ctrl + 1 à 9', 'Enregistrer un groupe (ou Alt + chiffre). Le chiffre seul le rappelle, deux fois pour centrer la vue.'],
      ['Tab, G, B, H', "Sapeur inactif suivant, toute l'armée, toute l'aviation, quartier général."],
      ['N', 'À trois camps ou plus : trêves, alliances, échanges, tributs et signaux aux alliés.'],
      ['Suppr', 'Supprimer les unités choisies ou démolir un bâtiment. Une seconde pression confirme.'],
      ['Espace', 'Aller à la dernière alerte.'],
      ['Échap, I', 'Annuler ou mettre en pause, afficher les performances.'],
    ];
    const fingers: [string, string][] = [
      ['Toucher', "Une unité : la choisir. Deux fois : toutes celles du même modèle. La carte : donner l'ordre."],
      ['Glisser, pincer', 'Déplacer la vue, zoomer.'],
      ['Fermer', "Vide la sélection. Les boutons du bas donnent alors l'armée, l'aviation et le quartier général."],
      ['Supprimer', 'Retire les unités choisies. Un second toucher confirme.'],
      ['Diplomatie', 'À trois camps ou plus : trêves, alliances, échanges, tributs et signaux aux alliés.'],
    ];
    const rules: [string, string][] = [
      ['Sauvegarde', `Menu, puis Sauvegarder${TOUCH ? '' : ' (ou Ctrl + S)'}. La partie est aussi enregistrée toute seule toutes les 90 secondes et quand tu la quittes.`],
      ['À plusieurs', "Un salon s'ouvre depuis le menu principal : envoie le lien ou le code. En partie, ouvrir le menu n'arrête pas les autres ; il propose une pause pour tous. Un joueur parti est remplacé par l'ordinateur jusqu'à son retour : il lui suffit de rouvrir le lien."],
      ['Partie à reprendre', "À plusieurs, sauvegarder garde une copie chez chaque joueur. Un autre jour, l'un de vous la charge : un salon s'ouvre, et chacun y retrouve sa place."],
      ['Messages', `${TOUCH ? 'Bouton « Message » en haut' : 'Entrée'} : une phrase toute prête ou quelques mots, à tous ou aux alliés seulement.`],
      ['Aviation', `${TOUCH ? 'Touche' : 'Clic droit sur'} une cible pour la frapper, ailleurs pour patrouiller. Les appareils rentrent seuls se réarmer et faire le plein, quatre par base.`],
      ['Aérodrome, héliport', `Chacun a son réservoir. À ${PIPE_RANGE} cases ou moins d'un derrick ou d'une raffinerie, un tuyau le remplit ; plus loin, ce sont les camions-citernes. À sec, les appareils restent au sol.`],
      ['Carburant', "Barre jaune : ce qu'il reste au réservoir. Chaque plein prend du pétrole : dans le réservoir de la base pour un appareil, dans ta réserve pour un véhicule."],
      ['Véhicules', "Dès 1936, ils font le plein près du quartier général, d'un dépôt, d'un arsenal ou d'une raffinerie. Goutte orange : presque à sec. Un véhicule en panne se traîne, mais tire encore."],
      ['Camions-citernes', `Sans ordre, ils servent les véhicules à court et rentrent se remplir. À l'arrière, ils livrent aussi les bases sans derrick ; au front, ils se remplissent à la base avancée. ${TOUCH ? 'Touche' : 'Clic droit sur'} une base pour la livrer en priorité. Ils explosent.`],
      ['Base avancée', `À bâtir près du front. Les véhicules arrêtés à moins de ${FOB_RANGE} cases y font le plein, et sont réparés s'ils ne tirent pas. Il lui faut du carburant et des pièces : choisis-la pour former un camion de pièces, qui ira les chercher seul à l'arsenal.`],
      ['Courant', "Éclair en haut : demandé / produit. S'il en manque, les derniers bâtiments construits s'éteignent. S'il en reste, l'arsenal va plus vite."],
      ['Améliorations', "Boutons marqués I, II ou III au quartier général, à la caserne et à l'arsenal. Elles valent pour toute l'armée, présente et à venir."],
      ['Marché', "Vends ou achète du pétrole et engage des volontaires. Le cours est le même pour tous les camps : chaque vente le fait baisser, chaque achat le fait monter, puis il revient lentement à la normale."],
      ['Camions marchands', `Dix au plus. Ils partent seuls charger chez un partenaire, sinon au poste frontière le plus proche. ${TOUCH ? 'Touche' : 'Clic droit sur'} un marché en paix avec toi ou un poste frontière pour choisir la route : plus elle est longue, plus elle rapporte, et un marché partenaire paie un tiers de plus. L'ennemi qui en détruit un empoche une part du chargement : escorte-les, et coupe ses routes.`],
      ['Négociation', "À trois camps ou plus. « Négocier » ajoute de l'acier ou du pétrole, donné ou demandé, à une trêve, une alliance, un échange ou un appel à la guerre contre un autre camp. L'ordinateur peut répondre par une autre offre. Rompre un accord se sait, et se paie."],
      ['Espion', `Formé à la caserne, deux au plus. ${TOUCH ? 'Touche' : 'Clic droit sur'} un bâtiment ennemi pour y entrer : tu vois ce qui s'y prépare, puis tu peux saboter ou voler. Évite les sapeurs, les tireurs d'élite, les autres espions et les abords du quartier général.`],
      ['Transport de troupes', `Semi-chenillé, blindés légers et hélicoptère de transport emmènent quatre à huit soldats à pied. ${TOUCH ? 'Choisis les soldats, « Embarquer », puis touche le véhicule.' : 'Choisis les soldats, puis clic droit sur le véhicule.'} Ils descendent seuls au contact pendant une marche d'attaque, ou là où tu les déposes.`],
      ['Bâtiment saboté', "Flamme orange : tout y est à l'arrêt. Un sapeur le remet en marche plus vite."],
      ['Satellites', "Une station en met un en orbite : observation, navigation ou communications. Celui d'observation photographie une bande entière de la carte. Une bande rouge annonce un passage ennemi : bouge tes troupes, ou abats le satellite depuis la rampe de missiles."],
      ['Missiles, cyberattaque', 'Choisis la rampe ou le datacenter, puis le point visé, sur la carte ou la mini-carte. Une cyberattaque coupe le courant ennemi pendant 20 secondes : éclair vert.'],
      ['Missile intercontinental', `Seulement si la case est cochée au menu. Un silo par camp : son chantier, sa place et l'instant où il est armé sont connus de tous. Vise un point exploré, puis ${TOUCH ? 'touche' : 'clique'} encore dans la zone pour tirer. L'impact vient ${ICBM_FLIGHT / TPS} secondes plus tard : tout le monde voit le cercle rouge et peut évacuer, ou riposter. La zone reste dangereuse une minute, sauf pour les robots. Tirer sans avoir été visé rompt tous tes accords.`],
      ['Batterie antimissile', `Deux au plus. Chacune arrête un missile qui vise à moins de ${BUILDINGS.abm.shield} cases d'elle, puis recharge ${ABM_RELOAD / TPS} secondes. Il lui faut du courant.`],
      ['Mines', "Invisibles pour l'ennemi tant qu'il n'est pas tout près. Un sapeur les désamorce en marchant dessus."],
      ['Leurres', "L'arsenal fabrique de faux chars, les sapeurs de fausses batteries. L'ennemi les prend pour des vrais, jusqu'à ce qu'un de ses soldats s'approche à quatre cases. Avions, drones et satellites s'y trompent, sauf si un datacenter analyse les photographies. Un œil clignote au-dessus d'un leurre reconnu."],
      ['Drones', "Un pilote frappe à 15 cases, si quelqu'un voit la cible : envoie un drone de reconnaissance au-dessus. Équipes antidrones et antiaériens les abattent."],
      ['Brouillage', "Cercle rouge : la radio ennemie y est coupée. Les drones y tombent, les robots s'y traînent. La fibre optique et les missiles passent. Un datacenter aide aussi tes drones à finir leur course."],
    ];
    this.show(
      `<div class="card mid" role="dialog" aria-label="Commandes">
        <h1>Commandes</h1>
        <p class="lead">But : détruire le quartier général, les casernes et les arsenaux adverses.</p>
        <dl class="keys">${[...(TOUCH ? fingers : keyboard), ...rules].map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>
        <button type="button" class="go" id="back">Retour</button>
      </div>`,
      true,
    );
    this.on('back', back);
  }

  private end(r: EndReport): void {
    const net = this.multi.match !== null;
    clearAuto(this.game.id);
    this.multi.tear();
    const m = Math.floor(r.tick / TPS / 60);
    const s = String(Math.floor(r.tick / TPS) % 60).padStart(2, '0');
    const title = r.nobody ? 'Match nul' : r.won === null ? 'Fin des combats' : r.won ? 'Victoire' : 'Défaite';
    const lead = r.nobody
      ? `Tous les camps sont tombés en même temps, après ${m} min ${s}. Personne ne l'emporte.`
      : r.won === null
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
        <h1>${title}</h1><p class="lead">${esc(lead)}</p>
        <table><thead><tr><th>Camp</th><th>Formées</th><th>Perdues</th><th>Détruits</th><th>Bâtis</th><th>Acier</th></tr></thead>
        <tbody>${r.rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.trained}</td><td>${x.losses}</td><td>${x.kills}</td><td>${x.built}</td><td>${x.steel}</td></tr>`).join('')}</tbody></table>
        ${r.early ? '<button type="button" class="go" id="stay">Observer la suite</button>' : ''}
        <button type="button" class="${r.early ? 'alt' : 'go'}" id="again">${net ? 'Retour au salon' : 'Rejouer cette carte'}</button>
        <button type="button" class="alt" id="quit">Menu principal</button>
      </div>`,
      true,
    );
    if (r.early)
      this.on('stay', () => {
        this.close();
        this.game.spectate();
      });
    this.on('again', () => (net ? this.multi.back() : this.launch(this.current!.kind, this.current!.config)));
    this.on('quit', () => {
      if (net) this.multi.leave();
      this.menu();
    });
  }
}

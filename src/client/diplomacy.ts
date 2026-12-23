import { temperOf, type Temper } from '../ai/diplomat';
import { TEAM_COLORS } from '../render/palette';
import { AGES, TPS } from '../sim/data';
import { NOTICE_TICKS, RENEW_TICKS, TRUCE_TICKS } from '../sim/diplomacy';
import type { DiploState } from '../sim/snapshot';
import type { Command, GameConfig, OfferKind, SayLine, SignalKind, SimEvent } from '../sim/types';
import { esc, morph } from './hud';

const TEMPERS: Record<Temper, string> = { loyal: 'Caractère loyal', shrewd: 'Caractère opportuniste', fierce: 'Caractère belliqueux' };

const LINES: Record<SayLine, string> = {
  thanks: 'Ce geste ne sera pas oublié.',
  grudge: 'Après vos attaques ? Jamais.',
  target: 'Vos terres nous intéressent davantage.',
  friend: 'Vous combattez notre allié.',
  strong: "Nous n'avons rien à y gagner.",
  notNow: "Pas pour l'instant.",
  coming: 'Nos troupes arrivent.',
  busy: "Nos forces sont trop faibles pour l'instant.",
  marching: 'Nous marchons sur cette cible.',
  poor: 'Nos réserves sont vides.',
  sent: "Un convoi d'acier est en route.",
};

const OFFER: Record<OfferKind, string> = { truce: 'une trêve', ally: 'une alliance' };
const clock = (ticks: number): string => {
  const s = Math.ceil(ticks / TPS);
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`;
};
const $ = (id: string): HTMLElement => document.getElementById(id)!;

export interface DiploNews {
  text: string;
  bad: boolean;
  sound: 'alert' | 'ready' | 'deny' | 'click';
}

/** Panneau de diplomatie et dépêches. Dépend seulement de ce que le moteur montre au joueur. */
export class DiploPanel {
  state: DiploState | null = null;
  onCommand: (c: Command) => void = () => {};
  onSignal: (kind: SignalKind) => void = () => {};
  open = false;
  private config!: GameConfig;
  private me = -1;
  private tick = 0;
  private stateTick = 0;
  private log: { tick: number; text: string }[] = [];
  private keys = { panel: '', dispatch: '' };

  constructor() {
    for (const id of ['diplo', 'dispatch']) {
      $(id).addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
        if (!b) return;
        const to = Number(b.dataset.to);
        const act = b.dataset.act;
        if (act === 'close') this.toggle(false);
        else if (act === 'open') this.toggle(true);
        else if (act === 'signal') this.onSignal(b.dataset.kind as SignalKind);
        else if (act === 'gift') this.onCommand({ t: 'gift', to, steel: Number(b.dataset.steel ?? 0), oil: Number(b.dataset.oil ?? 0) });
        else if (act) this.onCommand({ t: 'diplo', to, act: act as OfferKind });
      });
    }
    $('diplo-btn').addEventListener('click', () => this.toggle());
  }

  load(config: GameConfig, me: number, shown: boolean): void {
    this.config = config;
    this.me = me;
    this.state = null;
    this.log = [];
    this.keys = { panel: '', dispatch: '' };
    const btn = $('diplo-btn');
    btn.hidden = !shown || config.players.length < 3;
    this.toggle(false);
    this.draw();
  }

  /** Le joueur éliminé continue en spectateur. */
  watch(): void {
    this.me = -1;
  }

  get available(): boolean {
    return !$('diplo-btn').hidden;
  }

  toggle(v = !this.open): void {
    this.open = v && this.available;
    $('diplo').hidden = !this.open;
    $('diplo-btn').setAttribute('aria-pressed', String(this.open));
    this.draw();
  }

  name(p: number): string {
    return this.config.players[p].name;
  }

  hasAllies(): boolean {
    const s = this.state;
    return s !== null && this.me >= 0 && s.relations[this.me].some((r, i) => r === 'ally' && i !== this.me && !s.defeated[i]);
  }

  update(state: DiploState | null, tick: number): void {
    this.tick = tick;
    if (state) {
      this.state = state;
      this.stateTick = tick;
    }
    this.draw();
  }

  /** Traduit un événement en dépêche. Renvoie null s'il ne concerne pas la diplomatie. */
  news(e: SimEvent, all: SimEvent[]): DiploNews | null {
    const { me } = this;
    if (this.config.players.length < 3) return null;
    const say = (text: string, bad = false, sound: DiploNews['sound'] = 'click'): DiploNews => {
      this.log.unshift({ tick: this.tick, text });
      this.log.length = Math.min(this.log.length, 5);
      return { text, bad, sound };
    };
    switch (e.t) {
      case 'offer':
        return e.to === me ? say(`${this.name(e.from)} te propose ${OFFER[e.kind]}`, false, 'ready') : null;
      case 'refused':
        if (e.to !== me) return null;
        // Le refus et sa raison ne font qu'un message.
        for (const r of all) if (r.t === 'say' && r.from === e.from && r.to === me) return say(`${this.name(e.from)} refuse ${OFFER[e.kind]} : « ${LINES[r.line]} »`, false, 'deny');
        return say(`${this.name(e.from)} refuse ${OFFER[e.kind]}`, false, 'deny');
      case 'say':
        if (e.to !== me || all.some((r) => r.t === 'refused' && r.from === e.from && r.to === me)) return null;
        return say(`${this.name(e.from)} : « ${LINES[e.line]} »`);
      case 'gift':
        if (e.to === me) return say(`${this.name(e.from)} t'envoie ${[e.steel && `${e.steel} acier`, e.oil && `${e.oil} pétrole`].filter(Boolean).join(' et ')}`, false, 'ready');
        return null;
      case 'breach': {
        const pact = e.was === 'ally' ? "l'alliance" : 'la trêve';
        if (e.from === me) return say(`Tu romps avec ${this.name(e.to)} : combats dans ${NOTICE_TICKS / TPS} s`, true, 'alert');
        if (e.to === me) return say(`${this.name(e.from)} rompt ${pact} ! Combats dans ${NOTICE_TICKS / TPS} s`, true, 'alert');
        return say(`${this.name(e.from)} rompt ${pact} avec ${this.name(e.to)}`);
      }
      case 'relation': {
        const other = e.a === me ? e.b : e.b === me ? e.a : -1;
        if (other >= 0) {
          const n = this.name(other);
          if (e.now === 'ally') return say(`Alliance conclue avec ${n} : vous partagez la vue et la victoire`, false, 'ready');
          if (e.now === 'neutral') return say(`Trêve de ${TRUCE_TICKS / TPS / 60} minutes avec ${n}`, false, 'ready');
          return say(`${n} et toi êtes de nouveau en guerre`, true, 'alert');
        }
        const pair = `${this.name(e.a)} et ${this.name(e.b)}`;
        return say(e.now === 'ally' ? `${pair} s'allient` : e.now === 'neutral' ? `Trêve entre ${pair}` : `${pair} reprennent la guerre`);
      }
      case 'signal': {
        if (e.from === me) return null;
        const what = { help: "demande de l'aide", attack: 'désigne une cible', steel: "demande de l'acier" }[e.kind];
        return say(`${this.name(e.from)} ${what}`, e.kind === 'help', e.kind === 'help' ? 'alert' : 'click');
      }
      case 'defeat':
        return e.player === me ? null : say(`${this.name(e.player)} est hors de combat`, false, 'ready');
      default:
        return null;
    }
  }

  // ------------------------------------------------------------------ affichage

  private draw(): void {
    if (!this.config) return;
    const s = this.state;
    const incoming = s ? s.offers.filter((o) => o.to === this.me) : [];
    const btn = $('diplo-btn');
    const label = `${this.config.diplomacy ? 'Diplomatie' : 'Camps'}${incoming.length > 0 ? ` (${incoming.length})` : ''}`;
    if (btn.textContent !== label) btn.textContent = label;
    btn.classList.toggle('call', incoming.length > 0);

    const first = !this.open && this.available ? incoming[0] : undefined;
    this.put('dispatch', first ? this.offerBox(first.from, first.kind, first.left, true) : '');
    $('dispatch').hidden = !first;
    if (this.open) this.put('panel', this.panel());
  }

  private put(which: 'panel' | 'dispatch', html: string): void {
    if (this.keys[which] === html) return;
    this.keys[which] = html;
    const next = document.createElement('div');
    next.innerHTML = html;
    morph($(which === 'panel' ? 'diplo' : 'dispatch'), next);
  }

  private flag(p: number): string {
    return `<i class="flag" style="background:${TEAM_COLORS[this.config.players[p].color % TEAM_COLORS.length].css}"></i>`;
  }

  private button(act: string, to: number, text: string, extra = '', cls = ''): string {
    return `<button type="button" class="${cls}" data-act="${act}" data-to="${to}" ${extra}>${esc(text)}</button>`;
  }

  private offerBox(from: number, kind: OfferKind, left: number, more: boolean): string {
    const t = Math.max(0, left - (this.tick - this.stateTick));
    return (
      `<div class="offer"><p>${this.flag(from)}<b>${esc(this.name(from))}</b> te propose ${OFFER[kind]} (${clock(t)})</p>` +
      `<div class="acts">${this.button(kind, from, 'Accepter', '', 'yes')}${this.button('refuse', from, 'Refuser')}${more ? this.button('open', from, 'Voir') : ''}</div></div>`
    );
  }

  private panel(): string {
    const s = this.state;
    const head = `<header><h2>${this.config.diplomacy ? 'Diplomatie' : 'Camps'}</h2><button type="button" data-act="close">Fermer</button></header>`;
    if (!s) return head;
    const top = Math.max(1, ...s.power);
    const order = this.config.players.map((_, i) => i).filter((p) => p !== this.me);
    order.sort((a, b) => Number(s.defeated[a]) - Number(s.defeated[b]) || a - b);
    const rows = order.map((p) => this.row(s, p, top)).join('');
    const signals =
      this.hasAllies()
        ? `<section><h3>Signaux aux alliés</h3><div class="acts">` +
          `<button type="button" data-act="signal" data-kind="attack">Désigner une cible</button>` +
          `<button type="button" data-act="signal" data-kind="help">Appeler à l'aide</button>` +
          `<button type="button" data-act="signal" data-kind="steel">Demander de l'acier</button></div></section>`
        : '';
    const log = this.log.length
      ? `<section><h3>Dernières dépêches</h3>${this.log
          .map((l) => `<p class="log"><time>${Math.floor(l.tick / TPS / 60)}:${String(Math.floor(l.tick / TPS) % 60).padStart(2, '0')}</time>${esc(l.text)}</p>`)
          .join('')}</section>`
      : '';
    return head + signals + rows + log;
  }

  private row(s: DiploState, p: number, top: number): string {
    const setup = this.config.players[p];
    const { me } = this;
    const gone = s.defeated[p];
    const passed = this.tick - this.stateTick;
    const rel = me >= 0 && p !== me ? s.relations[me][p] : null;
    const warIn = rel ? Math.max(0, s.warIn[me][p] - passed) : 0;
    const truce = rel ? Math.max(0, s.truceLeft[me][p] - passed) : 0;
    const state = gone
      ? 'Hors de combat'
      : rel === null
        ? ''
        : warIn > 0
          ? `Guerre dans ${clock(warIn)}`
          : rel === 'ally'
            ? 'Alliance'
            : rel === 'neutral'
              ? `Trêve, ${clock(truce)}`
              : 'En guerre';
    const cls = gone ? 'gone' : warIn > 0 ? 'enemy' : (rel ?? '');
    const facts: string[] = [];
    if (setup.ai && this.config.diplomacy) facts.push(TEMPERS[temperOf(this.config.seed, p)]);
    if (!gone && (this.config.ages?.[1] ?? 1) > 1) facts.push(AGES[s.ages[p] - 1].years);
    const others = (r: string): string[] => this.config.players.flatMap((_, q) => (q !== p && q !== me && !s.defeated[q] && s.relations[p][q] === r ? [this.name(q)] : []));
    if (!gone) {
      const allies = others('ally');
      const calm = others('neutral');
      if (allies.length) facts.push(`alliance avec ${allies.join(' et ')}`);
      if (calm.length) facts.push(`trêve avec ${calm.join(' et ')}`);
    }
    let html =
      `<article class="${gone ? 'gone' : ''}"><div class="who">${this.flag(p)}<b>${esc(this.name(p))}</b><em class="${cls}">${esc(state)}</em></div>` +
      `<div class="power" data-tip="Puissance, connue de tous : valeur de l'armée et de la base.${me >= 0 ? ' Le trait rouge marque la tienne.' : ''}"><i style="width:${Math.round((s.power[p] / top) * 100)}%"></i>${me >= 0 ? `<s style="left:${Math.round((s.power[me] / top) * 100)}%"></s>` : ''}</div>` +
      (facts.length ? `<p>${esc(facts.join(', '))}</p>` : '');
    if (!gone && rel !== null) html += this.actions(s, p, rel, warIn, truce);
    return html + '</article>';
  }

  private actions(s: DiploState, p: number, rel: string, warIn: number, truce: number): string {
    const { me } = this;
    const free = this.config.diplomacy === true;
    const incoming = s.offers.find((o) => o.from === p && o.to === me);
    const sent = s.offers.find((o) => o.from === me && o.to === p);
    let html = '';
    if (incoming) html += this.offerBox(p, incoming.kind, incoming.left, false);
    const acts: string[] = [];
    const tips = {
      truce: `data-tip="${TRUCE_TICKS / TPS / 60} minutes sans combat, puis la guerre reprend"`,
      ally: 'data-tip="Vue partagée, soins, réparations et victoire commune"',
      war: `data-tip="Les combats reprennent après ${NOTICE_TICKS / TPS} s. Tous les camps se méfieront de toi."`,
    };
    if (free) {
      if (sent) acts.push(this.button('withdraw', p, `Retirer l'offre (${sent.kind === 'ally' ? 'alliance' : 'trêve'})`));
      else if (rel !== 'ally' || warIn > 0) {
        const truceOk = rel === 'enemy' || (rel === 'neutral' && warIn === 0 && truce < RENEW_TICKS);
        if (truceOk && incoming?.kind !== 'truce') acts.push(this.button('truce', p, rel === 'enemy' ? 'Proposer une trêve' : 'Prolonger la trêve', tips.truce));
        if (rel !== 'ally' && this.allyPossible(s, p) && incoming?.kind !== 'ally') acts.push(this.button('ally', p, 'Proposer une alliance', tips.ally));
      }
      if (rel !== 'enemy' && warIn === 0) acts.push(this.button('war', p, rel === 'ally' ? "Rompre l'alliance" : 'Rompre la trêve', tips.war, 'no'));
    }
    const gifts =
      free || rel === 'ally'
        ? [this.button('gift', p, 'Donner 100 acier', 'data-steel="100"'), this.button('gift', p, 'Donner 50 pétrole', 'data-oil="50"')]
        : [];
    for (const list of [acts, gifts]) if (list.length) html += `<div class="acts">${list.join('')}</div>`;
    return html;
  }

  /** Même règle que le moteur : il doit rester un adversaire à quelqu'un. */
  private allyPossible(s: DiploState, p: number): boolean {
    const n = this.config.players.length;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        if (s.defeated[a] || s.defeated[b]) continue;
        if ((a === this.me && b === p) || (b === this.me && a === p)) continue;
        if (s.relations[a][b] !== 'ally') return true;
      }
    }
    return false;
  }
}

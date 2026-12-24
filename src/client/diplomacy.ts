import { temperOf, type Temper } from '../ai/diplomat';
import { TEAM_COLORS } from '../render/palette';
import { AGES, TPS } from '../sim/data';
import { NOTICE_TICKS, RENEW_TICKS, TRUCE_TICKS } from '../sim/diplomacy';
import type { DiploState, SiloView } from '../sim/snapshot';
import type { Command, DiploAct, GameConfig, Mood, OfferKind, SayLine, SignalKind, SimEvent, Terms } from '../sim/types';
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
  sent: 'Un convoi est en route.',
  unfair: 'Ce marché nous coûterait trop cher.',
  joining: 'Nous entrons en guerre à vos côtés.',
  sworn: 'Nous avons donné notre parole à ce camp.',
  horror: 'Vous avez tiré les premiers. Personne ne vous le pardonnera.',
};

/** Ce qu'une IA pense du joueur, du pire au meilleur. */
const MOODS: Record<Mood, string> = { 0: 'te déteste', 1: 'se méfie de toi', 2: 'neutre envers toi', 3: "t'apprécie", 4: 'te fait confiance' };

/** Montants proposés l'un après l'autre par les boutons de négociation. */
const SUMS = [0, 50, 100, 150, 200, 300, 400, 500, 750, 1000];
/** Montant suivant : vers « donner » si `up`, vers « demander » sinon. */
function step(v: number, up: boolean): number {
  const line = [...SUMS.slice(1).reverse().map((s) => -s), ...SUMS];
  return (up ? line.find((s) => s > v) : line.reverse().find((s) => s < v)) ?? v;
}

const REFUSED: Record<OfferKind, string> = { truce: 'une trêve', ally: 'une alliance', deal: "l'échange", join: "d'entrer en guerre" };

const SENT: Record<OfferKind, string> = { truce: 'Retirer mon offre de trêve', ally: "Retirer mon offre d'alliance", deal: "Retirer mon offre d'échange", join: 'Retirer mon appel à la guerre' };

/** « 100 pétrole et 50 acier », ou une chaîne vide. */
const goods = (steel: number, oil: number): string => [steel > 0 && `${steel} acier`, oil > 0 && `${oil} pétrole`].filter(Boolean).join(' et ');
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
  onOpen: () => void = () => {};
  open = false;
  private config!: GameConfig;
  private me = -1;
  private tick = 0;
  private stateTick = 0;
  private log: { tick: number; text: string }[] = [];
  private keys = { panel: '', dispatch: '' };
  /** Camp avec qui l'on négocie, et contreparties en préparation (positif : le joueur donne). */
  private talk = -1;
  private draft = { steel: 0, oil: 0 };
  /** Cours du pétrole, pour situer un prix. */
  private price = 0;
  /** Silos intercontinentaux, connus de tous. */
  private silos: SiloView[] = [];

  constructor() {
    for (const id of ['diplo', 'dispatch']) {
      $(id).addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
        if (!b) return;
        const to = Number(b.dataset.to);
        const act = b.dataset.act;
        if (act === 'close') this.toggle(false);
        else if (act === 'open') {
          this.haggle(to);
          this.toggle(true);
          $('diplo').querySelector('.talking')?.scrollIntoView({ block: 'start' });
        } else if (act === 'talk') this.haggle(this.talk === to ? -1 : to);
        else if (act === 'more' || act === 'less') {
          const k = b.dataset.kind as 'steel' | 'oil';
          this.draft[k] = step(this.draft[k], act === 'more');
          this.draw();
        } else if (act === 'fair') {
          this.draft.steel = -Math.round((this.draft.oil * this.price) / 10) * 10;
          this.draw();
        }
        else if (act === 'signal') this.onSignal(b.dataset.kind as SignalKind);
        else if (act === 'gift') this.onCommand({ t: 'gift', to, steel: Number(b.dataset.steel ?? 0), oil: Number(b.dataset.oil ?? 0) });
        else if (act === 'propose') this.onCommand({ t: 'diplo', to, act: b.dataset.kind as OfferKind, ...this.draft, against: Number(b.dataset.against ?? -1) });
        else if (act === 'accept') {
          // Les conditions affichées : l'offre a pu changer entre-temps.
          const { steel, oil, against } = b.dataset;
          this.onCommand({ t: 'diplo', to, act, steel: Number(steel), oil: Number(oil), against: Number(against) });
        } else if (act) this.onCommand({ t: 'diplo', to, act: act as DiploAct });
      });
    }
    $('diplo-btn').addEventListener('click', () => this.toggle());
  }

  load(config: GameConfig, me: number, shown: boolean): void {
    this.config = config;
    this.me = me;
    this.state = null;
    this.log = [];
    this.haggle(-1);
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
    if (this.open) this.onOpen();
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

  /** Ouvre la négociation avec ce camp, sans contrepartie pour commencer. */
  private haggle(p: number): void {
    this.talk = p;
    this.draft = { steel: 0, oil: 0 };
    if (this.state) this.draw();
  }

  /** L'offre, vue de celui qui la reçoit : « une trêve contre 200 acier ». */
  private terms(kind: OfferKind, t: Terms): string {
    const gives = goods(t.steel, t.oil);
    const asks = goods(-t.steel, -t.oil);
    if (kind === 'deal') return gives && asks ? `${gives} contre ${asks}` : gives || `un don de ${asks}`;
    const what = kind === 'truce' ? 'une trêve' : kind === 'ally' ? 'une alliance' : `d'entrer en guerre contre ${this.name(t.against)}`;
    return what + (gives ? `, avec ${gives} pour toi` : '') + (asks ? ` ${kind === 'join' ? 'et de payer' : 'contre'} ${asks}` : '');
  }

  /** « te propose une trêve », « te demande d'entrer en guerre contre … ». */
  private asks(kind: OfferKind, t: Terms): string {
    const verb = kind === 'join' || (kind === 'deal' && t.steel <= 0 && t.oil <= 0) ? 'te demande' : kind === 'deal' && t.steel >= 0 && t.oil >= 0 ? "t'offre" : 'te propose';
    return `${verb} ${this.terms(kind, t)}`;
  }

  update(state: DiploState | null, tick: number, price = 0, silos: SiloView[] = []): void {
    this.tick = tick;
    this.silos = silos;
    this.price = price;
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
        if (e.to !== me) return null;
        return say(e.counter ? `${this.name(e.from)} répond par une autre offre : ${this.terms(e.kind, e)}` : `${this.name(e.from)} ${this.asks(e.kind, e)}`, false, 'ready');
      case 'sealed': {
        // Trêve et alliance ont déjà leur dépêche : il ne reste que le paiement.
        const mine = e.from === me ? 1 : e.to === me ? -1 : 0;
        if (mine === 0) return null;
        // Conclu : la négociation suivante repart de zéro.
        if (this.talk === (mine > 0 ? e.to : e.from)) this.draft = { steel: 0, oil: 0 };
        const other = this.name(mine > 0 ? e.to : e.from);
        const paid = goods(e.steel * mine, e.oil * mine);
        const got = goods(-e.steel * mine, -e.oil * mine);
        const flow = [got && `tu reçois ${got}`, paid && `tu donnes ${paid}`].filter(Boolean).join(', ');
        if (e.kind === 'join') return say(`${mine > 0 ? `${other} entre` : 'Tu entres'} en guerre contre ${this.name(e.against)}${flow ? ` : ${flow}` : ''}`, false, 'ready');
        return flow ? say(`Accord avec ${other} : ${flow}`, false, 'ready') : null;
      }
      case 'refused':
        if (e.to !== me) return null;
        // Le refus et sa raison ne font qu'un message.
        for (const r of all) if (r.t === 'say' && r.from === e.from && r.to === me) return say(`${this.name(e.from)} refuse ${REFUSED[e.kind]} : « ${LINES[r.line]} »`, false, 'deny');
        return say(`${this.name(e.from)} refuse ${REFUSED[e.kind]}`, false, 'deny');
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
        const what = { help: "demande de l'aide", attack: 'désigne une cible', steel: "demande de l'acier", oil: 'demande du pétrole' }[e.kind];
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
    this.put('dispatch', first ? this.offerBox(first, true) : '');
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

  private offerBox(o: DiploState['offers'][number], more: boolean): string {
    const { from, kind } = o;
    const t = Math.max(0, o.left - (this.tick - this.stateTick));
    const seen = `data-steel="${o.steel}" data-oil="${o.oil}" data-against="${o.against}"`;
    return (
      `<div class="offer"><p>${this.flag(from)}<b>${esc(this.name(from))}</b> ${esc(this.asks(kind, o))} (${clock(t)})</p>` +
      `<div class="acts">${this.button('accept', from, 'Accepter', seen, 'yes')}${this.button('refuse', from, 'Refuser')}${more ? this.button('open', from, 'Négocier') : ''}</div></div>`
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
          `<button type="button" data-act="signal" data-kind="steel">Demander de l'acier</button>` +
          `<button type="button" data-act="signal" data-kind="oil">Demander du pétrole</button></div></section>`
        : '';
    const log = this.log.length
      ? `<section><h3>Dernières dépêches</h3>${this.log
          .map((l) => `<p class="log"><time>${Math.floor(l.tick / TPS / 60)}:${String(Math.floor(l.tick / TPS) % 60).padStart(2, '0')}</time>${esc(l.text)}</p>`)
          .join('')}</section>`
      : '';
    const word = this.me >= 0 ? s.betrayals[this.me] : 0;
    const shame = word > 0 ? `<p class="shame">Tu as rompu ${word} accord${word > 1 ? 's' : ''} : tous les camps s'en souviennent.</p>` : '';
    return head + shame + signals + rows + log;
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
    if (!gone && setup.ai && this.config.diplomacy && me >= 0) facts.push(MOODS[s.moods[p]]);
    if (!gone && (this.config.ages?.[1] ?? 1) > 1) facts.push(AGES[s.ages[p] - 1].years);
    const silo = this.silos.find((x) => x.owner === p);
    if (silo) facts.push(silo.built < 1 ? 'bâtit un silo intercontinental' : silo.wait > 0 ? `missile intercontinental dans ${clock(silo.wait)}` : 'missile intercontinental armé');
    const others = (r: string): string[] => this.config.players.flatMap((_, q) => (q !== p && q !== me && !s.defeated[q] && s.relations[p][q] === r ? [this.name(q)] : []));
    if (!gone) {
      const allies = others('ally');
      const calm = others('neutral');
      if (allies.length) facts.push(`alliance avec ${allies.join(' et ')}`);
      if (calm.length) facts.push(`trêve avec ${calm.join(' et ')}`);
      if (s.betrayals[p] > 0) facts.push(`a rompu ${s.betrayals[p]} accord${s.betrayals[p] > 1 ? 's' : ''}`);
    }
    let html =
      `<article class="${gone ? 'gone' : this.talk === p ? 'talking' : ''}"><div class="who">${this.flag(p)}<b>${esc(this.name(p))}</b><em class="${cls}">${esc(state)}</em></div>` +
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
    if (incoming) html += this.offerBox(incoming, false);
    const acts: string[] = [];
    const tips = {
      truce: `data-tip="${TRUCE_TICKS / TPS / 60} minutes sans combat, puis la guerre reprend"`,
      ally: 'data-tip="Vue partagée, soins, réparations et victoire commune"',
      war: `data-tip="Les combats reprennent après ${NOTICE_TICKS / TPS} s. Tous les camps se méfieront de toi."`,
    };
    const talking = this.talk === p;
    if (sent) acts.push(this.button('withdraw', p, SENT[sent.kind]));
    if (free) {
      if (!sent && !talking && (rel !== 'ally' || warIn > 0)) {
        const truceOk = rel === 'enemy' || (rel === 'neutral' && warIn === 0 && truce < RENEW_TICKS);
        if (truceOk && incoming?.kind !== 'truce') acts.push(this.button('truce', p, rel === 'enemy' ? 'Proposer une trêve' : 'Prolonger la trêve', tips.truce));
        if (rel !== 'ally' && this.allyPossible(s, p) && incoming?.kind !== 'ally') acts.push(this.button('ally', p, 'Proposer une alliance', tips.ally));
      }
      if (!talking && rel !== 'enemy' && warIn === 0) acts.push(this.button('war', p, rel === 'ally' ? "Rompre l'alliance" : 'Rompre la trêve', tips.war, 'no'));
    }
    const gifts =
      free || rel === 'ally'
        ? [this.button('gift', p, 'Donner 100 acier', 'data-steel="100"'), this.button('gift', p, 'Donner 50 pétrole', 'data-oil="50"')]
        : [];
    if (free || rel === 'ally') acts.push(this.button('talk', p, talking ? 'Fermer la négociation' : 'Négocier', 'data-tip="Trêve payée, tribut, échange de réserves, entrée en guerre à tes côtés"', talking ? 'on' : ''));
    if (talking) html += this.table(s, p, rel, warIn, truce);
    for (const list of [acts, gifts]) if (list.length) html += `<div class="acts">${list.join('')}</div>`;
    return html;
  }

  /** Table de négociation : les contreparties, puis ce qu'on propose avec. */
  private table(s: DiploState, p: number, rel: string, warIn: number, truce: number): string {
    const { draft, me } = this;
    const free = this.config.diplomacy === true;
    const line = (kind: 'steel' | 'oil', noun: string): string => {
      const v = draft[kind];
      const text = v === 0 ? `Pas ${noun === 'acier' ? "d'acier" : 'de pétrole'}` : `${v > 0 ? 'Tu donnes' : 'Tu demandes'} <b>${Math.abs(v)} ${noun}</b>`;
      const extra = `data-kind="${kind}"`;
      return `<div class="term">${this.button('less', p, 'Demander', extra)}<span>${text}</span>${this.button('more', p, 'Donner', extra)}</div>`;
    };
    const partner = rel !== 'enemy' && warIn === 0;
    const acts: string[] = [];
    const propose = (kind: OfferKind, text: string, extra = ''): void => void acts.push(this.button('propose', p, text, `data-kind="${kind}" ${extra}`, 'yes'));
    if (partner && (draft.steel !== 0 || draft.oil !== 0)) propose('deal', draft.steel * draft.oil < 0 ? "Proposer l'échange" : draft.steel + draft.oil > 0 ? 'Proposer ce don' : 'Demander ce don');
    if (free) {
      if (rel === 'enemy' || (rel === 'neutral' && warIn === 0 && truce < RENEW_TICKS)) propose('truce', rel === 'enemy' ? 'Proposer une trêve' : 'Prolonger la trêve');
      if (rel !== 'ally' && this.allyPossible(s, p)) propose('ally', 'Proposer une alliance');
      if (partner) {
        this.config.players.forEach((_, q) => {
          if (q !== p && q !== me && !s.defeated[q] && s.relations[me][q] === 'enemy') propose('join', `Demander la guerre contre ${this.name(q)}`, `data-against="${q}"`);
        });
      }
    }
    const worth = Math.round((100 * this.price) / 10) * 10;
    const hint = this.price > 0 ? `<p class="hint">Au cours du marché, 100 pétrole valent ${worth} acier.${partner && draft.oil !== 0 ? ` ${this.button('fair', p, 'Équilibrer')}` : ''}</p>` : '';
    const note = partner ? '' : '<p class="hint">Un échange demande une trêve ou une alliance.</p>';
    return `<div class="table">${line('steel', 'acier')}${line('oil', 'pétrole')}${hint}${note}<div class="acts">${acts.join('')}</div></div>`;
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

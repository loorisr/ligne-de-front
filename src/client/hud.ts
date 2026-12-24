import {
  AGES,
  AGE_UP,
  BASE_POWER,
  BUILDINGS,
  FIBER_RANGE,
  MAX_POP,
  MEN_CAP,
  TPS,
  UNITS,
  type AgeId,
  type BuildingKind,
  type Cost,
  type UnitKind,
} from '../sim/data';
import { F_DEPLOYED, F_FIBER, F_TRENCH, ORDER_LABELS, type MyState, type OwnBuilding } from '../sim/snapshot';
import type { BuildingView, UnitView } from '../render/view';
import { GRID, keyLabel } from './keys';

export interface CommandButton {
  slot: number;
  title: string;
  desc: string;
  cost?: Cost;
  image?: string;
  icon?: string;
  /** Raison d'indisponibilité affichée dans l'infobulle. */
  locked?: string;
  active?: boolean;
  /** Secondes de recharge restantes, affichées sur le bouton. */
  wait?: number;
  /** Second clic attendu pour confirmer. */
  alarm?: boolean;
  run: () => void;
}

export interface Selection {
  units: UnitView[];
  building: BuildingView | null;
  own: OwnBuilding | null;
  mine: boolean;
  /** Nom et relation du propriétaire, si ce n'est pas le joueur. */
  tag: string;
}

export const ICONS = {
  attack: '<svg viewBox="0 0 24 24"><path d="M5 5l11 11M19 5L8 16" stroke="#1b2128" stroke-width="2.4"/><path d="M4 16l4 4M20 16l-4 4" stroke="#b22d25" stroke-width="3"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" fill="#b22d25"/><path d="M8 12h8" stroke="#fff" stroke-width="3"/></svg>',
  hold: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#5f7a8e"/><path d="M12 6v12" stroke="#fff" stroke-width="2"/></svg>',
  land: '<svg viewBox="0 0 24 24"><path d="M3 20h18" stroke="#1b2128" stroke-width="2.6"/><path d="M4 5l5 1 4 4 5 2c2 1 3 3 1 3L6 12z" fill="#5f7a8e"/><path d="M9 16l3 3 3-3" stroke="#b22d25" stroke-width="2.2" fill="none"/></svg>',
  wings: '<svg viewBox="0 0 24 24"><path d="M11 2h2l1 6 8 5v2l-8-2-.6 5 2.6 2v1.6h-8V20l2.6-2-.6-5-8 2v-2l8-5z" fill="#3f5563"/><circle cx="5" cy="13" r="1.6" fill="#b22d25"/><circle cx="19" cy="13" r="1.6" fill="#b22d25"/></svg>',
  age: '<svg viewBox="0 0 24 24"><path d="M12 2l1.5 2.6 3-.4.8 2.9 2.7 1.2-1 2.8 1.7 2.4-2.4 1.8.1 3-3 .4-1.5 2.6L12 20l-1.9 1.3-1.5-2.6-3-.4.1-3-2.4-1.8L5 11.1 4 8.3l2.7-1.2.8-2.9 3 .4z" fill="#8a6a2c"/><circle cx="12" cy="12" r="5.2" fill="#efe3c4"/><path d="M12 8.2v7M8.8 11.2L12 8l3.2 3.2" stroke="#b22d25" stroke-width="2.2" fill="none"/></svg>',
  drone: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="#3f5563" stroke-width="2"/><path d="M8.5 9h7v6h-7z" fill="#3f5563"/><circle cx="5.5" cy="5.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="18.5" cy="5.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="5.5" cy="18.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="18.5" cy="18.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><path d="M10.5 11h3v2h-3z" fill="#b22d25"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M14 5l7 7-7 7v-4.5H4v-5h10z" fill="#5f7a8e"/><path d="M4 3h7v3H4zM4 18h7v3H4z" fill="#b22d25"/></svg>',
  rotor: '<svg viewBox="0 0 24 24"><path d="M2 5h20" stroke="#1b2128" stroke-width="1.8"/><path d="M12 5v3" stroke="#1b2128" stroke-width="2"/><path d="M6 13c0-3 3-5 7-5 4 0 6 3 6 6s-2 4-5 4H9c-2 0-3-2-3-5z" fill="#3f5563"/><path d="M1 10l6 2v3l-6-2z" fill="#3f5563"/><path d="M13 9.500c3 0 4.500 1.500 4.500 4H13z" fill="#efe3c4"/><path d="M7 21h12M9 18v3M15 18v3" stroke="#b22d25" stroke-width="1.8"/></svg>',
  satellite: '<svg viewBox="0 0 24 24"><path d="M9 9l6 6-3 3-6-6z" fill="#3f5563"/><path d="M3 5l4-3 4 4-4 4zM14 17l4-4 4 4-3 4z" fill="#5f7a8e"/><path d="M13 5a8 8 0 016 6M14 1.500a12 12 0 018.500 8.500" stroke="#b22d25" stroke-width="1.8" fill="none"/></svg>',
  cruise: '<svg viewBox="0 0 24 24"><path d="M3 18L15 6l5-2-2 5L6 21z" fill="#3f5563"/><path d="M8 9l3 3M12 13l4 4-3 .5-3-3z" stroke="#3f5563" stroke-width="2.4" fill="#5f7a8e"/><path d="M7 8l4 1-2 3z" fill="#5f7a8e"/><path d="M2 22l4-1.500-2.500-2.500z" fill="#b22d25"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M10 5l-7 7 7 7v-4.5h10v-5H10z" fill="#5f7a8e"/></svg>',
  fiber: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="6" fill="#5f7a8e"/><circle cx="8" cy="12" r="2.2" fill="#efe3c4"/><path d="M8 6h6c6 0 1 9 8 9" stroke="#b22d25" stroke-width="2" fill="none"/></svg>',
  radio: '<svg viewBox="0 0 24 24"><path d="M12 11l4 10H8z" fill="#3f5563"/><circle cx="12" cy="9" r="2" fill="#b22d25"/><path d="M7.5 13a6 6 0 010-8M16.5 13a6 6 0 000-8M4.5 15.5a10 10 0 010-13M19.5 15.5a10 10 0 000-13" stroke="#1b2128" stroke-width="1.7" fill="none"/></svg>',
  fuel: '<svg viewBox="0 0 24 24"><path d="M4 3h9v18H4z" fill="#b22d25"/><path d="M6 5h5v5H6z" fill="#efe3c4"/><path d="M3 21h11v1.500H3z" fill="#1b2128"/><path d="M13 12h2.500v5.500a1.6 1.6 0 003.2 0V9L16 6" stroke="#1b2128" stroke-width="1.7" fill="none"/><path d="M8.5 13c1.3 1.9 2 2.8 2 3.900a2 2 0 01-4 0c0-1.1.7-2 2-3.900z" fill="#f0c65a"/></svg>',
  tanker: '<svg viewBox="0 0 24 24"><rect x="1" y="6" width="14" height="8.5" rx="3.5" fill="#efe3c4" stroke="#3f5563" stroke-width="1.6"/><path d="M16 8h3.500l3 3.500v4H16z" fill="#3f5563"/><path d="M1 15.500h21.500v2H1z" fill="#3f5563"/><circle cx="5" cy="18.5" r="2.3" fill="#1b2128"/><circle cx="10" cy="18.5" r="2.3" fill="#1b2128"/><circle cx="19" cy="18.5" r="2.3" fill="#1b2128"/><path d="M8 7.500c1.2 1.7 1.8 2.5 1.8 3.500a1.8 1.8 0 01-3.6 0c0-1 .6-1.8 1.8-3.500z" fill="#b22d25"/></svg>',
  demolish: '<svg viewBox="0 0 24 24"><path d="M4 20h16v-6l-4 2-2-5-3 3-3-4-4 4z" fill="#47525b"/><path d="M12 2l1 4 4-2-2 4 4 1-4 2" stroke="#b22d25" stroke-width="1.8" fill="none"/></svg>',
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function costText(c: Cost): string {
  const parts: string[] = [];
  if (c.steel) parts.push(`${c.steel} acier`);
  if (c.oil) parts.push(`${c.oil} pétrole`);
  if (c.men) parts.push(`${c.men} homme${c.men > 1 ? 's' : ''}`);
  return parts.join(', ');
}

/** « Au quartier général, passe à la Guerre froide (600 acier, 170 pétrole). » */
const advance = (age: AgeId): string => `Au quartier général, passe à la ${AGES[age - 1].name} (${costText(AGE_UP[age]!.cost)}).`;

const STEPS: { text: string; done: (h: Progress) => boolean; skip?: (h: Progress) => boolean }[] = [
  { text: 'Clique sur ton quartier général et forme des sapeurs.', done: (h) => h.workers >= 8 },
  { text: 'Choisis des sapeurs et construis une caserne.', done: (h) => h.barracks },
  { text: 'Ouvre la diplomatie (N) et propose une trêve ou une alliance.', done: (h) => h.talks === true, skip: (h) => h.talks === null },
  { text: 'Bâtis un derrick sur la flaque de pétrole.', done: (h) => h.derrick },
  { text: 'Forme au moins 6 combattants à la caserne.', done: (h) => h.army >= 6 },
  { text: 'Creuse une tranchée entre ta base et le centre de la carte et envoie-y ton infanterie.', done: (h) => h.trench >= 3 },
  { text: 'Construis un arsenal pour les canons et les chars.', done: (h) => h.arsenal },
  { text: advance(2), done: (h) => h.age >= 2, skip: (h) => h.last < 2 },
  { text: "Bâtis un aérodrome, ou une batterie antiaérienne si l'ennemi a des avions.", done: (h) => h.airfield, skip: (h) => h.last < 2 },
  { text: "Dès cet âge, les véhicules brûlent du carburant : forme un camion-citerne à l'arsenal, il les sert tout seul.", done: (h) => h.trucks >= 1, skip: (h) => h.last < 2 },
  { text: "Bâtis une centrale électrique avant de multiplier radars et missiles : sans courant, ils s'éteignent.", done: (h) => h.powerplant, skip: (h) => h.last < 2 },
  { text: 'Bâtis une raffinerie : trois derricks y donnent moitié plus de pétrole.', done: (h) => h.refinery, skip: (h) => h.last < 2 },
  { text: advance(3), done: (h) => h.age >= 3, skip: (h) => h.last < 3 },
  { text: 'Bâtis un héliport. Surveille ton pétrole : chaque plein en consomme, et sans pétrole les appareils restent au sol.', done: (h) => h.heliport, skip: (h) => h.last < 3 || h.first > 4 },
  { text: advance(4), done: (h) => h.age >= 4, skip: (h) => h.last < 4 },
  { text: "Bâtis une station satellite et photographie la base ennemie.", done: (h) => h.satellite, skip: (h) => h.last < 4 || h.first > 4 },
  { text: advance(5), done: (h) => h.age === 5, skip: (h) => h.last < 5 },
  { text: "Forme des pilotes de drones à la caserne. Un drone de reconnaissance leur montre l'ennemi de loin.", done: (h) => h.pilots >= 2, skip: (h) => h.last < 5 },
  { text: 'Protège-toi des drones ennemis avec un brouilleur mobile ou une station de brouillage.', done: (h) => h.jammer, skip: (h) => h.last < 5 },
  { text: 'Détruis le QG, les casernes et les arsenaux ennemis.', done: () => false },
];

export interface Progress {
  /** Null quand il n'y a rien à négocier. */
  talks: boolean | null;
  workers: number;
  army: number;
  barracks: boolean;
  derrick: boolean;
  trench: number;
  arsenal: boolean;
  age: AgeId;
  /** Premier et dernier âges de cette partie. */
  first: AgeId;
  last: AgeId;
  airfield: boolean;
  heliport: boolean;
  satellite: boolean;
  pilots: number;
  jammer: boolean;
  trucks: number;
  powerplant: boolean;
  refinery: boolean;
}

/** Met à jour sans recréer les éléments : un clic en cours n'est jamais perdu. */
export function morph(old: Element, next: Element): void {
  if (old.childNodes.length !== next.childNodes.length) {
    old.replaceChildren(...next.childNodes);
    return;
  }
  const pairs = [...old.childNodes].map((a, i) => [a, next.childNodes[i]] as const);
  for (const [a, b] of pairs) {
    if (a.nodeName !== b.nodeName) {
      a.replaceWith(b);
    } else if (a instanceof Element && b instanceof Element) {
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
      for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      morph(a, b);
    } else if (a.nodeValue !== b.nodeValue) {
      a.nodeValue = b.nodeValue;
    }
  }
}

/** Panneaux de l'interface. Ne connaît ni la simulation ni la 3D. */
export class Hud {
  portraits = new Map<string, string>();
  /** Vignette aux couleurs d'un autre camp. */
  portraitOf: (kind: UnitKind | BuildingKind, owner: number) => string = (k) => this.portrait(k);
  onQueueCancel: (building: number, index: number) => void = () => {};
  onNarrow: (kind: UnitKind, remove: boolean) => void = () => {};
  /** Mode test : les réserves sont sans limite. */
  free = false;
  /** Le courant existe à partir du deuxième âge. */
  electric = false;
  /** Camp du joueur, -1 pour un spectateur. */
  viewer = -1;
  private commandKey = '';
  private infoKey = '';
  private buttons: (CommandButton | null)[] = [];
  private tipFor: HTMLElement | null = null;
  private tipTimer = 0;
  private stepsDone = new Set<number>();

  constructor() {
    const grid = $('commands');
    for (let i = 0; i < GRID.length; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cmd empty';
      b.dataset.slot = String(i);
      b.addEventListener('click', () => this.press(i));
      grid.append(b);
    }
    grid.addEventListener('contextmenu', (e) => e.preventDefault());
    $('steps').innerHTML = STEPS.map((s) => `<li>${esc(s.text)}</li>`).join('');
    document.addEventListener('pointerover', (e) => {
      const t = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tip],.cmd');
      if (t === this.tipFor) return;
      this.tipFor = t ?? null;
      this.showTip();
      // Au doigt, l'infobulle s'efface seule : rien ne la quitte.
      clearTimeout(this.tipTimer);
      if (e.pointerType === 'touch') this.tipTimer = window.setTimeout(() => ($('tip').hidden = true), 2500);
    });
    $('info').addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-queue],[data-kind]');
      if (!t) return;
      if (t.dataset.queue) this.onQueueCancel(Number(t.dataset.building), Number(t.dataset.queue));
      else this.onNarrow(t.dataset.kind as UnitKind, e.ctrlKey || e.shiftKey);
    });
  }

  press(slot: number): boolean {
    const b = this.buttons[slot];
    if (!b) return false;
    b.run();
    return true;
  }

  private showTip(): void {
    const tip = $('tip');
    const t = this.tipFor;
    // La consigne en cours remplace l'infobulle du bouton qui l'a lancée.
    if (!t || !t.isConnected || (t.classList.contains('on') && !$('mode').hidden)) {
      tip.hidden = true;
      return;
    }
    if (t.dataset.tip) {
      tip.innerHTML = `<p>${esc(t.dataset.tip)}</p>`;
    } else {
      const b = this.buttons[Number(t.dataset.slot)];
      if (!b) {
        tip.hidden = true;
        return;
      }
      tip.innerHTML =
        `<h3>${esc(b.title)}<span class="key"> (${esc(keyLabel(GRID[b.slot]))})</span></h3>` +
        (b.cost ? `<p class="cost">${esc(costText(b.cost))}${this.free ? ' (offert en mode test)' : ''}</p>` : '') +
        `<p>${esc(b.desc)}</p>` +
        (b.locked ? `<p class="no">${esc(b.locked)}</p>` : '');
    }
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    // Au-dessus du panneau, pour ne jamais cacher les autres boutons.
    const above = t.dataset.slot || innerWidth <= 620 ? Math.min(r.top, $('bottom').offsetTop) : r.top;
    tip.style.top = `${r.top > innerHeight / 2 ? above - h - 10 : r.bottom + 8}px`;
  }

  stocks(me: MyState): void {
    $('steel').textContent = this.free ? '∞' : String(me.steel);
    $('oil').textContent = this.free ? '∞' : String(me.oil);
    $('men').textContent = this.free ? '∞' : `${me.men}/${MEN_CAP}`;
    $('pop').textContent = `${me.pop}/${MAX_POP}`;
    // Le courant ne compte qu'à partir de la Guerre mécanisée.
    const grid = $('grid');
    this.electric = me.age >= 2;
    grid.hidden = !this.electric;
    grid.classList.toggle('short', me.load > me.power && !this.free);
    $('power').textContent = `${me.load}/${me.power}`;
  }

  flashLack(id: 'steel' | 'oil' | 'men' | 'pop'): void {
    const el = $(id).parentElement!;
    el.classList.add('lack');
    setTimeout(() => el.classList.remove('lack'), 500);
  }

  clock(tick: number): void {
    const s = Math.floor(tick / TPS);
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if ($('clock').textContent !== text) $('clock').textContent = text;
  }

  idle(n: number): void {
    const b = $('idle');
    b.hidden = n === 0;
    const text = n > 1 ? `${n} sapeurs inactifs` : '1 sapeur inactif';
    if (b.textContent !== text) b.textContent = text;
  }

  mode(text: string | null): void {
    $('mode').hidden = text === null;
    if (text) $('tip').hidden = true;
    if (text) $('mode').textContent = text;
  }

  toast(text: string, bad = false, ms = 3400): void {
    const box = $('toasts');
    for (const t of box.children) if (t.textContent === text) t.remove();
    while (box.children.length >= 4) box.firstElementChild!.remove();
    const t = document.createElement('div');
    t.className = bad ? 'toast bad' : 'toast';
    t.textContent = text;
    box.append(t);
    setTimeout(() => t.remove(), ms);
  }

  resetSteps(done: number[] = []): void {
    this.stepsDone = new Set(done);
  }

  get stepsSoFar(): number[] {
    return [...this.stepsDone];
  }

  steps(p: Progress): void {
    const items = [...$('steps').children];
    let next = -1;
    STEPS.forEach((s, i) => {
      if (s.done(p) || s.skip?.(p)) this.stepsDone.add(i);
      if (next < 0 && !this.stepsDone.has(i)) next = i;
    });
    // Seules les dernières étapes franchies restent affichées, pour ne pas couvrir la carte.
    const recent = STEPS.map((_, i) => i).filter((i) => i < next && this.stepsDone.has(i) && !STEPS[i].skip?.(p)).slice(-3);
    items.forEach((li, i) => {
      li.className = recent.includes(i) ? 'done' : i === next ? 'next' : '';
    });
  }

  commands(list: CommandButton[], me: MyState | null): void {
    const short = (c?: Cost): boolean => !!c && !!me && !this.free && (me.steel < c.steel || me.oil < c.oil || me.men < c.men);
    const key = list
      .map((b) => `${b.slot}${b.title}${b.active ? 1 : 0}${b.locked ? 1 : 0}${b.wait ?? 0}${b.alarm ? 1 : 0}${short(b.cost) ? 1 : 0}${keyLabel(GRID[b.slot])}`)
      .join('|');
    this.buttons = GRID.map((_, i) => list.find((b) => b.slot === i) ?? null);
    if (key === this.commandKey) return;
    this.commandKey = key;
    [...$('commands').children].forEach((el, i) => {
      const b = this.buttons[i];
      const node = el as HTMLButtonElement;
      node.disabled = !b;
      if (!b) {
        node.className = 'cmd empty';
        node.innerHTML = '';
        node.removeAttribute('aria-label');
        return;
      }
      node.className = `cmd${b.active ? ' on' : ''}${b.alarm ? ' sure' : ''}${b.locked ? ' locked' : ''}${short(b.cost) ? ' short' : ''}`;
      node.setAttribute('aria-label', b.title);
      node.innerHTML =
        (b.image ? `<img src="${b.image}" alt="">` : (b.icon ?? '')) +
        `<kbd>${esc(keyLabel(GRID[i]))}</kbd>` +
        (b.wait ? `<em>${b.wait} s</em>` : b.cost ? `<em>${b.cost.steel || b.cost.oil}</em>` : '');
    });
    this.showTip();
  }

  /** Barre de vie, ou de carburant quand `fuel` est vrai. */
  private gauge(frac: number, fuel = false): string {
    const cls = fuel ? (frac > 0.25 ? 'fuel' : 'bad') : frac > 0.6 ? '' : frac > 0.3 ? 'low' : 'bad';
    return `<div class="gauge"><i class="${cls}" style="width:${Math.round(frac * 100)}%"></i></div>`;
  }

  info(sel: Selection, empty: string): void {
    let html: string;
    if (sel.building) html = this.buildingSheet(sel);
    else if (sel.units.length === 1) html = this.unitSheet(sel.units[0], sel);
    else if (sel.units.length > 1) html = this.troopSheet(sel.units);
    else html = empty;
    if (html === this.infoKey) return;
    this.infoKey = html;
    const next = document.createElement('div');
    next.innerHTML = html;
    morph($('info'), next);
  }

  private unitSheet(u: UnitView, { mine, tag }: Selection): string {
    const d = UNITS[u.kind];
    const w = d.weapon;
    const f = d.flight;
    const decimal = (n: number): string => String(n).replace('.', ',');
    const state = [mine ? ORDER_LABELS[u.order] : tag];
    if (mine && w?.launch) state.push(u.flags & F_FIBER ? 'fibre optique' : 'liaison radio');
    if (u.flags & F_TRENCH) state.push('à couvert');
    if (w && w.setup > 0) state.push(u.flags & F_DEPLOYED ? 'en batterie' : 'à mettre en batterie');
    const seconds = (ticks: number): string => decimal(Number((ticks / TPS).toFixed(1)));
    const pace = !w ? '' : w.reload >= 2 * TPS ? `<span>Recharge <b>${seconds(w.reload)} s</b></span>` : `<span>Cadence <b>${decimal(Number((TPS / w.reload).toFixed(1)))}/s</b></span>`;
    const reach = w && u.flags & F_FIBER ? FIBER_RANGE : (w?.range ?? 0);
    return (
      `<div class="sheet"><div><img class="portrait" src="${this.portraitOf(u.kind, u.owner)}" alt="">${this.gauge(u.hp)}${mine && (f || d.engine) ? this.gauge(u.fuel, true) : ''}${mine && d.tanker ? this.gauge(u.ammo, true) : ''}</div>` +
      `<div><h2>${esc(d.name)}</h2><p>${esc(state.join(', '))}</p><p class="desc">${esc(d.desc)}</p>` +
      `<div class="facts"><span>Santé <b>${Math.ceil(u.hp * d.hp)}/${d.hp}</b></span>` +
      (d.engine && mine ? `<span class="${u.fuel > 0.25 ? '' : 'dry'}">Carburant <b>${Math.round(u.fuel * 100)} %</b></span>` : '') +
      (d.tanker && mine ? `<span class="${u.ammo > 0.1 ? '' : 'dry'}">Citerne <b>${Math.round(u.ammo * d.tanker)}/${d.tanker} pétrole</b></span>` : '') +
      (f && mine ? `<span class="${u.fuel > 0.25 ? '' : 'dry'}">${f.tank > 0 ? 'Carburant' : f.oneWay ? 'Autonomie' : 'Batterie'} <b>${Math.round(u.fuel * 100)} %</b></span>` : '') +
      (w
        ? `<span>Dégâts <b>${w.damage}</b></span>` +
          ((f && !mine) || f?.oneWay ? '' : f ? `<span>${w.type === 'bomb' ? 'Bombes' : w.guided ? 'Missiles' : 'Munitions'} <b>${Math.round(u.ammo * f.ammo)}/${f.ammo}</b></span>` : `${pace}<span>Portée <b>${decimal(reach)}</b></span>`)
        : `<span>Vue <b>${d.sight}</b></span>`) +
      (f && mine && f.tank > 0 ? `<span>Plein <b>${f.tank} pétrole</b></span>` : '') +
      (d.jam ? `<span>Brouillage <b>${d.jam}</b></span>` : '') +
      (d.aps && mine ? `<span>Protection active <b>${u.ammo >= 1 ? 'prête' : `${Math.ceil(((1 - u.ammo) * d.aps) / TPS)} s`}</b></span>` : '') +
      `</div></div></div>`
    );
  }

  private troopSheet(units: UnitView[]): string {
    const by = new Map<UnitKind, UnitView[]>();
    for (const u of units) by.set(u.kind, [...(by.get(u.kind) ?? []), u]);
    const cards = [...by.entries()]
      .map(([k, list]) => {
        const hp = list.reduce((n, u) => n + u.hp, 0) / list.length;
        // Réservoir, ou citerne, le plus bas du groupe.
        const { flight, engine, tanker } = UNITS[k];
        const low = tanker ? list.reduce((n, u) => Math.min(n, u.ammo), 1) : (flight || engine) && list[0].owner === this.viewer ? list.reduce((n, u) => Math.min(n, u.fuel), 1) : 1;
        return `<button type="button" class="troop" data-kind="${k}" data-tip="${esc(UNITS[k].plural)} : cliquer pour ne garder qu'eux, Maj + clic pour les retirer"><img src="${this.portraits.get(k)}" alt="${esc(UNITS[k].plural)}"><b>${list.length}</b>${low < 1 ? `<s style="width:${Math.round(low * 100)}%"></s>` : ''}<i style="width:${Math.round(hp * 100)}%"></i></button>`;
      })
      .join('');
    return `<h2>${units.length} unités</h2><div class="troops">${cards}</div>`;
  }

  private buildingSheet(sel: Selection): string {
    const b = sel.building!;
    const d = BUILDINGS[b.kind];
    const site = b.built < 1;
    const dark = !site && !b.on;
    const state = !sel.mine ? (b.live ? sel.tag : `${sel.tag}, dernière position connue`) + (dark ? ', sans courant' : '') : site ? `En chantier, ${Math.floor(b.built * 100)} %` : dark ? 'À l’arrêt : pas assez de courant' : '';
    const q = sel.own?.queue ?? [];
    const study = sel.own?.research ?? 0;
    const queue = q.length
      ? `<div class="queue">${q
          .map(
            (it, i) =>
              `<button type="button" data-queue="${i}" data-building="${b.id}" data-tip="${esc(UNITS[it.kind].name)} en formation : cliquer pour annuler et être remboursé" aria-label="Annuler ${esc(UNITS[it.kind].name)}"><img src="${this.portraits.get(it.kind)}" alt="">${i === 0 ? `<i style="width:${Math.round(it.frac * 100)}%"></i>` : ''}</button>`,
          )
          .join('')}</div>`
      : study > 0
        ? ''
        : `<p class="desc">${esc(d.desc)}</p>`;
    const research = study > 0 ? `<p class="study">Passage à l'âge suivant, ${Math.floor(study * 100)} %<span><i style="width:${Math.round(study * 100)}%"></i></span></p>` : '';
    return (
      `<div class="sheet"><div><img class="portrait" src="${this.portraitOf(b.kind, b.owner)}" alt="">${this.gauge(site ? b.built : b.hp)}</div>` +
      `<div><h2>${esc(d.name)}</h2>${state ? `<p>${esc(state)}</p>` : ''}${research}${queue}` +
      `<div class="facts"><span>Structure <b>${Math.ceil(b.hp * d.hp)}/${d.hp}</b></span>${d.weapon ? `<span>Portée <b>${String(d.weapon.range).replace('.', ',')}</b></span>` : ''}${d.jam ? `<span>Brouillage <b>${d.jam}</b></span>` : ''}${d.supply ? `<span>Courant fourni <b>${d.supply}</b></span>` : ''}${b.kind === 'hq' && sel.mine && this.electric ? `<span>Courant fourni <b>${BASE_POWER}</b></span>` : ''}${d.draw && (!d.boost || this.electric) ? `<span class="${dark ? 'dry' : ''}">${d.boost ? 'Courant en option' : 'Courant demandé'} <b>${d.draw}${d.boost ? ` (vitesse +${d.boost * 100} %)` : ''}</b></span>` : ''}${d.power && sel.mine && !site && !dark ? `<span>État <b>${sel.own && sel.own.charge > 0 ? `prêt dans ${Math.ceil(sel.own.charge / TPS)} s` : 'prêt'}</b></span>` : ''}</div></div></div>`
    );
  }

  portrait(kind: UnitKind | BuildingKind): string {
    return this.portraits.get(kind) ?? '';
  }
}

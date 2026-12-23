import {
  BUILDINGS,
  MAX_POP,
  MEN_CAP,
  TPS,
  UNITS,
  type BuildingKind,
  type Cost,
  type UnitKind,
} from '../sim/data';
import { F_DEPLOYED, F_TRENCH, ORDER_LABELS, type MyState, type OwnBuilding } from '../sim/snapshot';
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

const STEPS: { text: string; done: (h: Progress) => boolean; skip?: (h: Progress) => boolean }[] = [
  { text: 'Clique sur ton quartier général et forme des sapeurs.', done: (h) => h.workers >= 8 },
  { text: 'Choisis des sapeurs et construis une caserne.', done: (h) => h.barracks },
  { text: 'Ouvre la diplomatie (N) et propose une trêve ou une alliance.', done: (h) => h.talks === true, skip: (h) => h.talks === null },
  { text: 'Bâtis un derrick sur la flaque de pétrole.', done: (h) => h.derrick },
  { text: 'Forme au moins 6 combattants à la caserne.', done: (h) => h.army >= 6 },
  { text: 'Creuse une tranchée entre ta base et le centre de la carte et envoie-y ton infanterie.', done: (h) => h.trench >= 3 },
  { text: 'Construis un arsenal pour les canons et les chars.', done: (h) => h.arsenal },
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
    if (!t || !t.isConnected) {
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
        `<h3>${esc(b.title)} (${esc(keyLabel(GRID[b.slot]))})</h3>` +
        (b.cost ? `<p class="cost">${esc(costText(b.cost))}</p>` : '') +
        `<p>${esc(b.desc)}</p>` +
        (b.locked ? `<p class="no">${esc(b.locked)}</p>` : '');
    }
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top > innerHeight / 2 ? Math.min(r.top, $('bottom').offsetTop + (innerWidth <= 620 ? 0 : r.top)) - h - 10 : r.bottom + 8}px`;
  }

  stocks(me: MyState): void {
    $('steel').textContent = String(me.steel);
    $('oil').textContent = String(me.oil);
    $('men').textContent = `${me.men}/${MEN_CAP}`;
    $('pop').textContent = `${me.pop}/${MAX_POP}`;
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

  resetSteps(): void {
    this.stepsDone.clear();
  }

  steps(p: Progress): void {
    const items = [...$('steps').children];
    let next = -1;
    STEPS.forEach((s, i) => {
      if (s.done(p) || s.skip?.(p)) this.stepsDone.add(i);
      if (next < 0 && !this.stepsDone.has(i)) next = i;
    });
    items.forEach((li, i) => {
      li.className = STEPS[i].skip?.(p) ? '' : this.stepsDone.has(i) && i < next ? 'done' : i === next ? 'next' : '';
    });
  }

  commands(list: CommandButton[], me: MyState | null): void {
    const short = (c?: Cost): boolean => !!c && !!me && (me.steel < c.steel || me.oil < c.oil || me.men < c.men);
    const key = list
      .map((b) => `${b.slot}${b.title}${b.active ? 1 : 0}${b.locked ? 1 : 0}${short(b.cost) ? 1 : 0}${keyLabel(GRID[b.slot])}`)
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
      node.className = `cmd${b.active ? ' on' : ''}${b.locked ? ' locked' : ''}${short(b.cost) ? ' short' : ''}`;
      node.setAttribute('aria-label', b.title);
      node.innerHTML =
        (b.image ? `<img src="${b.image}" alt="">` : (b.icon ?? '')) +
        `<kbd>${esc(keyLabel(GRID[i]))}</kbd>` +
        (b.cost ? `<em>${b.cost.steel}</em>` : '');
    });
    this.showTip();
  }

  private gauge(frac: number): string {
    const cls = frac > 0.6 ? '' : frac > 0.3 ? 'low' : 'bad';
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
    const state = [mine ? ORDER_LABELS[u.order] : tag];
    if (u.flags & F_TRENCH) state.push('à couvert');
    if (w && w.setup > 0) state.push(u.flags & F_DEPLOYED ? 'en batterie' : 'à mettre en batterie');
    return (
      `<div class="sheet"><div><img class="portrait" src="${this.portraitOf(u.kind, u.owner)}" alt="">${this.gauge(u.hp)}</div>` +
      `<div><h2>${esc(d.name)}</h2><p>${esc(state.join(', '))}</p><p class="desc">${esc(d.desc)}</p>` +
      `<div class="facts"><span>Santé <b>${Math.ceil(u.hp * d.hp)}/${d.hp}</b></span>` +
      (w
        ? `<span>Dégâts <b>${w.damage}</b></span><span>Cadence <b>${(TPS / w.reload).toFixed(1).replace('.', ',')}/s</b></span><span>Portée <b>${String(w.range).replace('.', ',')}</b></span>`
        : '') +
      `</div></div></div>`
    );
  }

  private troopSheet(units: UnitView[]): string {
    const by = new Map<UnitKind, UnitView[]>();
    for (const u of units) by.set(u.kind, [...(by.get(u.kind) ?? []), u]);
    const cards = [...by.entries()]
      .map(([k, list]) => {
        const hp = list.reduce((n, u) => n + u.hp, 0) / list.length;
        return `<button type="button" class="troop" data-kind="${k}" data-tip="${esc(UNITS[k].plural)} : cliquer pour ne garder qu'eux, Maj + clic pour les retirer"><img src="${this.portraits.get(k)}" alt="${esc(UNITS[k].plural)}"><b>${list.length}</b><i style="width:${Math.round(hp * 100)}%"></i></button>`;
      })
      .join('');
    return `<h2>${units.length} unités</h2><div class="troops">${cards}</div>`;
  }

  private buildingSheet(sel: Selection): string {
    const b = sel.building!;
    const d = BUILDINGS[b.kind];
    const site = b.built < 1;
    const state = !sel.mine ? (b.live ? sel.tag : `${sel.tag}, dernière position connue`) : site ? `En chantier, ${Math.floor(b.built * 100)} %` : '';
    const q = sel.own?.queue ?? [];
    const queue = q.length
      ? `<div class="queue">${q
          .map(
            (it, i) =>
              `<button type="button" data-queue="${i}" data-building="${b.id}" data-tip="${esc(UNITS[it.kind].name)} en formation : cliquer pour annuler et être remboursé" aria-label="Annuler ${esc(UNITS[it.kind].name)}"><img src="${this.portraits.get(it.kind)}" alt="">${i === 0 ? `<i style="width:${Math.round(it.frac * 100)}%"></i>` : ''}</button>`,
          )
          .join('')}</div>`
      : `<p class="desc">${esc(d.desc)}</p>`;
    return (
      `<div class="sheet"><div><img class="portrait" src="${this.portraitOf(b.kind, b.owner)}" alt="">${this.gauge(site ? b.built : b.hp)}</div>` +
      `<div><h2>${esc(d.name)}</h2>${state ? `<p>${esc(state)}</p>` : ''}${queue}` +
      `<div class="facts"><span>Structure <b>${Math.ceil(b.hp * d.hp)}/${d.hp}</b></span></div></div></div>`
    );
  }

  portrait(kind: UnitKind | BuildingKind): string {
    return this.portraits.get(kind) ?? '';
  }
}

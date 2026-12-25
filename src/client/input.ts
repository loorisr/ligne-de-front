import { BUILDINGS, UNITS, type BuildingKind } from '../sim/data';
import { lineTiles } from '../sim/geometry';
import type { BuildingView, UnitView } from '../render/view';
import type { Game } from './game';
import { GRID, learnKey } from './keys';

export type Mode = { t: 'attack' } | { t: 'signal' } | { t: 'build'; kind: BuildingKind } | { t: 'power'; building: number; kind: BuildingKind } | { t: 'infiltrate' } | { t: 'supply'; give: boolean } | { t: 'board' } | { t: 'unload' } | null;

const EDGE = 7;

/** Écran tactile sans souris. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;

/** Souris, clavier et écran tactile. Traduit les gestes en ordres. */
export class Input {
  mode: Mode = null;
  /** Point déjà visé par le missile intercontinental, à confirmer. */
  locked: { x: number; y: number } | null = null;
  private held = new Set<string>();
  private mouse = { x: 0, y: 0, inside: false, overView: false };
  private drag: { x: number; y: number; box: boolean } | null = null;
  private pan: { x: number; y: number } | null = null;
  private lineFrom: { x: number; y: number } | null = null;
  private groups = new Map<string, number[]>();
  private lastDigit = { code: '', t: 0 };
  private lastClick = { t: 0, x: 0, y: 0, what: '' };
  private touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private moved = 0;
  private box = document.getElementById('box')!;

  constructor(private game: Game) {
    const c = game.view.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', () => this.cancelDrag());
    c.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    window.addEventListener('pointermove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.inside = e.pointerType === 'mouse';
      this.mouse.overView = e.target === c;
    });
    document.addEventListener('pointerleave', () => (this.mouse.inside = false));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.mouse.inside = false;
    });
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    const mini = game.minimap.canvas;
    let steering = false;
    const go = (e: PointerEvent): void => {
      const r = mini.getBoundingClientRect();
      const p = game.minimap.toWorld(e.clientX - r.left, e.clientY - r.top);
      if (!p) return;
      if (this.mode?.t === 'signal' && e.type === 'pointerdown') {
        if (e.button !== 2) game.signalAt(p.x, p.y);
        this.setMode(null);
      } else if (this.mode?.t === 'power' && e.type === 'pointerdown') {
        if (e.button === 2 || game.usePower(this.mode.building, this.mode.kind, p.x, p.y)) this.setMode(null);
        // Visé depuis la mini-carte : on montre la zone avant de confirmer.
        else if (this.locked) game.view.target = { ...this.locked };
      } else if (this.mode?.t === 'unload' && e.type === 'pointerdown') {
        if (e.button !== 2) game.unloadAt(p.x, p.y, e.shiftKey);
        this.setMode(null);
      } else if (e.button === 2 || (this.mode?.t === 'attack' && e.type === 'pointerdown')) {
        game.orderMove(p.x, p.y, this.mode?.t === 'attack', e.shiftKey);
        this.setMode(null);
      } else {
        steering = true;
        game.view.target = p;
      }
    };
    mini.addEventListener('contextmenu', (e) => e.preventDefault());
    mini.addEventListener('pointerdown', (e) => {
      mini.setPointerCapture(e.pointerId);
      go(e);
    });
    mini.addEventListener('pointermove', (e) => steering && go(e));
    mini.addEventListener('pointerup', () => (steering = false));
  }

  /** Groupes de Ctrl + chiffre, pour la sauvegarde. */
  get squads(): [string, number[]][] {
    return [...this.groups];
  }

  set squads(list: [string, number[]][]) {
    this.groups = new Map(list);
  }

  reset(): void {
    this.groups.clear();
    this.cancelDrag();
    this.setMode(null);
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.locked = null;
    this.lineFrom = null;
    this.game.view.canvas.classList.toggle('aim', m !== null);
    this.game.view.aim = null;
    this.game.view.aimBand = null;
    if (!m) this.game.view.setGhost(null, []);
    this.game.hud.mode(m && this.hint(m));
    this.game.refreshCommands();
  }

  /** Fige la zone visée en attendant la confirmation. */
  lock(at: { x: number; y: number }, text: string): void {
    this.locked = at;
    this.game.hud.mode(text);
  }

  /** Entre dans un mode, ou en sort si son bouton est pressé une seconde fois. */
  toggleMode(m: NonNullable<Mode>): void {
    const old = this.mode;
    const what = (x: NonNullable<Mode>): unknown => ('kind' in x ? x.kind : 'give' in x ? x.give : null);
    const same = old?.t === m.t && what(old) === what(m);
    this.setMode(same ? null : m);
  }

  /** Consigne affichée pendant un mode. */
  private hint(m: NonNullable<Mode>): string {
    const click = TOUCH ? 'touche' : 'clique sur';
    const cancel = TOUCH ? '(le même bouton annule)' : '(clic droit pour annuler)';
    if (m.t === 'signal') return `Cible pour tes alliés : ${click} la carte ou la mini-carte ${cancel}`;
    if (m.t === 'attack')
      return this.game.airOnly()
        ? `${TOUCH ? 'Touche' : 'Clique sur'} la cible à frapper, ou un point à surveiller ${cancel}`
        : `Marche d'attaque : ${click} la destination ${cancel}`;
    if (m.t === 'infiltrate') return `Espion : ${click} le bâtiment ennemi où entrer ${cancel}`;
    if (m.t === 'supply') return `${m.give ? 'Livraison' : 'Chargement'} : ${click} la base à ${m.give ? 'approvisionner' : 'vider'} ${cancel}`;
    if (m.t === 'board') return `Embarquement : ${click} le véhicule où monter, ou ailleurs pour le plus proche ${cancel}`;
    if (m.t === 'unload') return `Débarquement : ${click} l'endroit où déposer les soldats ${cancel}`;
    if (m.t === 'power') return `${m.kind === 'satellite' ? `Satellite : ${click} un point à survoler` : `${m.kind === 'silo' ? 'Missile de croisière' : m.kind === 'icbm' ? 'Missile intercontinental' : 'Cyberattaque'} : ${click} la zone visée`}, sur la carte ou la mini-carte ${cancel}`;
    const { name, line } = BUILDINGS[m.kind];
    if (line) return `${name} : ${TOUCH ? 'pose le doigt' : 'maintiens le clic'} et trace une ligne ${cancel}`;
    if (m.kind === 'derrick') return `Derrick : ${click} une flaque de pétrole ${cancel}`;
    return TOUCH ? `${name} : touche l'endroit où bâtir ${cancel}` : `${name} : clique pour placer, Maj pour en poser plusieurs ${cancel}`;
  }

  private cancelDrag(): void {
    this.drag = null;
    this.pan = null;
    this.lineFrom = null;
    this.box.hidden = true;
    this.touches.clear();
  }

  private down(e: PointerEvent): void {
    if (!this.game.active) return;
    this.game.audio.unlock();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.game.view.canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.moved = 0;
      if (this.touches.size === 2) this.pinch = this.spread();
      if (this.mode?.t === 'build' && BUILDINGS[this.mode.kind].line) this.lineFrom = this.cell(e.clientX, e.clientY);
      return;
    }
    if (e.button === 1) {
      e.preventDefault();
      this.pan = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button === 2) {
      if (this.mode) this.setMode(null);
      else this.game.contextOrder(e.clientX, e.clientY, e.shiftKey);
      return;
    }
    if (e.button !== 0) return;
    if (this.mode) {
      this.modeClick(e.clientX, e.clientY, e.shiftKey);
      return;
    }
    this.drag = { x: e.clientX, y: e.clientY, box: false };
  }

  private cell(px: number, py: number): { x: number; y: number } | null {
    const p = this.game.view.pick(px, py);
    return p && { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  private modeClick(px: number, py: number, shift: boolean): void {
    const m = this.mode!;
    if (m.t === 'attack') {
      this.game.attackMoveAt(px, py, shift);
      this.setMode(null);
      return;
    }
    if (m.t === 'infiltrate') {
      if (this.game.infiltrateAt(px, py, shift)) this.setMode(null);
      else this.game.hud.toast('Vise un bâtiment ennemi terminé', true);
      return;
    }
    if (m.t === 'supply') {
      if (this.game.supplyAt(px, py, m.give, shift)) this.setMode(null);
      else this.game.hud.toast(m.give ? 'Vise une base à réservoir : aérodrome, héliport ou base avancée' : 'Rien à prendre ici', true);
      return;
    }
    if (m.t === 'board') {
      this.game.boardAt(px, py, shift);
      this.setMode(null);
      return;
    }
    if (m.t === 'unload') {
      const p = this.game.view.pick(px, py);
      if (p) this.game.unloadAt(p.x, p.y, shift);
      this.setMode(null);
      return;
    }
    if (m.t === 'signal') {
      const p = this.game.view.pick(px, py);
      if (p) this.game.signalAt(p.x, p.y);
      this.setMode(null);
      return;
    }
    if (m.t === 'power') {
      const p = this.game.view.pick(px, py);
      if (p && this.game.usePower(m.building, m.kind, p.x, p.y)) this.setMode(null);
      return;
    }
    if (BUILDINGS[m.kind].line) {
      this.lineFrom = this.cell(px, py);
      return;
    }
    const tiles = this.ghostTiles(m.kind, px, py);
    if (tiles.length > 0 && this.game.placeBuilding(m.kind, tiles, shift) && !shift) this.setMode(null);
  }

  /** Cases couvertes par le bâtiment sous le curseur, avec leur validité. */
  private ghostTiles(kind: BuildingKind, px: number, py: number): { x: number; y: number; ok: boolean }[] {
    const def = BUILDINGS[kind];
    const p = this.game.view.pick(px, py);
    if (!p) return [];
    if (def.line) {
      const c = { x: Math.floor(p.x), y: Math.floor(p.y) };
      const from = this.lineFrom ?? c;
      return lineTiles(from.x, from.y, c.x, c.y).map(([x, y]) => ({ x, y, ok: this.game.canPlaceTile(kind, x, y) }));
    }
    let tx = Math.round(p.x - def.w / 2);
    let ty = Math.round(p.y - def.h / 2);
    if (kind === 'derrick') {
      const o = this.game.view.map.oil.find((s) => Math.hypot(s.x + 1 - p.x, s.y + 1 - p.y) < 2.6);
      if (o) {
        tx = o.x;
        ty = o.y;
      }
    }
    const spot = kind !== 'derrick' || this.game.view.map.oil.some((o) => o.x === tx && o.y === ty);
    const out: { x: number; y: number; ok: boolean }[] = [];
    for (let y = ty; y < ty + def.h; y++) {
      for (let x = tx; x < tx + def.w; x++) out.push({ x, y, ok: spot && this.game.canPlaceTile(kind, x, y) });
    }
    return out;
  }

  private spread(): number {
    const [a, b] = [...this.touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private move(e: PointerEvent): void {
    const { view } = this.game;
    if (e.pointerType === 'touch') {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      const dx = e.clientX - t.x;
      const dy = e.clientY - t.y;
      t.x = e.clientX;
      t.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      if (this.touches.size === 2) {
        const s = this.spread();
        view.zoom *= this.pinch / Math.max(1, s);
        this.pinch = s;
      } else if (!this.lineFrom && this.moved > 8) {
        this.panBy(dx, dy);
      }
      return;
    }
    if (this.pan) {
      this.panBy(e.clientX - this.pan.x, e.clientY - this.pan.y);
      this.pan = { x: e.clientX, y: e.clientY };
      return;
    }
    if (this.drag) {
      const w = Math.abs(e.clientX - this.drag.x);
      const h = Math.abs(e.clientY - this.drag.y);
      if (w + h > 8) this.drag.box = true;
      if (this.drag.box) {
        this.box.hidden = false;
        this.box.style.left = `${Math.min(e.clientX, this.drag.x)}px`;
        this.box.style.top = `${Math.min(e.clientY, this.drag.y)}px`;
        this.box.style.width = `${w}px`;
        this.box.style.height = `${h}px`;
      }
    }
  }

  private panBy(dx: number, dy: number): void {
    const { view } = this.game;
    const k = 1 / view.scale;
    const right = -dx * k * Math.SQRT1_2;
    const up = (dy * k * Math.SQRT1_2) / 0.78;
    view.target.x += right + up;
    view.target.y += right - up;
    view.clampTarget();
  }

  private up(e: PointerEvent): void {
    if (!this.game.active) return this.cancelDrag();
    if (e.pointerType === 'touch') {
      const two = this.touches.size === 2;
      this.touches.delete(e.pointerId);
      if (this.lineFrom) return this.finishLine(e);
      if (two || this.moved > 8) return;
      if (this.mode) this.modeClick(e.clientX, e.clientY, false);
      else {
        // Deux touches rapides sur une unité : toutes celles du même modèle à l'écran.
        const hit = this.game.hitAt(e.clientX, e.clientY);
        if (this.isDouble(hit, e) && isUnit(hit!) && hit.owner === this.game.ownerId) this.game.selectSameKind(hit.kind, false);
        else {
          if (!hit) this.game.signpost(e.clientX, e.clientY);
          this.game.tap(e.clientX, e.clientY);
        }
      }
      return;
    }
    if (this.pan) {
      this.pan = null;
      return;
    }
    if (this.lineFrom) return this.finishLine(e);
    if (!this.drag || e.button !== 0) return;
    const d = this.drag;
    this.drag = null;
    this.box.hidden = true;
    if (d.box) {
      this.game.selectBox(
        Math.min(d.x, e.clientX),
        Math.min(d.y, e.clientY),
        Math.max(d.x, e.clientX),
        Math.max(d.y, e.clientY),
        e.shiftKey,
      );
      return;
    }
    const hit = this.game.hitAt(e.clientX, e.clientY);
    if (this.isDouble(hit, e) && isUnit(hit!)) this.game.selectSameKind(hit.kind, e.shiftKey);
    else {
      if (!hit) this.game.signpost(e.clientX, e.clientY);
      this.game.selectHit(hit, e.shiftKey);
    }
  }

  /** Deux clics au même endroit sur le même modèle : dans un groupe serré, ce n'est pas toujours la même unité. */
  private isDouble(hit: UnitView | BuildingView | null, e: PointerEvent): boolean {
    const last = this.lastClick;
    const what = hit ? `${hit.kind}:${hit.owner}` : '';
    this.lastClick = { t: e.timeStamp, x: e.clientX, y: e.clientY, what };
    return hit !== null && what === last.what && e.timeStamp - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 26;
  }

  private finishLine(e: PointerEvent): void {
    const m = this.mode;
    if (m?.t === 'build') {
      const tiles = this.ghostTiles(m.kind, e.clientX, e.clientY).filter((t) => t.ok);
      if (tiles.length > 0) this.game.placeBuilding(m.kind, tiles, e.shiftKey);
    }
    this.lineFrom = null;
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (!this.game.active) return;
    const { view } = this.game;
    const before = view.pick(e.clientX, e.clientY);
    const old = view.zoom;
    view.zoom *= Math.exp(Math.sign(e.deltaY) * Math.min(0.2, Math.abs(e.deltaY) * 0.0016));
    view.clampTarget();
    if (before) {
      // Le point sous le curseur reste sous le curseur.
      const k = 1 - view.zoom / old;
      view.target.x += (before.x - view.target.x) * k;
      view.target.y += (before.y - view.target.y) * k;
      view.clampTarget();
    }
  }

  private key(e: KeyboardEvent): void {
    const { game } = this;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (!game.active) {
      if (e.code === 'Escape') game.escape();
      return;
    }
    this.held.add(e.code);
    if (learnKey(e)) game.refreshCommands();
    if (/^Digit[1-9]$/.test(e.code)) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) {
        this.groups.set(e.code, game.ownSelection());
        game.hud.toast(`Groupe ${e.code.slice(5)} enregistré`);
      } else {
        const ids = (this.groups.get(e.code) ?? []).filter((id) => game.view.units.has(id) || game.view.buildings.has(id));
        if (ids.length > 0) {
          game.select(ids);
          const now = performance.now();
          if (this.lastDigit.code === e.code && now - this.lastDigit.t < 450) game.centerOnSelection();
          this.lastDigit = { code: e.code, t: now };
        }
      }
      return;
    }
    if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey) && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) game.onQuickSave();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const slot = GRID.indexOf(e.code);
    if (slot >= 0) {
      game.hud.press(slot);
      return;
    }
    switch (e.code) {
      case 'Escape':
        if (this.mode) this.setMode(null);
        else if (game.talk.open) game.talk.toggle(false);
        else if (game.diplo.open) game.diplo.toggle(false);
        else if (game.view.selected.size > 0) game.select([]);
        else game.escape();
        break;
      case 'Tab':
        e.preventDefault();
        game.nextIdle();
        break;
      case 'Space':
        e.preventDefault();
        game.gotoAlert();
        break;
      case 'KeyH':
        game.gotoHq();
        break;
      case 'Enter':
      case 'NumpadEnter':
        // Sur un bouton, Entrée l'actionne déjà.
        if ((e.target as HTMLElement).tagName === 'BUTTON') break;
        e.preventDefault();
        game.talk.toggle(true);
        break;
      case 'KeyN':
        game.diplo.toggle();
        break;
      case 'KeyG':
        game.selectArmy();
        break;
      case 'KeyB':
        game.selectPlanes();
        break;
      case 'KeyI':
        game.togglePerf();
        break;
      case 'Delete':
      case 'Backspace':
        game.dismiss();
        break;
      case 'KeyP':
      case 'Pause':
        game.escape();
        break;
    }
  }

  /** Appelé à chaque image : caméra et aperçu de construction. */
  update(dt: number): void {
    const { view } = this.game;
    let r = 0;
    let u = 0;
    if (this.held.has('ArrowLeft')) r--;
    if (this.held.has('ArrowRight')) r++;
    if (this.held.has('ArrowUp')) u++;
    if (this.held.has('ArrowDown')) u--;
    if (this.mouse.inside && !this.pan && document.hasFocus()) {
      if (this.mouse.x <= EDGE) r--;
      else if (this.mouse.x >= innerWidth - EDGE - 1) r++;
      if (this.mouse.y <= EDGE) u++;
      else if (this.mouse.y >= innerHeight - EDGE - 1) u--;
    }
    if (r !== 0 || u !== 0) {
      const v = dt * view.zoom * 0.95 * Math.SQRT1_2;
      view.target.x += (r + u * 1.2) * v;
      view.target.y += (r - u * 1.2) * v;
      view.clampTarget();
    }
    if (this.mode?.t === 'build') {
      const over = this.mouse.overView || this.touches.size > 0;
      const tiles = over ? this.ghostTiles(this.mode.kind, this.mouse.x, this.mouse.y) : [];
      view.setGhost(this.mode.kind, tiles);
      const pipe = this.game.pipeHint(this.mode.kind, tiles);
      if (pipe) this.game.hud.mode(pipe);
      if (BUILDINGS[this.mode.kind].line && this.lineFrom) {
        const n = tiles.filter((t) => t.ok).length;
        this.game.hud.mode(`${BUILDINGS[this.mode.kind].name} : ${n} case${n > 1 ? 's' : ''}, ${n * BUILDINGS[this.mode.kind].cost.steel} acier`);
      }
    }
    if (this.mode?.t === 'power') {
      const p = this.mouse.overView && this.mouse.inside ? view.pick(this.mouse.x, this.mouse.y) : null;
      const { kind, radius } = BUILDINGS[this.mode.kind].power!;
      if (kind === 'scan') {
        const band = p && this.game.bandTo(this.mode.building, p.x, p.y);
        view.aimBand = band && { ...band, css: '#d9f2c4' };
      } else if (kind === 'icbm') {
        const at = this.locked ?? p;
        view.aim = at && { ...at, r: radius, css: this.locked ? '#ff3b26' : '#ffb0a0' };
      } else view.aim = p && { ...p, r: kind === 'cyber' ? radius : UNITS.cruise.weapon!.splash, css: kind === 'cyber' ? '#8fd8ff' : '#ff6a55' };
    }
    if (this.mouse.overView && this.mouse.inside && !this.drag?.box && !this.pan) {
      view.hovered = this.game.hitAt(this.mouse.x, this.mouse.y)?.id ?? 0;
    } else {
      view.hovered = 0;
    }
  }
}

export function isUnit(h: UnitView | BuildingView): h is UnitView {
  return (h.kind as string) in UNITS;
}

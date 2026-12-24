import { TPS } from '../sim/data';
import { esc, morph } from './hud';

/** Zone à quitter : point visé par un missile, ou retombées. */
export interface Danger {
  /** Missile en vol, ou 0 pour des retombées. */
  id: number;
  x: number;
  y: number;
  /** Tics avant l'impact, ou avant que la zone soit sûre. */
  left: number;
  title: string;
  detail: string;
  /** Quelque chose à nous est dans la zone. */
  ours: boolean;
  /** Unités à faire sortir. */
  units: number[];
}

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Bandeau d'alerte : missiles en vol et retombées, avec le compte à rebours et l'ordre d'évacuer. */
export class StrikeBoard {
  onSee: (x: number, y: number) => void = () => {};
  onFlee: (d: Danger) => void = () => {};
  private list: Danger[] = [];
  private key = '';

  constructor() {
    $('strike').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      const d = b && this.list[Number(b.dataset.n)];
      if (!d) return;
      if (b.dataset.act === 'flee') this.onFlee(d);
      else this.onSee(d.x, d.y);
    });
  }

  update(list: Danger[]): void {
    // D'abord ce qui nous menace, puis le plus proche dans le temps.
    this.list = [...list].sort((a, b) => Number(b.ours) - Number(a.ours) || a.left - b.left).slice(0, 2);
    const html = this.list
      .map((d, n) => {
        const go = d.units.length;
        return (
          `<article class="${d.id ? 'flight' : 'ash'}${d.ours ? ' ours' : ''}"><b class="count">${Math.max(0, Math.ceil(d.left / TPS))}<small>s</small></b>` +
          `<div><h2>${esc(d.title)}</h2>${d.ours ? `<p>${esc(d.detail)}</p>` : ''}` +
          `${go > 0 ? `<div class="acts"><button type="button" class="yes" data-act="flee" data-n="${n}">Évacuer ${go} unité${go > 1 ? 's' : ''}</button></div>` : ''}</div>` +
          `<button type="button" class="see" data-act="see" data-n="${n}">Voir</button></article>`
        );
      })
      .join('');
    if (html === this.key) return;
    this.key = html;
    const box = $('strike');
    const next = document.createElement('div');
    next.innerHTML = html;
    morph(box, next);
    box.hidden = this.list.length === 0;
    // Les autres messages se décalent sous le bandeau.
    $('hud').style.setProperty('--strike', `${box.hidden ? 0 : box.offsetHeight + 6}px`);
  }
}

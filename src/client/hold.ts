import { esc, morph } from './hud';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Encadré au milieu de l'écran quand une partie à plusieurs est arrêtée : pause commune, ou joueur absent. */
export class HoldBoard {
  onResume: () => void = () => {};
  onSkip: () => void = () => {};
  private key = '';

  constructor() {
    $('hold').addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'resume') this.onResume();
      if (act === 'skip') this.onSkip();
    });
  }

  clear(): void {
    this.put('');
  }

  /** `by` : qui a demandé la pause, ou null si c'est nous. */
  pause(by: string | null): void {
    this.put(`<h2>${by === null ? 'Tu as mis la partie en pause' : `Pause demandée par ${esc(by)}`}</h2><p>Chacun peut la reprendre.</p><div class="acts"><button type="button" class="yes" data-act="resume">Reprendre</button></div>`);
  }

  /** Nous revenons dans une partie qui a continué sans nous. */
  comeback(): void {
    this.put("<h2>Retour dans la partie</h2><p>Encore un instant : tu reprends ton camp là où il en est.</p>");
  }

  /** `cut` : nous n'entendons plus personne, le souci vient peut-être d'ici. */
  wait(names: string[], left: number, skip: boolean, cut: boolean): void {
    const s = Math.max(1, Math.ceil(left / 1000));
    const many = names.length > 1;
    this.put(
      `<h2>${cut ? 'Liaison perdue avec' : 'En attente de'} ${esc(names.join(' et '))}</h2>` +
        `<p>${cut ? 'La liaison se rétablit toute seule si ton réseau revient. ' : ''}Dans ${s} s, l'ordinateur ${cut ? (many ? 'jouera pour eux' : 'jouera à sa place') : `prendra ${many ? 'leurs places' : 'sa place'}, jusqu'à ${many ? 'leur' : 'son'} retour`}.</p>` +
        (skip ? '<div class="acts"><button type="button" data-act="skip">Continuer sans attendre</button></div>' : ''),
    );
  }

  private put(html: string): void {
    if (html === this.key) return;
    this.key = html;
    const next = document.createElement('div');
    next.innerHTML = html;
    morph($('hold'), next);
    $('hold').hidden = html === '';
  }
}

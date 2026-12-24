import { TEAM_COLORS } from '../render/palette';
import { esc } from './hud';
import { TOUCH } from './input';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Phrases prêtes : une guerre laisse peu de temps pour écrire, surtout au doigt. */
const PHRASES = ["On m'attaque !", "J'attaque, viens !", "Attends-moi", "Il me faut de l'acier", 'Il me faut du pétrole', 'On fait la paix ?', 'Une minute, je reviens', 'Bien joué !'];
const KEEP = 8;
const SHOWN = 9000;

export interface Said {
  name: string;
  color: number;
  text: string;
  /** Réservé aux alliés. */
  allies: boolean;
}

/** Messages entre joueurs : une phrase toute prête d'un geste, ou une ligne à écrire. */
export class TalkPanel {
  onSay: (text: string, allies: boolean) => void = () => {};
  /** Au moins un allié est un joueur. */
  friends: () => boolean = () => false;
  onOpen: () => void = () => {};
  open = false;
  private log: Said[] = [];
  private toAllies = false;

  constructor() {
    $('talk').innerHTML = `<header><h2>Messages</h2><button type="button" data-act="close">Fermer</button></header>
      <ul id="talk-log"></ul>
      <div class="seg" id="talk-to" role="group" aria-label="Destinataires"><button type="button" data-to="all">Tous</button><button type="button" data-to="allies">Alliés</button></div>
      <div class="phrases">${PHRASES.map((p) => `<button type="button" data-say="${esc(p)}">${p}</button>`).join('')}</div>
      <form><input id="talk-text" maxlength="80" autocomplete="off" enterkeyhint="send" aria-label="Message" placeholder="Écrire un message"><button type="submit">Envoyer</button></form>`;
    $('talk').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.act === 'close') this.toggle(false);
      else if (b?.dataset.to) {
        this.toAllies = b.dataset.to === 'allies';
        this.draw();
      } else if (b?.dataset.say) this.say(b.dataset.say);
    });
    $('talk').querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const box = $('talk-text') as HTMLInputElement;
      if (box.value.trim()) this.say(box.value);
      else this.toggle(false);
      box.value = '';
    });
    $('talk').addEventListener('keydown', (e) => {
      // Ce qui s'écrit ici ne commande pas l'armée.
      e.stopPropagation();
      if (e.key === 'Escape') this.toggle(false);
    });
    $('talk-btn').addEventListener('click', () => this.toggle());
  }

  /** `on` : partie à plusieurs. */
  load(on: boolean): void {
    this.log = [];
    this.toAllies = false;
    $('talk-btn').hidden = !on;
    this.toggle(false);
  }

  toggle(v = !this.open): void {
    this.open = v && !$('talk-btn').hidden;
    $('talk').hidden = !this.open;
    $('talk-btn').setAttribute('aria-pressed', String(this.open));
    if (!this.open) return $('talk-text').blur();
    this.onOpen();
    this.draw();
    // Au doigt, le clavier couvrirait les phrases prêtes.
    if (!TOUCH) $('talk-text').focus();
  }

  private say(text: string): void {
    this.onSay(text.replace(/\s+/g, ' ').trim(), this.toAllies && this.friends());
    this.toggle(false);
  }

  add(s: Said): void {
    this.log.push(s);
    this.log = this.log.slice(-KEEP);
    if (this.open) this.draw();
    const box = $('toasts');
    while (box.children.length >= 4) box.firstElementChild!.remove();
    const t = document.createElement('div');
    t.className = 'toast said';
    t.innerHTML = this.line(s);
    box.append(t);
    setTimeout(() => t.remove(), SHOWN);
  }

  private line({ name, color, text, allies }: Said): string {
    return `<i class="flag" style="background:${TEAM_COLORS[color].css}"></i><b>${esc(name)}${allies ? ' <small>(alliés)</small>' : ''}</b> ${esc(text)}`;
  }

  private draw(): void {
    const friends = this.friends();
    $('talk-to').hidden = !friends;
    for (const b of $('talk-to').querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.dataset.to === 'allies') === (this.toAllies && friends)));
    $('talk-log').innerHTML = this.log.map((s) => `<li>${this.line(s)}</li>`).join('');
  }
}

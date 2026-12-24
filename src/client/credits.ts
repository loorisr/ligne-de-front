import barlow from '../../node_modules/@fontsource/barlow/LICENSE?raw';
import stencil from '../../node_modules/@fontsource/stardos-stencil/LICENSE?raw';
import secp256k1 from '../../node_modules/@noble/secp256k1/LICENSE?raw';
import three from '../../node_modules/three/LICENSE?raw';
import trystero from '../../node_modules/trystero/LICENSE?raw';
import { esc } from './hud';

export const SOURCE = 'https://github.com/loorisr/ligne-de-front';

/** Ce que la page embarque et qui n'est pas de nous. Chaque licence demande d'être reproduite. */
const PARTS: [name: string, what: string, license: string, text: string][] = [
  ['Three.js', 'affichage 3D', 'MIT', three],
  ['Trystero', 'liaison directe entre joueurs', 'MIT', trystero],
  ['noble-secp256k1', 'signatures pour les relais Nostr', 'MIT', secp256k1],
  ['Barlow et Barlow Condensed', 'polices de caractères', 'SIL OFL 1.1', barlow],
  ['Stardos Stencil', 'police du titre', 'SIL OFL 1.1', stencil],
];

/** L'en-tête des polices répète le même auteur pour chaque graisse : une fois suffit. Les lignes se coupent à la largeur de l'écran. */
const tidy = (text: string): string => {
  const [head, ...rest] = text.trim().split('\n');
  return [head.split(/ \S+\.ttf: /)[0], ...rest].join('\n').replace(/([^\n-])\n(?=[^\n-])/g, '$1 ');
};

export const credits = (): string => `
  <p class="lead">Ligne de front est un logiciel libre. Copyright © 2026 loorisr.</p>
  <p>Tu peux l'utiliser, l'étudier, le modifier et le partager selon les termes de la <a href="${SOURCE}/blob/main/LICENSE" target="_blank" rel="noopener">licence publique générale GNU Affero, version 3</a>. Si tu en proposes une version modifiée, même en ligne, son code doit rester accessible sous la même licence. Le jeu est fourni sans aucune garantie.</p>
  <p class="home"><a href="${SOURCE}" target="_blank" rel="noopener">Code source</a></p>
  <h2>Ce que le jeu utilise</h2>
  <div class="parts">${PARTS.map(([name, what, license, text]) => `<details><summary><b>${name}</b> <small>${what}, licence ${license}</small></summary><pre>${esc(tidy(text))}</pre></details>`).join('')}</div>`;

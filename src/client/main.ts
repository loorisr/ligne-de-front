import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/stardos-stencil/latin-700.css';
import './style.css';
import { Game } from './game';
import { Screens } from './screens';

const boot = document.getElementById('boot')!;

function start(): void {
  let game: Game;
  try {
    game = new Game(document.getElementById('view') as HTMLCanvasElement);
  } catch (e) {
    boot.textContent = "Ce navigateur n'affiche pas la 3D (WebGL 2). Essaie avec une version récente de Firefox, Chrome ou Edge.";
    console.error(e);
    return;
  }
  const screens = new Screens(game);
  screens.demo();
  if (location.hash === '#credits') screens.credits();
  else if (!screens.invited()) screens.menu();
  const loop = (now: number): void => {
    game.frame(now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  boot.remove();
  // Accès pour les tests automatiques.
  (window as unknown as { __game: Game }).__game = game;
}

// Une image d'abord, pour que le message d'attente s'affiche.
requestAnimationFrame(() => setTimeout(start, 0));

import type { Snapshot } from '../sim/snapshot';
import type { Command, GameConfig, PlayerId } from '../sim/types';
import { Runner, type ToHost } from './runner';
import SimWorker from './worker?worker&inline';

/** Partie en cours, calculée à part de l'affichage. */
export interface GameHost {
  send(cmd: Command): void;
  setSpeed(value: number): void;
  setPaused(value: boolean): void;
  spectate(): void;
  skip(ticks: number): void;
  dispose(): void;
}

export function startGame(config: GameConfig, viewer: PlayerId, onSnapshot: (s: Snapshot) => void): GameHost {
  let post: (m: ToHost) => void = () => {};
  let stop: () => void = () => {};

  // Repli : sans Web Worker utilisable, tout tourne dans la page.
  const inPage = (missed: ToHost[]): void => {
    const runner = new Runner(config, viewer, onSnapshot);
    const timer = setInterval(() => runner.advance(performance.now()), 8);
    post = (m) => runner.receive(m);
    stop = () => clearInterval(timer);
    missed.forEach(post);
  };

  try {
    const worker = new SimWorker();
    // Un blocage par le navigateur n'est signalé qu'après coup : les messages
    // envoyés avant la première réponse sont gardés pour le repli.
    let sent: ToHost[] | null = [];
    worker.onmessage = (e: MessageEvent<Snapshot>) => {
      sent = null;
      onSnapshot(e.data);
    };
    worker.onerror = (e) => {
      if (!sent) {
        console.error('Erreur du moteur', e.message);
        return;
      }
      worker.terminate();
      inPage(sent);
    };
    post = (m) => {
      sent?.push(m);
      worker.postMessage(m);
    };
    stop = () => {
      worker.onerror = null;
      worker.terminate();
    };
    worker.postMessage({ type: 'start', config, viewer } satisfies ToHost);
  } catch {
    inPage([]);
  }
  return {
    send: (cmd) => post({ type: 'cmd', cmd }),
    setSpeed: (value) => post({ type: 'speed', value }),
    setPaused: (value) => post({ type: 'pause', value }),
    spectate: () => post({ type: 'spectate' }),
    skip: (ticks) => post({ type: 'skip', ticks }),
    dispose: () => stop(),
  };
}

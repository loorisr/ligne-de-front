import type { Snapshot } from '../sim/snapshot';
import type { Command, GameConfig, PlayerId } from '../sim/types';
import { Runner, type ToHost } from './runner';
import SimWorker from './worker?worker&inline';

/** Partie en cours, calculée à part de l'affichage. */
export interface GameHost {
  send(cmd: Command): void;
  setSpeed(value: number): void;
  setPaused(value: boolean): void;
  dispose(): void;
}

export function startGame(config: GameConfig, viewer: PlayerId, onSnapshot: (s: Snapshot) => void): GameHost {
  let post: (m: ToHost) => void;
  let stop: () => void;
  try {
    const worker = new SimWorker();
    worker.onmessage = (e: MessageEvent<Snapshot>) => onSnapshot(e.data);
    post = (m) => worker.postMessage(m);
    stop = () => worker.terminate();
    post({ type: 'start', config, viewer });
  } catch {
    // Navigateur sans Web Worker utilisable : tout tourne dans la page.
    const runner = new Runner(config, viewer, onSnapshot);
    const timer = setInterval(() => runner.advance(performance.now()), 8);
    post = (m) => runner.receive(m);
    stop = () => clearInterval(timer);
  }
  return {
    send: (cmd) => post({ type: 'cmd', cmd }),
    setSpeed: (value) => post({ type: 'speed', value }),
    setPaused: (value) => post({ type: 'pause', value }),
    dispose: () => stop(),
  };
}

import type { Snapshot } from '../sim/snapshot';
import type { Turn } from '../net/lockstep';
import type { Command, Difficulty, GameConfig, PlayerId } from '../sim/types';
import { Runner, type FromHost, type HostSave, type ToHost } from './runner';
import SimWorker from './worker?worker&inline';

/** Partie en cours, calculée à part de l'affichage. */
export interface GameHost {
  send(cmd: Command): void;
  setSpeed(value: number): void;
  setPaused(value: boolean): void;
  spectate(): void;
  skip(ticks: number): void;
  /** À plusieurs : ordres de tous pour le tour suivant. */
  turn(t: Turn): void;
  /** État complet de la partie. Échoue si le moteur ne répond pas. */
  save(): Promise<HostSave>;
  dispose(): void;
}

/** Partie à plusieurs : le moteur suit les tours qu'on lui donne, et rend compte de son avance. */
export interface Net {
  /** Niveau des IA qui remplacent les partants. */
  level: Difficulty;
  began(n: number, wait: number): void;
  hash(n: number, hash: number): void;
  /** Partie enregistrée à la fin de ce tour. */
  state(n: number, save: HostSave): void;
}

export function startGame(config: GameConfig, viewer: PlayerId, onSnapshot: (s: Snapshot) => void, from?: HostSave, net?: Net): GameHost {
  const waiting = new Map<number, (s: HostSave) => void>();
  let nextSave = 1;
  const hear = (m: FromHost): void => {
    if (m.type === 'snap') return onSnapshot(m.snap);
    if (m.type === 'began') return net?.began(m.n, m.wait);
    if (m.type === 'hash') return net?.hash(m.n, m.hash);
    if (m.type === 'state') return net?.state(m.n, m.save);
    waiting.get(m.id)?.(m.save);
    waiting.delete(m.id);
  };
  let post: (m: ToHost) => void = () => {};
  let stop: () => void = () => {};

  // Repli : sans Web Worker utilisable, tout tourne dans la page.
  const inPage = (missed: ToHost[]): void => {
    const runner = new Runner(config, viewer, hear, from, net?.level);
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
    worker.onmessage = (e: MessageEvent<FromHost>) => {
      sent = null;
      hear(e.data);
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
    worker.postMessage({ type: 'start', config, viewer, from, net: net?.level } satisfies ToHost);
  } catch {
    inPage([]);
  }
  return {
    send: (cmd) => post({ type: 'cmd', cmd }),
    setSpeed: (value) => post({ type: 'speed', value }),
    setPaused: (value) => post({ type: 'pause', value }),
    spectate: () => post({ type: 'spectate' }),
    skip: (ticks) => post({ type: 'skip', ticks }),
    turn: (turn) => post({ type: 'turn', turn }),
    save: () =>
      new Promise((resolve, reject) => {
        const id = nextSave++;
        waiting.set(id, resolve);
        setTimeout(() => waiting.delete(id) && reject(new Error('le moteur ne répond pas')), 6000);
        post({ type: 'save', id });
      }),
    dispose: () => stop(),
  };
}

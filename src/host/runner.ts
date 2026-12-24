import { HASH_EVERY, TURN_TICKS, type Turn } from '../net/lockstep';
import { TPS } from '../sim/data';
import { loadWorld, saveWorld, type WorldSave } from '../sim/save';
import { SPECTATOR, takeSnapshot, type Snapshot } from '../sim/snapshot';
import type { Command, Difficulty, GameConfig, PlayerCommand, PlayerId } from '../sim/types';
import { World } from '../sim/world';

/** Délai entre l'émission d'un ordre et son exécution, en solo. À plusieurs, Lockstep s'en charge. */
export const COMMAND_DELAY = 2;

/** Partie enregistrée : l'état du moteur et les ordres donnés mais pas encore exécutés. */
export interface HostSave {
  world: WorldSave;
  pending: [tick: number, commands: PlayerCommand[]][];
}

export type FromHost =
  | { type: 'snap'; snap: Snapshot }
  | { type: 'save'; id: number; save: HostSave }
  /** À plusieurs : le moteur entame ce tour, après l'avoir attendu `wait` ms. */
  | { type: 'began'; n: number; wait: number }
  /** Empreinte de la partie à la fin d'un tour. */
  | { type: 'hash'; n: number; hash: number }
  /** Partie enregistrée à la fin d'un tour, comme chez tous les autres joueurs. */
  | { type: 'state'; n: number; save: HostSave };

export type ToHost =
  /** `net` : partie à plusieurs, qui n'avance qu'avec les tours reçus. L'IA de ce niveau remplace les partants. */
  | { type: 'start'; config: GameConfig; viewer: PlayerId; from?: HostSave; net?: Difficulty }
  | { type: 'turn'; turn: Turn }
  | { type: 'save'; id: number }
  | { type: 'cmd'; cmd: Command }
  | { type: 'speed'; value: number }
  | { type: 'pause'; value: boolean }
  /** Joueur éliminé : il voit désormais toute la carte et n'ordonne plus rien. */
  | { type: 'spectate' }
  /** Avance d'un coup, pour les tests. */
  | { type: 'skip'; ticks: number };

/** Fait avancer la partie au bon rythme et publie une photographie par tic. */
export class Runner {
  private world: World;
  private schedule = new Map<number, PlayerCommand[]>();
  private speed = 1;
  private paused = false;
  private last = -1;
  private debt = 0;
  /** À plusieurs : tours reçus, tour en cours, tics joués dans ce tour, temps passé à attendre le suivant. */
  private turns: Turn[] = [];
  private turn: Turn | null = null;
  private phase = 0;
  private starved = 0;

  constructor(
    config: GameConfig,
    private viewer: PlayerId,
    private reply: (m: FromHost) => void,
    from?: HostSave,
    private net?: Difficulty,
  ) {
    // Une relève change la composition des camps : la copie de l'affichage n'est pas la nôtre.
    this.world = from ? loadWorld(net ? structuredClone(from.world) : from.world) : new World(net ? structuredClone(config) : config);
    for (const [tick, cmds] of from?.pending ?? []) this.schedule.set(tick, cmds);
    this.publish(takeSnapshot(this.world, viewer, true));
  }

  private publish(snap: Snapshot): void {
    this.reply({ type: 'snap', snap });
  }

  receive(m: ToHost): void {
    if (m.type === 'cmd') {
      if (this.viewer < 0) return;
      const at = this.world.tick + COMMAND_DELAY;
      const list = this.schedule.get(at) ?? [];
      list.push({ player: this.viewer, cmd: m.cmd });
      this.schedule.set(at, list);
    } else if (m.type === 'turn') {
      this.turns.push(m.turn);
    } else if (m.type === 'save') {
      this.reply({ type: 'save', id: m.id, save: { world: saveWorld(this.world), pending: [...this.schedule] } });
    } else if (m.type === 'speed') {
      this.speed = m.value;
    } else if (m.type === 'pause') {
      this.paused = m.value;
    } else if (m.type === 'spectate') {
      this.viewer = SPECTATOR;
      this.publish(takeSnapshot(this.world, this.viewer, true));
    } else if (m.type === 'skip') {
      for (let i = 0; i < m.ticks && !this.world.over; i++) this.step();
      this.publish(takeSnapshot(this.world, this.viewer, true));
    }
  }

  private step(): void {
    const tick = this.world.tick + 1;
    const cmds = this.schedule.get(tick) ?? [];
    this.schedule.delete(tick);
    this.world.step(cmds);
  }

  advance(now: number): void {
    const dt = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (this.net) return this.follow(dt);
    if (this.paused || this.world.over) {
      this.debt = 0;
      return;
    }
    const step = 1000 / TPS / this.speed;
    // Après une longue interruption, on reprend sans rattraper le retard.
    this.debt = Math.min(this.debt + dt, step * 5);
    while (this.debt >= step && !this.world.over) {
      this.debt -= step;
      this.show(() => this.step());
    }
  }

  private show(play: () => void): void {
    const t0 = performance.now();
    play();
    const snap = takeSnapshot(this.world, this.viewer, false);
    snap.cost = performance.now() - t0;
    this.publish(snap);
  }

  /** À plusieurs, la partie s'arrête d'elle-même quand il manque les ordres de quelqu'un. */
  private follow(dt: number): void {
    const step = 1000 / TPS / this.speed;
    this.debt = Math.min(this.debt + dt, step * 5);
    while (this.debt >= step && !this.world.over) {
      if (this.phase === 0) {
        const t = this.turns.shift();
        if (!t) {
          // Prêt à repartir dès que le tour arrive, sans courir après le temps perdu.
          this.starved += this.debt - step;
          this.debt = step;
          return;
        }
        this.reply({ type: 'began', n: t.n, wait: this.starved });
        this.starved = 0;
        this.turn = t;
        for (const p of t.relief) this.world.relieve(p, this.net!);
        for (const p of t.back) this.world.restore(p);
      }
      this.debt -= step;
      const { n, cmds, idle, save } = this.turn!;
      if (!idle) {
        const first = this.phase === 0;
        this.show(() => this.world.step(first ? cmds : []));
      }
      this.phase = (this.phase + 1) % TURN_TICKS;
      if (this.phase > 0) continue;
      if (n % HASH_EVERY === 0) this.reply({ type: 'hash', n, hash: this.world.hash() });
      // Enregistrer remet les caches à neuf : tous le font donc au même moment.
      if (save !== null) this.reply({ type: 'state', n, save: { world: saveWorld(this.world), pending: [] } });
    }
  }
}

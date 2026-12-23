import { TPS } from '../sim/data';
import { loadWorld, saveWorld, type WorldSave } from '../sim/save';
import { SPECTATOR, takeSnapshot, type Snapshot } from '../sim/snapshot';
import type { Command, GameConfig, PlayerCommand, PlayerId } from '../sim/types';
import { World } from '../sim/world';

/**
 * Délai entre l'émission d'un ordre et son exécution. Nul besoin en solo, mais
 * c'est ce qui laissera au réseau le temps de livrer les ordres à tous.
 */
export const COMMAND_DELAY = 2;

/** Partie enregistrée : l'état du moteur et les ordres donnés mais pas encore exécutés. */
export interface HostSave {
  world: WorldSave;
  pending: [tick: number, commands: PlayerCommand[]][];
}

export type FromHost = { type: 'snap'; snap: Snapshot } | { type: 'save'; id: number; save: HostSave };

export type ToHost =
  | { type: 'start'; config: GameConfig; viewer: PlayerId; from?: HostSave }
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

  constructor(
    config: GameConfig,
    private viewer: PlayerId,
    private reply: (m: FromHost) => void,
    from?: HostSave,
  ) {
    this.world = from ? loadWorld(from.world) : new World(config);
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
    if (this.paused || this.world.over) {
      this.debt = 0;
      return;
    }
    const step = 1000 / TPS / this.speed;
    // Après une longue interruption, on reprend sans rattraper le retard.
    this.debt = Math.min(this.debt + dt, step * 5);
    while (this.debt >= step && !this.world.over) {
      this.debt -= step;
      const t0 = performance.now();
      this.step();
      const snap = takeSnapshot(this.world, this.viewer, false);
      snap.cost = performance.now() - t0;
      this.publish(snap);
    }
  }
}

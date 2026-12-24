import { getRelaySockets, joinRoom, type JsonValue, type Room } from 'trystero';

/**
 * Liaison directe entre navigateurs. C'est le seul fichier qui connaît Trystero :
 * des relais publics servent à se trouver, puis tout passe d'un joueur à l'autre.
 */

export type LinkData = JsonValue;

export interface LinkEvents {
  join(peer: string): void;
  leave(peer: string): void;
  message(peer: string, data: LinkData): void;
  /** Un joueur a été trouvé, mais la liaison directe n'a pas pu s'établir. */
  refused(peer: string): void;
}

/** Chemin emprunté par la liaison. */
export type Route = 'local' | 'ipv6' | 'ipv4' | 'relay';

const APP = 'ligne-de-front';

/** Adresse d'un réseau domestique, ou masquée par le navigateur parce qu'elle en est une. */
const isPrivate = (ip: string): boolean => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.|fe80:|f[cd])/i.test(ip) || ip === '::1' || ip.endsWith('.local');

/**
 * Trystero raccroche dès que la page demande à se fermer : trop tôt pour dire au revoir,
 * et même si le joueur choisit finalement de rester. Écouteur posé avant le sien, une fois pour toutes.
 */
let guarded = false;
function holdOn(): void {
  if (guarded) return;
  guarded = true;
  addEventListener('beforeunload', (e) => e.stopImmediatePropagation());
}

export class Link {
  private readonly room: Room;
  private readonly post: (data: LinkData, to?: string) => void;

  constructor(code: string, on: LinkEvents, relays?: string[]) {
    holdOn();
    // Pas d'identité gardée dans le navigateur : chaque visite est anonyme.
    this.room = joinRoom({ appId: APP, identity: 'none', relayConfig: { warnOnRelayFailure: false, ...(relays && { urls: relays }) } }, code);
    const action = this.room.makeAction<LinkData>('jeu');
    this.post = (data, to) => void action.send(data, { target: to ?? null }).catch(() => {});
    action.onMessage((data, { peerId }) => on.message(peerId, data));
    this.room.onPeerJoin(({ peerId }) => on.join(peerId));
    this.room.onPeerLeave(({ peerId }) => on.leave(peerId));
    this.room.onError((e) => {
      if (e.code === 'peer-connect-failed' || e.code === 'handshake-failed') on.refused(e.peerId);
    });
  }

  /** À un joueur, ou à tous. */
  send(data: LinkData, to?: string): void {
    this.post(data, to);
  }

  /** Relais publics joints en ce moment. */
  static relays(): number {
    return Object.values(getRelaySockets()).filter((s) => s.readyState === WebSocket.OPEN).length;
  }

  /** Par où passe la liaison avec ce joueur, si le navigateur veut bien le dire. */
  async route(peer: string): Promise<Route | null> {
    const stats = await this.room.getPeers()[peer]?.connection?.getStats().catch(() => null);
    if (!stats) return null;
    const all = new Map<string, Record<string, unknown>>();
    stats.forEach((s, id) => all.set(id, s));
    const list = [...all.values()];
    const chosen = list.find((s) => s.type === 'transport' && s.selectedCandidatePairId)?.selectedCandidatePairId as string | undefined;
    const pair = (chosen && all.get(chosen)) || list.find((s) => s.type === 'candidate-pair' && (s.selected || (s.nominated && s.state === 'succeeded')));
    if (!pair) return null;
    const near = all.get(pair.localCandidateId as string);
    const far = all.get(pair.remoteCandidateId as string);
    if (near?.candidateType === 'relay' || far?.candidateType === 'relay') return 'relay';
    const ips = [near, far].map((c) => String(c?.address ?? c?.ip ?? ''));
    if (ips.every((ip) => !ip || isPrivate(ip))) return 'local';
    return ips.some((ip) => ip.includes(':')) ? 'ipv6' : 'ipv4';
  }

  leave(): Promise<void> {
    return this.room.leave();
  }
}

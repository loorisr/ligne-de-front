/** Tous les sons sont synthétisés : aucun fichier à charger. */
type Voice = 'rifle' | 'mg' | 'cannon' | 'gun' | 'auto' | 'rocket' | 'missile' | 'salvo' | 'cruise' | 'rotor' | 'scan' | 'drone' | 'moped' | 'zap' | 'static' | 'whistle' | 'age' | 'boom' | 'bigboom' | 'collapse' | 'click' | 'order' | 'attack' | 'build' | 'alert' | 'deny' | 'ready' | 'coins' | 'win' | 'lose' | 'siren' | 'nuke' | 'sky';

const GAP: Partial<Record<Voice, number>> = { rifle: 0.035, mg: 0.05, cannon: 0.06, gun: 0.08, auto: 0.05, rocket: 0.08, missile: 0.08, salvo: 0.06, rotor: 0.2, drone: 0.12, moped: 0.3, zap: 0.1, static: 1, coins: 0.6, siren: 6, nuke: 1, whistle: 0.15, boom: 0.06, bigboom: 0.07 };

export class Audio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<Voice, number>();
  muted = false;

  /** À appeler depuis un clic : les navigateurs l'exigent. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const comp = this.ctx.createDynamicsCompressor();
    this.out = this.ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.5;
    this.out.connect(comp).connect(this.ctx.destination);
    const n = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, n, n);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.out.gain.value = m ? 0 : 0.5;
  }

  private burst(freq: number, q: number, dur: number, vol: number, pan: number, type: BiquadFilterType = 'bandpass', end = freq): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    // Le bruit enregistré dure une seconde : il tourne en boucle pour les longs grondements.
    src.loop = dur > 2;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, end), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(this.out);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  private tone(freq: number, end: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0, pan = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Sirène d'alerte : la note monte, tient et retombe, trois fois. */
  private wail(): void {
    const c = this.ctx!;
    for (let i = 0; i < 3; i++) {
      const t = c.currentTime + i * 2.9;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.5);
      g.gain.setValueAtTime(0.11, t + 1.9);
      g.gain.linearRampToValueAtTime(0.0001, t + 2.85);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1500;
      g.connect(f).connect(this.out);
      for (const k of [1, 1.19]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(190 * k, t);
        o.frequency.exponentialRampToValueAtTime(440 * k, t + 1);
        o.frequency.setValueAtTime(440 * k, t + 1.8);
        o.frequency.exponentialRampToValueAtTime(200 * k, t + 2.85);
        o.connect(g);
        o.start(t);
        o.stop(t + 2.9);
      }
    }
  }

  /** vol de 0 à 1 selon la distance, pan de -1 (gauche) à 1 (droite). */
  play(v: Voice, vol = 1, pan = 0): void {
    if (!this.ctx || this.muted || vol < 0.02) return;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(v) ?? -1) < (GAP[v] ?? 0.02)) return;
    this.last.set(v, now);
    const r = 0.9 + Math.random() * 0.2;
    switch (v) {
      case 'rifle':
        this.burst(2100 * r, 0.8, 0.13, 0.45 * vol, pan, 'bandpass', 700);
        break;
      case 'mg':
        this.burst(1500 * r, 1.2, 0.07, 0.4 * vol, pan, 'bandpass', 600);
        break;
      case 'cannon':
        this.burst(700 * r, 0.7, 0.28, 0.6 * vol, pan, 'lowpass', 120);
        this.tone(130 * r, 45, 0.22, 0.45 * vol, 'sine', 0, pan);
        break;
      case 'gun':
        this.burst(520 * r, 0.6, 0.5, 0.75 * vol, pan, 'lowpass', 70);
        this.tone(95 * r, 32, 0.4, 0.7 * vol, 'sine', 0, pan);
        break;
      case 'auto':
        this.burst(980 * r, 1, 0.09, 0.42 * vol, pan, 'bandpass', 380);
        this.tone(190 * r, 90, 0.07, 0.18 * vol, 'square', 0, pan);
        break;
      case 'rocket':
        this.burst(500 * r, 0.9, 0.5, 0.55 * vol, pan, 'bandpass', 2600);
        this.burst(300 * r, 0.6, 0.2, 0.4 * vol, pan, 'lowpass', 90);
        break;
      case 'missile':
        this.burst(700 * r, 0.8, 0.75, 0.5 * vol, pan, 'bandpass', 3400);
        this.burst(260 * r, 0.6, 0.25, 0.45 * vol, pan, 'lowpass', 80);
        break;
      case 'salvo':
        // Départs en rafale : sifflement qui monte, sans détonation.
        this.burst(620 * r, 1.1, 0.42, 0.42 * vol, pan, 'bandpass', 3000);
        this.burst(210 * r, 0.6, 0.12, 0.25 * vol, pan, 'lowpass', 80);
        break;
      case 'cruise':
        this.burst(180 * r, 0.5, 1.3, 0.85 * vol, pan, 'lowpass', 900);
        this.burst(900 * r, 0.8, 1.5, 0.3 * vol, pan, 'bandpass', 2600);
        this.tone(60, 34, 1, 0.4 * vol, 'sine', 0, pan);
        break;
      case 'rotor':
        // Battement des pales, deux coups par appel.
        for (const at of [0, 0.105]) this.tone(74 * r, 48, 0.075, 0.24 * vol, 'triangle', at, pan);
        this.burst(420 * r, 0.7, 0.2, 0.07 * vol, pan, 'bandpass', 300);
        break;
      case 'scan':
        [1180, 1480, 1180].forEach((f, i) => this.tone(f, f, 0.09, 0.1, 'sine', i * 0.13));
        break;
      case 'drone':
        // Quatre moteurs légèrement désaccordés.
        for (const k of [1, 1.07, 1.5]) this.tone(330 * r * k, 520 * r * k, 0.7, 0.05 * vol, 'sawtooth', 0, pan);
        break;
      case 'moped':
        this.tone(92 * r, 88 * r, 0.5, 0.16 * vol, 'sawtooth', 0, pan);
        this.tone(184 * r, 176 * r, 0.5, 0.07 * vol, 'square', 0, pan);
        break;
      case 'zap':
        this.burst(3200 * r, 0.7, 0.16, 0.6 * vol, pan, 'bandpass', 900);
        this.tone(140 * r, 50, 0.16, 0.4 * vol, 'sine', 0, pan);
        break;
      case 'static':
        for (let i = 0; i < 4; i++) this.tone(900 + i * 260, 240, 0.07, 0.1, 'square', i * 0.07, pan);
        this.burst(2600, 1.5, 0.35, 0.14, pan);
        break;
      case 'whistle':
        this.tone(1500 * r, 620, 0.55, 0.13 * vol, 'sine', 0, pan);
        break;
      case 'age':
        [294, 392, 494, 587, 784].forEach((f, i) => this.tone(f, f, i === 4 ? 0.8 : 0.16, 0.2, 'sawtooth', i * 0.15));
        break;
      case 'boom':
        this.burst(600 * r, 0.5, 0.4, 0.5 * vol, pan, 'lowpass', 90);
        break;
      case 'bigboom':
        this.burst(420 * r, 0.5, 0.9, 0.8 * vol, pan, 'lowpass', 50);
        this.tone(70 * r, 26, 0.6, 0.7 * vol, 'sine', 0, pan);
        break;
      case 'collapse':
        this.burst(300, 0.4, 1.6, 0.9 * vol, pan, 'lowpass', 45);
        break;
      case 'click':
        this.tone(620, 480, 0.05, 0.12, 'triangle');
        break;
      case 'order':
        this.tone(420, 560, 0.08, 0.16, 'triangle');
        break;
      case 'attack':
        this.tone(360, 250, 0.11, 0.2, 'sawtooth');
        break;
      case 'build':
        this.burst(900, 4, 0.07, 0.35, 0);
        this.tone(240, 180, 0.08, 0.2, 'triangle');
        break;
      case 'deny':
        this.tone(190, 150, 0.16, 0.2, 'square');
        break;
      case 'ready':
        this.tone(520, 520, 0.09, 0.14, 'triangle');
        this.tone(700, 700, 0.12, 0.14, 'triangle', 0.09);
        break;
      case 'coins':
        [1560, 2090, 1870].forEach((f, i) => this.tone(f * r, f * r, 0.12, 0.05 * vol, 'triangle', i * 0.055, pan));
        break;
      case 'alert':
        for (let i = 0; i < 3; i++) this.tone(466, 440, 0.14, 0.2, 'sawtooth', i * 0.18);
        break;
      case 'siren':
        this.wail();
        break;
      case 'nuke':
        this.burst(1400, 0.4, 0.5, 0.9 * vol, pan, 'lowpass', 200);
        this.burst(260, 0.5, 6, 1.2 * vol, pan, 'lowpass', 40);
        this.tone(58, 21, 4, 0.9 * vol, 'sine', 0, pan);
        this.tone(34, 22, 3, 0.7 * vol, 'sine', 0.5, pan);
        break;
      case 'sky':
        this.burst(800, 0.5, 1.4, 0.55 * vol, pan, 'lowpass', 80);
        this.tone(120, 40, 0.6, 0.4 * vol, 'sine', 0, pan);
        break;
      case 'win':
        [392, 392, 523, 659].forEach((f, i) => this.tone(f, f, i === 3 ? 0.7 : 0.18, 0.22, 'sawtooth', i * 0.2));
        break;
      case 'lose':
        [330, 294, 247, 196].forEach((f, i) => this.tone(f, f, 0.45, 0.2, 'triangle', i * 0.32));
        break;
    }
  }
}

import { FOREST, MUD, RUIN, WATER } from '../sim/map';
import { BUILDINGS } from '../sim/data';
import { TEAM_COLORS } from '../render/palette';
import type { WorldView } from '../render/view';
import type { GameConfig } from '../sim/types';

/** Mini-carte en losange, orientée comme la vue, façon carte d'état-major. */
export class Minimap {
  private ground = document.createElement('canvas');
  private img!: ImageData;
  private g: CanvasRenderingContext2D;
  private base!: Uint8ClampedArray;
  private size = 0;
  private alerts: { x: number; y: number; t: number; css: string }[] = [];
  private last = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private view: WorldView,
  ) {
    this.g = canvas.getContext('2d')!;
  }

  load(): void {
    const { map } = this.view;
    const S = map.size;
    this.size = S;
    this.ground.width = this.ground.height = S;
    this.img = new ImageData(S, S);
    this.base = new Uint8ClampedArray(S * S * 3);
    const tint: Record<number, [number, number, number]> = {
      [MUD]: [184, 161, 122],
      [FOREST]: [133, 150, 104],
      [WATER]: [118, 155, 172],
      [RUIN]: [140, 118, 94],
    };
    for (let i = 0; i < S * S; i++) this.base.set(tint[map.terrain[i]] ?? [205, 191, 155], i * 3);
    this.alerts = [];
  }

  alert(x: number, y: number, css = '#d8301f'): void {
    this.alerts.push({ x, y, t: performance.now(), css });
  }

  private toMini(x: number, y: number): [number, number] {
    const w = this.canvas.width;
    const k = w / (2 * this.size);
    return [w / 2 + (x + y - this.size) * k, w / 2 - (x - y) * k];
  }

  /** Conversion inverse, à partir de pixels CSS. */
  toWorld(px: number, py: number): { x: number; y: number } | null {
    const w = this.canvas.clientWidth;
    const k = w / (2 * this.size);
    const a = (px - w / 2) / k + this.size;
    const b = -(py - w / 2) / k;
    const x = (a + b) / 2;
    const y = (a - b) / 2;
    if (x < -2 || y < -2 || x > this.size + 2 || y > this.size + 2) return null;
    return { x: Math.min(this.size, Math.max(0, x)), y: Math.min(this.size, Math.max(0, y)) };
  }

  draw(now: number, config: GameConfig): void {
    if (now - this.last < 90) return;
    this.last = now;
    const { view, g, canvas } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * ratio);
    if (canvas.width !== w) canvas.width = canvas.height = w;
    const S = this.size;
    const d = this.img.data;
    const vis = view.vis;
    for (let i = 0; i < S * S; i++) {
      const v = vis === null ? 2 : vis[i];
      const k = v === 2 ? 1 : v === 1 ? 0.74 : 0.52;
      d[i * 4] = this.base[i * 3] * k;
      d[i * 4 + 1] = this.base[i * 3 + 1] * k;
      d[i * 4 + 2] = this.base[i * 3 + 2] * k;
      d[i * 4 + 3] = 255;
    }
    const gc = this.ground.getContext('2d')!;
    gc.putImageData(this.img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, w);
    g.save();
    const k = w / (2 * S);
    // Repère : x va vers la droite et le haut, y vers la droite et le bas.
    g.setTransform(k, -k, k, k, 0, w / 2);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, 0, 0);
    for (const n of view.map.steel) {
      if (view.nodeAmount(n.id) <= 0 || !view.isExplored(n.x, n.y)) continue;
      g.fillStyle = '#7b3f22';
      g.fillRect(n.x - 0.3, n.y - 0.3, 1.6, 1.6);
    }
    for (const o of view.map.oil) {
      if (!view.isExplored(o.x, o.y)) continue;
      g.fillStyle = '#17130f';
      g.fillRect(o.x, o.y, 2, 2);
    }
    // Postes frontière : connus de tous, même avant d'y être allé.
    const flag = Math.max(2.6, 4.2 / k);
    for (const p of view.map.posts) {
      const [x, y] = [p.x + 0.5 - flag / 2, p.y + 0.5 - flag / 2];
      g.fillStyle = '#17130f';
      g.fillRect(x - 0.35 * flag, y - 0.35 * flag, flag * 1.7, flag * 1.7);
      g.fillStyle = '#fff6dd';
      g.fillRect(x, y, flag, flag);
      g.fillStyle = '#3f8a4c';
      g.fillRect(x + flag / 3, y, flag / 3, flag);
    }
    const css = config.players.map((p) => TEAM_COLORS[p.color % TEAM_COLORS.length].css);
    for (const b of view.buildings.values()) {
      const def = BUILDINGS[b.kind];
      g.fillStyle = b.kind === 'wire' ? '#5c564a' : b.kind === 'mines' ? '#8a3a26' : css[b.owner];
      const grow = def.passable ? 0 : 0.5;
      g.fillRect(b.tx - grow, b.ty - grow, def.w + grow * 2, def.h + grow * 2);
    }
    g.restore();
    const dot = Math.max(2, k * 1.25);
    for (const u of view.units.values()) {
      const [x, y] = this.toMini(u.rx, u.ry);
      g.fillStyle = view.selected.has(u.id) ? '#fff6dd' : css[u.owner];
      g.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
    // Bandes que les satellites photographient ou vont photographier.
    for (const p of view.passes) {
      const speed = Math.hypot(p.vx, p.vy);
      if (speed === 0) continue;
      const hostile = view.viewer >= 0 && p.owner !== view.viewer && (view.relations?.[p.owner] ?? 'enemy') === 'enemy';
      const reach = p.left - p.wait;
      const [nx, ny] = [(-p.vy / speed) * p.r, (p.vx / speed) * p.r];
      const clamp = (x: number, y: number): [number, number] => this.toMini(Math.min(S, Math.max(0, x)), Math.min(S, Math.max(0, y)));
      g.fillStyle = hostile ? '#e5402f' : '#fff6dd';
      g.globalAlpha = p.wait > 0 ? 0.2 + 0.16 * Math.sin(now / 140) : 0.34;
      g.beginPath();
      g.moveTo(...clamp(p.x + nx, p.y + ny));
      g.lineTo(...clamp(p.x + p.vx * reach + nx, p.y + p.vy * reach + ny));
      g.lineTo(...clamp(p.x + p.vx * reach - nx, p.y + p.vy * reach - ny));
      g.lineTo(...clamp(p.x - nx, p.y - ny));
      g.fill();
      g.globalAlpha = 1;
      if (p.wait > 0) continue;
      const [x, y] = this.toMini(p.x, p.y);
      g.fillRect(x - dot, y - dot, dot * 2, dot * 2);
    }
    // Silos de tous les camps, retombées, puis missiles en vol et leurs cibles.
    const { strikes, fallout } = view.doom;
    const circle = (x: number, y: number, r: number): void => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
    };
    // Un rayon d'une case sur le terrain donne √2 k à l'écran, dans toutes les directions.
    const scale = k * Math.SQRT2;
    for (const f of fallout) {
      const [x, y] = this.toMini(f.x, f.y);
      g.fillStyle = '#c9d23a';
      g.globalAlpha = 0.45;
      circle(x, y, f.r * scale);
      g.fill();
      g.globalAlpha = 1;
    }
    const mark = Math.max(5 * ratio, k * 3);
    for (const s of view.silos) {
      const [x, y] = this.toMini(s.x, s.y);
      g.fillStyle = '#17130f';
      circle(x, y, mark * 1.25);
      g.fill();
      g.fillStyle = s.built < 1 ? '#a89a78' : s.wait === 0 && now % 900 < 450 ? '#ff5a40' : '#f2c53a';
      for (let i = 0; i < 3; i++) {
        const a = Math.PI * (0.5 + (i * 2) / 3) + Math.PI;
        g.beginPath();
        g.moveTo(x, y);
        g.arc(x, y, mark, a - Math.PI / 6, a + Math.PI / 6);
        g.fill();
      }
    }
    for (const s of strikes) {
      const [x, y] = this.toMini(s.x, s.y);
      const [ox, oy] = this.toMini(s.sx, s.sy);
      const part = 1 - s.left / s.total;
      g.strokeStyle = '#e5301c';
      g.fillStyle = '#e5301c';
      g.lineWidth = 1.6 * ratio;
      g.setLineDash([4 * ratio, 3 * ratio]);
      g.beginPath();
      g.moveTo(ox, oy);
      g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 0.25 + 0.2 * Math.sin(now / 130);
      circle(x, y, s.r * scale);
      g.fill();
      g.globalAlpha = 1;
      g.stroke();
      circle(ox + (x - ox) * part, oy + (y - oy) * part, 2.6 * ratio);
      g.fill();
    }
    // Zone vue par la caméra.
    const cw = view.canvas.clientWidth;
    const ch = view.canvas.clientHeight;
    const pts = [
      [0, 0],
      [cw, 0],
      [cw, ch],
      [0, ch],
    ].map(([x, y]) => view.pick(x, y));
    if (pts.every((p) => p !== null)) {
      g.strokeStyle = '#fff6dd';
      g.lineWidth = 1.4 * ratio;
      g.beginPath();
      pts.forEach((p, i) => {
        const [x, y] = this.toMini(p!.x, p!.y);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
      g.stroke();
    }
    this.alerts = this.alerts.filter((a) => now - a.t < 3500);
    for (const a of this.alerts) {
      const [x, y] = this.toMini(a.x, a.y);
      const t = ((now - a.t) % 700) / 700;
      g.strokeStyle = a.css;
      g.lineWidth = 2 * ratio;
      g.beginPath();
      g.arc(x, y, (3 + t * 12) * ratio, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

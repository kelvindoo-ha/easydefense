import type { Game } from '../core/game';
import type { GameEvent, TilePos } from '../core/types';
import { t } from '../ui/strings';

/** 타일 1칸의 픽셀 크기. 화면 확대/축소는 CSS 가 담당한다. */
export const TILE = 48;

/** 렌더러가 알아야 하는 UI 상태 (시뮬레이션과 무관) */
export interface ViewState {
  hoverTile: TilePos | null;
  buildDefId: string | null;
  selectedTowerId: number | null;
}

interface Effect {
  kind: 'text' | 'ring' | 'burst' | 'flash' | 'banner' | 'bolt';
  points?: { x: number; y: number }[];
  x: number;
  y: number;
  text?: string;
  color: string;
  radius?: number;
  ttl: number;
  maxTtl: number;
}

const COLORS = {
  grass: '#1b2a1e',
  grassAlt: '#1e2f21',
  path: '#4a3f2c',
  pathEdge: '#5c4e36',
  rock: '#3a3f47',
  valid: 'rgba(134, 239, 172, 0.35)',
  invalid: 'rgba(248, 113, 113, 0.35)',
  range: 'rgba(255, 255, 255, 0.12)',
  rangeEdge: 'rgba(255, 255, 255, 0.45)',
  hpBack: '#111827',
  hp: '#4ade80',
  hpLow: '#f87171',
  slow: '#a5b4fc',
};

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private game: Game;
  private effects: Effect[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    game: Game,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not supported');
    this.ctx = ctx;
    this.game = game;
    this.resize();
  }

  setGame(game: Game) {
    this.game = game;
    this.effects = [];
    this.resize();
  }

  private resize() {
    const { cols, rows } = this.game.config.map;
    this.canvas.width = cols * TILE;
    this.canvas.height = rows * TILE;
  }

  /** 캔버스 CSS 좌표 → 타일 좌표 */
  tileFromClient(clientX: number, clientY: number): TilePos | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const col = Math.floor(x / TILE);
    const row = Math.floor(y / TILE);
    const { cols, rows } = this.game.config.map;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return null;
    return [col, row];
  }

  pushEvents(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'enemyKilled') {
        this.effects.push({
          kind: 'burst',
          x: e.pos.x * TILE,
          y: e.pos.y * TILE,
          color: this.game.enemyDef(e.defId).color,
          radius: this.game.enemyDef(e.defId).radius * TILE,
          ttl: 0.35,
          maxTtl: 0.35,
        });
        this.effects.push({
          kind: 'text',
          x: e.pos.x * TILE,
          y: e.pos.y * TILE,
          text: `+${e.reward}`,
          color: '#fde68a',
          ttl: 0.8,
          maxTtl: 0.8,
        });
      } else if (e.type === 'waveStarted') {
        const extra = e.earlyBonus > 0 ? `  +${e.earlyBonus}G` : '';
        this.banner(`${t.wave} ${e.wave}${extra}`, '#e5ece8');
      } else if (e.type === 'waveCleared') {
        this.banner(t.waveClearedBanner(e.wave, e.bonus), '#fde68a');
      } else if (e.type === 'chainHit') {
        const tower = this.game.state.towers.find((x) => x.id === e.towerId);
        const color = tower ? this.game.towerDef(tower.defId).color : '#ffffff';
        const pts = e.points.map((p) => ({ x: p.x * TILE, y: p.y * TILE }));
        this.effects.push({ kind: 'bolt', x: 0, y: 0, points: pts, color, ttl: 0.18, maxTtl: 0.18 });
      } else if (e.type === 'enemyLeaked') {
        this.effects.push({ kind: 'flash', x: 0, y: 0, color: '#ef4444', ttl: 0.4, maxTtl: 0.4 });
      } else if (e.type === 'projectileHit' && e.splashRadius > 0) {
        this.effects.push({
          kind: 'ring',
          x: e.pos.x * TILE,
          y: e.pos.y * TILE,
          radius: e.splashRadius * TILE,
          color: '#fca5a5',
          ttl: 0.25,
          maxTtl: 0.25,
        });
      }
    }
  }

  private banner(text: string, color: string) {
    // 배너는 하나만: 새 배너가 오면 이전 배너 교체
    this.effects = this.effects.filter((fx) => fx.kind !== 'banner');
    this.effects.push({ kind: 'banner', x: 0, y: 0, text, color, ttl: 1.6, maxTtl: 1.6 });
  }

  draw(view: ViewState, realDt: number) {
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawMap();
    this.drawTowers(view);
    this.drawEnemies();
    this.drawProjectiles();
    this.drawEffects(realDt);
    this.drawCursor(view);
  }

  private drawMap() {
    const { ctx, game } = this;
    const { cols, rows, blocked = [] } = game.config.map;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? COLORS.grass : COLORS.grassAlt;
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
    }
    for (const key of game.path.tiles) {
      const [c, r] = key.split(',').map(Number) as [number, number];
      ctx.fillStyle = COLORS.path;
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      ctx.strokeStyle = COLORS.pathEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(c * TILE + 0.5, r * TILE + 0.5, TILE - 1, TILE - 1);
    }
    for (const [c, r] of blocked) {
      ctx.fillStyle = COLORS.rock;
      ctx.beginPath();
      ctx.ellipse((c + 0.5) * TILE, (r + 0.55) * TILE, TILE * 0.36, TILE * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawRange(col: number, row: number, range: number) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc((col + 0.5) * TILE, (row + 0.5) * TILE, range * TILE, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.range;
    ctx.fill();
    ctx.strokeStyle = COLORS.rangeEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  private drawTowers(view: ViewState) {
    const { ctx, game } = this;
    for (const t of game.state.towers) {
      const def = game.towerDef(t.defId);
      const cx = (t.col + 0.5) * TILE;
      const cy = (t.row + 0.5) * TILE;
      const selected = t.id === view.selectedTowerId;
      if (selected) this.drawRange(t.col, t.row, game.towerStats(t).range);

      ctx.fillStyle = '#2b3440';
      ctx.strokeStyle = selected ? '#ffffff' : '#475569';
      ctx.lineWidth = selected ? 2.5 : 1.5;
      roundRect(ctx, t.col * TILE + 6, t.row * TILE + 6, TILE - 12, TILE - 12, 8);
      ctx.fill();
      ctx.stroke();

      // 포신: 마지막 조준 방향
      const barrelLen = TILE * 0.34;
      const barrelW = def.splashRadius ? 9 : 5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t.angle);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, -barrelW / 2, barrelLen, barrelW);
      ctx.restore();

      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(cx, cy, TILE * 0.2, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < t.level; i++) {
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(t.col * TILE + 13 + i * 7, t.row * TILE + TILE - 12, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawEnemies() {
    const { ctx, game } = this;
    const now = game.state.time;
    for (const e of game.state.enemies) {
      const def = game.enemyDef(e.defId);
      const x = e.pos.x * TILE;
      const y = e.pos.y * TILE;
      const r = def.radius * TILE;

      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (now < e.slowUntil) {
        ctx.strokeStyle = COLORS.slow;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      const w = Math.max(20, r * 2);
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = COLORS.hpBack;
      ctx.fillRect(x - w / 2, y - r - 8, w, 4);
      ctx.fillStyle = ratio > 0.35 ? COLORS.hp : COLORS.hpLow;
      ctx.fillRect(x - w / 2, y - r - 8, w * ratio, 4);
    }
  }

  private drawProjectiles() {
    const { ctx, game } = this;
    for (const p of game.state.projectiles) {
      const tower = game.state.towers.find((t) => t.id === p.towerId);
      ctx.fillStyle = tower ? game.towerDef(tower.defId).color : '#ffffff';
      ctx.beginPath();
      ctx.arc(p.pos.x * TILE, p.pos.y * TILE, p.splashRadius > 0 ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEffects(dt: number) {
    const { ctx } = this;
    this.effects = this.effects.filter((fx) => (fx.ttl -= dt) > 0);
    for (const fx of this.effects) {
      const a = fx.ttl / fx.maxTtl;
      ctx.globalAlpha = a;
      if (fx.kind === 'text' && fx.text) {
        ctx.fillStyle = fx.color;
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(fx.text, fx.x, fx.y - (1 - a) * 24);
      } else if (fx.kind === 'burst' && fx.radius) {
        ctx.fillStyle = fx.color;
        const spread = fx.radius + (1 - a) * TILE * 0.6;
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + fx.x * 0.01;
          ctx.beginPath();
          ctx.arc(fx.x + Math.cos(ang) * spread, fx.y + Math.sin(ang) * spread, 2.5 * a + 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (fx.kind === 'banner' && fx.text) {
        const life = 1 - a; // 0 → 1
        ctx.globalAlpha = Math.min(1, life * 6, a * 3);
        const cx = this.canvas.width / 2;
        const cy = this.canvas.height / 2;
        ctx.fillStyle = 'rgba(5, 10, 8, 0.55)';
        ctx.fillRect(0, cy - 34, this.canvas.width, 68);
        ctx.fillStyle = fx.color;
        ctx.font = 'bold 34px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fx.text, cx, cy);
        ctx.textBaseline = 'alphabetic';
      } else if (fx.kind === 'bolt' && fx.points) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        fx.points.forEach((pt, i) => {
          if (i === 0) {
            ctx.moveTo(pt.x, pt.y);
            return;
          }
          // 지그재그 번개: 구간 중간점을 살짝 비튼다 (결정적 오프셋)
          const prev = fx.points![i - 1]!;
          const mx = (prev.x + pt.x) / 2 + ((i * 7) % 5) - 2;
          const my = (prev.y + pt.y) / 2 + ((i * 11) % 7) - 3;
          ctx.lineTo(mx, my);
          ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      } else if (fx.kind === 'flash') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, this.canvas.width - 10, this.canvas.height - 10);
      } else if (fx.kind === 'ring' && fx.radius) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius * (1.2 - a * 0.2), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawCursor(view: ViewState) {
    const { ctx, game } = this;
    if (!view.hoverTile) return;
    const [c, r] = view.hoverTile;

    if (view.buildDefId) {
      const valid = game.placementError(c, r) === null;
      ctx.fillStyle = valid ? COLORS.valid : COLORS.invalid;
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      this.drawRange(c, r, game.towerDef(view.buildDefId).range);
      return;
    }

    const hovered = game.towerAt(c, r);
    if (hovered && hovered.id !== view.selectedTowerId) {
      this.drawRange(c, r, game.towerStats(hovered).range);
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

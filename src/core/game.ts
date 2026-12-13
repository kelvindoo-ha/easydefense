import { buildPath, positionAt, tileKey, type Path } from './path';
import type {
  CommandResult,
  Enemy,
  EnemyDef,
  GameConfig,
  GameEvent,
  GameState,
  Projectile,
  Tower,
  TowerDef,
  TargetingMode,
  Vec2,
} from './types';
import { TARGETING_MODES } from './types';

const dist2 = (a: Vec2, b: Vec2) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const ok = (): CommandResult => ({ ok: true });
const fail = (reason: string): CommandResult => ({ ok: false, reason });

export interface TowerStats {
  damage: number;
  range: number;
  fireRate: number;
}

/**
 * 순수 게임 시뮬레이션. DOM/Canvas/시간 API 에 의존하지 않는다.
 * - 입력: 커맨드 메서드 (placeTower, upgradeTower, sellTower, startWave)
 * - 진행: step(dt) — 고정 dt 로 호출하면 결과가 결정적(deterministic)이다.
 * - 출력: state (읽기 전용으로 취급), drainEvents()
 */
export class Game {
  readonly config: GameConfig;
  readonly path: Path;
  readonly state: GameState;
  private readonly towerDefs: Map<string, TowerDef>;
  private readonly enemyDefs: Map<string, EnemyDef>;
  private readonly blocked: Set<string>;

  constructor(config: GameConfig) {
    this.config = config;
    this.path = buildPath(config.map);
    this.towerDefs = new Map(config.towers.map((t) => [t.id, t]));
    this.enemyDefs = new Map(config.enemies.map((e) => [e.id, e]));
    this.blocked = new Set((config.map.blocked ?? []).map(([c, r]) => tileKey(c, r)));
    this.state = {
      time: 0,
      status: 'building',
      gold: config.rules.startGold,
      lives: config.rules.startLives,
      waveIndex: 0,
      activeWaves: [],
      enemies: [],
      towers: [],
      projectiles: [],
      spawnQueue: [],
      events: [],
      nextId: 1,
      stats: { kills: 0, leaks: 0, goldEarned: 0, wavesCleared: 0 },
    };
  }

  // ── 조회 ───────────────────────────────────────────────────

  towerDef(id: string): TowerDef {
    const def = this.towerDefs.get(id);
    if (!def) throw new Error(`unknown tower: ${id}`);
    return def;
  }

  enemyDef(id: string): EnemyDef {
    const def = this.enemyDefs.get(id);
    if (!def) throw new Error(`unknown enemy: ${id}`);
    return def;
  }

  towerAt(col: number, row: number): Tower | undefined {
    return this.state.towers.find((t) => t.col === col && t.row === row);
  }

  towerStats(tower: Tower): TowerStats {
    const def = this.towerDef(tower.defId);
    let damage = def.damage;
    let range = def.range;
    for (let i = 0; i < tower.level; i++) {
      const up = def.upgrades[i]!;
      damage *= up.damageMul;
      range *= up.rangeMul;
    }
    return { damage, range, fireRate: def.fireRate };
  }

  /** 다음 업그레이드 비용. 최대 레벨이면 null */
  upgradeCost(tower: Tower): number | null {
    return this.towerDef(tower.defId).upgrades[tower.level]?.cost ?? null;
  }

  sellValue(tower: Tower): number {
    return Math.floor(tower.totalSpent * this.config.rules.sellRefundRatio);
  }

  /** 해당 타일에 건설 가능한지. 불가능하면 이유 문자열 */
  placementError(col: number, row: number): string | null {
    const { cols, rows } = this.config.map;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return 'out of bounds';
    const key = tileKey(col, row);
    if (this.path.tiles.has(key)) return 'on path';
    if (this.blocked.has(key)) return 'blocked';
    if (this.towerAt(col, row)) return 'occupied';
    return null;
  }

  get isOver(): boolean {
    return this.state.status === 'won' || this.state.status === 'lost';
  }

  get totalWaves(): number {
    return this.config.waves.length;
  }

  // ── 커맨드 ─────────────────────────────────────────────────

  placeTower(defId: string, col: number, row: number): CommandResult {
    if (this.isOver) return fail('game over');
    const def = this.towerDefs.get(defId);
    if (!def) return fail(`unknown tower: ${defId}`);
    const where = this.placementError(col, row);
    if (where) return fail(where);
    if (this.state.gold < def.cost) return fail('not enough gold');

    this.state.gold -= def.cost;
    const id = this.state.nextId++;
    this.state.towers.push({
      id,
      defId,
      col,
      row,
      level: 0,
      cooldown: 0,
      totalSpent: def.cost,
      targeting: 'first',
      angle: -Math.PI / 2,
    });
    this.emit({ type: 'towerPlaced', towerId: id, defId });
    return ok();
  }

  upgradeTower(towerId: number): CommandResult {
    if (this.isOver) return fail('game over');
    const tower = this.state.towers.find((t) => t.id === towerId);
    if (!tower) return fail('no such tower');
    const cost = this.upgradeCost(tower);
    if (cost === null) return fail('max level');
    if (this.state.gold < cost) return fail('not enough gold');

    this.state.gold -= cost;
    tower.totalSpent += cost;
    tower.level++;
    this.emit({ type: 'towerUpgraded', towerId: tower.id, defId: tower.defId, level: tower.level });
    return ok();
  }

  sellTower(towerId: number): CommandResult {
    if (this.isOver) return fail('game over');
    const idx = this.state.towers.findIndex((t) => t.id === towerId);
    if (idx < 0) return fail('no such tower');
    const tower = this.state.towers[idx]!;
    const refund = this.sellValue(tower);
    this.state.gold += refund;
    this.state.towers.splice(idx, 1);
    this.emit({ type: 'towerSold', towerId: tower.id, defId: tower.defId, refund });
    return ok();
  }

  /**
   * 다음 웨이브를 부를 수 있는지. 건설 단계이거나,
   * 진행 중인 웨이브의 적이 모두 등장한 뒤라면 조기 호출 가능.
   */
  canCallWave(): boolean {
    const s = this.state;
    if (s.waveIndex >= this.config.waves.length) return false;
    if (s.status === 'building') return true;
    return s.status === 'wave' && s.spawnQueue.length === 0;
  }

  /** 지금 부르면 받을 조기 호출 보너스 (건설 단계면 0) */
  earlyCallBonus(): number {
    const s = this.state;
    const next = this.config.waves[s.waveIndex];
    if (s.status !== 'wave' || !next) return 0;
    return Math.round(next.bonus * this.config.rules.earlyCallBonusRatio);
  }

  setTargeting(towerId: number, mode: TargetingMode): CommandResult {
    const tower = this.state.towers.find((t) => t.id === towerId);
    if (!tower) return fail('no such tower');
    if (!TARGETING_MODES.includes(mode)) return fail(`unknown targeting: ${mode}`);
    tower.targeting = mode;
    return ok();
  }

  startWave(): CommandResult {
    const s = this.state;
    if (this.isOver) return fail('game over');
    const index = s.waveIndex;
    const wave = this.config.waves[index];
    if (!wave) return fail('no more waves');
    if (!this.canCallWave()) return fail('wave still spawning');

    const earlyBonus = this.earlyCallBonus();
    s.gold += earlyBonus;
    s.stats.goldEarned += earlyBonus;

    let count = 0;
    for (const g of wave.groups) {
      for (let i = 0; i < g.count; i++) {
        s.spawnQueue.push({
          at: s.time + (g.delay ?? 0) + i * g.interval,
          enemy: g.enemy,
          hpMul: wave.hpMul ?? 1,
          wave: index,
        });
        count++;
      }
    }
    s.spawnQueue.sort((a, b) => a.at - b.at);
    s.activeWaves.push({ index, remaining: count });
    s.waveIndex++;
    s.status = 'wave';
    this.emit({ type: 'waveStarted', wave: index + 1, earlyBonus });
    return ok();
  }

  /** 누적된 이벤트를 꺼내고 비운다 (렌더러/사운드/분석용) */
  drainEvents(): GameEvent[] {
    const events = this.state.events;
    this.state.events = [];
    return events;
  }

  // ── 시뮬레이션 ─────────────────────────────────────────────

  step(dt: number): void {
    if (this.isOver) return;
    const s = this.state;
    s.time += dt;

    this.spawnDue();
    this.moveEnemies(dt);
    if (this.isOver) return;
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.checkWaveEnd();
  }

  private emit(e: GameEvent) {
    this.state.events.push(e);
  }

  private spawnDue() {
    const s = this.state;
    while (s.spawnQueue.length > 0 && s.spawnQueue[0]!.at <= s.time) {
      const entry = s.spawnQueue.shift()!;
      const def = this.enemyDef(entry.enemy);
      const hp = Math.round(def.hp * entry.hpMul * (this.config.map.hpMul ?? 1));
      s.enemies.push({
        id: s.nextId++,
        defId: def.id,
        wave: entry.wave,
        hp,
        maxHp: hp,
        dist: 0,
        pos: positionAt(this.path, 0),
        slowFactor: 1,
        slowUntil: 0,
      });
    }
  }

  private moveEnemies(dt: number) {
    const s = this.state;
    const survivors: Enemy[] = [];
    for (const e of s.enemies) {
      const def = this.enemyDef(e.defId);
      const slow = s.time < e.slowUntil ? e.slowFactor : 1;
      e.dist += def.speed * slow * dt;
      if (e.dist >= this.path.length) {
        s.lives -= def.leakDamage;
        s.stats.leaks++;
        this.resolveEnemy(e);
        this.emit({ type: 'enemyLeaked', enemyId: e.id, defId: e.defId, damage: def.leakDamage });
        continue;
      }
      e.pos = positionAt(this.path, e.dist);
      survivors.push(e);
    }
    s.enemies = survivors;

    if (s.lives <= 0) {
      s.lives = 0;
      s.status = 'lost';
      this.emit({ type: 'gameLost' });
    }
  }

  private updateTowers(dt: number) {
    const s = this.state;
    for (const tower of s.towers) {
      tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) continue;

      const stats = this.towerStats(tower);
      const center = { x: tower.col + 0.5, y: tower.row + 0.5 };
      const target = this.pickTarget(center, stats.range, tower.targeting);
      if (!target) continue;
      tower.angle = Math.atan2(target.pos.y - center.y, target.pos.x - center.x);

      const def = this.towerDef(tower.defId);
      s.projectiles.push({
        id: s.nextId++,
        towerId: tower.id,
        targetId: target.id,
        pos: { ...center },
        aim: { ...target.pos },
        speed: def.projectileSpeed,
        damage: stats.damage,
        splashRadius: def.splashRadius ?? 0,
        slow: def.slow,
        chain: def.chain,
      });
      tower.cooldown = 1 / stats.fireRate;
      this.emit({ type: 'towerFired', towerId: tower.id, defId: tower.defId });
    }
  }

  /**
   * 사거리 안의 적 중 타게팅 규칙에 맞는 하나.
   * first: 경로상 가장 앞, last: 가장 뒤, strong: 현재 체력 최대, close: 타워에서 가장 가까움
   */
  private pickTarget(from: Vec2, range: number, mode: TargetingMode): Enemy | undefined {
    const r2 = range * range;
    let best: Enemy | undefined;
    let bestScore = -Infinity;
    for (const e of this.state.enemies) {
      const d2 = dist2(from, e.pos);
      if (d2 > r2) continue;
      const score =
        mode === 'first' ? e.dist : mode === 'last' ? -e.dist : mode === 'strong' ? e.hp * 1e4 + e.dist : -d2;
      if (score > bestScore) {
        best = e;
        bestScore = score;
      }
    }
    return best;
  }

  private updateProjectiles(dt: number) {
    const s = this.state;
    const byId = new Map(s.enemies.map((e) => [e.id, e]));
    const flying: Projectile[] = [];

    for (const p of s.projectiles) {
      const target = byId.get(p.targetId);
      if (target && target.hp > 0) p.aim = { ...target.pos };

      const dx = p.aim.x - p.pos.x;
      const dy = p.aim.y - p.pos.y;
      const d = Math.hypot(dx, dy);
      const travel = p.speed * dt;
      if (d > travel) {
        p.pos.x += (dx / d) * travel;
        p.pos.y += (dy / d) * travel;
        flying.push(p);
        continue;
      }

      // 명중
      p.pos = { ...p.aim };
      this.emit({ type: 'projectileHit', pos: { ...p.aim }, splashRadius: p.splashRadius });
      if (p.splashRadius > 0) {
        for (const e of s.enemies) {
          if (e.hp <= 0) continue;
          const reach = p.splashRadius + this.enemyDef(e.defId).radius;
          if (dist2(e.pos, p.aim) <= reach * reach) this.applyHit(e, p);
        }
      } else if (target && target.hp > 0) {
        const struckPos = { ...target.pos };
        this.applyHit(target, p);
        if (p.chain) this.chainFrom(target, struckPos, p);
      }
    }

    s.projectiles = flying;
    s.enemies = s.enemies.filter((e) => e.hp > 0);
  }

  /** 연쇄: 직전 목표에서 가장 가까운, 아직 맞지 않은 적에게 차례로 튄다 */
  private chainFrom(first: Enemy, firstPos: Vec2, p: Projectile) {
    const chain = p.chain!;
    const hit = new Set<number>([first.id]);
    const points: Vec2[] = [firstPos];
    let from = firstPos;
    let damage = p.damage;
    const r2 = chain.range * chain.range;
    for (let i = 0; i < chain.jumps; i++) {
      let next: Enemy | undefined;
      let best = Infinity;
      for (const e of this.state.enemies) {
        if (e.hp <= 0 || hit.has(e.id)) continue;
        const d2 = dist2(from, e.pos);
        if (d2 <= r2 && d2 < best) {
          best = d2;
          next = e;
        }
      }
      if (!next) break;
      damage *= chain.falloff;
      hit.add(next.id);
      from = { ...next.pos };
      points.push(from);
      this.applyHit(next, { ...p, damage });
    }
    if (points.length > 1) this.emit({ type: 'chainHit', towerId: p.towerId, points });
  }

  private applyHit(e: Enemy, p: Projectile) {
    const s = this.state;
    e.hp -= p.damage;
    if (p.slow) {
      e.slowFactor = s.time < e.slowUntil ? Math.min(e.slowFactor, p.slow.factor) : p.slow.factor;
      e.slowUntil = Math.max(e.slowUntil, s.time + p.slow.duration);
    }
    if (e.hp <= 0) {
      const def = this.enemyDef(e.defId);
      s.gold += def.reward;
      s.stats.kills++;
      this.resolveEnemy(e);
      s.stats.goldEarned += def.reward;
      this.emit({ type: 'enemyKilled', enemyId: e.id, defId: e.defId, reward: def.reward, pos: { ...e.pos } });
    }
  }

  /** 적이 처치되거나 누수되어 웨이브에서 빠짐 */
  private resolveEnemy(e: Enemy) {
    const active = this.state.activeWaves.find((w) => w.index === e.wave);
    if (active) active.remaining--;
  }

  private checkWaveEnd() {
    const s = this.state;
    if (s.status !== 'wave') return;

    for (const w of s.activeWaves.filter((x) => x.remaining <= 0)) {
      const bonus = this.config.waves[w.index]!.bonus;
      s.gold += bonus;
      s.stats.goldEarned += bonus;
      s.stats.wavesCleared++;
      this.emit({ type: 'waveCleared', wave: w.index + 1, bonus });
    }
    s.activeWaves = s.activeWaves.filter((x) => x.remaining > 0);
    if (s.activeWaves.length > 0 || s.spawnQueue.length > 0) return;

    s.projectiles = [];
    if (s.waveIndex >= this.config.waves.length) {
      s.status = 'won';
      this.emit({ type: 'gameWon' });
    } else {
      s.status = 'building';
    }
  }
}

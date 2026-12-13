import { describe, expect, it } from 'vitest';
import { configForMap, defaultConfig, maps, validateConfig } from '../src/core/config';
import { Game } from '../src/core/game';
import { buildPath, positionAt } from '../src/core/path';
import type { GameConfig } from '../src/core/types';

const DT = 1 / 60;

/** 테스트용 최소 설정: 직선 경로 */
function tinyConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...defaultConfig,
    rules: { startGold: 200, startLives: 5, sellRefundRatio: 0.5, earlyCallBonusRatio: 0.5 },
    map: { id: 't', name: 'test', cols: 10, rows: 3, path: [[-1, 1], [10, 1]] },
    waves: [{ bonus: 10, groups: [{ enemy: 'grunt', count: 1, interval: 1 }] }],
    ...overrides,
  };
}

function runUntil(game: Game, cond: () => boolean, maxSeconds = 600) {
  for (let t = 0; t < maxSeconds && !cond(); t += DT) game.step(DT);
}

describe('data', () => {
  it('default config is valid', () => {
    expect(validateConfig(defaultConfig)).toEqual([]);
  });

  it('every map is valid', () => {
    for (const m of maps) expect(validateConfig(configForMap(m.id)), m.id).toEqual([]);
  });

  it('detects blocked tile on path', () => {
    const cfg = tinyConfig();
    expect(validateConfig({ ...cfg, map: { ...cfg.map, blocked: [[3, 1]] } })).toContain(
      'map t: blocked tile [3,1] is on the path',
    );
  });

  it('detects unknown enemy in wave', () => {
    const cfg = tinyConfig({ waves: [{ bonus: 0, groups: [{ enemy: 'ghost', count: 1, interval: 1 }] }] });
    expect(validateConfig(cfg)).toContain('wave 1: unknown enemy "ghost"');
  });
});

describe('path', () => {
  it('computes length and positions', () => {
    const p = buildPath({ id: 'p', name: 'p', cols: 5, rows: 5, path: [[0, 0], [3, 0], [3, 2]] });
    expect(p.length).toBe(5);
    expect(positionAt(p, 0)).toEqual({ x: 0.5, y: 0.5 });
    expect(positionAt(p, 4)).toEqual({ x: 3.5, y: 1.5 });
    expect(p.tiles.has('3,1')).toBe(true);
    expect(p.tiles.size).toBe(6);
  });

  it('rejects diagonal segments', () => {
    expect(() => buildPath({ id: 'p', name: 'p', cols: 5, rows: 5, path: [[0, 0], [2, 2]] })).toThrow();
  });
});

describe('commands', () => {
  it('places, upgrades and sells towers with correct gold', () => {
    const g = new Game(tinyConfig());
    expect(g.placeTower('arrow', 2, 0)).toEqual({ ok: true });
    expect(g.state.gold).toBe(150);

    const tower = g.state.towers[0]!;
    expect(g.upgradeTower(tower.id)).toEqual({ ok: true });
    expect(g.state.gold).toBe(90);
    expect(tower.level).toBe(1);

    expect(g.sellTower(tower.id)).toEqual({ ok: true });
    expect(g.state.gold).toBe(90 + Math.floor(110 * 0.5));
    expect(g.state.towers).toHaveLength(0);
  });

  it('emits build/upgrade/sell events', () => {
    const g = new Game(tinyConfig());
    g.placeTower('arrow', 2, 0);
    const id = g.state.towers[0]!.id;
    g.upgradeTower(id);
    g.sellTower(id);
    expect(g.drainEvents().map((e) => e.type)).toEqual(['towerPlaced', 'towerUpgraded', 'towerSold']);
    expect(g.drainEvents()).toEqual([]);
  });

  it('rejects invalid placement', () => {
    const g = new Game(tinyConfig());
    expect(g.placeTower('arrow', 2, 1)).toEqual({ ok: false, reason: 'on path' });
    expect(g.placeTower('arrow', 20, 0)).toEqual({ ok: false, reason: 'out of bounds' });
    g.placeTower('arrow', 2, 0);
    expect(g.placeTower('arrow', 2, 0)).toEqual({ ok: false, reason: 'occupied' });
    expect(g.placeTower('nope', 3, 0)).toMatchObject({ ok: false });
  });

  it('rejects placement without gold', () => {
    const g = new Game(tinyConfig({ rules: { startGold: 10, startLives: 5, sellRefundRatio: 0.5, earlyCallBonusRatio: 0.5 } }));
    expect(g.placeTower('arrow', 2, 0)).toEqual({ ok: false, reason: 'not enough gold' });
  });
});

describe('simulation', () => {
  const twoWaves = [
    { bonus: 10, groups: [{ enemy: 'grunt', count: 1, interval: 1 }] },
    { bonus: 20, groups: [{ enemy: 'grunt', count: 1, interval: 1 }] },
  ];

  it('enemy leaks and costs lives when undefended', () => {
    const g = new Game(tinyConfig());
    g.startWave();
    runUntil(g, () => g.state.status !== 'wave');
    expect(g.state.lives).toBe(4);
    expect(g.state.stats.leaks).toBe(1);
    expect(g.state.status).toBe('won'); // 웨이브가 1개뿐이므로 클리어
  });

  it('tower kills enemy and earns reward + wave bonus', () => {
    const g = new Game(tinyConfig());
    g.placeTower('arrow', 3, 0);
    g.placeTower('arrow', 5, 2);
    const goldBefore = g.state.gold;
    g.startWave();
    runUntil(g, () => g.state.status !== 'wave');
    expect(g.state.stats.kills).toBe(1);
    expect(g.state.lives).toBe(5);
    expect(g.state.gold).toBe(goldBefore + 5 + 10);
  });

  it('game is lost when lives reach zero', () => {
    const g = new Game(
      tinyConfig({ waves: [{ bonus: 0, groups: [{ enemy: 'runner', count: 10, interval: 0.2 }] }] }),
    );
    g.startWave();
    runUntil(g, () => g.isOver);
    expect(g.state.status).toBe('lost');
    expect(g.state.lives).toBe(0);
  });

  it('frost slows enemies', () => {
    // 피해로 죽지 않게 탱크로 비교
    const slowCfg = tinyConfig({ waves: [{ bonus: 0, groups: [{ enemy: 'tank', count: 1, interval: 1 }] }] });
    const plain = new Game(slowCfg);
    const frosted = new Game(slowCfg);
    frosted.placeTower('frost', 1, 0);
    plain.startWave();
    frosted.startWave();
    for (let i = 0; i < 60 * 4; i++) {
      plain.step(DT);
      frosted.step(DT);
    }
    expect(frosted.state.enemies[0]!.dist).toBeLessThan(plain.state.enemies[0]!.dist);
  });

  it('cannot call next wave while current wave is still spawning', () => {
    const g = new Game(tinyConfig({ waves: twoWaves }));
    g.startWave();
    expect(g.canCallWave()).toBe(false);
    expect(g.startWave()).toEqual({ ok: false, reason: 'wave still spawning' });
  });

  it('early call overlaps waves, pays early bonus and both clear bonuses', () => {
    const g = new Game(tinyConfig({ waves: twoWaves }));
    g.startWave();
    runUntil(g, () => g.state.spawnQueue.length === 0 && g.state.enemies.length > 0);
    expect(g.canCallWave()).toBe(true);
    expect(g.earlyCallBonus()).toBe(10); // 20 * 0.5
    const gold = g.state.gold;
    expect(g.startWave()).toEqual({ ok: true });
    expect(g.state.gold).toBe(gold + 10);
    expect(g.state.activeWaves.map((w) => w.index)).toEqual([0, 1]);
    expect(g.canCallWave()).toBe(false); // 더 부를 웨이브 없음

    runUntil(g, () => g.isOver);
    expect(g.state.status).toBe('won');
    expect(g.state.stats.wavesCleared).toBe(2);
    expect(g.state.stats.leaks).toBe(2);
    expect(g.state.gold).toBe(gold + 10 + 10 + 20);
  });

  it('targeting modes pick different enemies', () => {
    // 직선 경로에 적 두 마리: 앞선 약한 grunt, 뒤처진 단단한 tank
    const make = (mode: 'first' | 'last' | 'strong') => {
      const g = new Game(tinyConfig({
        waves: [{ bonus: 0, groups: [
          { enemy: 'grunt', count: 1, interval: 1 },
          { enemy: 'tank', count: 1, interval: 1, delay: 1.5 },
        ] }],
      }));
      g.startWave();
      // 두 적이 모두 사거리에 들어온 순간 타워를 지어 첫 발의 목표를 비교
      runUntil(g, () => (g.state.enemies.find((e) => e.defId === 'tank')?.pos.x ?? -1) >= 1.8);
      g.placeTower('cannon', 3, 0);
      const tower = g.state.towers[0]!;
      expect(g.setTargeting(tower.id, mode)).toEqual({ ok: true });
      let fired: number | undefined;
      runUntil(g, () => {
        const p = g.state.projectiles[0];
        if (p && g.state.enemies.length === 2) fired = p.targetId;
        return fired !== undefined || g.state.status !== 'wave';
      });
      return g.state.enemies.find((e) => e.id === fired)?.defId;
    };
    expect(make('first')).toBe('grunt');
    expect(make('last')).toBe('tank');
    expect(make('strong')).toBe('tank');
  });

  it('rejects unknown targeting mode', () => {
    const g = new Game(tinyConfig());
    g.placeTower('arrow', 2, 0);
    // @ts-expect-error 잘못된 모드
    expect(g.setTargeting(g.state.towers[0]!.id, 'random').ok).toBe(false);
  });

  it('tesla chains to nearby enemies with falloff', () => {
    const g = new Game(
      tinyConfig({
        rules: { startGold: 500, startLives: 5, sellRefundRatio: 0.5, earlyCallBonusRatio: 0.5 },
        waves: [{ bonus: 0, groups: [{ enemy: 'tank', count: 3, interval: 0.5 }] }],
      }),
    );
    g.startWave();
    runUntil(g, () => g.state.enemies.length === 3 && g.state.enemies[2]!.dist > 0.6);
    g.placeTower('tesla', 2, 0);
    let chain: Extract<ReturnType<Game['drainEvents']>[number], { type: 'chainHit' }> | undefined;
    runUntil(g, () => {
      chain ??= g.drainEvents().find((e) => e.type === 'chainHit') as typeof chain;
      return chain !== undefined || g.state.status !== 'wave';
    });
    expect(chain?.points).toHaveLength(3); // 첫 목표 + 2번 연쇄 (적이 3마리뿐)
    const hp = g.state.enemies.map((e) => e.maxHp - e.hp).sort((a, b) => b - a);
    expect(hp[0]).toBeCloseTo(18);
    expect(hp[1]).toBeCloseTo(18 * 0.7);
    expect(hp[2]).toBeCloseTo(18 * 0.7 * 0.7);
  });

  it('is deterministic', () => {
    const play = () => {
      const g = new Game(defaultConfig);
      g.placeTower('arrow', 3, 3);
      g.placeTower('cannon', 5, 5);
      g.startWave();
      runUntil(g, () => g.state.status !== 'wave');
      return JSON.stringify(g.state);
    };
    expect(play()).toEqual(play());
  });
});

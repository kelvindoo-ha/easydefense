import { Game } from './game';
import type { GameConfig } from './types';

/**
 * 단순 탐욕(greedy) 봇: 밸런스 회귀 테스트용.
 * "평범한 플레이어가 이 정도는 한다"는 기준선 역할 — 이 봇이 못 깨면 난이도가 너무 높다.
 */
export interface BotResult {
  status: Game['state']['status'];
  wavesCleared: number;
  lives: number;
  gold: number;
  towers: number;
  kills: number;
  leaks: number;
  perWave: { wave: number; livesAfter: number; goldAfter: number; leaks: number }[];
}

const BUILD_ORDER = ['arrow', 'arrow', 'cannon', 'frost', 'arrow', 'cannon'];

/** 경로 타일이 많이 사거리에 들어오는 순으로 건설 후보 정렬 */
function rankSpots(game: Game, range: number): [number, number][] {
  const { cols, rows } = game.config.map;
  const pathTiles = [...game.path.tiles].map((k) => k.split(',').map(Number) as [number, number]);
  const spots: { c: number; r: number; score: number }[] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (game.placementError(c, r)) continue;
      const score = pathTiles.filter(([pc, pr]) => (pc - c) ** 2 + (pr - r) ** 2 <= range * range).length;
      spots.push({ c, r, score });
    }
  }
  spots.sort((a, b) => b.score - a.score || a.c - b.c || a.r - b.r);
  return spots.map((s) => [s.c, s.r]);
}

export function runBot(config: GameConfig, dt = 1 / 30, buildOrder: readonly string[] = BUILD_ORDER): BotResult {
  const game = new Game(config);
  const s = game.state;
  const perWave: BotResult['perWave'] = [];
  let built = 0;

  while (!game.isOver) {
    // 건설 단계: 돈이 되는 한 짓거나 업그레이드
    for (let guard = 0; guard < 50; guard++) {
      const nextId = buildOrder[built % buildOrder.length]!;
      const nextDef = game.towerDef(nextId);
      const wantMore = s.towers.length < 4 + s.waveIndex;
      if (wantMore && s.gold >= nextDef.cost) {
        const spot = rankSpots(game, nextDef.range).find(([c, r]) => !game.placementError(c, r));
        if (spot && game.placeTower(nextId, spot[0], spot[1]).ok) {
          built++;
          continue;
        }
      }
      const upgradable = s.towers
        .filter((t) => game.upgradeCost(t) !== null)
        .sort((a, b) => a.level - b.level || game.upgradeCost(a)! - game.upgradeCost(b)!);
      const target = upgradable[0];
      if (!wantMore && target && game.upgradeTower(target.id).ok) continue;
      break;
    }

    const leaksBefore = s.stats.leaks;
    const waveNo = s.waveIndex + 1;
    if (!game.startWave().ok) break;
    for (let t = 0; t < 3600 && s.status === 'wave'; t += dt) game.step(dt);
    perWave.push({ wave: waveNo, livesAfter: s.lives, goldAfter: s.gold, leaks: s.stats.leaks - leaksBefore });
  }


  return {
    status: s.status,
    wavesCleared: s.stats.wavesCleared,
    lives: s.lives,
    gold: s.gold,
    towers: s.towers.length,
    kills: s.stats.kills,
    leaks: s.stats.leaks,
    perWave,
  };
}

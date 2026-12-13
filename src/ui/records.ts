// 최고 기록. 저장은 storage.ts, 여기는 순수 계산만 (테스트 가능).

export interface Records {
  /** 가장 많이 클리어한 웨이브 수 */
  bestWave: number;
  /** 승리 시 남은 최대 라이프 */
  bestLives: number;
  wins: number;
  plays: number;
}

export interface GameResult {
  won: boolean;
  wavesCleared: number;
  lives: number;
}

export const emptyRecords: Records = { bestWave: 0, bestLives: 0, wins: 0, plays: 0 };

export function applyResult(prev: Records, r: GameResult): { next: Records; newBest: boolean } {
  const betterWave = r.wavesCleared > prev.bestWave;
  const betterLives = r.won && r.lives > prev.bestLives;
  return {
    next: {
      bestWave: Math.max(prev.bestWave, r.wavesCleared),
      bestLives: r.won ? Math.max(prev.bestLives, r.lives) : prev.bestLives,
      wins: prev.wins + (r.won ? 1 : 0),
      plays: prev.plays + 1,
    },
    newBest: betterWave || betterLives,
  };
}

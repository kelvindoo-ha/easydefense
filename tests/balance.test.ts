import { describe, expect, it } from 'vitest';
import { runBot } from '../src/core/bot';
import { defaultConfig } from '../src/core/config';

/**
 * 밸런스 회귀 테스트. `npm run sim` 으로 웨이브별 리포트를 볼 수 있다.
 * 밸런스(JSON)를 바꿨는데 이 테스트가 깨지면: 의도한 변경인지 확인하고 기준을 조정할 것.
 */
describe('balance (greedy bot)', () => {
  const result = runBot(defaultConfig);

  it('prints report', () => {
    console.table(result.perWave);
    console.log(
      `result=${result.status} waves=${result.wavesCleared}/${defaultConfig.waves.length} ` +
        `lives=${result.lives} towers=${result.towers} kills=${result.kills} leaks=${result.leaks}`,
    );
  });

  it('baseline bot can clear the default map', () => {
    expect(result.status).toBe('won');
  });

  it('is not trivially easy (baseline bot loses at least one life)', () => {
    // 봇이 무손실로 깨면 사람에게는 너무 쉽다. 밸런스 조정 시 기준을 함께 검토.
    expect(result.lives).toBeLessThan(defaultConfig.rules.startLives);
  });
});

import { describe, expect, it } from 'vitest';
import { runBot } from '../src/core/bot';
import { configForMap, maps } from '../src/core/config';

/**
 * 밸런스 회귀 테스트. `npm run sim` 으로 맵·웨이브별 리포트를 볼 수 있다.
 * 밸런스(JSON)를 바꿨는데 이 테스트가 깨지면: 의도한 변경인지 확인하고 기준을 조정할 것.
 * 기준: 단순 봇이 클리어는 하되, 라이프를 하나도 안 잃을 만큼 쉬우면 안 된다.
 */
describe.each(maps.map((m) => [m.id, m.name] as const))('balance %s (%s)', (mapId) => {
  const config = configForMap(mapId);
  const result = runBot(config);

  it('prints report', () => {
    console.table(result.perWave);
    console.log(
      `[${mapId}] result=${result.status} waves=${result.wavesCleared}/${config.waves.length} ` +
        `lives=${result.lives} towers=${result.towers} kills=${result.kills} leaks=${result.leaks}`,
    );
  });

  it('baseline bot can clear the map', () => {
    expect(result.status).toBe('won');
  });

  it('is not trivially easy (baseline bot loses at least one life)', () => {
    expect(result.lives).toBeLessThan(config.rules.startLives);
  });
});

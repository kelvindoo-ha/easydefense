import rules from '../data/game.json';
import towers from '../data/towers.json';
import enemies from '../data/enemies.json';
import waves from '../data/waves.json';
import map01 from '../data/map01.json';
import type { GameConfig, MapDef } from './types';

/** src/data 의 JSON 을 묶은 기본 설정 */
export const defaultConfig: GameConfig = {
  rules,
  towers,
  enemies,
  waves,
  map: map01 as MapDef,
};

/**
 * 데이터 무결성 검사. 문제 목록을 반환 (빈 배열 = 정상).
 * 밸런스 JSON 을 수정하면 테스트에서 자동으로 이 검사가 돈다.
 */
export function validateConfig(cfg: GameConfig): string[] {
  const errors: string[] = [];
  const err = (msg: string) => errors.push(msg);

  const towerIds = new Set<string>();
  const hotkeys = new Set<string>();
  for (const t of cfg.towers) {
    if (towerIds.has(t.id)) err(`duplicate tower id: ${t.id}`);
    towerIds.add(t.id);
    if (hotkeys.has(t.hotkey)) err(`duplicate tower hotkey: ${t.hotkey}`);
    hotkeys.add(t.hotkey);
    if (t.cost <= 0) err(`tower ${t.id}: cost must be > 0`);
    if (t.range <= 0) err(`tower ${t.id}: range must be > 0`);
    if (t.fireRate <= 0) err(`tower ${t.id}: fireRate must be > 0`);
    if (t.projectileSpeed <= 0) err(`tower ${t.id}: projectileSpeed must be > 0`);
    if (t.slow && (t.slow.factor <= 0 || t.slow.factor >= 1)) err(`tower ${t.id}: slow.factor must be in (0,1)`);
    t.upgrades.forEach((u, i) => {
      if (u.cost <= 0) err(`tower ${t.id} upgrade ${i}: cost must be > 0`);
    });
  }

  const enemyIds = new Set<string>();
  for (const e of cfg.enemies) {
    if (enemyIds.has(e.id)) err(`duplicate enemy id: ${e.id}`);
    enemyIds.add(e.id);
    if (e.hp <= 0) err(`enemy ${e.id}: hp must be > 0`);
    if (e.speed <= 0) err(`enemy ${e.id}: speed must be > 0`);
  }

  if (cfg.waves.length === 0) err('at least one wave is required');
  cfg.waves.forEach((w, i) => {
    if (w.groups.length === 0) err(`wave ${i + 1}: no groups`);
    if (w.hpMul !== undefined && w.hpMul <= 0) err(`wave ${i + 1}: hpMul must be > 0`);
    for (const g of w.groups) {
      if (!enemyIds.has(g.enemy)) err(`wave ${i + 1}: unknown enemy "${g.enemy}"`);
      if (g.count <= 0) err(`wave ${i + 1}: count must be > 0`);
      if (g.interval <= 0) err(`wave ${i + 1}: interval must be > 0`);
    }
  });

  const m = cfg.map;
  if (m.path.length < 2) err(`map ${m.id}: path needs >= 2 points`);
  for (let i = 1; i < m.path.length; i++) {
    const [c0, r0] = m.path[i - 1]!;
    const [c1, r1] = m.path[i]!;
    if (c0 !== c1 && r0 !== r1) err(`map ${m.id}: path segment ${i} not axis-aligned`);
  }

  if (cfg.rules.startLives <= 0) err('rules.startLives must be > 0');
  if (cfg.rules.sellRefundRatio < 0 || cfg.rules.sellRefundRatio > 1) err('rules.sellRefundRatio must be in [0,1]');
  if (cfg.rules.earlyCallBonusRatio < 0) err('rules.earlyCallBonusRatio must be >= 0');

  return errors;
}

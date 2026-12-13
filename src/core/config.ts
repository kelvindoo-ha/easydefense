import rules from '../data/game.json';
import towers from '../data/towers.json';
import enemies from '../data/enemies.json';
import waves from '../data/waves.json';
import map01 from '../data/map01.json';
import map02 from '../data/map02.json';
import map03 from '../data/map03.json';
import type { GameConfig, MapDef } from './types';

/** 선택 가능한 맵 (표시 순서). 새 맵은 src/data/mapNN.json 추가 후 여기에 등록 */
export const maps: MapDef[] = [map01, map02, map03] as MapDef[];

/** 맵 하나 + 공통 데이터로 설정 구성 */
export function configForMap(mapId: string): GameConfig {
  const map = maps.find((m) => m.id === mapId) ?? maps[0]!;
  return { rules, towers, enemies, waves, map };
}

/** 기본 설정 (첫 번째 맵) */
export const defaultConfig: GameConfig = configForMap(maps[0]!.id);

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
    if (t.chain && (t.chain.jumps < 1 || t.chain.range <= 0 || t.chain.falloff <= 0 || t.chain.falloff > 1))
      err(`tower ${t.id}: chain needs jumps >= 1, range > 0, falloff in (0,1]`);
    if (t.chain && t.splashRadius) err(`tower ${t.id}: chain and splashRadius cannot be combined`);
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
  if (m.hpMul !== undefined && m.hpMul <= 0) err(`map ${m.id}: hpMul must be > 0`);
  const pathKeys = new Set<string>();
  for (let i = 1; i < m.path.length; i++) {
    const [c0, r0] = m.path[i - 1]!;
    const [c1, r1] = m.path[i]!;
    if (c0 !== c1 && r0 !== r1) continue;
    for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++)
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) pathKeys.add(`${c},${r}`);
  }
  for (const [c, r] of m.blocked ?? []) {
    if (pathKeys.has(`${c},${r}`)) err(`map ${m.id}: blocked tile [${c},${r}] is on the path`);
    if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) err(`map ${m.id}: blocked tile [${c},${r}] out of bounds`);
  }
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

// ─────────────────────────────────────────────────────────────
// EasyDefense 핵심 타입. 모든 거리/범위/속도 단위는 "타일" 기준.
// (픽셀 변환은 render 계층에서만 한다)
// ─────────────────────────────────────────────────────────────

export type Vec2 = { x: number; y: number };
export type TilePos = [col: number, row: number];

// ── 정적 데이터 (src/data/*.json) ────────────────────────────

export interface TowerUpgrade {
  cost: number;
  damageMul: number;
  rangeMul: number;
}

export interface TowerDef {
  id: string;
  name: string;
  hotkey: string;
  cost: number;
  /** 사거리 (타일) */
  range: number;
  /** 초당 발사 횟수 */
  fireRate: number;
  damage: number;
  /** 투사체 속도 (타일/초) */
  projectileSpeed: number;
  /** 있으면 범위 피해 (타일 반경) */
  splashRadius?: number;
  /** 있으면 감속: factor 배로 속도 감소, duration 초 */
  slow?: { factor: number; duration: number };
  /** 있으면 연쇄 공격: 명중 후 jumps 번 근처(range 타일) 적에게 튀며, 매번 피해 × falloff */
  chain?: ChainDef;
  color: string;
  upgrades: TowerUpgrade[];
}

export interface ChainDef {
  jumps: number;
  range: number;
  falloff: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  hp: number;
  /** 이동 속도 (타일/초) */
  speed: number;
  reward: number;
  /** 도착 시 잃는 라이프 */
  leakDamage: number;
  /** 크기 (타일) */
  radius: number;
  color: string;
}

export interface WaveGroup {
  enemy: string;
  count: number;
  /** 같은 그룹 내 스폰 간격 (초) */
  interval: number;
  /** 웨이브 시작 후 그룹 시작까지 지연 (초) */
  delay?: number;
}

export interface WaveDef {
  bonus: number;
  /** 이 웨이브 적 체력 배수 (기본 1). 난이도 곡선 조정용 */
  hpMul?: number;
  groups: WaveGroup[];
}

export interface MapDef {
  id: string;
  name: string;
  cols: number;
  rows: number;
  /** 경로 웨이포인트 (타일 좌표). 축 정렬 선분만 허용. 화면 밖(-1, cols)에서 시작/끝 가능 */
  path: TilePos[];
  /** 건설 불가 장식 타일 */
  blocked?: TilePos[];
  /** 맵 난이도 보정: 모든 적 체력 배수 (기본 1). 경로가 길면 높이고 짧으면 낮춘다 */
  hpMul?: number;
}

export interface GameRules {
  startGold: number;
  startLives: number;
  sellRefundRatio: number;
  /** 웨이브 진행 중 다음 웨이브를 미리 부르면 받는 보너스 (다음 웨이브 bonus 대비 비율) */
  earlyCallBonusRatio: number;
}

export interface GameConfig {
  rules: GameRules;
  towers: TowerDef[];
  enemies: EnemyDef[];
  waves: WaveDef[];
  map: MapDef;
}

// ── 런타임 상태 ──────────────────────────────────────────────

export type GameStatus = 'building' | 'wave' | 'won' | 'lost';

/** 타워 타게팅 규칙 */
export const TARGETING_MODES = ['first', 'last', 'strong', 'close'] as const;
export type TargetingMode = (typeof TARGETING_MODES)[number];

export interface Enemy {
  id: number;
  defId: string;
  /** 소속 웨이브 인덱스 */
  wave: number;
  hp: number;
  maxHp: number;
  /** 경로 시작점부터 이동한 거리 (타일) */
  dist: number;
  pos: Vec2;
  slowFactor: number;
  slowUntil: number;
}

export interface Tower {
  id: number;
  defId: string;
  col: number;
  row: number;
  /** 0 = 기본, upgrades.length = 최대 */
  level: number;
  cooldown: number;
  totalSpent: number;
  targeting: TargetingMode;
  /** 마지막 조준 각도 (라디안, 렌더링용) */
  angle: number;
}

export interface Projectile {
  id: number;
  towerId: number;
  targetId: number;
  pos: Vec2;
  /** 마지막으로 확인된 목표 위치 (목표가 사라져도 이곳에서 폭발) */
  aim: Vec2;
  speed: number;
  damage: number;
  splashRadius: number;
  slow?: { factor: number; duration: number };
  chain?: ChainDef;
}

export interface SpawnEntry {
  at: number;
  enemy: string;
  hpMul: number;
  wave: number;
}

/** 시작됐지만 아직 끝나지 않은 웨이브 (조기 호출로 여러 개가 동시에 진행될 수 있다) */
export interface ActiveWave {
  index: number;
  /** 아직 처치/누수되지 않은 적 수 (스폰 대기 포함) */
  remaining: number;
}

/** 게임 이벤트: 사운드/이펙트/분석 로그용. step() 호출마다 비워진다. */
export type GameEvent =
  | { type: 'enemyKilled'; enemyId: number; defId: string; reward: number; pos: Vec2 }
  | { type: 'enemyLeaked'; enemyId: number; defId: string; damage: number }
  | { type: 'towerFired'; towerId: number; defId: string }
  | { type: 'towerPlaced'; towerId: number; defId: string }
  | { type: 'towerUpgraded'; towerId: number; defId: string; level: number }
  | { type: 'towerSold'; towerId: number; defId: string; refund: number }
  | { type: 'projectileHit'; pos: Vec2; splashRadius: number }
  | { type: 'chainHit'; towerId: number; points: Vec2[] }
  | { type: 'waveStarted'; wave: number; earlyBonus: number }
  | { type: 'waveCleared'; wave: number; bonus: number }
  | { type: 'gameWon' }
  | { type: 'gameLost' };

export interface GameState {
  time: number;
  status: GameStatus;
  gold: number;
  lives: number;
  /** 다음에 시작할 웨이브 인덱스 (= 지금까지 시작한 웨이브 수) */
  waveIndex: number;
  activeWaves: ActiveWave[];
  enemies: Enemy[];
  towers: Tower[];
  projectiles: Projectile[];
  spawnQueue: SpawnEntry[];
  events: GameEvent[];
  nextId: number;
  stats: { kills: number; leaks: number; goldEarned: number; wavesCleared: number };
}

export type CommandResult = { ok: true } | { ok: false; reason: string };

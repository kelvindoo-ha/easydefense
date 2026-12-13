import './style.css';
import { configForMap, maps, validateConfig } from './core/config';
import { Game } from './core/game';
import { TARGETING_MODES, type CommandResult } from './core/types';
import { Sfx } from './audio/sfx';
import { Renderer, type ViewState } from './render/renderer';
import { Hud } from './ui/hud';
import { applyResult, emptyRecords, type Records } from './ui/records';
import { load, save } from './ui/storage';
import { t } from './ui/strings';

/** 시뮬레이션 고정 스텝 (결정성 보장) */
const STEP = 1 / 60;
const SPEEDS = [1, 2, 3];

for (const m of maps) {
  const errors = validateConfig(configForMap(m.id));
  if (errors.length > 0) console.error(`[ED] invalid config (${m.id})`, errors);
}

const settings = load('settings', { map: maps[0]!.id });
if (!maps.some((m) => m.id === settings.map)) settings.map = maps[0]!.id;
let game = new Game(configForMap(settings.map));
const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas, game);
const view: ViewState = { hoverTile: null, buildDefId: null, selectedTowerId: null };
const sfx = new Sfx();
let speedIndex = 0;
let paused = false;

function report(result: CommandResult) {
  if (!result.ok) {
    hud.toast(t.reasons[result.reason] ?? result.reason);
    sfx.play('error');
  }
  return result.ok;
}

const hud = new Hud({
  selectBuild(defId) {
    view.buildDefId = view.buildDefId === defId ? null : defId;
    view.selectedTowerId = null;
  },
  startWave: () => report(game.startWave()),
  toggleSpeed: () => (speedIndex = (speedIndex + 1) % SPEEDS.length),
  togglePause: () => (paused = !paused),
  toggleMute: () => sfx.toggleMute(),
  upgradeSelected() {
    if (view.selectedTowerId !== null) report(game.upgradeTower(view.selectedTowerId));
  },
  setTargeting(mode) {
    if (view.selectedTowerId !== null) report(game.setTargeting(view.selectedTowerId, mode));
  },
  sellSelected() {
    if (view.selectedTowerId === null) return;
    if (report(game.sellTower(view.selectedTowerId))) view.selectedTowerId = null;
  },
  restart: () => newGame(settings.map),
  selectMap(mapId) {
    if (mapId === settings.map) return;
    settings.map = mapId;
    save('settings', settings);
    newGame(mapId);
  },
});

// ── 입력 ─────────────────────────────────────────────────────

// 브라우저 자동재생 정책: 첫 사용자 입력에서 오디오를 연다
for (const type of ['pointerdown', 'keydown'] as const) {
  window.addEventListener(type, () => sfx.unlock(), { capture: true });
}

// 마우스: 호버로 미리보기 → 클릭으로 건설
// 터치/펜: 호버가 없으므로 첫 탭은 미리보기, 같은 칸을 한 번 더 탭하면 건설
let lastPointerType = 'mouse';
canvas.addEventListener('pointerdown', (e) => (lastPointerType = e.pointerType));
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') view.hoverTile = renderer.tileFromClient(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') view.hoverTile = null;
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  view.buildDefId = null;
  view.selectedTowerId = null;
});
canvas.addEventListener('click', (e) => {
  const tile = renderer.tileFromClient(e.clientX, e.clientY);
  if (!tile) return;
  const [col, row] = tile;
  const touch = lastPointerType !== 'mouse';

  if (view.buildDefId) {
    if (touch) {
      const same = view.hoverTile?.[0] === col && view.hoverTile?.[1] === row;
      if (!same) {
        view.hoverTile = tile;
        return;
      }
    }
    // 건설 모드 유지: 연속 건설이 편하도록. 취소는 우클릭/Esc/같은 타워 버튼 다시 누르기
    if (report(game.placeTower(view.buildDefId, col, row)) && touch) view.hoverTile = null;
    return;
  }
  if (touch) view.hoverTile = null;
  view.selectedTowerId = game.towerAt(col, row)?.id ?? null;
});

window.addEventListener('keydown', (e) => {
  if (e.repeat || hud.introOpen) return;
  const def = game.config.towers.find((d) => d.hotkey === e.key);
  if (def) {
    view.buildDefId = view.buildDefId === def.id ? null : def.id;
    view.selectedTowerId = null;
    return;
  }
  switch (e.key.toLowerCase()) {
    case ' ':
      e.preventDefault();
      report(game.startWave());
      break;
    case 'escape':
      view.buildDefId = null;
      view.selectedTowerId = null;
      break;
    case 'u':
      if (view.selectedTowerId !== null) report(game.upgradeTower(view.selectedTowerId));
      break;
    case 's':
      if (view.selectedTowerId !== null && report(game.sellTower(view.selectedTowerId))) view.selectedTowerId = null;
      break;
    case 't': {
      const tower = game.state.towers.find((x) => x.id === view.selectedTowerId);
      if (!tower) break;
      const next = TARGETING_MODES[(TARGETING_MODES.indexOf(tower.targeting) + 1) % TARGETING_MODES.length]!;
      report(game.setTargeting(tower.id, next));
      break;
    }
    case 'f':
      speedIndex = (speedIndex + 1) % SPEEDS.length;
      break;
    case 'p':
      paused = !paused;
      break;
    case 'm':
      sfx.toggleMute();
      break;
  }
});

const recordsKey = (mapId: string) => `records:${mapId}`;
// v0.1 의 맵 구분 없는 기록(ed:records)은 첫 맵 기록으로 옮긴다
const legacy = load<Records | null>('records', null);
if (legacy && load<Records | null>(recordsKey(maps[0]!.id), null) === null) {
  save(recordsKey(maps[0]!.id), legacy);
}
let records = load<Records>(recordsKey(settings.map), emptyRecords);
hud.setRecords(records);

function newGame(mapId: string) {
  game = new Game(configForMap(mapId));
  renderer.setGame(game);
  view.buildDefId = null;
  view.selectedTowerId = null;
  view.hoverTile = null;
  paused = false;
  records = load<Records>(recordsKey(mapId), emptyRecords);
  hud.setRecords(records);
}

// 첫 방문 안내 (닫을 때까지 일시정지)
if (!load('intro', { seen: false }).seen) {
  paused = true;
  hud.showIntro(() => {
    paused = false;
    save('intro', { seen: true });
  });
}

function recordResult() {
  const s = game.state;
  const { next, newBest } = applyResult(records, {
    won: s.status === 'won',
    wavesCleared: s.stats.wavesCleared,
    lives: s.lives,
  });
  records = next;
  save(recordsKey(settings.map), records);
  hud.setRecords(records, newBest);
}

// ── 메인 루프 (고정 스텝 + 가변 렌더) ─────────────────────────

let last = performance.now();
let acc = 0;

function frame(now: number) {
  const realDt = Math.min(0.25, (now - last) / 1000); // 탭 전환 후 폭주 방지
  last = now;

  if (!paused) {
    acc += realDt * SPEEDS[speedIndex]!;
    while (acc >= STEP) {
      game.step(STEP);
      acc -= STEP;
    }
  }

  const events = game.drainEvents();
  renderer.pushEvents(events);
  sfx.handle(events);
  if (events.some((e) => e.type === 'gameWon' || e.type === 'gameLost')) recordResult();
  renderer.draw(view, paused ? 0 : realDt);
  hud.update(game, view, SPEEDS[speedIndex]!, paused, sfx.muted);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 디버깅/자동화용 (콘솔에서 window.ED.game.state 확인)
Object.assign(window, { ED: { get game() { return game; }, view } });

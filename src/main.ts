import './style.css';
import { defaultConfig, validateConfig } from './core/config';
import { Game } from './core/game';
import type { CommandResult } from './core/types';
import { Renderer, type ViewState } from './render/renderer';
import { Hud } from './ui/hud';
import { t } from './ui/strings';

/** 시뮬레이션 고정 스텝 (결정성 보장) */
const STEP = 1 / 60;
const SPEEDS = [1, 2, 3];

const configErrors = validateConfig(defaultConfig);
if (configErrors.length > 0) console.error('[ED] invalid config', configErrors);

let game = new Game(defaultConfig);
const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas, game);
const view: ViewState = { hoverTile: null, buildDefId: null, selectedTowerId: null };
let speedIndex = 0;
let paused = false;

function report(result: CommandResult) {
  if (!result.ok) hud.toast(t.reasons[result.reason] ?? result.reason);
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
  upgradeSelected() {
    if (view.selectedTowerId !== null) report(game.upgradeTower(view.selectedTowerId));
  },
  sellSelected() {
    if (view.selectedTowerId === null) return;
    if (report(game.sellTower(view.selectedTowerId))) view.selectedTowerId = null;
  },
  restart() {
    game = new Game(defaultConfig);
    renderer.setGame(game);
    view.buildDefId = null;
    view.selectedTowerId = null;
    paused = false;
  },
});

// ── 입력 ─────────────────────────────────────────────────────

canvas.addEventListener('mousemove', (e) => (view.hoverTile = renderer.tileFromClient(e.clientX, e.clientY)));
canvas.addEventListener('mouseleave', () => (view.hoverTile = null));
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  view.buildDefId = null;
  view.selectedTowerId = null;
});
canvas.addEventListener('click', (e) => {
  const tile = renderer.tileFromClient(e.clientX, e.clientY);
  if (!tile) return;
  const [col, row] = tile;
  if (view.buildDefId) {
    // 건설 모드 유지: 연속 건설이 편하도록. Shift 없이도 유지, 취소는 우클릭/Esc
    report(game.placeTower(view.buildDefId, col, row));
    return;
  }
  view.selectedTowerId = game.towerAt(col, row)?.id ?? null;
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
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
    case 'f':
      speedIndex = (speedIndex + 1) % SPEEDS.length;
      break;
    case 'p':
      paused = !paused;
      break;
  }
});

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

  renderer.pushEvents(game.drainEvents());
  renderer.draw(view, paused ? 0 : realDt);
  hud.update(game, view, SPEEDS[speedIndex]!, paused);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 디버깅/자동화용 (콘솔에서 window.ED.game.state 확인)
Object.assign(window, { ED: { get game() { return game; }, view } });

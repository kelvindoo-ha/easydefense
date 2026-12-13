import { maps } from '../core/config';
import type { Game } from '../core/game';
import { TARGETING_MODES, type TargetingMode } from '../core/types';
import type { ViewState } from '../render/renderer';
import type { Records } from './records';
import { t } from './strings';

/** HUD 가 사용자 조작을 main 으로 전달하는 콜백 */
export interface HudActions {
  selectBuild(defId: string): void;
  startWave(): void;
  toggleSpeed(): void;
  togglePause(): void;
  toggleMute(): void;
  upgradeSelected(): void;
  sellSelected(): void;
  setTargeting(mode: TargetingMode): void;
  restart(): void;
  selectMap(mapId: string): void;
}

const $ = <T extends HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el as T;
};

/**
 * DOM HUD. 매 프레임 update() 가 호출되지만,
 * 내용이 바뀐 경우에만 DOM 을 갱신한다 (key 비교).
 */
export class Hud {
  private readonly gold = $('stat-gold');
  private readonly lives = $('stat-lives');
  private readonly wave = $('stat-wave');
  private readonly startBtn = $<HTMLButtonElement>('btn-start');
  private readonly speedBtn = $<HTMLButtonElement>('btn-speed');
  private readonly pauseBtn = $<HTMLButtonElement>('btn-pause');
  private readonly muteBtn = $<HTMLButtonElement>('btn-mute');
  private readonly shop = $('shop-list');
  private readonly inspector = $('inspector');
  private readonly nextWave = $('next-wave');
  private readonly overlay = $('overlay');
  private readonly recordsEl = $('records');
  private readonly mapsEl = $('maps');
  private records: Records | null = null;
  private newBest = false;
  private readonly toastEl = $('toast');
  private readonly intro = $('intro');
  private readonly keys = new Map<string, string>();
  private toastTimer = 0;
  /** 터치 위주 기기 (단축키 안내 숨김) */
  private readonly coarse = window.matchMedia('(hover: none)').matches;

  constructor(actions: HudActions) {
    this.startBtn.addEventListener('click', () => actions.startWave());
    this.speedBtn.addEventListener('click', () => actions.toggleSpeed());
    this.pauseBtn.addEventListener('click', () => actions.togglePause());
    this.muteBtn.addEventListener('click', () => actions.toggleMute());
    const coarse = this.coarse;
    $('help').textContent = coarse ? t.helpTouch : t.help;
    $('shop-title').textContent = t.shop;

    // 이벤트 위임: 동적으로 다시 그려지는 버튼들
    this.shop.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tower]');
      if (btn?.dataset.tower) actions.selectBuild(btn.dataset.tower);
    });
    this.inspector.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-targeting]');
      if (el?.dataset.targeting) actions.setTargeting(el.dataset.targeting as TargetingMode);
      const action = el?.dataset.action;
      if (action === 'upgrade') actions.upgradeSelected();
      if (action === 'sell') actions.sellSelected();
    });
    this.mapsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-map]');
      if (btn?.dataset.map && !btn.disabled) actions.selectMap(btn.dataset.map);
    });
    this.overlay.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-action="restart"]')) actions.restart();
    });
  }

  /** key 가 이전과 다를 때만 render 실행 */
  private patch(slot: string, key: string, render: () => void) {
    if (this.keys.get(slot) === key) return;
    this.keys.set(slot, key);
    render();
  }

  /** 첫 방문 안내. 닫으면 onClose 호출 */
  showIntro(onClose: () => void) {
    this.intro.innerHTML = `<div class="panel">
      <h2>${t.introTitle}</h2>
      <ul>${t.introBody.map((line) => `<li>${line}</li>`).join('')}</ul>
      <button class="primary" data-action="intro-close">${t.introStart}</button>
    </div>`;
    this.intro.hidden = false;
    const btn = this.intro.querySelector<HTMLButtonElement>('[data-action="intro-close"]')!;
    btn.focus();
    btn.addEventListener('click', () => {
      this.intro.hidden = true;
      onClose();
    });
  }

  get introOpen() {
    return !this.intro.hidden;
  }

  /** 기록 갱신 (게임 시작 시, 게임 종료 시 호출) */
  setRecords(records: Records, newBest = false) {
    this.records = records;
    this.newBest = newBest;
    this.keys.delete('overlay');
    const r = records;
    this.recordsEl.innerHTML =
      r.plays === 0
        ? ''
        : `<h3>${t.records}</h3><p class="muted">${t.recordsLine(r.bestWave, r.wins, r.plays, r.bestLives)}</p>`;
  }

  toast(message: string) {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 1400);
  }

  update(game: Game, view: ViewState, speed: number, paused: boolean, muted: boolean) {
    const s = game.state;
    const total = game.totalWaves;
    const shownWave = s.waveIndex;

    this.patch('gold', String(s.gold), () => (this.gold.textContent = `${t.gold} ${s.gold}`));
    this.patch('lives', String(s.lives), () => (this.lives.textContent = `${t.lives} ${s.lives}`));
    this.patch('wave', `${shownWave}/${total}`, () => (this.wave.textContent = `${t.wave} ${shownWave}/${total}`));
    this.patch('speed', String(speed), () => (this.speedBtn.textContent = `${speed}x`));
    this.patch('mute', String(muted), () => {
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
      this.muteBtn.title = muted ? t.soundOff : t.soundOn;
      this.muteBtn.setAttribute('aria-label', this.muteBtn.title);
      this.muteBtn.setAttribute('aria-pressed', String(muted));
    });
    this.patch('pause', String(paused), () => {
      this.pauseBtn.textContent = paused ? '▶' : '⏸';
      this.pauseBtn.title = paused ? t.resume : t.pause;
      this.pauseBtn.setAttribute('aria-label', this.pauseBtn.title);
    });
    const canCall = game.canCallWave();
    const earlyBonus = game.earlyCallBonus();
    this.patch('start', `${s.status}|${canCall}|${earlyBonus}`, () => {
      this.startBtn.disabled = !canCall;
      const hotkey = this.coarse ? '' : ' (Space)';
      if (s.status === 'wave') {
        this.startBtn.textContent = canCall ? `${t.callEarly(earlyBonus)}${hotkey}` : t.waveRunning;
      } else {
        this.startBtn.textContent = `${t.startWave}${hotkey}`;
      }
      this.startBtn.classList.toggle('early', s.status === 'wave' && canCall);
    });

    this.patch('shop', `${view.buildDefId}|${s.gold}`, () => {
      this.shop.innerHTML = game.config.towers
        .map((def) => {
          const cls = [def.id === view.buildDefId ? 'active' : '', s.gold < def.cost ? 'poor' : ''].join(' ');
          const extra = def.splashRadius ? ` · ${t.splash}` : def.slow ? ` · ${t.slow}` : def.chain ? ` · ${t.chain}` : '';
          return `<button class="tower-btn ${cls}" data-tower="${def.id}">
            <span class="swatch" style="background:${def.color}"></span>
            <span class="name">${def.name}<small>${extra}</small></span>
            <span class="cost">${def.cost}</span>
            <kbd>${def.hotkey}</kbd>
          </button>`;
        })
        .join('');
    });

    const tower = s.towers.find((x) => x.id === view.selectedTowerId);
    const inspectKey = tower ? `${tower.id}|${tower.level}|${tower.targeting}|${s.gold}` : 'none';
    this.patch('inspector', inspectKey, () => {
      if (!tower) {
        this.inspector.innerHTML = `<p class="muted">${t.noSelection}</p>`;
        return;
      }
      const def = game.towerDef(tower.defId);
      const cost = game.upgradeCost(tower);
      const st = game.towerStats(tower);
      const nx = cost === null ? null : game.towerStats({ ...tower, level: tower.level + 1 });
      const up = (cur: number, next: number | undefined, digits: number) =>
        next === undefined || next.toFixed(digits) === cur.toFixed(digits)
          ? cur.toFixed(digits)
          : `${cur.toFixed(digits)} <span class="up">→ ${next.toFixed(digits)}</span>`;
      this.inspector.innerHTML = `
        <div class="insp-title"><span class="swatch" style="background:${def.color}"></span>${def.name}
          <span class="muted">${t.level} ${tower.level + 1}/${def.upgrades.length + 1}</span></div>
        <dl>
          <dt>${t.damage}</dt><dd>${up(st.damage, nx?.damage, 0)}</dd>
          <dt>${t.range}</dt><dd>${up(st.range, nx?.range, 1)}</dd>
          <dt>${t.fireRate}</dt><dd>${st.fireRate.toFixed(1)}/s</dd>
        </dl>
        <div class="row">
          <button data-action="upgrade" ${cost === null || s.gold < cost ? 'disabled' : ''}>
            ${cost === null ? t.maxLevel : `${t.upgrade} ${cost} (U)`}</button>
          <button data-action="sell" class="danger">${t.sell} +${game.sellValue(tower)} (S)</button>
        </div>
        <div class="targeting" role="group" aria-label="${t.targeting}">
          <span class="muted">${t.targeting}${this.coarse ? '' : ' (T)'}</span>
          <div class="seg">${TARGETING_MODES.map(
            (m) => `<button data-targeting="${m}" class="${m === tower.targeting ? 'on' : ''}">${t.targetingModes[m]}</button>`,
          ).join('')}</div>
        </div>`;
    });

    // 맵 선택: 첫 웨이브 전이거나 게임이 끝났을 때만 바꿀 수 있다
    const canChangeMap = (s.status === 'building' && s.waveIndex === 0) || game.isOver;
    this.patch('maps', `${game.config.map.id}|${canChangeMap}`, () => {
      this.mapsEl.innerHTML = `<h3>${t.maps}</h3>
        <div class="map-list">${maps
          .map(
            (m) => `<button data-map="${m.id}" class="${m.id === game.config.map.id ? 'on' : ''}"
              ${canChangeMap ? '' : 'disabled'}>${m.name}</button>`,
          )
          .join('')}</div>
        ${canChangeMap ? '' : `<p class="muted">${t.mapLocked}</p>`}`;
    });

    const next = game.config.waves[s.waveIndex];
    this.patch('next', `${s.waveIndex}|${s.status}`, () => {
      if (!next || s.status === 'won' || s.status === 'lost') {
        this.nextWave.innerHTML = '';
        return;
      }
      const counts = new Map<string, number>();
      for (const g of next.groups) counts.set(g.enemy, (counts.get(g.enemy) ?? 0) + g.count);
      const items = [...counts]
        .map(([id, n]) => {
          const e = game.enemyDef(id);
          return `<li><span class="dot" style="background:${e.color}"></span>${e.name} × ${n}</li>`;
        })
        .join('');
      this.nextWave.innerHTML = `<h3>${t.nextWave} ${s.waveIndex + 1}</h3><ul>${items}</ul>`;
    });

    this.patch('overlay', s.status, () => {
      const over = s.status === 'won' || s.status === 'lost';
      this.overlay.hidden = !over;
      if (!over) return;
      this.overlay.innerHTML = `<div class="panel ${s.status}">
        <h2>${s.status === 'won' ? t.won : t.lost}</h2>
        <p>${t.resultLine(s.stats.wavesCleared, total, s.stats.kills)}</p>
        ${this.newBest ? `<p class="new-best">${t.newBest}</p>` : ''}
        ${this.records ? `<p class="muted">${t.recordsLine(this.records.bestWave, this.records.wins, this.records.plays, this.records.bestLives)}</p>` : ''}
        <button data-action="restart">${t.restart}</button>
      </div>`;
    });
  }
}

import type { GameEvent } from '../core/types';
import { load, save } from '../ui/storage';

/**
 * WebAudio 로 합성하는 효과음. 에셋 파일 없음.
 * 브라우저 정책상 AudioContext 는 사용자 입력 이후에만 소리를 낼 수 있어서 unlock() 에서 만든다.
 */

type Wave = OscillatorType;

interface Tone {
  wave: Wave;
  from: number;
  to: number;
  dur: number;
  gain: number;
  delay?: number;
}

/** 같은 소리가 너무 촘촘하면 시끄러우므로 최소 간격(초) */
const MIN_GAP: Record<string, number> = { tesla: 0.06, arrow: 0.05, cannon: 0.08, frost: 0.06, kill: 0.03, hit: 0.06 };

const SOUNDS: Record<string, Tone[]> = {
  arrow: [{ wave: 'triangle', from: 900, to: 650, dur: 0.05, gain: 0.05 }],
  cannon: [
    { wave: 'sine', from: 140, to: 45, dur: 0.18, gain: 0.22 },
    { wave: 'square', from: 70, to: 40, dur: 0.08, gain: 0.04 },
  ],
  frost: [{ wave: 'sine', from: 1300, to: 1700, dur: 0.09, gain: 0.04 }],
  tesla: [
    { wave: 'sawtooth', from: 1800, to: 600, dur: 0.07, gain: 0.03 },
    { wave: 'square', from: 2400, to: 900, dur: 0.05, gain: 0.015, delay: 0.02 },
  ],
  hit: [{ wave: 'sine', from: 90, to: 40, dur: 0.12, gain: 0.12 }],
  kill: [{ wave: 'square', from: 420, to: 840, dur: 0.06, gain: 0.035 }],
  leak: [{ wave: 'sawtooth', from: 170, to: 90, dur: 0.28, gain: 0.08 }],
  build: [
    { wave: 'triangle', from: 300, to: 300, dur: 0.05, gain: 0.08 },
    { wave: 'triangle', from: 450, to: 450, dur: 0.07, gain: 0.08, delay: 0.05 },
  ],
  upgrade: [
    { wave: 'triangle', from: 440, to: 440, dur: 0.06, gain: 0.07 },
    { wave: 'triangle', from: 660, to: 660, dur: 0.06, gain: 0.07, delay: 0.06 },
    { wave: 'triangle', from: 880, to: 880, dur: 0.09, gain: 0.07, delay: 0.12 },
  ],
  sell: [{ wave: 'triangle', from: 600, to: 250, dur: 0.12, gain: 0.07 }],
  error: [{ wave: 'square', from: 140, to: 140, dur: 0.1, gain: 0.04 }],
  waveStart: [
    { wave: 'sawtooth', from: 220, to: 220, dur: 0.12, gain: 0.05 },
    { wave: 'sawtooth', from: 330, to: 330, dur: 0.2, gain: 0.05, delay: 0.12 },
  ],
  waveClear: [
    { wave: 'triangle', from: 523, to: 523, dur: 0.1, gain: 0.08 },
    { wave: 'triangle', from: 659, to: 659, dur: 0.1, gain: 0.08, delay: 0.1 },
    { wave: 'triangle', from: 784, to: 784, dur: 0.18, gain: 0.08, delay: 0.2 },
  ],
  won: [523, 659, 784, 1047].map((f, i) => ({ wave: 'triangle' as Wave, from: f, to: f, dur: 0.22, gain: 0.09, delay: i * 0.14 })),
  lost: [392, 330, 262, 196].map((f, i) => ({ wave: 'sawtooth' as Wave, from: f, to: f * 0.97, dur: 0.25, gain: 0.06, delay: i * 0.2 })),
};

export type SoundName = keyof typeof SOUNDS;

interface AudioSettings {
  muted: boolean;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lastPlayed = new Map<string, number>();
  private settings = load<AudioSettings>('audio', { muted: false });

  get muted() {
    return this.settings.muted;
  }

  toggleMute() {
    this.settings.muted = !this.settings.muted;
    save('audio', this.settings);
    if (this.master) this.master.gain.value = this.settings.muted ? 0 : 1;
  }

  /** 첫 사용자 입력 시 호출 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
  }

  play(name: SoundName) {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.settings.muted) return;

    const now = ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0;
    if (gap > 0 && now - (this.lastPlayed.get(name) ?? -1) < gap) return;
    this.lastPlayed.set(name, now);

    for (const tone of SOUNDS[name] ?? []) {
      const start = now + (tone.delay ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.wave;
      osc.frequency.setValueAtTime(tone.from, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), start + tone.dur);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(tone.gain, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);
      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(start + tone.dur + 0.02);
    }
  }

  /** 게임 이벤트 → 효과음 매핑 */
  handle(events: GameEvent[]) {
    for (const e of events) {
      switch (e.type) {
        case 'towerFired':
          if (e.defId in SOUNDS) this.play(e.defId);
          break;
        case 'projectileHit':
          if (e.splashRadius > 0) this.play('hit');
          break;
        case 'enemyKilled':
          this.play('kill');
          break;
        case 'enemyLeaked':
          this.play('leak');
          break;
        case 'towerPlaced':
          this.play('build');
          break;
        case 'towerUpgraded':
          this.play('upgrade');
          break;
        case 'towerSold':
          this.play('sell');
          break;
        case 'waveStarted':
          this.play('waveStart');
          break;
        case 'waveCleared':
          this.play('waveClear');
          break;
        case 'gameWon':
          this.play('won');
          break;
        case 'gameLost':
          this.play('lost');
          break;
      }
    }
  }
}

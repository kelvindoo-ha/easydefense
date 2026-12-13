import { describe, expect, it } from 'vitest';
import { applyResult, emptyRecords } from '../src/ui/records';

describe('records', () => {
  it('first loss sets best wave', () => {
    const { next, newBest } = applyResult(emptyRecords, { won: false, wavesCleared: 3, lives: 0 });
    expect(next).toEqual({ bestWave: 3, bestLives: 0, wins: 0, plays: 1 });
    expect(newBest).toBe(true);
  });

  it('worse result is not a new best but counts the play', () => {
    const prev = { bestWave: 5, bestLives: 0, wins: 0, plays: 2 };
    const { next, newBest } = applyResult(prev, { won: false, wavesCleared: 2, lives: 0 });
    expect(next).toEqual({ ...prev, plays: 3 });
    expect(newBest).toBe(false);
  });

  it('win with more lives left is a new best', () => {
    const prev = { bestWave: 10, bestLives: 4, wins: 1, plays: 3 };
    const { next, newBest } = applyResult(prev, { won: true, wavesCleared: 10, lives: 9 });
    expect(next).toEqual({ bestWave: 10, bestLives: 9, wins: 2, plays: 4 });
    expect(newBest).toBe(true);
  });
});

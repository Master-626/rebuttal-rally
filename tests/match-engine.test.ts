import { describe, expect, it } from 'vitest';
import {
  canEndEarly,
  clampRounds,
  confirmPassDevice,
  countChars,
  createMatchState,
  endAndJudgeNow,
  getDefaultCharLimit,
  getTurnInfo,
  submitSpeech,
  validateSpeechText,
} from '../src/match/engine';
import { BUILTIN_TOPICS } from '../src/topics';
import type { MatchConfig } from '../src/types';

function makeConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mode: 'ai',
    topic: BUILTIN_TOPICS[0]!,
    debateLang: 'en',
    rounds: 3,
    charLimit: 500,
    turnTimerSec: 0,
    humanSide: 'pro',
    proName: 'Pro',
    conName: 'Con',
    ...overrides,
  };
}

describe('match state machine', () => {
  it('clamps rounds between 2 and 5', () => {
    expect(clampRounds(1)).toBe(2);
    expect(clampRounds(3)).toBe(3);
    expect(clampRounds(9)).toBe(5);
  });

  it('computes opening, rebuttal, closing phases and side alternation', () => {
    expect(getTurnInfo(0, 3)).toEqual({ round: 1, phase: 'opening', side: 'pro' });
    expect(getTurnInfo(1, 3)).toEqual({ round: 1, phase: 'opening', side: 'con' });
    expect(getTurnInfo(2, 3)).toEqual({ round: 2, phase: 'rebuttal', side: 'pro' });
    expect(getTurnInfo(4, 3)).toEqual({ round: 3, phase: 'closing', side: 'pro' });
    expect(getTurnInfo(5, 3)).toEqual({ round: 3, phase: 'closing', side: 'con' });
  });

  it('runs a full 2-round vs AI match and transitions to judging', () => {
    let state = createMatchState(makeConfig({ rounds: 2, humanSide: 'pro' }));
    expect(state.stage).toBe('input');

    state = submitSpeech(state, 'Pro opening');
    expect(state.stage).toBe('ai_thinking');

    state = submitSpeech(state, 'Con opening');
    expect(state.stage).toBe('input');
    expect(canEndEarly(state)).toBe(true);

    state = submitSpeech(state, 'Pro closing');
    expect(state.stage).toBe('ai_thinking');

    state = submitSpeech(state, 'Con closing');
    expect(state.stage).toBe('judging');
    expect(state.speeches).toHaveLength(4);
  });

  it('starts in ai_thinking if human chose con side', () => {
    const state = createMatchState(makeConfig({ humanSide: 'con' }));
    expect(state.stage).toBe('ai_thinking');
  });

  it('uses pass_device interstitial between turns in friend mode', () => {
    let state = createMatchState(makeConfig({ mode: 'friend', rounds: 2 }));
    expect(state.stage).toBe('input');
    expect(canEndEarly(state)).toBe(false);

    state = submitSpeech(state, 'Player 1 opening');
    expect(state.stage).toBe('pass_device');
    expect(canEndEarly(state)).toBe(false);

    state = confirmPassDevice(state);
    expect(state.stage).toBe('input');

    state = submitSpeech(state, 'Player 2 opening');
    expect(canEndEarly(state)).toBe(true);

    state = endAndJudgeNow(state);
    expect(state.stage).toBe('judging');
  });

  it('enforces character limits per language', () => {
    expect(getDefaultCharLimit('zh-Hans')).toBe(280);
    expect(getDefaultCharLimit('en')).toBe(500);
    expect(countChars('你好世界')).toBe(4);

    const tooLong = 'a'.repeat(501);
    expect(validateSpeechText(tooLong, 500, true)).toEqual({
      ok: false,
      error: 'too_long',
    });
    expect(validateSpeechText('   ', 500, true)).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(validateSpeechText('Valid speech', 500, true)).toEqual({
      ok: true,
      trimmed: 'Valid speech',
    });
  });
});

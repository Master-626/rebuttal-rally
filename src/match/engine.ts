import type {
  Lang,
  MatchConfig,
  MatchStage,
  MatchState,
  Side,
  SpeechTurn,
  TurnPhase,
} from '../types';

export const MIN_ROUNDS = 2;
export const MAX_ROUNDS = 5;
export const DEFAULT_ROUNDS = 3;

export function getDefaultCharLimit(lang: Lang): number {
  return lang === 'zh-Hans' ? 280 : 500;
}

export function clampRounds(rounds: number): number {
  if (!Number.isFinite(rounds)) return DEFAULT_ROUNDS;
  return Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, Math.round(rounds)));
}

export function countChars(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    let count = 0;
    for (const _ of segmenter.segment(text)) {
      void _;
      count += 1;
    }
    return count;
  }
  return Array.from(text).length;
}

export function getTurnInfo(
  turnIndex: number,
  totalRounds: number,
): { round: number; phase: TurnPhase; side: Side } {
  const round = Math.floor(turnIndex / 2) + 1;
  const side: Side = turnIndex % 2 === 0 ? 'pro' : 'con';
  let phase: TurnPhase = 'rebuttal';
  if (round === 1) {
    phase = 'opening';
  } else if (round >= totalRounds) {
    phase = 'closing';
  }
  return { round, phase, side };
}

export function getSpeakerName(config: MatchConfig, side: Side): string {
  return side === 'pro' ? config.proName : config.conName;
}

export function isAiTurn(config: MatchConfig, side: Side): boolean {
  return config.mode === 'ai' && side !== config.humanSide;
}

export function createMatchState(rawConfig: MatchConfig): MatchState {
  const config: MatchConfig = {
    ...rawConfig,
    rounds: clampRounds(rawConfig.rounds),
  };

  const firstSide: Side = 'pro';
  const initialStage: MatchStage = isAiTurn(config, firstSide)
    ? 'ai_thinking'
    : 'input';

  return {
    id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    config,
    stage: initialStage,
    speeches: [],
    currentTurnIndex: 0,
    startedAt: Date.now(),
  };
}

export type SpeechValidationError = 'empty' | 'too_long';

export function validateSpeechText(
  text: string,
  charLimit: number,
  enforceLimit: boolean,
): { ok: true; trimmed: string } | { ok: false; error: SpeechValidationError } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: 'empty' };
  }
  if (enforceLimit && charLimit > 0 && countChars(trimmed) > charLimit) {
    return { ok: false, error: 'too_long' };
  }
  return { ok: true, trimmed };
}

export function submitSpeech(
  state: MatchState,
  rawText: string,
  options: { enforceLimit?: boolean } = {},
): MatchState {
  if (state.stage !== 'input' && state.stage !== 'ai_thinking') {
    throw new Error(`Cannot submit speech in stage: ${state.stage}`);
  }

  const { round, phase, side } = getTurnInfo(
    state.currentTurnIndex,
    state.config.rounds,
  );
  const aiTurn = isAiTurn(state.config, side);
  const enforceLimit = options.enforceLimit ?? !aiTurn;

  const check = validateSpeechText(
    rawText,
    state.config.charLimit,
    enforceLimit,
  );
  if (!check.ok) {
    throw new Error(`Invalid speech: ${check.error}`);
  }

  const speech: SpeechTurn = {
    id: `turn-${state.currentTurnIndex + 1}`,
    turnIndex: state.currentTurnIndex,
    round,
    phase,
    side,
    speakerName: getSpeakerName(state.config, side),
    isAi: aiTurn,
    text: check.trimmed,
    timestamp: Date.now(),
  };

  const speeches = [...state.speeches, speech];
  const nextTurnIndex = state.currentTurnIndex + 1;
  const maxTurns = state.config.rounds * 2;

  if (nextTurnIndex >= maxTurns) {
    return {
      ...state,
      speeches,
      currentTurnIndex: nextTurnIndex,
      stage: 'judging',
    };
  }

  const nextInfo = getTurnInfo(nextTurnIndex, state.config.rounds);
  let nextStage: MatchStage;
  if (state.config.mode === 'friend') {
    nextStage = 'pass_device';
  } else {
    nextStage = isAiTurn(state.config, nextInfo.side)
      ? 'ai_thinking'
      : 'input';
  }

  return {
    ...state,
    speeches,
    currentTurnIndex: nextTurnIndex,
    stage: nextStage,
  };
}

export function confirmPassDevice(state: MatchState): MatchState {
  if (state.stage !== 'pass_device') {
    return state;
  }
  return {
    ...state,
    stage: 'input',
  };
}

export function canEndEarly(state: MatchState): boolean {
  const hasPro = state.speeches.some((s) => s.side === 'pro');
  const hasCon = state.speeches.some((s) => s.side === 'con');
  return hasPro && hasCon && state.stage !== 'judging' && state.stage !== 'verdict';
}

export function endAndJudgeNow(state: MatchState): MatchState {
  if (!canEndEarly(state)) {
    throw new Error('Both sides must speak at least once before judging.');
  }
  return {
    ...state,
    stage: 'judging',
  };
}

export function completeJudging(state: MatchState): MatchState {
  return {
    ...state,
    stage: 'verdict',
    endedAt: Date.now(),
  };
}

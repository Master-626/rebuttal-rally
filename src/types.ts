export type Lang = 'zh-Hans' | 'en';

export type GameMode = 'ai' | 'friend';

export type Side = 'pro' | 'con';

export type Winner = 'pro' | 'con' | 'draw';

export type TurnPhase = 'opening' | 'rebuttal' | 'closing';

export type ProviderId =
  | 'openai'
  | 'gemini'
  | 'deepseek'
  | 'openrouter'
  | 'custom';

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  allowsCustomBaseUrl: boolean;
  corsNoteKey: string;
}

export interface ModelTarget {
  provider: ProviderId;
  model: string;
  baseUrl?: string;
}

export interface Topic {
  id: string;
  category: 'food' | 'life' | 'scifi' | 'custom';
  title: Record<Lang, string>;
  proLabel: Record<Lang, string>;
  conLabel: Record<Lang, string>;
  isCustom?: boolean;
}

export interface SpeechTurn {
  id: string;
  turnIndex: number;
  round: number;
  phase: TurnPhase;
  side: Side;
  speakerName: string;
  isAi: boolean;
  text: string;
  timestamp: number;
}

export type MatchStage =
  | 'setup'
  | 'pass_device'
  | 'input'
  | 'ai_thinking'
  | 'judging'
  | 'verdict';

export interface MatchConfig {
  mode: GameMode;
  topic: Topic;
  debateLang: Lang;
  rounds: number; // 2..5, default 3
  charLimit: number; // 0 = unlimited; default 280 (zh) / 500 (en)
  turnTimerSec: number; // 0 = off
  humanSide: Side; // used in 'ai' mode
  proName: string;
  conName: string;
  isDemo?: boolean;
  demoId?: string;
}

export interface MatchState {
  id: string;
  config: MatchConfig;
  stage: MatchStage;
  speeches: SpeechTurn[];
  currentTurnIndex: number; // 0 .. rounds * 2 - 1
  startedAt: number;
  endedAt?: number;
}

export const CRITERIA_KEYS = [
  'logic',
  'dominance',
  'empathy',
  'rebuttal',
  'rhetoric',
] as const;

export type CriterionKey = (typeof CRITERIA_KEYS)[number];

export type SideScores = Record<CriterionKey, number>;

export interface RawJudgeOutput {
  winner: Winner;
  scores: {
    pro: SideScores;
    con: SideScores;
  };
  highlights: {
    pro: string;
    con: string;
  };
  weak_spots: {
    pro: string;
    con: string;
  };
  verdict_line: string;
  verdict_index: number;
}

export interface NormalizedVerdict {
  winner: Winner;
  rawWinner: Winner;
  winnerAdjusted: boolean;
  scores: {
    pro: SideScores;
    con: SideScores;
  };
  totals: {
    pro: number;
    con: number;
    maxPerSide: number;
  };
  highlights: {
    pro: string | null;
    con: string | null;
  };
  droppedHighlights: {
    pro: boolean;
    con: boolean;
  };
  weakSpots: {
    pro: string;
    con: string;
  };
  verdictLine: string;
  verdictIndex: number;
  repaired: boolean;
}

export interface SavedMatchRecord {
  id: string;
  createdAt: number;
  config: MatchConfig;
  speeches: SpeechTurn[];
  verdict: NormalizedVerdict;
}

export interface AppSettings {
  uiLang: Lang;
  debateLang: Lang;
  rememberKey: boolean;
  debaterTarget: ModelTarget;
  useSeparateJudge: boolean;
  judgeTarget: ModelTarget;
  rounds: number;
  useCharLimit: boolean;
  turnTimerSec: number;
}

export interface RequestPreviewData {
  provider: ProviderId;
  purpose: 'debater' | 'judge' | 'judge_repair';
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: unknown;
}

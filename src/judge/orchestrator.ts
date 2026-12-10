import {
  buildJudgeMessages,
  buildJudgeRepairMessages,
  type PromptMessage,
} from '../prompts';
import { callProviderChat } from '../providers/client';
import type {
  MatchConfig,
  ModelTarget,
  NormalizedVerdict,
  RequestPreviewData,
  SpeechTurn,
} from '../types';
import { JudgeSchemaError, validateAndNormalizeVerdict } from './schema';

export type JudgeProgressEvent = 'judging' | 'repairing';

export async function runAiJudge(params: {
  config: MatchConfig;
  speeches: SpeechTurn[];
  target: ModelTarget;
  apiKey: string;
  fetchImpl?: typeof fetch;
  onProgress?: (stage: JudgeProgressEvent) => void;
  ensurePreviewApproved?: (
    purpose: RequestPreviewData['purpose'],
    messages: PromptMessage[],
    jsonMode: boolean,
  ) => Promise<void>;
}): Promise<NormalizedVerdict> {
  const {
    config,
    speeches,
    target,
    apiKey,
    fetchImpl,
    onProgress,
    ensurePreviewApproved,
  } = params;

  onProgress?.('judging');
  const messages = buildJudgeMessages({ config, speeches });
  if (ensurePreviewApproved) {
    await ensurePreviewApproved('judge', messages, true);
  }

  const firstOutput = await callProviderChat({
    target,
    apiKey,
    messages,
    temperature: 0.35,
    maxTokens: 900,
    jsonMode: true,
    fetchImpl,
  });

  try {
    return validateAndNormalizeVerdict(firstOutput, speeches, {
      repaired: false,
    });
  } catch (err) {
    if (!(err instanceof JudgeSchemaError)) {
      throw err;
    }
  }

  // One automatic repair attempt
  onProgress?.('repairing');
  const repairMessages = buildJudgeRepairMessages({
    badOutput: firstOutput,
    lang: config.debateLang,
  });
  if (ensurePreviewApproved) {
    await ensurePreviewApproved('judge_repair', repairMessages, true);
  }

  const repairedOutput = await callProviderChat({
    target,
    apiKey,
    messages: repairMessages,
    temperature: 0.1,
    maxTokens: 900,
    jsonMode: true,
    fetchImpl,
  });

  return validateAndNormalizeVerdict(repairedOutput, speeches, {
    repaired: true,
  });
}

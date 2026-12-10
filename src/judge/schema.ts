import {
  CRITERIA_KEYS,
  type CriterionKey,
  type NormalizedVerdict,
  type Side,
  type SideScores,
  type SpeechTurn,
  type Winner,
} from '../types';

export class JudgeSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JudgeSchemaError';
  }
}

function tryParseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractBalancedJsonObjects(text: string): string[] {
  const candidates: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          candidates.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }

  return candidates;
}

/**
 * Extracts a JSON object from raw model output supporting:
 * 1) raw JSON
 * 2) fenced ```json ... ``` or ``` ... ``` blocks
 * 3) JSON embedded inside prose
 */
export function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new JudgeSchemaError('Empty judge output.');
  }

  // 1. Raw JSON
  const direct = tryParseJsonObject(trimmed);
  if (direct) {
    return direct;
  }

  // 2. Markdown code fences
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const inner = match[1]?.trim() ?? '';
    const parsed = tryParseJsonObject(inner);
    if (parsed) {
      return parsed;
    }
  }

  // 3. Embedded balanced {...} in prose
  const balanced = extractBalancedJsonObjects(trimmed);
  for (const snippet of balanced) {
    const parsed = tryParseJsonObject(snippet);
    if (parsed) {
      return parsed;
    }
  }

  throw new JudgeSchemaError('Could not extract a valid JSON object from judge output.');
}

function clampScore(value: unknown, fieldPath: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new JudgeSchemaError(`Invalid numeric score at ${fieldPath}.`);
  }
  return Math.max(0, Math.min(10, Math.round(value)));
}

function parseSideScores(rawSide: unknown, side: Side): SideScores {
  if (!rawSide || typeof rawSide !== 'object' || Array.isArray(rawSide)) {
    throw new JudgeSchemaError(`Missing scores.${side} object.`);
  }
  const obj = rawSide as Record<string, unknown>;
  const result = {} as Record<CriterionKey, number>;
  for (const key of CRITERIA_KEYS) {
    result[key] = clampScore(obj[key], `scores.${side}.${key}`);
  }
  return result;
}

function sumSideScores(scores: SideScores): number {
  let total = 0;
  for (const key of CRITERIA_KEYS) {
    total += scores[key];
  }
  return total;
}

function parseWinner(rawWinner: unknown): Winner {
  if (rawWinner === 'pro' || rawWinner === 'con' || rawWinner === 'draw') {
    return rawWinner;
  }
  throw new JudgeSchemaError('Invalid winner value; expected "pro", "con", or "draw".');
}

function readOptionalString(
  obj: unknown,
  key: Side,
  fallback = '',
): string {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return fallback;
  }
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === 'string' ? val.trim() : fallback;
}

function verifyHighlightSubstring(
  quote: string,
  side: Side,
  speeches: SpeechTurn[],
): { text: string | null; dropped: boolean } {
  const cleaned = quote.trim();
  if (!cleaned) {
    return { text: null, dropped: false };
  }
  const sideMatches = speeches.some(
    (s) => s.side === side && s.text.includes(cleaned),
  );
  if (sideMatches) {
    return { text: cleaned, dropped: false };
  }
  return { text: null, dropped: true };
}

export function validateAndNormalizeVerdict(
  rawText: string,
  speeches: SpeechTurn[],
  options: { repaired?: boolean } = {},
): NormalizedVerdict {
  const obj = extractJsonObject(rawText);

  const rawWinner = parseWinner(obj.winner);

  if (!obj.scores || typeof obj.scores !== 'object' || Array.isArray(obj.scores)) {
    throw new JudgeSchemaError('Missing scores object.');
  }
  const scoresObj = obj.scores as Record<string, unknown>;
  const proScores = parseSideScores(scoresObj.pro, 'pro');
  const conScores = parseSideScores(scoresObj.con, 'con');

  const proTotal = sumSideScores(proScores);
  const conTotal = sumSideScores(conScores);

  const computedWinner: Winner =
    proTotal > conTotal ? 'pro' : conTotal > proTotal ? 'con' : 'draw';
  const winnerAdjusted = rawWinner !== computedWinner;

  if (typeof obj.verdict_index !== 'number' || !Number.isFinite(obj.verdict_index)) {
    throw new JudgeSchemaError('Invalid verdict_index; expected number 0-100.');
  }
  const verdictIndex = Math.max(0, Math.min(100, Math.round(obj.verdict_index)));

  if (typeof obj.verdict_line !== 'string' || !obj.verdict_line.trim()) {
    throw new JudgeSchemaError('Missing verdict_line string.');
  }
  const verdictLine = obj.verdict_line.trim();

  const rawHighlightPro = readOptionalString(obj.highlights, 'pro');
  const rawHighlightCon = readOptionalString(obj.highlights, 'con');
  const checkedPro = verifyHighlightSubstring(rawHighlightPro, 'pro', speeches);
  const checkedCon = verifyHighlightSubstring(rawHighlightCon, 'con', speeches);

  const weakPro = readOptionalString(obj.weak_spots, 'pro', '—');
  const weakCon = readOptionalString(obj.weak_spots, 'con', '—');

  return {
    winner: computedWinner,
    rawWinner,
    winnerAdjusted,
    scores: {
      pro: proScores,
      con: conScores,
    },
    totals: {
      pro: proTotal,
      con: conTotal,
      maxPerSide: CRITERIA_KEYS.length * 10,
    },
    highlights: {
      pro: checkedPro.text,
      con: checkedCon.text,
    },
    droppedHighlights: {
      pro: checkedPro.dropped,
      con: checkedCon.dropped,
    },
    weakSpots: {
      pro: weakPro,
      con: weakCon,
    },
    verdictLine,
    verdictIndex,
    repaired: Boolean(options.repaired),
  };
}

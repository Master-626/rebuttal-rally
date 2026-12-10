import { CRITERIA_KEYS, type SideScores } from '../types';

export type CardFormat = 'portrait' | 'square';

export interface CardDimensions {
  width: number;
  height: number;
}

export function getCardDimensions(format: CardFormat): CardDimensions {
  return format === 'square'
    ? { width: 1080, height: 1080 }
    : { width: 1080, height: 1350 };
}

export function splitGraphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

export type MeasureTextFn = (text: string) => number;

const NO_LINE_START = /^[\p{Pe}\p{Pf}、。，．｡､；：！？…‥·・％‰°!?.,:;%]/u;
const NO_LINE_END = /^[\p{Ps}\p{Pi}]/u;
const LATIN_WORD = /^[\p{Script=Latin}\p{Number}]/u;
const QUOTE_PAIRS: Readonly<Record<string, string>> = {
  '"': '"',
  "'": "'",
  '“': '”',
  '‘': '’',
  '「': '」',
  '『': '』',
};

export function stripEnclosingQuotes(text: string): string {
  let result = text.trim();
  while (result.length >= 2 && QUOTE_PAIRS[result[0]!] === result.at(-1)) {
    result = result.slice(1, -1).trim();
  }
  return result;
}

function isWhitespace(grapheme: string): boolean {
  return grapheme.trim() === '';
}

/**
 * Wraps within maxWidth at grapheme boundaries, keeping closing punctuation
 * with the text before it and opening punctuation with the text after it.
 * An optional truncation marker can also close a card's enclosing quote.
 */
export function wrapTextGraphemeAware(
  text: string,
  maxWidth: number,
  measureWidth: MeasureTextFn,
  maxLines = 10,
  truncationMarker = '…',
): string[] {
  const cleaned = text.replace(/\r\n?/g, '\n').trim();
  if (!cleaned || maxWidth <= 0 || maxLines < 1) return [];

  const paragraphs: string[] = [];
  for (const part of cleaned.split('\n')) {
    const paragraph = part.trim();
    const previous = paragraphs.at(-1);
    if (previous && paragraph &&
      (NO_LINE_START.test(paragraph) || NO_LINE_END.test(previous.at(-1)!))) {
      paragraphs[paragraphs.length - 1] = previous + paragraph;
    } else {
      paragraphs.push(paragraph);
    }
  }

  const lines: string[] = [];
  const truncate = (): string[] => {
    for (let index = lines.length - 1; index >= 0; index--) {
      const prefix = splitGraphemes(lines[index]!);
      while (prefix.length > 0) {
        const last = prefix.at(-1)!;
        const line = prefix.join('') + truncationMarker;
        if (!isWhitespace(last) && !NO_LINE_END.test(last) && measureWidth(line) <= maxWidth) {
          return [...lines.slice(0, index), line];
        }
        prefix.pop();
      }
    }
    return lines;
  };

  for (const paragraph of paragraphs) {
    if (lines.length >= maxLines) return truncate();
    if (!paragraph) {
      lines.push('');
      continue;
    }

    const graphemes = splitGraphemes(paragraph);
    let start = 0;
    let stop = graphemes.length;
    // A bare closer or opener at a paragraph edge has no text to join.
    while (start < stop && (NO_LINE_START.test(graphemes[start]!) || isWhitespace(graphemes[start]!))) {
      start++;
    }
    while (stop > start && (NO_LINE_END.test(graphemes[stop - 1]!) || isWhitespace(graphemes[stop - 1]!))) {
      stop--;
    }

    while (start < stop) {
      if (lines.length >= maxLines) return truncate();
      let candidate = '';
      let fitEnd = start;
      let wordEnd = start;
      let fittingLine = '';
      let wordLine = '';

      for (let end = start; end < stop; end++) {
        const grapheme = graphemes[end]!;
        candidate += grapheme;
        if (isWhitespace(grapheme)) continue;
        if (measureWidth(candidate) > maxWidth) break;

        let next = end + 1;
        while (next < stop && isWhitespace(graphemes[next]!)) next++;
        if (NO_LINE_END.test(grapheme) || (next < stop && NO_LINE_START.test(graphemes[next]!))) {
          continue;
        }

        fittingLine = candidate;
        fitEnd = next;
        if (next > end + 1) {
          wordLine = candidate;
          wordEnd = next;
        }
      }

      // No legal break can fit when even the first group is too wide.
      if (fitEnd === start) return truncate();
      const breaksLatinWord = wordEnd > start && fitEnd < stop &&
        LATIN_WORD.test(fittingLine.at(-1)!) && LATIN_WORD.test(graphemes[fitEnd]!);
      lines.push(breaksLatinWord ? wordLine : fittingLine);
      start = breaksLatinWord ? wordEnd : fitEnd;
    }
  }
  return lines;
}

export function layoutCardBody(
  format: CardFormat,
  boardBottom: number,
  footerRuleY: number,
  verdictHeight: number,
  tallestHighlight: number,
): { radarCenterY: number; radarRadius: number; verdictY: number; highlightsY: number } {
  const isSquare = format === 'square';
  const sectionGap = isSquare ? 22 : 30;
  const highlightGap = isSquare ? 14 : 18;
  // The bottom vertices are lower by cos(36°) times the radius. The
  // additional space above and below the chart keeps axis labels clear.
  const lowerExtent = Math.cos(Math.PI / 5);
  const topClearance = 48;
  const bottomClearance = 44;
  const radarSpace = footerRuleY - boardBottom - verdictHeight - tallestHighlight
    - sectionGap * 3 - highlightGap;
  const fittedRadius = Math.floor((radarSpace - topClearance - bottomClearance) / (1 + lowerExtent));
  const radarRadius = Math.max(0, Math.min(isSquare ? 195 : 250, fittedRadius));
  const radarHeight = topClearance + bottomClearance + radarRadius * (1 + lowerExtent);
  const extraGap = Math.max(0, radarSpace - radarHeight) / 4;
  const radarTop = boardBottom + sectionGap + extraGap;
  const verdictY = radarTop + radarHeight + sectionGap + extraGap;

  return {
    radarCenterY: radarTop + radarRadius + topClearance,
    radarRadius,
    verdictY,
    highlightsY: verdictY + verdictHeight + highlightGap + extraGap,
  };
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Computes the 5 axis endpoints (angle starting from -90 deg top, clockwise)
 * for the 5 criteria at a given normalized scale [0..1].
 */
export function computeRadarVertices(
  cx: number,
  cy: number,
  radius: number,
  ratios: number[],
): Point2D[] {
  const count = ratios.length;
  const startAngle = -Math.PI / 2;
  return ratios.map((rawRatio, i) => {
    const r = Math.max(0, Math.min(1, rawRatio)) * radius;
    const angle = startAngle + (i * 2 * Math.PI) / count;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  });
}

export function scoresToRadarRatios(scores: SideScores): number[] {
  return CRITERIA_KEYS.map((key) => Math.max(0, Math.min(10, scores[key])) / 10);
}

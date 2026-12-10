import { describe, expect, it, vi } from 'vitest';
import type { CardFormat } from '../src/card/layout';
import { renderVerdictCard } from '../src/card/renderer';
import { getDemoMatch } from '../src/demo';
import { t, type TranslationKey } from '../src/i18n';
import { CRITERIA_KEYS, type NormalizedVerdict } from '../src/types';

function drawCard(format: CardFormat, text: Pick<NormalizedVerdict, 'highlights' | 'verdictLine'>) {
  const canvas = document.createElement('canvas');
  const labels: { text: string; x: number; y: number; fontSize: number }[] = [];
  const boxes: { left: number; top: number; right: number; bottom: number }[] = [];
  let path: { x: number; y: number }[] = [];
  const addPoint = (x: number, y: number) => path.push({ x, y });
  const noop = () => {};
  const context = {
    font: '',
    fillStyle: '',
    beginPath: () => { path = []; },
    moveTo: addPoint,
    lineTo: addPoint,
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => addPoint(x, y),
    closePath: noop,
    fill() {
      if (this.fillStyle !== '#FFFFFF' && this.fillStyle !== '#EDE4D1') return;
      boxes.push({
        left: Math.min(...path.map(({ x }) => x)),
        top: Math.min(...path.map(({ y }) => y)),
        right: Math.max(...path.map(({ x }) => x)),
        bottom: Math.max(...path.map(({ y }) => y)),
      });
    },
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    arc: noop,
    fontSize: () => Number.parseInt(context.font.match(/(\d+)px/)?.[1] ?? '0', 10),
    fillText(content: string, x: number, y: number) {
      labels.push({ text: content, x, y, fontSize: this.fontSize() });
    },
    measureText(content: string) {
      const width = Array.from(content).reduce(
        (sum, char) => sum + (char.codePointAt(0)! < 128 ? 0.6 : 1),
        0,
      ) * this.fontSize();
      return { width };
    },
  };
  vi.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const demo = getDemoMatch('demo-tofu', 'zh-Hans');
  renderVerdictCard(canvas, {
    format,
    lang: 'zh-Hans',
    config: demo.config,
    verdict: { ...demo.verdict, ...text },
    dateTimestamp: 0,
  });
  return { boxes, labels, height: canvas.height };
}

describe('verdict card rendering', () => {
  it.each<CardFormat>(['portrait', 'square'])('fits the radar and measured highlight boxes in %s', (format) => {
    const compact = drawCard(format, {
      verdictLine: ' 『"说得有理"』 ',
      highlights: { pro: '“妙语”', con: null },
    });
    const long = drawCard(format, {
      verdictLine: `“${'细节让观点更有说服力。'.repeat(18)}”`,
      highlights: { pro: `「${'甲乙两方展开讨论，谁也不服输。'.repeat(25)}」`, con: null },
    });
    const [scoreboard, , verdict, shortPro, shortCon] = compact.boxes;
    const [, , longVerdict, longPro, longCon] = long.boxes;
    const boxHeight = (box: { top: number; bottom: number }) => box.bottom - box.top;

    expect(compact.boxes).toHaveLength(5);
    expect(boxHeight(shortPro!)).toBeLessThan(80);
    expect(boxHeight(shortPro!)).toBeCloseTo(boxHeight(shortCon!));
    expect(boxHeight(longPro!)).toBeGreaterThan(boxHeight(shortPro!));
    expect(boxHeight(longCon!)).toBeCloseTo(boxHeight(shortCon!));
    expect(boxHeight(longVerdict!)).toBeGreaterThan(boxHeight(verdict!));
    expect(longPro!.top).toBeGreaterThan(longVerdict!.bottom);
    expect(longPro!.bottom + 18).toBeLessThan(long.height - 104);

    const criteriaLabels = CRITERIA_KEYS.map((key) => t('zh-Hans', `criteria.${key}` as TranslationKey));
    for (const { boxes, labels } of [compact, long]) {
      const radarLabels = labels.filter(({ text }) => criteriaLabels.includes(text) || /^\d+ vs \d+$/.test(text));
      expect(radarLabels).toHaveLength(10);
      for (const label of radarLabels) {
        expect(label.y - label.fontSize / 2).toBeGreaterThan(boxes[0]!.bottom);
        expect(label.y + label.fontSize / 2).toBeLessThan(boxes[2]!.top);
      }
    }
    const topCriterionY = (labels: typeof compact.labels) =>
      labels.find(({ text }) => text === criteriaLabels[0])!.y;
    expect(topCriterionY(compact.labels) - scoreboard!.bottom).toBeLessThan(65);
    expect(verdict!.top - topCriterionY(compact.labels))
      .toBeGreaterThan(longVerdict!.top - topCriterionY(long.labels));

    const compactText = compact.labels.map(({ text }) => text);
    expect(compactText).toContain('“说得有理”');
    expect(compactText).toContain('「妙语」');
    expect(compactText).toContain(t('zh-Hans', 'verdict.noHighlight'));
    for (const [box, suffix] of [[longVerdict!, '…”'], [longPro!, '…」']] as const) {
      const lastLine = long.labels.filter(({ x, y }) => x > box.left && x < box.right && y > box.top && y < box.bottom).at(-1)!;
      expect(lastLine.text.endsWith(suffix)).toBe(true);
      expect(lastLine.y + lastLine.fontSize).toBeLessThan(box.bottom);
    }
  });
});

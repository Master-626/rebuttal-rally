import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeRadarVertices,
  getCardDimensions,
  stripEnclosingQuotes,
  wrapTextGraphemeAware,
} from '../src/card/layout';
import { getDemoMatch } from '../src/demo';
import { TRANSLATIONS, type TranslationKey } from '../src/i18n';
import {
  forgetApiKeys,
  loadApiKeys,
  saveApiKeys,
} from '../src/storage';
import { BUILTIN_TOPICS, screenCustomTopic } from '../src/topics';

describe('key storage + forget key', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    forgetApiKeys();
  });

  it('defaults to sessionStorage and clears both storages on forget', () => {
    saveApiKeys({ primaryKey: 'sk-session-1', judgeKey: '' }, false);
    expect(window.sessionStorage.getItem('rebuttal-rally:api-keys:v1')).toContain(
      'sk-session-1',
    );
    expect(window.localStorage.getItem('rebuttal-rally:api-keys:v1')).toBeNull();
    expect(loadApiKeys(false)).toEqual({
      keys: { primaryKey: 'sk-session-1', judgeKey: '' },
      source: 'session',
    });

    forgetApiKeys();
    expect(loadApiKeys(false)).toEqual({
      keys: { primaryKey: '', judgeKey: '' },
      source: 'none',
    });
  });

  it('writes to localStorage only when rememberOnDevice is true and forgets cleanly', () => {
    saveApiKeys({ primaryKey: 'sk-local-2', judgeKey: 'sk-judge-2' }, true);
    expect(window.localStorage.getItem('rebuttal-rally:api-keys:v1')).toContain(
      'sk-local-2',
    );
    expect(window.sessionStorage.getItem('rebuttal-rally:api-keys:v1')).toBeNull();
    expect(loadApiKeys(true)).toEqual({
      keys: { primaryKey: 'sk-local-2', judgeKey: 'sk-judge-2' },
      source: 'local',
    });

    forgetApiKeys();
    expect(window.localStorage.getItem('rebuttal-rally:api-keys:v1')).toBeNull();
    expect(loadApiKeys(true).source).toBe('none');
  });
});

describe('topic safety & custom topic screening', () => {
  const UNSAFE_TOPIC_PATTERNS = [
    /政治/,
    /选举/,
    /宗教/,
    /疫苗/,
    /歧视/,
    /仇恨/,
    /\belection\b/i,
    /\bpolitics\b/i,
    /\breligion\b/i,
    /\bvaccine\b/i,
  ];

  it('builtin topics contain zero unsafe or banned topic categories', () => {
    expect(BUILTIN_TOPICS.length).toBeGreaterThanOrEqual(12);
    for (const topic of BUILTIN_TOPICS) {
      const combined = [
        topic.title['zh-Hans'],
        topic.title.en,
        topic.proLabel['zh-Hans'],
        topic.proLabel.en,
        topic.conLabel['zh-Hans'],
        topic.conLabel.en,
      ].join(' ');

      for (const pat of UNSAFE_TOPIC_PATTERNS) {
        expect(combined).not.toMatch(pat);
      }
      expect(screenCustomTopic(topic.title['zh-Hans']).flagged).toBe(false);
      expect(screenCustomTopic(topic.title.en).flagged).toBe(false);
    }
  });

  it('warns on sensitive custom topic keywords without hard-blocking', () => {
    const flaggedEn = screenCustomTopic('Should the president win the election?');
    expect(flaggedEn.flagged).toBe(true);
    expect(flaggedEn.matched).toContain('president');
    expect(flaggedEn.matched).toContain('election');

    const flaggedZh = screenCustomTopic('某个偏方能不能治病？');
    expect(flaggedZh.flagged).toBe(true);
    expect(flaggedZh.matched).toContain('治病');

    const safeTopic = screenCustomTopic('Should cereal go before milk?');
    expect(safeTopic.flagged).toBe(false);
  });

  it.each(['prime  minister', 'PRIME\tMINISTER', 'prime\nminister'])(
    'matches multiword keywords across whitespace in %j',
    (phrase) => {
      expect(screenCustomTopic(`Should the ${phrase} speak first?`)).toEqual({
        flagged: true,
        matched: ['prime minister'],
      });
    },
  );

  it('keeps word boundaries around English keywords', () => {
    expect(screenCustomTopic('Should we rewind the clock or warm up the soup?')).toEqual({
      flagged: false,
      matched: [],
    });
  });
});

describe('i18n completeness', () => {
  it('has identical key sets and non-empty values for zh-Hans and en', () => {
    const zhKeys = Object.keys(TRANSLATIONS['zh-Hans']) as TranslationKey[];
    const enKeys = Object.keys(TRANSLATIONS.en) as TranslationKey[];
    expect(new Set(enKeys)).toEqual(new Set(zhKeys));

    for (const key of zhKeys) {
      expect(TRANSLATIONS['zh-Hans'][key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0);
    }
  });
});

describe('verdict card layout helpers & offline demos', () => {
  it('returns exact portrait (1080x1350) and square (1080x1080) dimensions', () => {
    expect(getCardDimensions('portrait')).toEqual({ width: 1080, height: 1350 });
    expect(getCardDimensions('square')).toEqual({ width: 1080, height: 1080 });
  });

  const measureMonospace = (s: string) => Array.from(s).length * 10;

  it('wraps CJK text at the exact maxWidth', () => {
    const maxWidth = 100;
    const lines = wrapTextGraphemeAware(
      '甜咸豆腐脑大战：热红糖姜汁派与香辣榨菜木耳派的终极对决！',
      maxWidth,
      measureMonospace,
      4,
    );
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const line of lines) {
      expect(measureMonospace(line)).toBeLessThanOrEqual(maxWidth);
    }
    expect(lines.join('')).toBe('甜咸豆腐脑大战：热红糖姜汁派与香辣榨菜木耳派的终极对决！');
  });

  it('preserves emoji sequences and combining marks when a break crosses them', () => {
    const text = '甲乙👩🏽‍💻甜咸咖啡e\u0301🙂';
    const lines = wrapTextGraphemeAware(text, 50, measureMonospace);
    expect(lines).toEqual(['甲乙', '👩🏽‍💻甜', '咸咖啡e\u0301', '🙂']);
    expect(lines.every((line) => measureMonospace(line) <= 50)).toBe(true);
  });

  it('pulls closing punctuation onto the same line as its preceding character', () => {
    for (const mark of '。，、；：！？）」』】》〉”’…·') {
      expect(wrapTextGraphemeAware(`甲乙丙${mark}丁戊`, 30, measureMonospace))
        .toEqual(['甲乙', `丙${mark}丁`, '戊']);
    }
    expect(wrapTextGraphemeAware('甲乙丙？！』丁', 40, measureMonospace))
      .toEqual(['甲乙', '丙？！』', '丁']);
  });

  it('carries opening punctuation to the following line with its text', () => {
    for (const mark of '（「『【《〈“‘') {
      expect(wrapTextGraphemeAware(`甲乙${mark}丙丁`, 30, measureMonospace))
        .toEqual(['甲乙', `${mark}丙丁`]);
    }
    expect(wrapTextGraphemeAware('甲乙 「 丙」 丁', 50, measureMonospace))
      .toEqual(['甲乙', '「 丙」', '丁']);
  });

  it('preserves paragraph breaks unless they would orphan punctuation', () => {
    expect(wrapTextGraphemeAware('甲乙\r\n。\n\n甲「\n乙」', 40, measureMonospace))
      .toEqual(['甲乙。', '', '甲「乙」']);
  });

  it('prefers word breaks for Latin text while keeping text within budget', () => {
    expect(wrapTextGraphemeAware('Fresh tofu tastes good.', 110, measureMonospace))
      .toEqual(['Fresh tofu', 'tastes', 'good.']);
  });

  it('keeps the ellipsis and closing quote inside the width when truncating', () => {
    expect(wrapTextGraphemeAware('「甲乙丙丁戊己庚辛壬癸」', 50, measureMonospace, 2, '…」'))
      .toEqual(['「甲乙丙丁', '戊己庚…」']);
    expect(wrapTextGraphemeAware('甲乙丙丁戊', 30, measureMonospace, 1))
      .toEqual(['甲乙…']);
  });

  it('removes multiple enclosing quote styles and the whitespace between them', () => {
    expect(stripEnclosingQuotes(' 「  “『‘"精妙的回应"’』” 」 ')).toBe('精妙的回应');
    expect(stripEnclosingQuotes(' "" ')).toBe('');
  });

  it('preserves inner quotes and punctuation without a matching outer quote', () => {
    expect(stripEnclosingQuotes('“A toast to ‘crunch’”')).toBe('A toast to ‘crunch’');
    expect(stripEnclosingQuotes('“A good point')).toBe('“A good point');
    expect(stripEnclosingQuotes('Tofu, "plain"')).toBe('Tofu, "plain"');
  });

  it('computes 5-axis radar pentagon vertices accurately', () => {
    const pts = computeRadarVertices(100, 100, 50, [1, 1, 1, 1, 1]);
    expect(pts).toHaveLength(5);
    // First axis points straight up (-90 deg -> x=100, y=50)
    expect(pts[0]!.x).toBeCloseTo(100, 5);
    expect(pts[0]!.y).toBeCloseTo(50, 5);

    const zeroPts = computeRadarVertices(100, 100, 50, [0, 0, 0, 0, 0]);
    for (const p of zeroPts) {
      expect(p.x).toBeCloseTo(100, 5);
      expect(p.y).toBeCloseTo(100, 5);
    }
  });

  it('validates both offline demos have verbatim highlights in both languages', () => {
    for (const demoId of ['demo-tofu', 'demo-aliens'] as const) {
      for (const lang of ['zh-Hans', 'en'] as const) {
        const bundle = getDemoMatch(demoId, lang);
        expect(bundle.speeches.length).toBeGreaterThanOrEqual(4);
        expect(bundle.verdict.highlights.pro).not.toBeNull();
        expect(bundle.verdict.highlights.con).not.toBeNull();
        expect(bundle.verdict.droppedHighlights).toEqual({
          pro: false,
          con: false,
        });
      }
    }
  });
});

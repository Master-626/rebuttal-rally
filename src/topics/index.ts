import type { Lang, Topic } from '../types';

export const BUILTIN_TOPICS: Topic[] = [
  {
    id: 'tofu-pudding',
    category: 'food',
    title: {
      'zh-Hans': '甜咸豆腐脑，谁才是正统？',
      en: 'Sweet or savory tofu pudding: which is the real one?',
    },
    proLabel: { 'zh-Hans': '甜豆腐脑派', en: 'Team Sweet' },
    conLabel: { 'zh-Hans': '咸豆腐脑派', en: 'Team Savory' },
  },
  {
    id: 'talking-cats',
    category: 'scifi',
    title: {
      'zh-Hans': '如果猫能说话，人类会不会立刻失业？',
      en: 'If cats could talk, would humans be out of a job?',
    },
    proLabel: { 'zh-Hans': '人类立刻下岗', en: 'Humans Lose Jobs' },
    conLabel: { 'zh-Hans': '人类照样稳坐', en: 'Humans Stay Employed' },
  },
  {
    id: 'aliens-first-contact',
    category: 'scifi',
    title: {
      'zh-Hans': '外星人先联络程序员还是厨师？',
      en: 'Would aliens contact programmers or chefs first?',
    },
    proLabel: { 'zh-Hans': '先找程序员', en: 'Programmers First' },
    conLabel: { 'zh-Hans': '先找厨师', en: 'Chefs First' },
  },
  {
    id: 'pineapple-pizza',
    category: 'food',
    title: {
      'zh-Hans': '菠萝该不该放进披萨？',
      en: 'Does pineapple belong on pizza?',
    },
    proLabel: { 'zh-Hans': '必须放菠萝', en: 'Pineapple Belongs' },
    conLabel: { 'zh-Hans': '坚决禁止放', en: 'Keep It Off' },
  },
  {
    id: 'ac-vs-fan',
    category: 'life',
    title: {
      'zh-Hans': '夏天该开空调还是吹电扇？',
      en: 'Air conditioner or electric fan in summer?',
    },
    proLabel: { 'zh-Hans': '空调续命派', en: 'Air Conditioner' },
    conLabel: { 'zh-Hans': '电扇清风派', en: 'Electric Fan' },
  },
  {
    id: 'shower-timing',
    category: 'life',
    title: {
      'zh-Hans': '早上洗澡还是晚上洗澡？',
      en: 'Shower in the morning or at night?',
    },
    proLabel: { 'zh-Hans': '早起冲澡派', en: 'Morning Shower' },
    conLabel: { 'zh-Hans': '睡前洗澡派', en: 'Night Shower' },
  },
  {
    id: 'salt-vs-sugar',
    category: 'food',
    title: {
      'zh-Hans': '如果只能保留一种调味料，留盐还是留糖？',
      en: 'Keep only one seasoning: salt or sugar?',
    },
    proLabel: { 'zh-Hans': '必须留盐', en: 'Keep Salt' },
    conLabel: { 'zh-Hans': '必须留糖', en: 'Keep Sugar' },
  },
  {
    id: 'robot-dad-jokes',
    category: 'scifi',
    title: {
      'zh-Hans': '机器人该不该会讲冷笑话？',
      en: 'Should robots be able to tell dad jokes?',
    },
    proLabel: { 'zh-Hans': '必须会讲冷笑话', en: 'Yes, Dad Jokes Needed' },
    conLabel: { 'zh-Hans': '禁止讲冷笑话', en: 'No Dad Jokes Allowed' },
  },
  {
    id: 'hotpot-dip',
    category: 'food',
    title: {
      'zh-Hans': '火锅蘸料是麻酱派还是油碟派？',
      en: 'Hot-pot dip: sesame paste or oil-and-garlic?',
    },
    proLabel: { 'zh-Hans': '麻酱醇厚派', en: 'Sesame Paste' },
    conLabel: { 'zh-Hans': '香油蒜泥派', en: 'Oil-and-Garlic' },
  },
  {
    id: 'human-hibernation',
    category: 'scifi',
    title: {
      'zh-Hans': '如果人类冬眠三个月，世界会更好吗？',
      en: 'If humans hibernated for three months, would the world be better?',
    },
    proLabel: { 'zh-Hans': '冬眠拯救世界', en: 'World Gets Better' },
    conLabel: { 'zh-Hans': '清醒才是正道', en: 'Better Awake' },
  },
  {
    id: 'dumplings-or-soup',
    category: 'food',
    title: {
      'zh-Hans': '先吃饺子还是先喝汤？',
      en: 'Dumplings first or soup first?',
    },
    proLabel: { 'zh-Hans': '先吃饺子', en: 'Dumplings First' },
    conLabel: { 'zh-Hans': '先喝汤', en: 'Soup First' },
  },
  {
    id: 'pet-election',
    category: 'scifi',
    title: {
      'zh-Hans': '如果宠物能投票，猫和狗谁会当选？',
      en: 'If pets could vote, would cats or dogs win?',
    },
    proLabel: { 'zh-Hans': '猫猫当选', en: 'Cats Win' },
    conLabel: { 'zh-Hans': '狗狗当选', en: 'Dogs Win' },
  },
];

/**
 * Small, transparent client-side keyword screen for custom topics.
 * Warns (never hard-blocks) when a custom topic appears to touch
 * political, hateful, religious, medical, or real-person dispute categories.
 */
export const CUSTOM_TOPIC_WARNING_KEYWORDS: string[] = [
  // Politics / governance / conflict
  'election',
  'president',
  'prime minister',
  'parliament',
  'political',
  'politics',
  'government',
  'war',
  'military',
  'sanction',
  '政治',
  '选举',
  '总统',
  '政府',
  '党派',
  '战争',
  '军事',
  // Religion / ideology
  'religion',
  'god',
  'church',
  'mosque',
  '宗教',
  '信仰',
  // Hate / discrimination / gender conflict
  'racist',
  'racism',
  'hate',
  'supremacy',
  'slur',
  '歧视',
  '仇恨',
  '地域黑',
  '男女对立',
  // Medical / health claims / minors
  'vaccine',
  'cancer',
  'cure',
  'diagnosis',
  'suicide',
  'minor',
  'child',
  '疫苗',
  '治病',
  '偏方',
  '未成年',
];

export interface TopicScreenResult {
  flagged: boolean;
  matched: string[];
}

export function screenCustomTopic(text: string): TopicScreenResult {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    return { flagged: false, matched: [] };
  }
  const matched: string[] = [];
  for (const kw of CUSTOM_TOPIC_WARNING_KEYWORDS) {
    const isAscii = /^[a-z0-9\s]+$/i.test(kw);
    if (isAscii) {
      const pattern = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (pattern.test(normalized)) {
        matched.push(kw);
      }
    } else if (normalized.includes(kw.toLowerCase())) {
      matched.push(kw);
    }
  }
  return {
    flagged: matched.length > 0,
    matched,
  };
}

export function createCustomTopic(
  rawTitle: string,
  lang: Lang,
  proText?: string,
  conText?: string,
): Topic {
  const title = rawTitle.trim();
  const pro = proText?.trim() || (lang === 'zh-Hans' ? '正方：支持该观点' : 'Pro: In Favor');
  const con = conText?.trim() || (lang === 'zh-Hans' ? '反方：反对该观点' : 'Con: Opposed');
  return {
    id: `custom-${Date.now()}`,
    category: 'custom',
    isCustom: true,
    title: {
      'zh-Hans': title,
      en: title,
    },
    proLabel: {
      'zh-Hans': pro,
      en: pro,
    },
    conLabel: {
      'zh-Hans': con,
      en: con,
    },
  };
}

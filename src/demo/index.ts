import { validateAndNormalizeVerdict } from '../judge/schema';
import { BUILTIN_TOPICS } from '../topics';
import type {
  Lang,
  MatchConfig,
  NormalizedVerdict,
  RawJudgeOutput,
  SpeechTurn,
} from '../types';

export interface DemoMatchBundle {
  id: 'demo-tofu' | 'demo-aliens';
  config: MatchConfig;
  speeches: SpeechTurn[];
  verdict: NormalizedVerdict;
}

function buildDemoSpeeches(
  items: Array<{
    round: number;
    phase: 'opening' | 'rebuttal' | 'closing';
    side: 'pro' | 'con';
    speakerName: string;
    isAi: boolean;
    text: string;
  }>,
): SpeechTurn[] {
  const baseTime = Date.UTC(2026, 11, 9, 12, 0, 0);
  return items.map((item, idx) => ({
    id: `demo-turn-${idx + 1}`,
    turnIndex: idx,
    round: item.round,
    phase: item.phase,
    side: item.side,
    speakerName: item.speakerName,
    isAi: item.isAi,
    text: item.text,
    timestamp: baseTime + idx * 15_000,
  }));
}

export function getDemoMatch(
  demoId: 'demo-tofu' | 'demo-aliens',
  lang: Lang,
): DemoMatchBundle {
  if (demoId === 'demo-tofu') {
    const topic = BUILTIN_TOPICS[0]!;
    const isZh = lang === 'zh-Hans';
    const proName = isZh ? '糖浆守卫（你）' : 'Syrup Defender (You)';
    const conName = isZh ? '卤汁顽固 AI' : 'Savory Stubborn AI';

    const config: MatchConfig = {
      mode: 'ai',
      topic,
      debateLang: lang,
      rounds: 3,
      charLimit: isZh ? 280 : 500,
      turnTimerSec: 0,
      humanSide: 'pro',
      proName,
      conName,
      isDemo: true,
      demoId,
    };

    const speeches = buildDemoSpeeches(
      isZh
        ? [
            {
              round: 1,
              phase: 'opening',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: '豆腐脑名字里带个“脑”字，天生就该滑嫩清甜！一勺热红糖姜汁浇下去，豆香和蜜香一起化开，这是从早点摊延续到夏夜冰碗的温柔慰藉。',
            },
            {
              round: 1,
              phase: 'opening',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: '滑嫩恰恰说明它需要鲜味唤醒！木耳、黄花菜、紫菜、虾皮再加一滴花椒油和辣椒油，咸豆腐脑端上来就是热气腾腾的早餐宇宙，甜党那碗只能算甜品加餐。',
            },
            {
              round: 2,
              phase: 'rebuttal',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: '把一桌菜汤全倒进嫩豆腐里，那叫浇头大乱炖，豆香早被花椒油盖没了！只有清甜糖水才敢以素颜见人，让黄豆本味自己说话。',
            },
            {
              round: 2,
              phase: 'rebuttal',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: '红糖水就不抢味了吗？那只是用糖分制造快乐幻觉！咸卤讲究高汤吊鲜、葱花提香，每一口都能吃到层次，而且配油条蘸着吃堪称早餐界黄金搭档。',
            },
            {
              round: 3,
              phase: 'closing',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: '早饭本来就是唤醒胃口的温柔时刻，热甜豆腐脑冬暖夏凉，三分钟喝完精神一整天，这才是穿越南北甜点的正统初心。',
            },
            {
              round: 3,
              phase: 'closing',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: '冬日清晨零下五度，端起一碗冒热气的咸卤豆腐脑配脆油条，才能真正顶饱扛冻。正统之名，必须颁给管饱又提神的咸派！',
            },
          ]
        : [
            {
              round: 1,
              phase: 'opening',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: 'Silken tofu pudding is a custard at heart! Warm ginger brown-sugar syrup lets the delicate soy aroma shine instead of burying it under heavy pantry spices.',
            },
            {
              round: 1,
              phase: 'opening',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: 'Delicate texture begs for savory contrast! Mushrooms, crispy seaweed, scallions, and a dash of chili oil turn one bowl into a full breakfast symphony, not an afternoon snack.',
            },
            {
              round: 2,
              phase: 'rebuttal',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: 'Dumping half a soup pantry onto tender tofu turns it into a distraction stew! Sweet syrup is honest minimalism that lets the soybean take center stage.',
            },
            {
              round: 2,
              phase: 'rebuttal',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: 'Minimalism is a polite word for forgetting the seasoning! Savory broth builds umami layers, and dipping crispy fried dough into savory tofu pudding is unbeatable.',
            },
            {
              round: 3,
              phase: 'closing',
              side: 'pro',
              speakerName: proName,
              isAi: false,
              text: 'Sweet tofu pudding works hot in winter and chilled in summer—comfort without heaviness. That effortless versatility is the mark of the true original.',
            },
            {
              round: 3,
              phase: 'closing',
              side: 'con',
              speakerName: conName,
              isAi: true,
              text: 'On a freezing Monday morning, nobody gets fueled by dessert soup. Savory tofu pudding satisfies hunger, wakes your palate, and earns the crown.',
            },
          ],
    );

    const rawVerdict: RawJudgeOutput = isZh
      ? {
          winner: 'con',
          scores: {
            pro: { logic: 8, dominance: 7, empathy: 9, rebuttal: 7, rhetoric: 8 },
            con: { logic: 8, dominance: 9, empathy: 8, rebuttal: 8, rhetoric: 8 },
          },
          highlights: {
            pro: '只有清甜糖水才敢以素颜见人，让黄豆本味自己说话。',
            con: '咸豆腐脑端上来就是热气腾腾的早餐宇宙',
          },
          weak_spots: {
            pro: '面对“顶饱抗冻”和油条搭档攻势时，缺少更具象的饮食场景反击。',
            con: '过于依赖重口味浇头，对豆腐脑本身豆香保留问题回应偏弱。',
          },
          verdict_line: '甜派守住了豆香初心，但咸派端着油条和热卤把全场胃口都拉过去了。',
          verdict_index: 84,
        }
      : {
          winner: 'con',
          scores: {
            pro: { logic: 8, dominance: 7, empathy: 9, rebuttal: 7, rhetoric: 8 },
            con: { logic: 8, dominance: 9, empathy: 8, rebuttal: 8, rhetoric: 8 },
          },
          highlights: {
            pro: 'Sweet syrup is honest minimalism that lets the soybean take center stage.',
            con: 'turn one bowl into a full breakfast symphony, not an afternoon snack.',
          },
          weak_spots: {
            pro: 'Never fully countered the practical morning-fuel and fried-dough pairing angle.',
            con: 'Brushed past whether heavy toppings overwhelm the tofu flavor itself.',
          },
          verdict_line: 'Sweet defended purity well, but Savory won the breakfast table with pure umami.',
          verdict_index: 84,
        };

    const verdict = validateAndNormalizeVerdict(
      JSON.stringify(rawVerdict),
      speeches,
    );

    return { id: demoId, config, speeches, verdict };
  }

  // Demo 2: Same-device friend 1v1 on aliens-first-contact
  const topic = BUILTIN_TOPICS[2]!;
  const isZh = lang === 'zh-Hans';
  const proName = isZh ? '阿程（码农代表）' : 'Alex (Dev)';
  const conName = isZh ? '小厨（灶台代表）' : 'Sam (Chef)';

  const config: MatchConfig = {
    mode: 'friend',
    topic,
    debateLang: lang,
    rounds: 2,
    charLimit: isZh ? 280 : 500,
    turnTimerSec: 0,
    humanSide: 'pro',
    proName,
    conName,
    isDemo: true,
    demoId,
  };

  const speeches = buildDemoSpeeches(
    isZh
      ? [
          {
            round: 1,
            phase: 'opening',
            side: 'pro',
            speakerName: proName,
            isAi: false,
            text: '外星飞船跨光年而来，第一件事肯定是破译射电协议和端口握手！程序员能立刻写出 JSON 解析外星握手包，总不能指望拿颠勺来回应脉冲信号吧？',
          },
          {
            round: 1,
            phase: 'opening',
            side: 'con',
            speakerName: conName,
            isAi: false,
            text: '跨星际飞行几十年，外星人下飞船的第一需求绝对是“吃点热乎的”！全宇宙都通用二进制，但地球独一份的锅气炒饭和脆皮烤鸭，才是外交破冰的真正硬通货。',
          },
          {
            round: 2,
            phase: 'closing',
            side: 'pro',
            speakerName: proName,
            isAi: false,
            text: '如果连外星菜单需求都没对齐，厨师怎么做菜？外星朋友万一吃的是硅基调料呢！还得先由程序员接通翻译 API，再把订单下给后厨。',
          },
          {
            round: 2,
            phase: 'closing',
            side: 'con',
            speakerName: conName,
            isAi: false,
            text: '等程序员修完三个跨星系编码 Bug，天都黑了！不如直接端出糖醋里脊和蛋炒饭，人类历史上每次谈判，永远是从同吃一顿饭开始的。',
          },
        ]
      : [
          {
            round: 1,
            phase: 'opening',
            side: 'pro',
            speakerName: proName,
            isAi: false,
            text: 'After crossing light-years, aliens need to decode radio handshakes and communication protocols first. You need a programmer to parse their packet, not a frying pan!',
          },
          {
            round: 1,
            phase: 'opening',
            side: 'con',
            speakerName: conName,
            isAi: false,
            text: 'After decades in deep-space rations, the first thing any alien wants is hot food! Math is universal, sure, but wok-seared fried rice is Earth\'s rarest diplomatic treasure.',
          },
          {
            round: 2,
            phase: 'closing',
            side: 'pro',
            speakerName: proName,
            isAi: false,
            text: 'How can a chef cook without knowing if the visitors digest carbon or silicon? Devs have to debug the alien menu API before the kitchen even lights a burner.',
          },
          {
            round: 2,
            phase: 'closing',
            side: 'con',
            speakerName: conName,
            isAi: false,
            text: 'By the time a developer finishes fixing three intergalactic encoding bugs, dinner is cold! Throughout history, real diplomacy starts by sharing a warm meal.',
          },
        ],
  );

  const rawVerdict: RawJudgeOutput = isZh
    ? {
        winner: 'pro',
        scores: {
          pro: { logic: 9, dominance: 8, empathy: 6, rebuttal: 9, rhetoric: 8 },
          con: { logic: 7, dominance: 8, empathy: 9, rebuttal: 7, rhetoric: 8 },
        },
        highlights: {
          pro: '还得先由程序员接通翻译 API，再把订单下给后厨。',
          con: '地球独一份的锅气炒饭和脆皮烤鸭，才是外交破冰的真正硬通货。',
        },
        weak_spots: {
          pro: '对“外星人如何忍受星际枯燥餐食”的情感共鸣回应不足。',
          con: '未能反驳“语言和生理食谱尚未破译前没法点菜”的逻辑前提。',
        },
        verdict_line: '厨师的锅气很香，但没过程序员的接口握手，连菜单都递不到外星手里。',
        verdict_index: 88,
      }
    : {
        winner: 'pro',
        scores: {
          pro: { logic: 9, dominance: 8, empathy: 6, rebuttal: 9, rhetoric: 8 },
          con: { logic: 7, dominance: 8, empathy: 9, rebuttal: 7, rhetoric: 8 },
        },
        highlights: {
          pro: 'Devs have to debug the alien menu API before the kitchen even lights a burner.',
          con: "wok-seared fried rice is Earth's rarest diplomatic treasure.",
        },
        weak_spots: {
          pro: 'Paid less attention to emotional hospitality after a long voyage.',
          con: 'Dodged the hard prerequisite of decoding what aliens can safely eat first.',
        },
        verdict_line: 'The chef brought great flavor, but without the dev handshake, nobody gets the menu.',
        verdict_index: 88,
      };

  const verdict = validateAndNormalizeVerdict(
    JSON.stringify(rawVerdict),
    speeches,
  );

  return { id: demoId, config, speeches, verdict };
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../src/i18n';
import { loadSettings, saveApiKeys, saveSettings } from '../src/storage';
import { BUILTIN_TOPICS } from '../src/topics';
import type { Lang } from '../src/types';

async function openSetup(lang: Lang): Promise<void> {
  saveSettings({ ...loadSettings(), uiLang: lang, debateLang: lang });
  saveApiKeys({ primaryKey: 'test key', judgeKey: '' }, false);
  const root = document.createElement('div');
  root.id = 'app';
  document.body.replaceChildren(root);
  vi.resetModules();
  await import('../src/main');
}

function getButton(label: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll('button')).find(
    (element) => element.textContent === label,
  );
  if (!button) throw new Error(`Missing button "${label}"`);
  return button;
}

function enterCustomTitle(value: string): void {
  const input = document.querySelector<HTMLInputElement>('#custom-topic-input')!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('topic picker', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['en', 'Are cats or dogs better at pretending to work?'],
    ['zh-Hans', '猫和狗谁更擅长职场摸鱼？'],
  ] as const)('uses the default topic for a whitespace-only title (%s)', async (lang, title) => {
    await openSetup(lang);
    getButton(`+ ${t(lang, 'setup.customTopicToggle')}`).click();
    enterCustomTitle('   ');
    getButton(t(lang, 'setup.startBtn')).click();
    expect(document.querySelector('main')?.textContent).toContain(title);
  });

  it.each<Lang>(['en', 'zh-Hans'])('selects another built-in topic and preserves the custom draft (%s)', async (lang) => {
    await openSetup(lang);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const customButton = `+ ${t(lang, 'setup.customTopicToggle')}`;
    const randomButton = t(lang, 'setup.randomTopic');
    const draft = 'Should a debate take place on the moon?';

    getButton(customButton).click();
    enterCustomTitle(draft);
    getButton(randomButton).click();
    const firstTopic = getButton(BUILTIN_TOPICS[0]!.title[lang]);
    expect(firstTopic.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(firstTopic);
    expect(document.querySelector('#custom-topic-input')).toBeNull();

    getButton(randomButton).click();
    expect(getButton(BUILTIN_TOPICS[0]!.title[lang]).getAttribute('aria-pressed')).toBe('false');
    expect(getButton(BUILTIN_TOPICS[1]!.title[lang]).getAttribute('aria-pressed')).toBe('true');

    getButton(customButton).click();
    expect(document.querySelector<HTMLInputElement>('#custom-topic-input')?.value).toBe(draft);

    getButton(randomButton).click();
    getButton(t(lang, 'setup.startBtn')).click();
    expect(document.querySelector('main')?.textContent).toContain(BUILTIN_TOPICS[0]!.title[lang]);
  });
});

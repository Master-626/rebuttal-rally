import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../src/i18n';
import { loadSettings, saveSettings } from '../src/storage';
import type { Lang } from '../src/types';

const KEY_STORAGE_ID = 'rebuttal-rally:api-keys:v1';

async function openApp(): Promise<void> {
  vi.resetModules();
  const root = document.createElement('div');
  root.id = 'app';
  document.body.replaceChildren(root);
  await import('../src/main');
}

function clickButton(text: string): void {
  const button = Array.from(document.querySelectorAll('button')).find(
    (element) => element.textContent === text,
  );
  if (!button) throw new Error(`Missing button "${text}"`);
  button.click();
}

function getInput(labelText: string): HTMLInputElement {
  const label = Array.from(document.querySelectorAll('label')).find(
    (element) => element.textContent === labelText,
  );
  if (!(label?.control instanceof HTMLInputElement)) {
    throw new Error(`Missing input labeled "${labelText}"`);
  }
  return label.control;
}

function typeKey(label: string, value: string): void {
  const input = getInput(label);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('BYOK entry points', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it.each<Lang>(['en', 'zh-Hans'])('shows one labeled BYOK form from Start (%s)', async (lang) => {
    saveSettings({ ...loadSettings(), uiLang: lang, debateLang: lang, useSeparateJudge: true });
    await openApp();

    const primaryLabel = t(lang, 'byok.apiKeyLabel');
    const judgeLabel = t(lang, 'byok.judgeApiKeyLabel');
    const assertUniqueControls = (region: Element) => {
      for (const label of [primaryLabel, judgeLabel, t(lang, 'byok.rememberKey')]) {
        const matching = Array.from(document.querySelectorAll('label')).filter(
          (element) => element.textContent === label,
        );
        expect(matching).toHaveLength(1);
        expect(region.contains(getInput(label))).toBe(true);
      }
      const ids = Array.from(document.querySelectorAll('[id]'), (element) => element.id);
      expect(new Set(ids).size).toBe(ids.length);
      const modelInput = getInput(t(lang, 'byok.modelLabel'));
      expect(region.contains(modelInput.list)).toBe(true);
    };

    assertUniqueControls(document.querySelector('main')!);
    clickButton(t(lang, 'setup.startBtn'));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe(t(lang, 'byok.heading'));
    assertUniqueControls(dialog!);

    typeKey(primaryLabel, 'primary fixture');
    typeKey(judgeLabel, 'judge fixture');
    clickButton('OK');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    assertUniqueControls(document.querySelector('main')!);
    expect(getInput(primaryLabel).value).toBe('primary fixture');
    expect(getInput(judgeLabel).value).toBe('judge fixture');
  });

  it.each(['inline', 'modal'])('forgets keys and revokes device storage from the %s form', async (entry) => {
    const lang = 'en';
    saveSettings({ ...loadSettings(), uiLang: lang });
    await openApp();
    const rememberLabel = t(lang, 'byok.rememberKey');
    const primaryLabel = t(lang, 'byok.apiKeyLabel');
    const judgeLabel = t(lang, 'byok.judgeApiKeyLabel');
    const settingsButton = t(lang, 'app.settingsBtn');
    if (entry === 'modal') clickButton(settingsButton);

    getInput(t(lang, 'byok.advancedJudge')).click();
    typeKey(primaryLabel, 'first primary fixture');
    typeKey(judgeLabel, 'first judge fixture');
    expect(window.sessionStorage.getItem(KEY_STORAGE_ID)).toContain('first judge fixture');
    getInput(rememberLabel).click();
    expect(loadSettings().rememberKey).toBe(true);
    expect(window.sessionStorage.getItem(KEY_STORAGE_ID)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(KEY_STORAGE_ID)!)).toEqual({
      primaryKey: 'first primary fixture',
      judgeKey: 'first judge fixture',
    });

    clickButton(t(lang, 'byok.forgetKey'));
    expect(getInput(rememberLabel).checked).toBe(false);
    expect(getInput(primaryLabel).value).toBe('');
    expect(getInput(judgeLabel).value).toBe('');
    expect(loadSettings()).toMatchObject({ rememberKey: false, useSeparateJudge: true });
    expect(window.localStorage.getItem(KEY_STORAGE_ID)).toBeNull();
    expect(window.sessionStorage.getItem(KEY_STORAGE_ID)).toBeNull();

    // Check the other form and then reload the app with the replacement keys.
    clickButton(entry === 'modal' ? 'OK' : settingsButton);
    expect(getInput(rememberLabel).checked).toBe(false);
    typeKey(primaryLabel, 'second primary fixture');
    typeKey(judgeLabel, 'second judge fixture');
    expect(window.localStorage.getItem(KEY_STORAGE_ID)).toBeNull();
    expect(JSON.parse(window.sessionStorage.getItem(KEY_STORAGE_ID)!)).toEqual({
      primaryKey: 'second primary fixture',
      judgeKey: 'second judge fixture',
    });
    await openApp();
    expect(getInput(rememberLabel).checked).toBe(false);
    expect(getInput(primaryLabel).value).toBe('second primary fixture');
    expect(getInput(judgeLabel).value).toBe('second judge fixture');
  });
});

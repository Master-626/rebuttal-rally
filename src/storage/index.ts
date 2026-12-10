import { PROVIDER_CONFIGS } from '../config/providers';
import { detectInitialLang } from '../i18n';
import type { AppSettings, SavedMatchRecord } from '../types';

const KEYS_STORAGE_ID = 'rebuttal-rally:api-keys:v1';
const SETTINGS_STORAGE_ID = 'rebuttal-rally:settings:v1';
const HISTORY_STORAGE_ID = 'rebuttal-rally:history:v1';
const MAX_HISTORY_ITEMS = 20;

export interface StoredKeys {
  primaryKey: string;
  judgeKey: string;
}

const EMPTY_KEYS: StoredKeys = {
  primaryKey: '',
  judgeKey: '',
};

let memoryKeys: StoredKeys = { ...EMPTY_KEYS };

function safeGetStorage(kind: 'session' | 'local'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function loadApiKeys(rememberOnDevice: boolean): {
  keys: StoredKeys;
  source: 'local' | 'session' | 'none';
} {
  const local = safeGetStorage('local');
  const session = safeGetStorage('session');

  if (rememberOnDevice && local) {
    const raw = local.getItem(KEYS_STORAGE_ID);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<StoredKeys>;
        const keys: StoredKeys = {
          primaryKey: typeof parsed.primaryKey === 'string' ? parsed.primaryKey : '',
          judgeKey: typeof parsed.judgeKey === 'string' ? parsed.judgeKey : '',
        };
        if (keys.primaryKey || keys.judgeKey) {
          memoryKeys = { ...keys };
          return { keys, source: 'local' };
        }
      } catch {
        // ignore corrupted storage
      }
    }
  }

  if (session) {
    const raw = session.getItem(KEYS_STORAGE_ID);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<StoredKeys>;
        const keys: StoredKeys = {
          primaryKey: typeof parsed.primaryKey === 'string' ? parsed.primaryKey : '',
          judgeKey: typeof parsed.judgeKey === 'string' ? parsed.judgeKey : '',
        };
        if (keys.primaryKey || keys.judgeKey) {
          memoryKeys = { ...keys };
          return { keys, source: 'session' };
        }
      } catch {
        // ignore corrupted storage
      }
    }
  }

  if (memoryKeys.primaryKey || memoryKeys.judgeKey) {
    return { keys: { ...memoryKeys }, source: 'session' };
  }

  return { keys: { ...EMPTY_KEYS }, source: 'none' };
}

export function saveApiKeys(keys: StoredKeys, rememberOnDevice: boolean): void {
  const sanitized: StoredKeys = {
    primaryKey: keys.primaryKey.trim(),
    judgeKey: keys.judgeKey.trim(),
  };
  memoryKeys = { ...sanitized };

  const local = safeGetStorage('local');
  const session = safeGetStorage('session');
  const serialized = JSON.stringify(sanitized);

  if (rememberOnDevice) {
    session?.removeItem(KEYS_STORAGE_ID);
    if (sanitized.primaryKey || sanitized.judgeKey) {
      local?.setItem(KEYS_STORAGE_ID, serialized);
    } else {
      local?.removeItem(KEYS_STORAGE_ID);
    }
  } else {
    local?.removeItem(KEYS_STORAGE_ID);
    if (sanitized.primaryKey || sanitized.judgeKey) {
      session?.setItem(KEYS_STORAGE_ID, serialized);
    } else {
      session?.removeItem(KEYS_STORAGE_ID);
    }
  }
}

export function forgetApiKeys(): void {
  memoryKeys = { ...EMPTY_KEYS };
  safeGetStorage('session')?.removeItem(KEYS_STORAGE_ID);
  safeGetStorage('local')?.removeItem(KEYS_STORAGE_ID);
}

export function getDefaultSettings(): AppSettings {
  const lang = detectInitialLang();
  return {
    uiLang: lang,
    debateLang: lang,
    rememberKey: false,
    debaterTarget: {
      provider: 'gemini',
      model: PROVIDER_CONFIGS.gemini.defaultModel,
      baseUrl: PROVIDER_CONFIGS.gemini.defaultBaseUrl,
    },
    useSeparateJudge: false,
    judgeTarget: {
      provider: 'gemini',
      model: PROVIDER_CONFIGS.gemini.defaultModel,
      baseUrl: PROVIDER_CONFIGS.gemini.defaultBaseUrl,
    },
    rounds: 3,
    useCharLimit: true,
    turnTimerSec: 0,
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  const local = safeGetStorage('local');
  if (!local) return defaults;
  const raw = local.getItem(SETTINGS_STORAGE_ID);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      debaterTarget: {
        ...defaults.debaterTarget,
        ...(parsed.debaterTarget ?? {}),
      },
      judgeTarget: {
        ...defaults.judgeTarget,
        ...(parsed.judgeTarget ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  const local = safeGetStorage('local');
  local?.setItem(SETTINGS_STORAGE_ID, JSON.stringify(settings));
}

export function loadMatchHistory(): SavedMatchRecord[] {
  const local = safeGetStorage('local');
  if (!local) return [];
  const raw = local.getItem(HISTORY_STORAGE_ID);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedMatchRecord[];
  } catch {
    return [];
  }
}

export function saveMatchToHistory(record: SavedMatchRecord): SavedMatchRecord[] {
  const existing = loadMatchHistory().filter((r) => r.id !== record.id);
  const next = [record, ...existing].slice(0, MAX_HISTORY_ITEMS);
  safeGetStorage('local')?.setItem(HISTORY_STORAGE_ID, JSON.stringify(next));
  return next;
}

export function deleteMatchFromHistory(id: string): SavedMatchRecord[] {
  const next = loadMatchHistory().filter((r) => r.id !== id);
  safeGetStorage('local')?.setItem(HISTORY_STORAGE_ID, JSON.stringify(next));
  return next;
}

export function clearMatchHistory(): void {
  safeGetStorage('local')?.removeItem(HISTORY_STORAGE_ID);
}

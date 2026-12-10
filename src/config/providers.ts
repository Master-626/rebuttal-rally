import type { ProviderConfig, ProviderId } from '../types';

export const PROVIDER_CONFIGS: Record<ProviderId, ProviderConfig> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    suggestedModels: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'],
    allowsCustomBaseUrl: false,
    corsNoteKey: 'cors.openai',
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini API',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    allowsCustomBaseUrl: false,
    corsNoteKey: 'cors.gemini',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    allowsCustomBaseUrl: false,
    corsNoteKey: 'cors.deepseek',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    suggestedModels: [
      'google/gemini-2.5-flash',
      'openai/gpt-4.1-mini',
      'deepseek/deepseek-chat',
    ],
    allowsCustomBaseUrl: false,
    corsNoteKey: 'cors.openrouter',
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    suggestedModels: ['llama3.2', 'qwen2.5:7b', 'mistral'],
    allowsCustomBaseUrl: true,
    corsNoteKey: 'cors.custom',
  },
};

export const PROVIDER_LIST: ProviderConfig[] = [
  PROVIDER_CONFIGS.openai,
  PROVIDER_CONFIGS.gemini,
  PROVIDER_CONFIGS.deepseek,
  PROVIDER_CONFIGS.openrouter,
  PROVIDER_CONFIGS.custom,
];

export const SITE_URL = 'https://master-626.github.io/rebuttal-rally/';

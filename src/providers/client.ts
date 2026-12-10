import { PROVIDER_CONFIGS, SITE_URL } from '../config/providers';
import type { PromptMessage } from '../prompts';
import type {
  ModelTarget,
  ProviderId,
  RequestPreviewData,
} from '../types';

export type ProviderErrorCode =
  | 'missing_key'
  | 'auth'
  | 'rate_limit'
  | 'timeout'
  | 'cors_or_network'
  | 'http'
  | 'empty_output';

export class ProviderClientError extends Error {
  readonly code: ProviderErrorCode;
  readonly status?: number;
  readonly host?: string;
  readonly detail?: string;

  constructor(
    code: ProviderErrorCode,
    message: string,
    extra: { status?: number; host?: string; detail?: string } = {},
  ) {
    super(message);
    this.name = 'ProviderClientError';
    this.code = code;
    this.status = extra.status;
    this.host = extra.host;
    this.detail = extra.detail;
  }
}

export interface ProviderRequestSpec {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  maskedHeaders: Record<string, string>;
  body: Record<string, unknown>;
}

export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '(none)';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function resolveBaseUrl(target: ModelTarget): string {
  const cfg = PROVIDER_CONFIGS[target.provider];
  const raw =
    target.provider === 'custom' && target.baseUrl?.trim()
      ? target.baseUrl.trim()
      : cfg.defaultBaseUrl;
  return raw.replace(/\/+$/, '');
}

export function buildOpenAiChatUrl(baseUrl: string): string {
  const cleaned = baseUrl.replace(/\/+$/, '');
  if (cleaned.endsWith('/chat/completions')) {
    return cleaned;
  }
  return `${cleaned}/chat/completions`;
}

export function buildProviderRequest(params: {
  target: ModelTarget;
  apiKey: string;
  messages: PromptMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): ProviderRequestSpec {
  const {
    target,
    apiKey,
    messages,
    temperature = 0.7,
    maxTokens = 700,
    jsonMode = false,
  } = params;
  const trimmedKey = apiKey.trim();

  if (target.provider !== 'custom' && !trimmedKey) {
    throw new ProviderClientError('missing_key', 'API key is required.');
  }

  const baseUrl = resolveBaseUrl(target);
  const model =
    target.model.trim() || PROVIDER_CONFIGS[target.provider].defaultModel;

  if (target.provider === 'gemini') {
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const userContents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: 'user',
        parts: [{ text: m.content }],
      }));

    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens: maxTokens,
    };
    if (jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    const body: Record<string, unknown> = {
      contents: userContents,
      generationConfig,
    };
    if (systemText) {
      body.systemInstruction = { parts: [{ text: systemText }] };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-goog-api-key': trimmedKey,
    };
    const maskedHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-goog-api-key': maskSecret(trimmedKey),
    };

    return { url, method: 'POST', headers, maskedHeaders, body };
  }

  // OpenAI, DeepSeek, OpenRouter, Custom OpenAI-compatible
  const url = buildOpenAiChatUrl(baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const maskedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
    maskedHeaders.Authorization = `Bearer ${maskSecret(trimmedKey)}`;
  }

  if (target.provider === 'openrouter') {
    headers['HTTP-Referer'] = SITE_URL;
    headers['X-Title'] = 'Rebuttal Rally';
    maskedHeaders['HTTP-Referer'] = SITE_URL;
    maskedHeaders['X-Title'] = 'Rebuttal Rally';
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  return { url, method: 'POST', headers, maskedHeaders, body };
}

export function buildProviderRequestPreview(params: {
  target: ModelTarget;
  apiKey: string;
  messages: PromptMessage[];
  purpose: RequestPreviewData['purpose'];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): RequestPreviewData {
  const spec = buildProviderRequest(params);
  return {
    provider: params.target.provider,
    purpose: params.purpose,
    url: spec.url,
    method: spec.method,
    headers: spec.maskedHeaders,
    body: spec.body,
  };
}

export function extractModelText(
  provider: ProviderId,
  payload: unknown,
): string {
  if (!payload || typeof payload !== 'object') {
    throw new ProviderClientError('empty_output', 'Empty JSON response.');
  }

  if (provider === 'gemini') {
    const data = payload as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (!text) {
      throw new ProviderClientError('empty_output', 'Gemini returned empty text.');
    }
    return text;
  }

  const data = payload as {
    choices?: Array<{
      message?: { content?: string | null };
    }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!text) {
    throw new ProviderClientError('empty_output', 'Model returned empty text.');
  }
  return text;
}

function getHostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export async function callProviderChat(params: {
  target: ModelTarget;
  apiKey: string;
  messages: PromptMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const spec = buildProviderRequest(params);
  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? 45_000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(spec.url, {
      method: spec.method,
      headers: spec.headers,
      body: JSON.stringify(spec.body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ProviderClientError(
        'timeout',
        `Request timed out after ${Math.round(timeoutMs / 1000)}s`,
        { detail: String(Math.round(timeoutMs / 1000)) },
      );
    }
    throw new ProviderClientError(
      'cors_or_network',
      `Network or CORS error reaching ${getHostLabel(spec.url)}`,
      { host: getHostLabel(spec.url) },
    );
  }
  clearTimeout(timer);

  if (!response.ok) {
    let detail = response.statusText || '';
    try {
      const bodyText = await response.text();
      if (bodyText) {
        detail = bodyText.slice(0, 260);
      }
    } catch {
      // ignore body read failures
    }
    if (response.status === 401 || response.status === 403) {
      throw new ProviderClientError('auth', `Auth failed (${response.status})`, {
        status: response.status,
        detail,
      });
    }
    if (response.status === 429) {
      throw new ProviderClientError('rate_limit', 'Rate limited (429)', {
        status: 429,
        detail,
      });
    }
    throw new ProviderClientError(
      'http',
      `HTTP ${response.status}: ${detail}`,
      { status: response.status, detail },
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ProviderClientError(
      'empty_output',
      'Provider response was not valid JSON.',
    );
  }

  return extractModelText(params.target.provider, json);
}

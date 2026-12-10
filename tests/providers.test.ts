import { describe, expect, it, vi } from 'vitest';
import {
  buildProviderRequest,
  buildProviderRequestPreview,
  callProviderChat,
  ProviderClientError,
} from '../src/providers/client';

describe('provider request builders and error mapping', () => {
  const sampleMessages = [
    { role: 'system' as const, content: 'Be witty.' },
    { role: 'user' as const, content: 'Argue about tofu.' },
  ];

  it('builds OpenAI request', () => {
    const req = buildProviderRequest({
      target: { provider: 'openai', model: 'gpt-4.1-mini' },
      apiKey: 'sk-openai-1234567890',
      messages: sampleMessages,
    });
    expect(req.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(req.headers.Authorization).toBe('Bearer sk-openai-1234567890');
    expect(req.maskedHeaders.Authorization).not.toContain('1234567890');
    expect(req.body.model).toBe('gpt-4.1-mini');
  });

  it('builds Gemini request using x-goog-api-key header (not URL query)', () => {
    const req = buildProviderRequest({
      target: { provider: 'gemini', model: 'gemini-2.5-flash' },
      apiKey: 'AIza-secret-9999',
      messages: sampleMessages,
      jsonMode: true,
    });
    expect(req.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(req.url).not.toContain('AIza');
    expect(req.headers['x-goog-api-key']).toBe('AIza-secret-9999');
    expect(req.body.systemInstruction).toBeDefined();
    expect(
      (req.body.generationConfig as Record<string, unknown>).responseMimeType,
    ).toBe('application/json');
  });

  it('builds DeepSeek request', () => {
    const req = buildProviderRequest({
      target: { provider: 'deepseek', model: 'deepseek-chat' },
      apiKey: 'sk-ds-abcdef12',
      messages: sampleMessages,
    });
    expect(req.url).toBe('https://api.deepseek.com/chat/completions');
    expect(req.headers.Authorization).toBe('Bearer sk-ds-abcdef12');
  });

  it('builds OpenRouter request with referer and title headers', () => {
    const req = buildProviderRequest({
      target: { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
      apiKey: 'sk-or-abcdef12',
      messages: sampleMessages,
    });
    expect(req.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(req.headers['X-Title']).toBe('Rebuttal Rally');
    expect(req.headers['HTTP-Referer']).toContain('/rebuttal-rally/');
  });

  it('builds Custom OpenAI-compatible request and normalizes base URL', () => {
    const req = buildProviderRequest({
      target: {
        provider: 'custom',
        model: 'qwen2.5:7b',
        baseUrl: 'http://localhost:11434/v1/',
      },
      apiKey: '',
      messages: sampleMessages,
    });
    expect(req.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(req.headers.Authorization).toBeUndefined();
  });

  it('builds masked request preview', () => {
    const preview = buildProviderRequestPreview({
      target: { provider: 'openai', model: 'gpt-4.1-mini' },
      apiKey: 'sk-1234567890abcdef',
      messages: sampleMessages,
      purpose: 'debater',
    });
    expect(preview.headers.Authorization).toBe('Bearer sk-1••••cdef');
  });

  it('maps 401/403, 429, timeout, and CORS/network errors cleanly', async () => {
    const mock401 = vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    await expect(
      callProviderChat({
        target: { provider: 'openai', model: 'gpt-4.1-mini' },
        apiKey: 'sk-bad',
        messages: sampleMessages,
        fetchImpl: mock401 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'auth', status: 401 });

    const mock429 = vi.fn().mockResolvedValue(new Response('Too many', { status: 429 }));
    await expect(
      callProviderChat({
        target: { provider: 'deepseek', model: 'deepseek-chat' },
        apiKey: 'sk-ok',
        messages: sampleMessages,
        fetchImpl: mock429 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'rate_limit', status: 429 });

    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    const mockTimeout = vi.fn().mockRejectedValue(abortErr);
    await expect(
      callProviderChat({
        target: { provider: 'gemini', model: 'gemini-2.5-flash' },
        apiKey: 'AIza-ok',
        messages: sampleMessages,
        fetchImpl: mockTimeout as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'timeout' });

    const mockCors = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    try {
      await callProviderChat({
        target: { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
        apiKey: 'sk-or-ok',
        messages: sampleMessages,
        fetchImpl: mockCors as unknown as typeof fetch,
      });
      throw new Error('Expected error');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderClientError);
      expect((err as ProviderClientError).code).toBe('cors_or_network');
    }
  });
});

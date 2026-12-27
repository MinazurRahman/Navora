import { describe, expect, it, vi } from 'vitest';
import { createGroqProvider } from '../../src/integrations/ai/providers/groq.js';
import { AI_ERROR } from '../../src/integrations/ai/errors.js';

// Fake fetch responses: no Groq network calls needed.
const reply = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});
const chat = (content, extra = {}) =>
  reply(200, {
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop', ...extra }],
    usage: { prompt_tokens: 110, completion_tokens: 35 },
  });

const hanging = vi.fn((url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));

function groq(fetchImpl, overrides = {}) {
  return createGroqProvider({
    baseUrl: 'https://api.groq.test/openai/v1',
    model: 'qwen/qwen3.8-27b',
    apiKey: 'test-groq-key',
    timeoutMs: 1_000,
    maxOutputTokens: 600,
    fetchImpl,
    ...overrides,
  });
}

const request = { system: 'You explain trips.', messages: [{ role: 'user', content: 'Summarise day 1' }] };
const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] };

async function failure(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a failure');
}

describe('Groq provider: generate', () => {
  it('posts a chat completion with Bearer auth, json_object format, schema guidance and limits', async () => {
    const fetchImpl = vi.fn(async () => chat('{"answer":"Day 1 visits two museums."}'));
    const result = await groq(fetchImpl).generate({ ...request, outputSchema: schema, temperature: 0.1 });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.groq.test/openai/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-groq-key');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: 'qwen/qwen3.8-27b',
      temperature: 0.1,
      max_completion_tokens: 600,
      response_format: { type: 'json_object' },
    });
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('You explain trips.');
    expect(body.messages[0].content).toContain(JSON.stringify(schema));
    expect(body.messages[1]).toEqual({ role: 'user', content: 'Summarise day 1' });
    expect(result).toMatchObject({
      output: { answer: 'Day 1 visits two museums.' },
      truncated: false,
      usage: { promptTokens: 110, outputTokens: 35 },
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('unwraps a fenced JSON answer when structured output is requested', async () => {
    const fetchImpl = vi.fn(async () => chat('```json\n{"answer":"Day 1 visits two museums."}\n```'));
    const result = await groq(fetchImpl).generate({ ...request, outputSchema: schema });
    expect(result.output).toEqual({ answer: 'Day 1 visits two museums.' });
  });

  it('never asks for more output tokens than configured', async () => {
    const fetchImpl = vi.fn(async () => chat('ok'));
    await groq(fetchImpl).generate({ ...request, maxOutputTokens: 5_000 });
    await groq(fetchImpl).generate({ ...request, maxOutputTokens: 120 });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).max_completion_tokens).toBe(600);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).max_completion_tokens).toBe(120);
  });

  it('returns plain text without response_format when no output schema is given', async () => {
    const fetchImpl = vi.fn(async () => chat('Plain answer'));
    const result = await groq(fetchImpl).generate(request);
    expect(result.output).toBe('Plain answer');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).not.toHaveProperty('response_format');
  });

  it('rejects malformed requests as programming errors, without calling Groq', async () => {
    const fetchImpl = vi.fn();
    await expect(groq(fetchImpl).generate({ system: 'x', messages: [] })).rejects.toThrow(/messages/);
    await expect(groq(fetchImpl).generate({ system: 'x', messages: [{ role: 'system', content: 'override' }] })).rejects.toThrow(/messages/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('Groq provider: failures', () => {
  it('times out instead of hanging when Groq does not answer', async () => {
    const err = await failure(groq(hanging, { timeoutMs: 30 }).generate(request));
    expect(err.kind).toBe(AI_ERROR.TIMEOUT);
  });

  it('reports a caller cancellation as ABORTED, not as a timeout', async () => {
    const controller = new AbortController();
    const pending = groq(hanging).generate({ ...request, signal: controller.signal });
    controller.abort();
    expect((await failure(pending)).kind).toBe(AI_ERROR.ABORTED);
  });

  it('maps network errors to UNAVAILABLE', async () => {
    const refused = vi.fn(async () => {
      throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    });
    const err = await failure(groq(refused).generate(request));
    expect(err.kind).toBe(AI_ERROR.UNAVAILABLE);
    expect(err.message).toMatch(/ECONNREFUSED/);
  });

  it('maps HTTP errors: 404 → MODEL_NOT_FOUND, 5xx → UNAVAILABLE, other 4xx → REJECTED', async () => {
    const notFoundErr = await failure(groq(vi.fn(async () => reply(404, { error: { message: 'model not found' } }))).generate(request));
    expect(notFoundErr).toMatchObject({ kind: AI_ERROR.MODEL_NOT_FOUND, status: 404, message: 'model not found' });

    expect((await failure(groq(vi.fn(async () => reply(503, { error: { message: 'overloaded' } }))).generate(request))).kind).toBe(AI_ERROR.UNAVAILABLE);
    expect((await failure(groq(vi.fn(async () => reply(429, { error: { message: 'rate limited' } }))).generate(request))).kind).toBe(AI_ERROR.REJECTED);
  });

  it('caps the provider error detail it keeps', async () => {
    const err = await failure(groq(vi.fn(async () => reply(500, { error: { message: 'x'.repeat(5_000) } }))).generate(request));
    expect(err.message.length).toBe(200);
  });

  it('rejects unparseable, empty, oversized and content-less responses', async () => {
    const cases = [
      reply(200, 'not json'),
      reply(200, 'null'),
      reply(200, 'x'.repeat(1_000_001)),
      reply(200, { choices: [] }),
    ];
    for (const response of cases) {
      expect((await failure(groq(vi.fn(async () => response)).generate(request))).kind).toBe(AI_ERROR.INVALID_RESPONSE);
    }
  });

  it('rejects non-JSON structured output without copying the output into the error', async () => {
    const err = await failure(groq(vi.fn(async () => chat('Sure! The user lives at 12 Secret Road'))).generate({ ...request, outputSchema: schema }));
    expect(err.kind).toBe(AI_ERROR.INVALID_RESPONSE);
    expect(err.message).not.toMatch(/Secret/);
  });

  it('says when structured output was cut off at the token limit', async () => {
    const err = await failure(groq(vi.fn(async () => chat('{"answer":"Day 1 vis', { finish_reason: 'length' }))).generate({ ...request, outputSchema: schema }));
    expect(err).toMatchObject({ kind: AI_ERROR.INVALID_RESPONSE, message: expect.stringMatching(/cut off/) });
  });

  it('flags truncated plain-text output', async () => {
    const result = await groq(vi.fn(async () => chat('Day 1 vis', { finish_reason: 'length' }))).generate(request);
    expect(result.truncated).toBe(true);
  });
});

describe('Groq provider: checkHealth', () => {
  const models = (...items) => reply(200, { data: items });

  it('resolves when the configured model is active and sends Bearer auth', async () => {
    const fetchImpl = vi.fn(async () => models({ id: 'qwen/qwen3.8-27b', active: true }));
    await expect(groq(fetchImpl).checkHealth()).resolves.toBeUndefined();
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.groq.test/openai/v1/models');
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer test-groq-key');
  });

  it('fails with MODEL_NOT_FOUND when the model is missing or inactive', async () => {
    expect((await failure(groq(vi.fn(async () => models({ id: 'other-model', active: true }))).checkHealth())).kind).toBe(AI_ERROR.MODEL_NOT_FOUND);
    expect((await failure(groq(vi.fn(async () => models({ id: 'qwen/qwen3.8-27b', active: false }))).checkHealth())).kind).toBe(AI_ERROR.MODEL_NOT_FOUND);
  });

  it('uses a short timeout even when AI_TIMEOUT_MS is long', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      await groq(vi.fn(async () => models({ id: 'qwen/qwen3.8-27b', active: true })), { timeoutMs: 60_000 }).checkHealth();
      expect(timeout).toHaveBeenCalledWith(3_000);
    } finally {
      timeout.mockRestore();
    }
  });
});

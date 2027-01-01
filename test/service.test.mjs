import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../dist/app.js';
import { loadConfig } from '../dist/config.js';
import { createGemini } from '../dist/ai/gemini.js';
import { endpoint } from '../dist/openapi.js';

const valid = { purpose: 'Confirm the shipment', recipient_name: "Zoë O'Neil", tone: 'friendly' };
const goodDraft = { subject: 'Shipment confirmation', message: 'Your order has shipped.' };
const responseFor = obj => Response.json({
  status: 'completed',
  steps: [
    { type: 'thought' },
    { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(obj) }] },
  ],
});

async function setup(t, reply = () => responseFor(goodDraft), timeoutMs = 15000) {
  const calls = [], events = [];
  const generate = createGemini({
    apiKey: 'test-key', model: 'gemini-test', timeoutMs,
    log: event => events.push(event),
    request: async (url, init) => {
      calls.push({ url, ...init });
      return reply(init);
    },
  });
  const server = createApp(generate).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function send(body, type = 'application/json') {
    const response = await fetch(base + endpoint, {
      method: 'POST', headers: { 'Content-Type': type },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers, data: await response.json() };
  }
  return { send, base, calls, events };
}

test('the API sends only purpose and tone, then composes a draft and logs one timed call', async t => {
  const { send, calls, events } = await setup(t);
  const { status, headers, data } = await send({ ...valid, tone: ' Friendly ' });
  assert.equal(status, 200);
  assert.deepEqual(data, {
    subject: goodDraft.subject,
    body: "Hi Zoë O'Neil,\n\nYour order has shipped.\n\nBest,\n[Your name]",
  });
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.equal(headers.get('x-draft-mode'), 'live');
  assert.equal(calls.length, 1);
  const provider = calls[0];
  assert.equal(provider.url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(provider.method, 'POST');
  assert.equal(provider.headers['x-goog-api-key'], 'test-key');
  assert.equal(provider.headers['Api-Revision'], '2026-05-20');
  const payload = JSON.parse(provider.body);
  assert.equal(payload.store, false);
  assert.match(payload.system_instruction, /Every claim about an action must be supported/);
  assert.ok(!payload.system_instruction.includes(valid.purpose));
  assert.deepEqual(JSON.parse(payload.input), { purpose: valid.purpose, tone: 'friendly' });
  assert.equal(payload.response_format.mime_type, 'application/json');
  assert.ok(!provider.body.includes(valid.recipient_name));
  assert.equal(events.length, 1);
  assert.equal(events[0].outcome, 'success');
  assert.ok(events[0].request_id);
  assert.equal(events[0].request_id, headers.get('x-request-id'));
  assert.ok(Number.isFinite(events[0].duration_ms) && events[0].duration_ms >= 0);
  for (const secret of [valid.purpose, valid.recipient_name, goodDraft.message, 'test-key']) {
    assert.equal(JSON.stringify(events).includes(secret), false);
  }
});

test('all four tones use separate instructions, greetings and request IDs during concurrent calls', async t => {
  const { send, events, calls } = await setup(t);
  const voices = ['professional', 'formal', 'friendly', 'empathetic'];
  const replies = await Promise.all(voices.map((tone, i) =>
    send({ ...valid, recipient_name: 'Person ' + i, tone })));
  const openers = ['Hello', 'Dear', 'Hi', 'Hi'];
  const closers = ['Regards', 'Sincerely', 'Best', 'Warm regards'];
  replies.forEach(({data}, i) => {
    assert.ok(data.body.startsWith(openers[i] + ' Person ' + i + ','));
    assert.ok(data.body.endsWith(closers[i] + ',\n[Your name]'));
  });
  assert.equal(new Set(calls.map(c => JSON.parse(c.body).system_instruction)).size, 4);
  assert.equal(new Set(events.map(e => e.request_id)).size, 4);
});

test('field limits are inclusive and Unicode names retain their spelling', async t => {
  const { send } = await setup(t);
  const name = 'प्रिया' + 'a'.repeat(80 - 'प्रिया'.length);
  const { status, data } = await send({ ...valid, purpose: 'x'.repeat(1000), recipient_name: name });
  assert.equal(status, 200);
  assert.ok(data.body.includes(name));
});

test('invalid fields and bodies fail before any provider request', async t => {
  const { send, calls, events } = await setup(t);
  for (const input of [
    {}, [], { ...valid, extra: 'unexpected' }, { ...valid, tone: 'unknown' },
    { ...valid, recipient_name: 'Ali\nBob' }, { ...valid, recipient_name: 'N'.repeat(81) },
    { ...valid, recipient_name: '  ' }, { ...valid, purpose: '   ' },
    { ...valid, purpose: 'x'.repeat(1001) }, { ...valid, purpose: 42 },
    { ...valid, purpose: 'a\u0000b' }, { ...valid, recipient_name: 'Bob\u2028Sue' },
  ]) {
    const result = await send(input);
    assert.equal(result.status, 400);
    assert.equal(result.data.error.code, 'INVALID_INPUT');
    assert.ok(result.data.error.fields.length);
  }
  assert.equal((await send('{"bad"')).data.error.code, 'INVALID_JSON');
  assert.equal((await send(valid, 'text/plain')).status, 415);
  assert.equal((await send({ ...valid, purpose: 'x'.repeat(8193) })).status, 413);
  assert.equal(calls.length, 0);
  assert.equal(events.length, 0);
});

for (const [name, reply, status, code] of [
  ['invalid transport JSON', () => new Response('bad'), 502, 'INVALID_DRAFT'],
  ['empty output', () => Response.json({status:'completed',steps:[]}), 502, 'INVALID_DRAFT'],
  ['invalid model JSON', () => Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'oops'}]}]}), 502, 'INVALID_DRAFT'],
  ['multiline subject', () => responseFor({ ...goodDraft, subject: 'one\ntwo' }), 502, 'INVALID_DRAFT'],
  ['long body', () => responseFor({ ...goodDraft, message: 'word '.repeat(101) }), 502, 'INVALID_DRAFT'],
  ['empty message', () => responseFor({ ...goodDraft, message: ' ' }), 502, 'INVALID_DRAFT'],
  ['quota', () => new Response('private details', {status:429}), 503, 'PROVIDER_UNAVAILABLE'],
  ['failed authentication', () => new Response('private details', {status:403}), 503, 'PROVIDER_UNAVAILABLE'],
  ['network failure', () => { throw new Error('private details'); }, 503, 'PROVIDER_UNAVAILABLE'],
  ['timeout', ({signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))), 504, 'PROVIDER_TIMEOUT'],
]) {
  test('handles ' + name + ' without leaking provider details or retrying', async t => {
    const { send, calls, events } = await setup(t, reply, 100);
    const result = await send(valid);
    assert.equal(result.status, status);
    assert.equal(result.data.error.code, code);
    assert.equal(calls.length, 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].outcome, code);
    assert.ok(events[0].duration_ms >= 0);
    assert.doesNotMatch(JSON.stringify([events, result.data]), /private details|test-key/);
  });
}

test('Swagger examples exercise the actual route and unsupported methods have predictable errors', async t => {
  const { base, send, calls } = await setup(t);
  const publicConfig = await (await fetch(base + '/config.json')).json();
  assert.deepEqual(Object.keys(publicConfig).sort(), ['endpoint', 'examples', 'preview']);
  assert.equal(publicConfig.endpoint, endpoint);
  assert.equal(calls.length, 0);
  const api = await (await fetch(base + '/openapi.json')).json();
  const samples = api.paths[endpoint].post.requestBody.content['application/json'].examples;
  for (const sample of Object.values(samples)) assert.equal((await send(sample.value)).status, 200);
  assert.equal((await fetch(base + endpoint)).status, 405);
  assert.equal((await fetch(base + '/missing')).status, 404);
  assert.equal((await fetch(base + '/.env')).status, 404);
  assert.match(await (await fetch(base + '/api-docs')).text(), /swagger-ui/);
});

test('configuration fails closed, reporting variable names without values', () => {
  assert.throws(() => loadConfig({}), /GEMINI_API_KEY/);
  assert.throws(() => loadConfig({GEMINI_API_KEY:'private',PORT:'0'}), /^Error: Missing or invalid environment settings: PORT$/);
  assert.equal(loadConfig({GEMINI_API_KEY:'demo'}).port, 3000);
  assert.equal(loadConfig({ GEMINI_API_KEY: 'demo' }).host, '127.0.0.1');
  const hosted = loadConfig({ GEMINI_API_KEY: 'demo', PORT: '10000', APP_HOST: '0.0.0.0' });
  assert.equal(hosted.host, '0.0.0.0');
  assert.equal(hosted.port, 10000);
});

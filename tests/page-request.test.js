const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../page-request.js'), 'utf8');

function response(status, body, retryAfter = '') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) { return name.toLowerCase() === 'retry-after' ? retryAfter : null; } },
    async text() { return JSON.stringify(body); },
    async json() { return body; }
  };
}

function loadRequest(fetchMock) {
  const context = {
    module: { exports: {} },
    fetch: fetchMock,
    location: { origin: 'https://chatgpt.com' },
    document: { cookie: 'oai-did=device-1' },
    navigator: { language: 'en-GB' },
    AbortSignal,
    atob,
    Uint8Array,
    TextDecoder,
    JSON,
    String,
    Number,
    Object,
    Error,
    decodeURIComponent
  };
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: 'page-request.js' });
  return context.module.exports;
}

(async () => {
  const calls = [];
  const request = loadRequest(async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/api/auth/session')) return response(200, { accessToken: 'secret-token', account: { id: 'account-123' } });
    return response(200, { title: 'test conversation', messages: [] });
  });
  const result = await request('/backend-api/conversations/12345678?num_turns=100', '/backend-api/conversations/{conversation_id}', 'g-p-abc');
  assert.equal(result.ok, true);
  assert.equal(result.body.title, 'test conversation');
  assert.equal(calls.length, 2);
  const requestHeaders = calls[1].options.headers;
  assert.equal(requestHeaders.Authorization, 'Bearer secret-token');
  assert.equal(requestHeaders['ChatGPT-Account-ID'], 'account-123');
  assert.equal(requestHeaders['oai-device-id'], 'device-1');
  assert.equal(requestHeaders['chatgpt-project-id'], 'g-p-abc');
  assert.equal(JSON.stringify(result).includes('secret-token'), false, 'token must not be returned');

  const failureRequest = loadRequest(async url => {
    if (url.endsWith('/api/auth/session')) return response(200, { accessToken: 'another-secret' });
    return response(404, { detail: 'not found' });
  });
  const failure = await failureRequest('/backend-api/conversations/12345678', '/backend-api/conversations/{conversation_id}', '');
  assert.equal(failure.ok, false);
  assert.equal(failure.status, 404);
  assert.equal(failure.error.includes('another-secret'), false);

  console.log('PASS: injected MAIN-world request reads session in-page, sends account/device/project routing headers, returns JSON, and never returns or exposes the session token.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

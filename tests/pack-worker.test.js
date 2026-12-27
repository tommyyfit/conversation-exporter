const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core.js');
const continuity = require('../continuity.js');
const zip = require('../zip.js');

const conversationId = 'worker-test-12345678';
const job = {
  conversationId,
  title: 'Pack Worker Fixture',
  url: `https://chatgpt.com/c/${conversationId}`,
  status: 'complete',
  hasPreviousPage: false,
  pageCount: 2,
  rawMessageCount: 4,
  pageOrder: 'newest-first',
  captureMethod: 'fixture paginated capture',
  completenessEvidence: 'server-confirmed-oldest-page',
  completedAt: new Date().toISOString()
};
const pages = [
  { pageIndex: 0, messages: [
    { id: 'a2', author: { role: 'assistant' }, content: { parts: ['Second answer'] } },
    { id: 'u2', author: { role: 'user' }, content: { parts: ['Second question'] } }
  ] },
  { pageIndex: 1, messages: [
    { id: 'u1', author: { role: 'user' }, content: { parts: ['First question'] } },
    { id: 'a1', author: { role: 'assistant' }, content: { parts: ['First answer'] } }
  ] }
];
const fakeDb = {
  async getJob(id) { return id === conversationId ? job : null; },
  async getPages(id) { return id === conversationId ? pages : []; }
};
const messages = [];
const context = {
  TOMMYYDB: fakeDb,
  TOMMYYConversationCore: core,
  TOMMYYContinuity: continuity,
  TOMMYYZip: zip,
  Blob,
  CompressionStream,
  Response,
  crypto,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  DataView,
  ArrayBuffer,
  URL,
  Date,
  JSON,
  String,
  Number,
  Object,
  Math,
  Map,
  Set,
  Error,
  Promise,
  RegExp,
  self: null,
  importScripts() {},
  postMessage(message) { messages.push(message); }
};
context.self = context;
context.self.postMessage = context.postMessage;
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(require.resolve('../pack-worker.js'), 'utf8'), context, { filename: 'pack-worker.js' });

(async () => {
  await context.onmessage({ data: { type: 'BUILD', conversationId, format: 'summary' } });
  const summary = messages.find(message => message.type === 'summary')?.summary;
  assert.equal(summary.messageCount, 4);
  assert.equal(summary.pageCount, 2);
  assert.match(summary.firstPreview, /USER: First question/);
  assert.match(summary.lastPreview, /USER: Second question/);

  messages.length = 0;
  await context.onmessage({ data: { type: 'BUILD', conversationId, format: 'markdown' } });
  const markdown = messages.find(message => message.type === 'complete');
  assert.match(await markdown.blob.text(), /First question/);

  messages.length = 0;
  await context.onmessage({ data: { type: 'BUILD', conversationId, format: 'json' } });
  const json = JSON.parse(await messages.find(message => message.type === 'complete').blob.text());
  assert.equal(json.messages[0].content, 'First question');

  messages.length = 0;
  await context.onmessage({ data: { type: 'BUILD', conversationId, format: 'pack' } });
  const pack = messages.find(message => message.type === 'complete');
  assert.ok(pack.blob.size > 0);
  assert.equal(pack.summary.messageCount, 4);
  assert.ok(pack.summary.fileCount >= 5);

  messages.length = 0;
  const completeDb = context.TOMMYYDB;
  context.TOMMYYDB = {
    async getJob() { return { ...job, status: 'paused', hasPreviousPage: true }; },
    async getPages() { return pages; }
  };
  await context.onmessage({ data: { type: 'BUILD', conversationId, format: 'pack' } });
  assert.match(messages.find(message => message.type === 'error').message, /verified complete capture/);
  context.TOMMYYDB = completeDb;

  console.log('PASS: Web Worker summary, chronological reconstruction, Markdown/JSON downloads, ZIP generation and incomplete-capture rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });

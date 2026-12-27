const assert = require('node:assert/strict');
require('../core.js');
require('../zip-reader.js');
const zip = require('../zip.js');
const importer = require('../importer.js');

function memoryStore() {
  const imports = new Map();
  const conversations = new Map();
  return {
    imports, conversations,
    async getImport(id) { return imports.get(id) || null; },
    async putImport(record) { imports.set(record.id, structuredClone(record)); return record; },
    async updateImport(id, patch) { const next = { ...imports.get(id), ...structuredClone(patch) }; imports.set(id, next); return next; },
    async listImportedConversations(id) { return [...conversations.values()].filter(item => item.importId === id); },
    async putImportedConversation(record) { conversations.set(record.key, structuredClone(record)); return record; }
  };
}

(async () => {
  const exportData = [
    {
      id: 'fixture-conversation-0001', title: 'Active branch fixture', create_time: 1700000000, update_time: 1700000100,
      current_node: 'n3',
      mapping: {
        n1: { id: 'n1', parent: null, message: { id: 'm1', author: { role: 'user' }, create_time: 1700000000, content: { parts: ['Preserve this conversation.'] } } },
        n2: { id: 'n2', parent: 'n1', message: { id: 'm2', author: { role: 'assistant' }, metadata: { channel: 'analysis' }, content: { parts: ['This hidden reasoning should not appear.'] } } },
        n3: { id: 'n3', parent: 'n2', message: { id: 'm3', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['The active branch is imported.'] } } },
        n4: { id: 'n4', parent: 'n1', message: { id: 'm4', author: { role: 'assistant' }, content: { parts: ['An alternate branch is not merged.'] } } }
      }
    },
    {
      id: 'fixture-conversation-0002', title: 'Messages array fixture',
      messages: [
        { id: 'm5', author: { role: 'user' }, content: { parts: ['Second conversation.'] } },
        { id: 'm6', author: { role: 'assistant' }, content: { parts: ['Also preserved.'] } }
      ]
    }
  ];
  const archive = await zip.createZip([
    { name: 'index.html', content: '<html>fixture</html>' },
    { name: 'conversations.json', content: JSON.stringify(exportData) },
    { name: 'data/conversations-000.json', content: JSON.stringify([{ id: 'fixture-conversation-0003', title: 'Numbered file fixture', messages: [{ id: 'm7', author: { role: 'user' }, content: { parts: ['Numbered files work.'] } }] }]) }
  ]);
  const bytes = new Uint8Array(await archive.blob.arrayBuffer());
  const store = memoryStore();
  const progress = [];
  const result = await importer.importZip(bytes, 'chatgpt-export.zip', store, item => progress.push(item));
  assert.equal(result.summary.status, 'complete');
  assert.equal(result.summary.conversationCount, 3);
  assert.equal(store.conversations.size, 3);
  assert.ok(progress.length > 0);

  const first = await store.listImportedConversations(result.importId);
  const active = first.find(item => item.conversationId === 'fixture-conversation-0001');
  assert.equal(active.messageCount, 2);
  const full = store.conversations.get(active.key).capture;
  assert.equal(full.captureSource, 'official-chatgpt-export-zip');
  assert.equal(full.captureCompleteness, 'complete');
  assert.equal(full.alternativeBranchNodeCount, 1);
  assert.deepEqual(full.messages.map(item => item.messageId), ['m1', 'm3']);
  assert.ok(!JSON.stringify(full).includes('hidden reasoning'));

  const again = await importer.importZip(bytes, 'chatgpt-export.zip', store);
  assert.equal(again.alreadyImported, true);
  assert.equal(store.conversations.size, 3);

  // A paused import can be reselected; already saved conversations are skipped.
  const resumableStore = memoryStore();
  let failOnce = true;
  const originalPut = resumableStore.putImportedConversation.bind(resumableStore);
  resumableStore.putImportedConversation = async record => {
    if (failOnce) { failOnce = false; throw new Error('synthetic interruption'); }
    return originalPut(record);
  };
  await assert.rejects(() => importer.importZip(bytes, 'resume.zip', resumableStore), /synthetic interruption/);
  assert.equal([...resumableStore.imports.values()][0].status, 'paused');
  const resumed = await importer.importZip(bytes, 'resume.zip', resumableStore);
  assert.equal(resumed.summary.status, 'complete');
  assert.equal(resumableStore.conversations.size, 3);

  console.log('PASS: official export JSON discovery, active-branch import, hidden-channel filtering, archive idempotency and interrupted-import recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; });

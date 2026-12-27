const assert = require('node:assert/strict');
if (!globalThis.crypto?.subtle) globalThis.crypto = require('node:crypto').webcrypto;
require('../core.js');
require('../zip-reader.js');
const zipWriter = require('../zip.js');
const importer = require('../importer.js');
const continuity = require('../continuity.js');
const zipReader = require('../zip-reader.js');

function memoryStore() {
  const imports = new Map(), conversations = new Map();
  return {
    async getImport(id) { return imports.get(id) || null; },
    async putImport(record) { imports.set(record.id, structuredClone(record)); return record; },
    async updateImport(id, patch) { const next = { ...imports.get(id), ...structuredClone(patch) }; imports.set(id, next); return next; },
    async listImportedConversations(id) { return [...conversations.values()].filter(item => item.importId === id); },
    async putImportedConversation(record) { conversations.set(record.key, structuredClone(record)); return record; },
    async getImportedConversation(importId, conversationId) { return conversations.get(`${importId}::${conversationId}`) || null; }
  };
}
(async () => {
  const source = [{
    id: 'integration-conversation-0001', title: 'End-to-end integration fixture', current_node: 'n2',
    mapping: {
      n1: { id: 'n1', parent: null, message: { id: 'm1', author: { role: 'user' }, content: { parts: ['Keep this context.'] } } },
      n2: { id: 'n2', parent: 'n1', message: { id: 'm2', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['Create a portable archive.'] } } }
    }
  }];
  const sourceZip = await zipWriter.createZip([{ name: 'conversations.json', content: JSON.stringify(source) }]);
  const store = memoryStore();
  const imported = await importer.importZip(new Uint8Array(await sourceZip.blob.arrayBuffer()), 'official-export-fixture.zip', store);
  const record = await store.getImportedConversation(imported.importId, 'integration-conversation-0001');
  assert.ok(record?.capture);
  const bundle = continuity.buildContinuityDocuments(record.capture, { partBytes: 64 * 1024 });
  const manifest = await continuity.buildManifest(record.capture, bundle.files, bundle);
  const entries = [...bundle.files, { name: 'MANIFEST.json', content: manifest }];
  const output = await zipWriter.createZip(entries);
  const bytes = new Uint8Array(await output.blob.arrayBuffer());
  const listed = zipReader.listEntries(bytes);
  assert.equal(listed.length, entries.length);
  const readManifest = listed.find(entry => entry.name === 'MANIFEST.json');
  const parsed = JSON.parse(new TextDecoder().decode(await zipReader.extractEntry(bytes, readManifest)));
  assert.equal(parsed.conversation.messageCount, 2);
  assert.ok(listed.some(entry => entry.name === 'AI-HANDOFF.md'));
  assert.ok(listed.some(entry => entry.name === 'FULL-ARCHIVE.md'));
  console.log(`PASS: official-export ZIP → local import → continuity documents → verified ZIP (${listed.length} entries).`);
})().catch(error => { console.error(error); process.exitCode = 1; });

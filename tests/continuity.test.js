const assert = require('node:assert/strict');
if (!globalThis.crypto?.subtle) globalThis.crypto = require('node:crypto').webcrypto;
const core = require('../core.js');
const continuity = require('../continuity.js');

(async () => {
  const capture = core.buildCapture([
    { id: 'u1', author: { role: 'user' }, create_time: 1700000000, content: { parts: ['We need to preserve the project context.'] } },
    { id: 'a1', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['The official export is imported locally.'] } },
    { id: 'u2', author: { role: 'user' }, content: { parts: ['Create a reliable continuity pack.'] } }
  ], { title: 'Continuity fixture', conversationId: 'fixture-12345678', captureSource: 'official-chatgpt-export-zip', captureMethod: 'fixture', completenessEvidence: 'official-export-current-node-parent-chain-root', captureCompleteness: 'complete', exporterVersion: '2.0.0' });
  const bundle = continuity.buildContinuityDocuments(capture, { partBytes: 64 * 1024 });
  assert.ok(bundle.files.some(file => file.name === 'FULL-ARCHIVE.md'));
  assert.ok(bundle.files.some(file => file.name === 'FULL-ARCHIVE.json'));
  assert.ok(bundle.files.some(file => file.name === 'AI-HANDOFF.md'));
  assert.ok(bundle.files.some(file => file.name === 'ATTACHMENTS-INDEX.md'));
  const manifest = JSON.parse(await continuity.buildManifest(capture, bundle.files, bundle));
  assert.equal(manifest.exporterVersion, '2.0.0');
  assert.equal(manifest.handoff.semanticSummaryGenerated, false);
  for (const file of bundle.files) {
    const record = manifest.files.find(item => item.path === file.name);
    const digest = await continuity.sha256Text(file.content);
    assert.equal(record.sha256, digest);
    assert.equal(record.bytes, continuity.byteLength(file.content));
  }
  const parts = continuity.splitTranscript({ ...capture, messages: Array.from({ length: 10 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `Message ${index} `.repeat(4000) })), messageCount: 10 }, 64 * 1024);
  assert.ok(parts.length > 1);
  assert.equal(parts.reduce((sum, item) => sum + item.messageCount, 0), 10);
  console.log('PASS: Markdown, JSON, deterministic handoff, attachment index, message-boundary chunking and SHA-256 manifest.');
})().catch(error => { console.error(error); process.exitCode = 1; });

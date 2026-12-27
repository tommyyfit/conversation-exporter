const assert = require('node:assert/strict');
const fs = require('node:fs');
const core = require('../core.js');
const continuity = require('../continuity.js');
const zip = require('../zip.js');

(async () => {
  const capture = core.buildCapture([
    { id: 'm1', author: { role: 'user' }, content: { parts: ['Build the continuity pack.'] } },
    { id: 'm2', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['The implementation is ready for fixture verification.'] } },
    { id: 'm3', author: { role: 'user' }, content: { parts: ['Please preserve the complete history and mark unresolved items.'] } }
  ], {
    title: 'Continuity Pack Integration Fixture',
    url: 'https://chatgpt.com/c/12345678',
    conversationId: '12345678',
    pageCount: 1,
    captureMethod: 'fixture · server confirmed oldest page',
    completenessEvidence: 'server-confirmed-oldest-page',
    exporterVersion: '1.7.0'
  });
  const bundle = continuity.buildContinuityDocuments(capture, { partBytes: 64 * 1024 });
  const manifest = await continuity.buildManifest(capture, bundle.files, bundle);
  const entries = [...bundle.files, { name: 'MANIFEST.json', content: manifest }];
  const archive = await zip.createZip(entries);
  const path = '/tmp/tommyy-v170-continuity-pack-fixture.zip';
  fs.writeFileSync(path, Buffer.from(await archive.blob.arrayBuffer()));
  assert.ok(fs.statSync(path).size > 0);
  assert.equal(archive.entryCount, entries.length);
  assert.ok(entries.some(item => item.name === 'MANIFEST.json'));
  console.log(`PASS: end-to-end continuity pack generated with ${entries.length} files (${archive.compression}) at ${path}`);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

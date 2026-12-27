const assert = require('node:assert/strict');
const core = require('../core.js');
const continuity = require('../continuity.js');

(async () => {
  const raw = [
    { id: 'u1', author: { role: 'user' }, create_time: 1700000000, content: { parts: [
      'We are building TOMMYY Exporter.',
      { content_type: 'image_asset_pointer', asset_pointer: 'opaque-image', filename: 'reference.png' },
      { content_type: 'file', file_id: 'opaque-file', filename: 'requirements.pdf' }
    ] } },
    { id: 'a1', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['Implemented the first pass.'] } },
    { id: 'u2', author: { role: 'user' }, content: { parts: ['Please continue with the complete continuity pack. I approve this implementation.'] } },
    { id: 'a2', author: { role: 'assistant' }, content: { parts: ['Done. The previous claims still require verification.'] } }
  ];
  const capture = core.buildCapture(raw, {
    title: 'TOMMYY Test Conversation',
    url: 'https://chatgpt.com/c/12345678',
    conversationId: '12345678',
    pageCount: 2,
    captureMethod: 'fixture pagination · server confirmed oldest page',
    completenessEvidence: 'server-confirmed-oldest-page'
  });

  assert.equal(capture.exporterVersion, '1.7.0');
  assert.equal(capture.captureCompleteness, 'complete');
  assert.equal(capture.messageCount, 4);
  assert.equal(capture.attachmentCount, 2);
  const placeholderOnly = core.buildCapture([{ id: 'placeholder', author: { role: 'user' }, content: { parts: ['[Video attachment; video data is not embedded.]'] } }], { title: 'Attachment placeholder', url: 'https://chatgpt.com/c/12345678', conversationId: '12345678', pageCount: 1, captureMethod: 'fixture' });
  assert.equal(placeholderOnly.attachmentCount, 1, 'text-only attachment placeholders must be counted');
  assert.deepEqual(capture.messages[0].attachments.map(item => item.kind), ['image', 'file']);

  const markdown = continuity.buildMarkdown(capture);
  assert.match(markdown, /server explicitly confirmed|no older history pages remain/i);
  assert.match(markdown, /## 0004 — ASSISTANT/);

  const json = JSON.parse(continuity.buildJson(capture));
  assert.equal(json.messages.length, 4);
  assert.equal(json.messages[0].attachments[0].filename, 'reference.png');

  const attachmentIndex = continuity.buildAttachmentIndex(capture);
  assert.match(attachmentIndex, /reference\.png/);
  assert.match(attachmentIndex, /requirements\.pdf/);
  assert.equal(continuity.collectAttachments(capture).length, 2, 'metadata and rendered placeholders must not double-count the same attachment');

  const parts = continuity.splitTranscript(capture, 64 * 1024);
  assert.ok(parts.length >= 1);
  assert.equal(parts.reduce((sum, part) => sum + part.messageCount, 0), capture.messageCount);
  assert.equal(parts[0].firstMessage, 1);
  assert.equal(parts.at(-1).lastMessage, capture.messageCount);

  const handoff = continuity.buildHandoff(capture, parts);
  assert.match(handoff, /not an AI-written semantic summary/i);
  assert.match(handoff, /Please continue with the complete continuity pack/);
  assert.match(handoff, /assistant completion claims/i);
  assert.match(handoff, /Recent approval \/ decision candidates/i);
  assert.match(handoff, /I approve this implementation/);

  const bundle = continuity.buildContinuityDocuments(capture, { partBytes: 64 * 1024 });
  assert.ok(bundle.files.some(file => file.name === 'FULL-ARCHIVE.md'));
  assert.ok(bundle.files.some(file => file.name === 'FULL-ARCHIVE.json'));
  assert.ok(bundle.files.some(file => file.name === 'AI-HANDOFF.md'));
  assert.ok(bundle.files.some(file => file.name === 'ATTACHMENTS-INDEX.md'));
  assert.ok(bundle.files.some(file => file.name.startsWith('TRANSCRIPT-PART-')));
  const manifest = JSON.parse(await continuity.buildManifest(capture, bundle.files, bundle));
  assert.equal(manifest.exporterVersion, '1.7.0');
  assert.equal(manifest.files.length, bundle.files.length);
  assert.ok(manifest.files.every(file => /^[a-f0-9]{64}$/.test(file.sha256)));
  assert.equal(manifest.handoff.semanticSummaryGenerated, false);
  assert.equal(manifest.conversation.attachmentReferenceCount, 2);

  const manyMessages = Array.from({ length: 9 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    messageId: `large-${index + 1}`,
    content: `Message ${index + 1}\n` + 'x'.repeat(12000)
  }));
  const largeCapture = { ...capture, messages: manyMessages, messageCount: manyMessages.length };
  const largeParts = continuity.splitTranscript(largeCapture, 64 * 1024);
  assert.ok(largeParts.length > 1, 'large transcript should be split into multiple parts');
  assert.equal(largeParts.reduce((sum, part) => sum + part.messageCount, 0), manyMessages.length);
  assert.equal(largeParts[0].firstMessage, 1);
  assert.equal(largeParts.at(-1).lastMessage, manyMessages.length);
  for (let index = 1; index < largeParts.length; index++) {
    assert.equal(largeParts[index].firstMessage, largeParts[index - 1].lastMessage + 1, 'part ranges must be contiguous');
  }

  assert.throws(() => continuity.buildContinuityDocuments({ captureCompleteness: 'partial', messages: [] }), /verified complete capture/);
  console.log('PASS: continuity pack documents, structured JSON, attachment index, message-boundary splitting, transparent AI handoff, SHA-256 manifest and incomplete-capture rejection.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

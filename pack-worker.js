importScripts('db.js', 'continuity.js', 'zip.js');
function safeFileBase(value) {
  return String(value || 'chatgpt-conversation').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 90) || 'chatgpt-conversation';
}
self.onmessage = async event => {
  const { importId, conversationId, format = 'pack' } = event.data || {};
  try {
    self.postMessage({ type: 'progress', stage: 'loading', message: 'Loading the locally imported conversation…' });
    const record = await TOMMYYDB.getImportedConversation(String(importId || ''), String(conversationId || ''));
    if (!record?.capture || record.capture.captureCompleteness !== 'complete') throw new Error('A valid imported conversation is required before creating downloads.');
    const capture = record.capture;
    const base = safeFileBase(capture.title);
    if (format === 'summary') {
      const preview = message => `${String(message.role || 'unknown').toUpperCase()}: ${String(message.content || '[Attachment or non-text message]').replace(/\s+/g, ' ').slice(0, 190)}`;
      self.postMessage({ type: 'summary', summary: { messageCount: capture.messageCount, userCount: capture.userCount, assistantCount: capture.assistantCount, toolCount: capture.toolCount, characterCount: capture.characterCount, pageCount: 1, firstPreview: preview(capture.messages[0]), lastPreview: preview(capture.messages[capture.messages.length - 1]), alternativeBranchNodeCount: capture.alternativeBranchNodeCount || 0 } });
      return;
    }
    if (format === 'markdown') {
      const content = TOMMYYContinuity.buildMarkdown(capture);
      self.postMessage({ type: 'complete', filename: `${base}-FULL-ARCHIVE.md`, blob: new Blob([content], { type: 'text/markdown;charset=utf-8' }), summary: { messageCount: capture.messageCount, characterCount: capture.characterCount } });
      return;
    }
    if (format === 'json') {
      const content = TOMMYYContinuity.buildJson(capture);
      self.postMessage({ type: 'complete', filename: `${base}-FULL-ARCHIVE.json`, blob: new Blob([content], { type: 'application/json;charset=utf-8' }), summary: { messageCount: capture.messageCount, characterCount: capture.characterCount } });
      return;
    }
    self.postMessage({ type: 'progress', stage: 'documents', message: 'Preparing Markdown, JSON, AI handoff and transcript parts…' });
    const bundle = TOMMYYContinuity.buildContinuityDocuments(capture);
    const manifest = await TOMMYYContinuity.buildManifest(capture, bundle.files, bundle);
    const entries = [...bundle.files, { name: 'MANIFEST.json', content: manifest }];
    const archive = await TOMMYYZip.createZip(entries, (done, total, name) => self.postMessage({ type: 'progress', stage: 'compress', done, total, filename: name, message: `Packaging ${done}/${total} · ${name}` }));
    self.postMessage({ type: 'complete', filename: `${base}-continuity-pack-v2.0.0.zip`, blob: archive.blob, summary: { messageCount: capture.messageCount, fileCount: entries.length, partCount: bundle.parts.length, attachmentCount: bundle.attachmentRecords.length, compression: archive.compression, archiveBytes: archive.blob.size } });
  } catch (error) { self.postMessage({ type: 'error', message: error?.message || String(error) }); }
};

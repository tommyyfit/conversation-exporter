importScripts('db.js', 'core.js', 'continuity.js', 'zip.js');

function safeFileBase(value) {
  return String(value || 'chatgpt-conversation')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || 'chatgpt-conversation';
}

async function buildCapture(conversationId) {
  const job = await TOMMYYDB.getJob(conversationId);
  if (!job || job.status !== 'complete' || job.hasPreviousPage !== false) {
    throw new Error('A verified complete capture is required before creating downloads.');
  }
  const pages = await TOMMYYDB.getPages(conversationId);
  if (!pages.length || pages.length !== job.pageCount) {
    throw new Error(`Saved page integrity check failed: expected ${job.pageCount} page(s), found ${pages.length}. Resume or recapture before downloading.`);
  }
  if (pages.some((page, index) => page.pageIndex !== index || !Array.isArray(page.messages))) {
    throw new Error('Saved history pages are missing, duplicated or out of order. No download was generated.');
  }

  const orderedPages = job.pageOrder === 'newest-first' ? [...pages].reverse() : pages;
  const rawMessages = orderedPages.flatMap(page => page.messages);
  const uniqueMessages = TOMMYYConversationCore.dedupeMessages(rawMessages);
  if (!uniqueMessages.length) throw new Error('The saved capture contains no exportable messages.');

  const capture = TOMMYYConversationCore.buildCapture(uniqueMessages, {
    title: job.title,
    url: job.url,
    conversationId: job.conversationId,
    pageCount: job.pageCount,
    captureMethod: job.captureMethod,
    completenessEvidence: job.completenessEvidence,
    exporterVersion: '1.7.0'
  });
  if (capture.captureCompleteness !== 'complete') throw new Error('The capture did not pass the completeness contract.');
  return { job, capture };
}

self.onmessage = async event => {
  const { conversationId, format = 'pack' } = event.data || {};
  try {
    self.postMessage({ type: 'progress', stage: 'loading', message: 'Loading saved conversation pages…' });
    const { job, capture } = await buildCapture(String(conversationId || ''));
    const base = safeFileBase(job.title);
    if (format === 'summary') {
      const first = capture.messages[0];
      const last = capture.messages[capture.messages.length - 1];
      const preview = message => `${String(message.role || 'unknown').toUpperCase()}: ${String(message.content || '[Attachment or non-text message]').replace(/\s+/g, ' ').slice(0, 190)}`;
      self.postMessage({
        type: 'summary',
        summary: {
          messageCount: capture.messageCount,
          userCount: capture.userCount,
          assistantCount: capture.assistantCount,
          toolCount: capture.toolCount,
          characterCount: capture.characterCount,
          pageCount: capture.pageCount,
          firstPreview: preview(first),
          lastPreview: preview(last)
        }
      });
      return;
    }
    if (format === 'markdown') {
      self.postMessage({ type: 'progress', stage: 'render', message: 'Rendering the complete Markdown transcript…' });
      const content = TOMMYYContinuity.buildMarkdown(capture);
      self.postMessage({
        type: 'complete',
        filename: `${base}-FULL-ARCHIVE.md`,
        blob: new Blob([content], { type: 'text/markdown;charset=utf-8' }),
        summary: { messageCount: capture.messageCount, characterCount: capture.characterCount }
      });
      return;
    }
    if (format === 'json') {
      self.postMessage({ type: 'progress', stage: 'render', message: 'Rendering the structured JSON archive…' });
      const content = TOMMYYContinuity.buildJson(capture);
      self.postMessage({
        type: 'complete',
        filename: `${base}-FULL-ARCHIVE.json`,
        blob: new Blob([content], { type: 'application/json;charset=utf-8' }),
        summary: { messageCount: capture.messageCount, characterCount: capture.characterCount }
      });
      return;
    }

    self.postMessage({ type: 'progress', stage: 'documents', message: 'Preparing archive, handoff, attachment index and transcript parts…' });
    const bundle = TOMMYYContinuity.buildContinuityDocuments(capture);
    const manifest = await TOMMYYContinuity.buildManifest(capture, bundle.files, bundle);
    const entries = [...bundle.files, { name: 'MANIFEST.json', content: manifest }];
    self.postMessage({ type: 'progress', stage: 'compress', message: `Compressing and verifying ${entries.length} files…` });
    const archive = await TOMMYYZip.createZip(entries, (done, total, name) => {
      self.postMessage({ type: 'progress', stage: 'compress', done, total, filename: name, message: `Compressing ${done}/${total} · ${name}` });
    });
    self.postMessage({
      type: 'complete',
      filename: `${base}-continuity-pack-v1.7.0.zip`,
      blob: archive.blob,
      summary: {
        messageCount: capture.messageCount,
        pageCount: capture.pageCount,
        fileCount: entries.length,
        partCount: bundle.parts.length,
        attachmentCount: bundle.attachmentRecords.length,
        compression: archive.compression,
        archiveBytes: archive.blob.size
      }
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  }
};

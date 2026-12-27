importScripts('db.js', 'core.js', 'zip-reader.js', 'importer.js');
self.onmessage = async event => {
  const { type, buffer, fileName } = event.data || {};
  if (type !== 'IMPORT') return;
  try {
    const result = await TOMMYYImporter.importZip(new Uint8Array(buffer), fileName, TOMMYYDB, progress => {
      self.postMessage({ type: 'progress', ...progress });
    });
    self.postMessage({
      type: 'complete',
      importId: result.importId,
      alreadyImported: result.alreadyImported,
      summary: {
        fileName: result.summary.fileName,
        conversationCount: result.summary.conversationCount,
        skippedCount: result.summary.skippedCount || 0,
        warningCount: result.summary.warningCount || 0,
        status: result.summary.status,
        archiveBytes: result.summary.archiveBytes
      },
      warnings: result.warnings || result.summary.warnings || []
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  }
};

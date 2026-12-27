(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.TOMMYYImporter = api;
})(globalThis, function () {
  'use strict';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const CONVERSATION_FILE = /(?:^|\/)conversations(?:[-_]\d+)?\.json$/i;

  async function sha256(bytes) {
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
    }
    if (typeof require === 'function') return require('node:crypto').createHash('sha256').update(Buffer.from(bytes)).digest('hex');
    throw new Error('SHA-256 is unavailable; the archive was not imported.');
  }
  function conversationsFromJson(value) {
    if (Array.isArray(value)) return value;
    if (value && Array.isArray(value.conversations)) return value.conversations;
    if (value && value.mapping && typeof value.mapping === 'object') return [value];
    throw new Error('The conversation JSON file does not contain a conversation array.');
  }
  function conversationIdOf(value, index) {
    const id = String(value?.id || value?.conversation_id || value?.conversationId || '').trim();
    if (!id) throw new Error(`Conversation ${index + 1} has no stable ID.`);
    return id;
  }
  function makeCapture(conversation, sourceFile, index) {
    const id = conversationIdOf(conversation, index);
    let rawMessages;
    let branchEvidence = 'official-export-message-array';
    let alternativeBranchNodeCount = 0;
    if (conversation.mapping && typeof conversation.mapping === 'object') {
      rawMessages = globalThis.TOMMYYConversationCore.resolveMappingBranch(conversation);
      branchEvidence = 'official-export-current-node-parent-chain-root';
      alternativeBranchNodeCount = Math.max(0, Object.keys(conversation.mapping).length - rawMessages.length);
    } else if (Array.isArray(conversation.messages)) {
      rawMessages = conversation.messages;
    } else {
      throw new Error(`Conversation ${id} has neither a mapping tree nor a messages array.`);
    }
    const title = String(conversation.title || 'Untitled conversation').trim() || 'Untitled conversation';
    const url = `https://chatgpt.com/c/${encodeURIComponent(id)}`;
    const capture = globalThis.TOMMYYConversationCore.buildCapture(rawMessages, {
      title,
      url,
      conversationId: id,
      pageCount: 1,
      captureMethod: `official-export-json:${sourceFile}`,
      captureSource: 'official-chatgpt-export-zip',
      completenessEvidence: branchEvidence,
      captureCompleteness: 'complete',
      exporterVersion: '2.0.0',
      sourceArchive: sourceFile,
      alternativeBranchNodeCount,
      captureScope: branchEvidence === 'official-export-current-node-parent-chain-root'
        ? 'The active current_node → parent chain from the user-supplied official ChatGPT export, followed to its root. Alternate branches are counted but not merged into the active transcript. Hidden system/developer instructions and private assistant reasoning are excluded; original attachment binaries are not embedded.'
        : 'Messages provided in the user-supplied official ChatGPT export JSON. Hidden system/developer instructions and private assistant reasoning are excluded; original attachment binaries are not embedded.'
    });
    capture.createdAt = globalThis.TOMMYYConversationCore.normaliseTimestamp(conversation.create_time ?? conversation.created_at) || '';
    capture.updatedAt = globalThis.TOMMYYConversationCore.normaliseTimestamp(conversation.update_time ?? conversation.updated_at) || '';
    capture.alternativeBranchNodeCount = alternativeBranchNodeCount;
    capture.sourceArchiveFile = sourceFile;
    return capture;
  }
  async function importZip(input, fileName, store, onProgress = () => {}) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < 22) throw new Error('The selected file is too small to be a valid ZIP archive.');
    if (bytes.length > 512 * 1024 * 1024) throw new Error('The selected ZIP exceeds the 512 MiB import safety limit.');
    const archiveHash = await sha256(bytes);
    const importId = archiveHash.slice(0, 32);
    const existing = await store.getImport(importId);
    if (existing?.status === 'complete') return { importId, alreadyImported: true, summary: existing };

    const entries = globalThis.TOMMYYZipReader.listEntries(bytes);
    const jsonEntries = entries.filter(entry => CONVERSATION_FILE.test(entry.name));
    if (!jsonEntries.length) throw new Error('No conversations.json or numbered conversations-000.json file was found in this ZIP. Select the original ChatGPT data export ZIP.');

    const prior = await store.listImportedConversations(importId);
    const importedIds = new Set(prior.map(item => item.conversationId));
    const now = new Date().toISOString();
    const importRecord = {
      id: importId,
      fileName: String(fileName || 'chatgpt-export.zip').slice(0, 240),
      archiveBytes: bytes.length,
      archiveSha256: archiveHash,
      status: 'importing',
      conversationFileCount: jsonEntries.length,
      conversationCount: prior.length,
      processedCount: prior.length,
      skippedCount: 0,
      warningCount: 0,
      startedAt: existing?.startedAt || now,
      updatedAt: now,
      error: ''
    };
    await store.putImport(importRecord);
    const warnings = [];
    let discovered = prior.length;
    let skipped = 0;
    let fileIndex = 0;
    try {
      for (const entry of jsonEntries) {
        fileIndex++;
        onProgress({ stage: 'reading', fileIndex, fileCount: jsonEntries.length, fileName: entry.name, processed: discovered, total: null, message: `Reading ${entry.name}` });
        const raw = await globalThis.TOMMYYZipReader.extractEntry(bytes, entry);
        let parsed;
        try { parsed = JSON.parse(decoder.decode(raw)); }
        catch (error) { throw new Error(`Could not parse ${entry.name}: ${error.message}`); }
        const conversations = conversationsFromJson(parsed);
        for (let index = 0; index < conversations.length; index++) {
          const conversation = conversations[index];
          let id;
          try { id = conversationIdOf(conversation, index); }
          catch (error) { skipped++; warnings.push(`${entry.name}: ${error.message}`); continue; }
          if (importedIds.has(id)) continue;
          let record;
          try {
            const capture = makeCapture(conversation, entry.name, index);
            record = {
              key: `${importId}::${id}`,
              importId,
              conversationId: id,
              title: capture.title,
              createdAt: capture.createdAt,
              updatedAt: capture.updatedAt,
              messageCount: capture.messageCount,
              userCount: capture.userCount,
              assistantCount: capture.assistantCount,
              toolCount: capture.toolCount,
              capture
            };
          } catch (error) {
            skipped++;
            warnings.push(`${entry.name} · ${id}: ${error.message}`);
            continue;
          }
          // Storage failures are not malformed conversations: stop and preserve the
          // partial import so selecting the same ZIP can resume without data loss.
          await store.putImportedConversation(record);
          importedIds.add(id);
          discovered++;
          await store.updateImport(importId, {
            status: 'importing',
            conversationCount: discovered,
            processedCount: discovered + skipped,
            skippedCount: skipped,
            warningCount: warnings.length,
            updatedAt: new Date().toISOString()
          });
          onProgress({ stage: 'processing', fileIndex, fileCount: jsonEntries.length, fileName: entry.name, processed: discovered + skipped, total: null, message: `Imported ${discovered} conversations` });
        }
      }
      if (!discovered) throw new Error('The export contained no conversations that could be reconstructed.');
      const completed = {
        status: warnings.length ? 'complete_with_warnings' : 'complete',
        conversationCount: discovered,
        processedCount: discovered + skipped,
        skippedCount: skipped,
        warningCount: warnings.length,
        warnings: warnings.slice(0, 100),
        updatedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        error: ''
      };
      await store.updateImport(importId, completed);
      return { importId, alreadyImported: false, summary: { ...importRecord, ...completed }, warnings };
    } catch (error) {
      await store.updateImport(importId, {
        status: 'paused',
        conversationCount: discovered,
        processedCount: discovered + skipped,
        skippedCount: skipped,
        warningCount: warnings.length,
        warnings: warnings.slice(0, 100),
        error: String(error?.message || error).slice(0, 1200),
        updatedAt: new Date().toISOString()
      }).catch(() => {});
      throw error;
    }
  }
  return { conversationsFromJson, makeCapture, importZip, CONVERSATION_FILE };
});

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYConversationCore = api;
})(globalThis, function () {
  'use strict';

  const HIDDEN_CHANNELS = new Set(['analysis', 'justify', 'confidence', 'delegate_summary', 'juicepred', 'critic', 'notification', 'complete']);
  const TOOL_ROLES = new Set(['tool', 'browser', 'python', 'computer']);
  const HIDDEN_MESSAGE_TYPES = new Set(['model_editable_context', 'user_editable_context', 'system', 'developer']);
  const ACCEPTED_ROLES = new Set(['user', 'assistant', ...TOOL_ROLES]);
  const asString = value => typeof value === 'string' ? value : '';

  function normaliseTimestamp(value) {
    if (value === null || value === undefined || value === '') return undefined;
    const number = typeof value === 'number' ? value : Number.NaN;
    const date = Number.isFinite(number) ? new Date(number < 100000000000 ? number * 1000 : number) : new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  function channelOf(message) {
    return String(message?.metadata?.channel || message?.channel || message?.metadata?.message_type || '').toLowerCase();
  }
  function classifyAttachment(part) {
    if (!part || typeof part !== 'object') return null;
    const type = String(part.content_type || part.mime_type || part.type || '').toLowerCase();
    const filename = asString(part.filename || part.file_name || part.name || part.title).trim();
    const hasPointer = Boolean(part.asset_pointer || part.file_id || part.fileId || part.audio || part.video);
    let kind = '';
    if (type.includes('image') || part.asset_pointer || part.image_url || part.image) kind = 'image';
    else if (type.includes('audio') || part.audio) kind = 'audio';
    else if (type.includes('video') || part.video) kind = 'video';
    else if (type.includes('file') || part.file_id || part.fileId || part.file_name || part.filename || part.name) kind = 'file';
    if (!kind && !hasPointer) return null;
    return { kind: kind || 'file', ...(filename ? { filename } : {}), ...(type ? { contentType: type } : {}) };
  }
  function extractAttachmentMetadata(message) {
    const found = [], seen = new Set();
    const add = value => {
      const item = classifyAttachment(value);
      if (!item) return;
      const key = `${item.kind}|${item.filename || ''}|${item.contentType || ''}`;
      if (!seen.has(key)) { seen.add(key); found.push(item); }
    };
    const walk = value => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) { value.forEach(walk); return; }
      add(value);
      if (Array.isArray(value.parts)) value.parts.forEach(walk);
      if (Array.isArray(value.content)) value.content.forEach(walk);
    };
    walk(message?.content?.parts || message?.content);
    walk(message?.metadata?.attachments);
    walk(message?.attachments);
    return found;
  }
  function attachmentLabel(part) {
    const filename = asString(part?.filename || part?.file_name || part?.name || part?.title).trim();
    const type = String(part?.content_type || part?.mime_type || part?.type || '').toLowerCase();
    const kind = type.includes('image') || part?.asset_pointer || part?.image_url || part?.image ? 'Image'
      : type.includes('audio') || part?.audio ? 'Audio'
      : type.includes('video') || part?.video ? 'Video' : 'File';
    return filename ? `[${kind} attachment: ${filename}; original binary is not embedded.]` : `[${kind} attachment; original binary is not embedded.]`;
  }
  function partToText(part) {
    if (typeof part === 'string') return part;
    if (!part || typeof part !== 'object') return '';
    if (typeof part.text === 'string') return part.text;
    if (typeof part.transcript === 'string') return part.transcript;
    if (typeof part.content === 'string') return part.content;
    if (Array.isArray(part.parts)) return part.parts.map(partToText).filter(Boolean).join('\n\n');
    if (classifyAttachment(part)) return attachmentLabel(part);
    return '';
  }
  function extractMessageText(message) {
    const content = message?.content, pieces = [];
    if (Array.isArray(content?.parts)) content.parts.forEach(part => { const value = partToText(part); if (value) pieces.push(value); });
    else if (Array.isArray(content)) content.forEach(part => { const value = partToText(part); if (value) pieces.push(value); });
    else if (typeof content?.text === 'string') pieces.push(content.text);
    else if (typeof content === 'string') pieces.push(content);
    else if (content && typeof content === 'object') { const value = partToText(content); if (value) pieces.push(value); }
    if (Array.isArray(message?.metadata?.attachments)) {
      for (const attachment of message.metadata.attachments) {
        const item = classifyAttachment(attachment);
        if (!item) continue;
        const marker = attachmentLabel(attachment);
        if (!pieces.includes(marker)) pieces.push(marker);
      }
    }
    return pieces.map(value => String(value).replace(/\u0000/g, '').trim()).filter(Boolean).join('\n\n').trim();
  }
  function normaliseMessage(message) {
    if (!message || typeof message !== 'object') return null;
    const metadata = message.metadata && typeof message.metadata === 'object' ? message.metadata : {};
    const roleRaw = String(message.author?.role || message.role || message.sender?.role || '').toLowerCase();
    const channel = channelOf(message);
    const messageType = String(metadata.message_type || metadata.type || '').toLowerCase();
    if (!ACCEPTED_ROLES.has(roleRaw)) return null;
    if (HIDDEN_MESSAGE_TYPES.has(messageType)) return null;
    if (metadata.is_visually_hidden_from_conversation === true || metadata.is_visually_hidden_from_conversation === 'true') return null;
    if (metadata.is_hidden === true || metadata.is_hidden_from_user === true) return null;
    if (roleRaw === 'assistant' && HIDDEN_CHANNELS.has(channel)) return null;
    const recipient = String(message.recipient || metadata.recipient || '').trim();
    if (roleRaw === 'assistant' && recipient && recipient !== 'all') return null;
    const content = extractMessageText(message);
    if (!content) return null;
    const role = TOOL_ROLES.has(roleRaw) ? 'tool' : roleRaw;
    const attachments = extractAttachmentMetadata(message);
    const toolName = role === 'tool' ? (asString(message.author?.name || message.name || roleRaw) || roleRaw) : undefined;
    const timestamp = normaliseTimestamp(message.create_time ?? message.created_at ?? message.timestamp);
    return {
      role,
      ...(toolName ? { toolName } : {}),
      content,
      ...(message.id ? { messageId: String(message.id) } : {}),
      ...(timestamp ? { createdAt: timestamp } : {}),
      ...(channel && !HIDDEN_CHANNELS.has(channel) ? { channel } : {}),
      ...(message.author?.name ? { authorName: String(message.author.name) } : {}),
      ...(attachments.length ? { attachments } : {})
    };
  }
  function resolveMappingBranch(conversation) {
    const mapping = conversation?.mapping || conversation?.conversation?.mapping;
    const currentNodeId = conversation?.current_node || conversation?.currentNode || conversation?.conversation?.current_node;
    if (!mapping || typeof mapping !== 'object' || !currentNodeId || !mapping[currentNodeId]) throw new Error('The official export record does not contain a valid message mapping and current_node.');
    const reverse = [], seen = new Set();
    let nodeId = currentNodeId, reachedRoot = false;
    while (nodeId) {
      if (seen.has(nodeId)) throw new Error('The active branch contains a parent cycle.');
      seen.add(nodeId);
      const node = mapping[nodeId];
      if (!node) throw new Error('The active branch references a missing parent node.');
      reverse.push(node);
      const parentId = node.parent || null;
      if (!parentId) { reachedRoot = true; break; }
      if (!mapping[parentId]) throw new Error('The active branch references a missing parent and does not reach its root.');
      nodeId = parentId;
    }
    if (!reachedRoot) throw new Error('Could not prove that the active branch reaches its root.');
    reverse.reverse();
    return reverse.map(node => {
      if (!node?.message) return null;
      if (!node.metadata || typeof node.metadata !== 'object') return node.message;
      return { ...node.message, metadata: { ...node.metadata, ...(node.message.metadata || {}) } };
    }).filter(Boolean);
  }
  function messageAttachmentItems(message) {
    const items = new Map();
    for (const attachment of message?.attachments || []) {
      const kind = String(attachment.kind || 'file').toLowerCase(), filename = asString(attachment.filename).trim();
      items.set(`${kind}|${filename}`, { kind, filename, contentType: attachment.contentType || '' });
    }
    const pattern = /\[(Image|Audio|Video|File) attachment(?:\s*:\s*([^;\]]+))?[^\]]*\]/gi;
    let match;
    while ((match = pattern.exec(String(message?.content || ''))) !== null) {
      const kind = match[1].toLowerCase(), filename = asString(match[2]).trim(), key = `${kind}|${filename}`;
      if (!items.has(key)) items.set(key, { kind, filename, contentType: '' });
    }
    return [...items.values()];
  }
  function dedupeMessages(messages) {
    const seen = new Set(), result = [];
    for (const message of messages || []) {
      const id = message?.id || message?.messageId;
      if (id && seen.has(String(id))) continue;
      if (id) seen.add(String(id));
      result.push(message);
    }
    return result;
  }
  function buildCapture(rawMessages, meta = {}) {
    const messages = [], raw = Array.isArray(rawMessages) ? rawMessages : [];
    let excludedCount = 0;
    for (const item of raw) { const normalised = normaliseMessage(item); if (normalised) messages.push(normalised); else excludedCount++; }
    if (!messages.length) throw new Error('The selected export record contains no visible messages that can be archived.');
    const userCount = messages.filter(message => message.role === 'user').length;
    const assistantCount = messages.filter(message => message.role === 'assistant').length;
    const toolCount = messages.filter(message => message.role === 'tool').length;
    const characterCount = messages.reduce((total, message) => total + message.content.length, 0);
    const attachments = messages.flatMap(message => messageAttachmentItems(message));
    return {
      schema: 'tommyy.conversation-export.v2',
      exporterVersion: meta.exporterVersion || '2.0.0',
      title: String(meta.title || 'ChatGPT conversation').trim(),
      url: meta.url || '',
      conversationId: meta.conversationId || '',
      exportedAt: new Date().toISOString(),
      captureSource: meta.captureSource || 'official-chatgpt-export-zip',
      captureMethod: meta.captureMethod || 'official-export-json',
      completenessEvidence: meta.completenessEvidence || 'official-export-current-node-parent-chain-root',
      captureCompleteness: meta.captureCompleteness || 'complete',
      captureScope: meta.captureScope || 'Active current_node parent chain from the user-supplied official ChatGPT export, followed to its root.',
      sourceArchive: meta.sourceArchive || '',
      pageCount: 1,
      rawMessageCount: raw.length,
      excludedMessageCount: excludedCount,
      messageCount: messages.length,
      userCount,
      assistantCount,
      toolCount,
      unknownRoleCount: 0,
      characterCount,
      attachmentCount: attachments.length,
      attachmentCounts: attachments.reduce((counts, item) => { counts[item.kind] = (counts[item.kind] || 0) + 1; return counts; }, {}),
      alternativeBranchNodeCount: Number(meta.alternativeBranchNodeCount || 0),
      warnings: [],
      messages
    };
  }
  return { normaliseTimestamp, extractMessageText, extractAttachmentMetadata, messageAttachmentItems, normaliseMessage, resolveMappingBranch, dedupeMessages, buildCapture };
});

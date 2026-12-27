(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYConversationCore = api;
})(globalThis, function () {
  'use strict';

  const HIDDEN_CHANNELS = new Set([
    'analysis', 'justify', 'confidence', 'delegate_summary',
    'juicepred', 'critic', 'notification', 'complete'
  ]);
  const TOOL_ROLES = new Set(['tool', 'browser', 'python', 'computer']);
  const HIDDEN_MESSAGE_TYPES = new Set(['model_editable_context', 'user_editable_context', 'system', 'developer']);
  const ACCEPTED_ROLES = new Set(['user', 'assistant', ...TOOL_ROLES]);

  function asString(value) {
    return typeof value === 'string' ? value : '';
  }

  function normaliseTimestamp(value) {
    if (value === null || value === undefined || value === '') return undefined;
    const number = typeof value === 'number' ? value : Number.NaN;
    const date = Number.isFinite(number)
      ? new Date(number < 100000000000 ? number * 1000 : number)
      : new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }

  function channelOf(message) {
    return String(
      message?.metadata?.channel ||
      message?.channel ||
      message?.metadata?.message_type ||
      ''
    ).toLowerCase();
  }

  function attachmentLabel(part) {
    const filename = asString(part?.filename || part?.file_name || part?.name || part?.title).trim();
    if (part?.content_type === 'image' || part?.content_type === 'image_asset_pointer' || part?.asset_pointer) {
      return filename
        ? `[Image attachment: ${filename}; image data is not embedded.]`
        : '[Image attachment; image data is not embedded.]';
    }
    if (part?.content_type === 'audio' || part?.content_type === 'audio_asset_pointer' || part?.audio) {
      return '[Audio attachment; audio data is not embedded.]';
    }
    if (part?.content_type === 'video' || part?.video) {
      return '[Video attachment; video data is not embedded.]';
    }
    if (part?.file_id || part?.file_name || part?.filename || part?.name) {
      return filename
        ? `[File attachment: ${filename}; file contents are not embedded.]`
        : '[File attachment; file contents are not embedded.]';
    }
    return '';
  }

  function classifyAttachment(part) {
    if (!part || typeof part !== 'object') return null;
    const contentType = String(part.content_type || part.mime_type || part.type || '').toLowerCase();
    const filename = asString(part.filename || part.file_name || part.name || part.title).trim();
    const hasPointer = Boolean(part.asset_pointer || part.file_id || part.fileId || part.audio || part.video);
    let kind = '';
    if (contentType.includes('image') || part.asset_pointer || part.image_url || part.image) kind = 'image';
    else if (contentType.includes('audio') || part.audio) kind = 'audio';
    else if (contentType.includes('video') || part.video) kind = 'video';
    else if (contentType.includes('file') || part.file_id || part.fileId || part.file_name || part.filename || part.name) kind = 'file';
    if (!kind && !hasPointer) return null;
    return {
      kind: kind || 'file',
      ...(filename ? { filename } : {}),
      ...(contentType ? { contentType } : {})
    };
  }

  function extractAttachmentMetadata(message) {
    const found = [];
    const seen = new Set();
    const add = value => {
      const item = classifyAttachment(value);
      if (!item) return;
      const key = `${item.kind}|${item.filename || ''}|${item.contentType || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      found.push(item);
    };
    const walk = value => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }
      add(value);
      if (Array.isArray(value.parts)) value.parts.forEach(walk);
      if (Array.isArray(value.content)) value.content.forEach(walk);
    };
    walk(message?.content?.parts || message?.content);
    walk(message?.metadata?.attachments);
    walk(message?.attachments);
    return found;
  }

  function partToText(part) {
    if (typeof part === 'string') return part;
    if (!part || typeof part !== 'object') return '';
    if (typeof part.text === 'string') return part.text;
    if (typeof part.transcript === 'string') return part.transcript;
    if (typeof part.content === 'string') return part.content;
    if (Array.isArray(part.parts)) return part.parts.map(partToText).filter(Boolean).join('\n\n');
    return attachmentLabel(part);
  }

  function extractMessageText(message) {
    const content = message?.content;
    const pieces = [];
    if (Array.isArray(content?.parts)) {
      for (const part of content.parts) {
        const value = partToText(part);
        if (value) pieces.push(value);
      }
    } else if (Array.isArray(content)) {
      for (const part of content) {
        const value = partToText(part);
        if (value) pieces.push(value);
      }
    } else if (typeof content?.text === 'string') {
      pieces.push(content.text);
    } else if (typeof content === 'string') {
      pieces.push(content);
    } else if (content && typeof content === 'object') {
      const fallback = partToText(content);
      if (fallback) pieces.push(fallback);
    }

    const attachments = message?.metadata?.attachments;
    if (Array.isArray(attachments)) {
      for (const attachment of attachments) {
        const kind = classifyAttachment(attachment)?.kind || 'file';
        const name = asString(attachment?.name || attachment?.filename || attachment?.file_name).trim();
        const label = kind === 'image' ? 'Image' : kind === 'audio' ? 'Audio' : kind === 'video' ? 'Video' : 'File';
        const marker = name
          ? `[${label} attachment: ${name}; ${label.toLowerCase()} data is not embedded.]`
          : `[${label} attachment; ${label.toLowerCase()} data is not embedded.]`;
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
    const toolName = role === 'tool'
      ? asString(message.author?.name || message.name || roleRaw) || roleRaw
      : undefined;

    return {
      role,
      ...(toolName ? { toolName } : {}),
      content,
      ...(message.id ? { messageId: String(message.id) } : {}),
      ...(normaliseTimestamp(message.create_time ?? message.created_at ?? message.timestamp)
        ? { createdAt: normaliseTimestamp(message.create_time ?? message.created_at ?? message.timestamp) }
        : {}),
      ...(channel && !HIDDEN_CHANNELS.has(channel) ? { channel } : {}),
      ...(message.author?.name ? { authorName: String(message.author.name) } : {}),
      ...(attachments.length ? { attachments } : {})
    };
  }

  function resolveMappingBranch(conversation) {
    const mapping = conversation?.mapping || conversation?.conversation?.mapping;
    const currentNodeId = conversation?.current_node || conversation?.currentNode || conversation?.conversation?.current_node;
    if (!mapping || typeof mapping !== 'object' || !currentNodeId || !mapping[currentNodeId]) {
      throw new Error('Legacy conversation response did not contain a valid message map and current_node.');
    }

    const reverse = [];
    const seen = new Set();
    let nodeId = currentNodeId;
    let reachedRoot = false;

    while (nodeId) {
      if (seen.has(nodeId)) throw new Error('The active conversation branch contains a parent cycle; export stopped to avoid an incomplete transcript.');
      seen.add(nodeId);
      const node = mapping[nodeId];
      if (!node) throw new Error('The active conversation branch references a missing parent node; export stopped.');
      reverse.push(node);
      const parentId = node.parent || null;
      if (!parentId) {
        reachedRoot = true;
        break;
      }
      if (!mapping[parentId]) throw new Error('The active conversation branch does not reach its root; export stopped.');
      nodeId = parentId;
    }

    if (!reachedRoot) throw new Error('Could not prove that the selected conversation branch reaches its root.');
    reverse.reverse();
    return reverse.map(node => {
      if (!node?.message) return null;
      if (!node.metadata || typeof node.metadata !== 'object') return node.message;
      return {
        ...node.message,
        metadata: { ...node.metadata, ...(node.message.metadata || {}) }
      };
    }).filter(Boolean);
  }

  function messageAttachmentItems(message) {
    const items = new Map();
    for (const attachment of message?.attachments || []) {
      const kind = String(attachment.kind || 'file').toLowerCase();
      const filename = asString(attachment.filename).trim();
      items.set(`${kind}|${filename}`, { kind, filename, contentType: attachment.contentType || '' });
    }
    const pattern = /\[(Image|Audio|Video|File) attachment(?:\s*:\s*([^;\]]+))?[^\]]*\]/gi;
    let match;
    while ((match = pattern.exec(String(message?.content || ''))) !== null) {
      const kind = match[1].toLowerCase();
      const filename = asString(match[2]).trim();
      const key = `${kind}|${filename}`;
      if (!items.has(key)) items.set(key, { kind, filename, contentType: '' });
    }
    return [...items.values()];
  }

  function dedupeMessages(messages) {
    const seen = new Set();
    const result = [];
    for (const message of messages) {
      const id = message?.id || message?.messageId;
      if (id) {
        const key = String(id);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      result.push(message);
    }
    return result;
  }


  async function collectPaginatedMessages(firstPage, fetchOlderPage, onProgress, maxPages = 1000) {
    if (!firstPage || !Array.isArray(firstPage.messages)) {
      throw new Error('The first history page did not contain a messages array.');
    }
    let info = firstPage.page_info || firstPage.pageInfo || null;
    if (!info || typeof info.has_previous_page !== 'boolean') {
      throw new Error('ChatGPT did not provide verifiable pagination metadata.');
    }

    let allMessages = [...firstPage.messages];
    let pageCount = 1;
    const seenCursors = new Set();

    while (info.has_previous_page === true) {
      if (pageCount >= maxPages) {
        throw new Error(`Safety stop: more than ${maxPages} history pages. The export was not marked complete.`);
      }
      const cursor = info.start_cursor;
      if (typeof cursor !== 'string' || !cursor) {
        throw new Error('ChatGPT says older messages exist but supplied no start_cursor. Export stopped as incomplete.');
      }
      if (seenCursors.has(cursor)) {
        throw new Error('ChatGPT repeated a pagination cursor. Export stopped to prevent duplicate or incomplete history.');
      }
      seenCursors.add(cursor);
      if (typeof onProgress === 'function') onProgress(pageCount + 1);

      const older = await fetchOlderPage(cursor, pageCount + 1);
      if (!older || !Array.isArray(older.messages)) {
        throw new Error('An older-history response did not contain a messages array.');
      }
      if (!older.messages.length) {
        throw new Error('ChatGPT returned an empty older-history page while claiming more history exists.');
      }
      allMessages = [...older.messages, ...allMessages];
      pageCount++;
      info = older.page_info || older.pageInfo || null;
      if (!info || typeof info.has_previous_page !== 'boolean') {
        throw new Error('An older-history page omitted pagination metadata. Export stopped as incomplete.');
      }
    }

    if (info.has_previous_page !== false) {
      throw new Error('ChatGPT did not confirm that the oldest page was reached.');
    }
    const messages = dedupeMessages(allMessages);
    if (!messages.length) throw new Error('ChatGPT returned an empty conversation.');
    return { messages, pageCount, firstPage };
  }

  function buildCapture(rawMessages, meta) {
    const messages = [];
    let excludedCount = 0;
    for (const raw of rawMessages) {
      const normalised = normaliseMessage(raw);
      if (normalised) messages.push(normalised);
      else excludedCount++;
    }
    if (!messages.length) throw new Error('The server returned no exportable user-visible conversation messages.');

    const userCount = messages.filter(message => message.role === 'user').length;
    const assistantCount = messages.filter(message => message.role === 'assistant').length;
    const toolCount = messages.filter(message => message.role === 'tool').length;
    const characterCount = messages.reduce((total, message) => total + message.content.length, 0);

    return {
      schema: 'tommyy.chatgpt-conversation-export.v6',
      exporterVersion: meta.exporterVersion || '1.7.0',
      title: String(meta.title || 'ChatGPT conversation').trim(),
      url: meta.url || '',
      conversationId: meta.conversationId || '',
      exportedAt: new Date().toISOString(),
      captureSource: 'chatgpt-authenticated-conversation-api',
      captureMethod: meta.captureMethod,
      completenessEvidence: meta.completenessEvidence || 'verified-by-capture-method',
      captureCompleteness: 'complete',
      captureScope: 'Complete server-retrieved active conversation branch. Private system/developer instructions and hidden assistant reasoning are excluded. Attachment binaries are not embedded; visible attachment placeholders and names are retained where available.',
      pageCount: meta.pageCount || 1,
      rawMessageCount: rawMessages.length,
      excludedMessageCount: excludedCount,
      messageCount: messages.length,
      userCount,
      assistantCount,
      toolCount,
      unknownRoleCount: 0,
      characterCount,
      attachmentCount: messages.reduce((total, message) => total + messageAttachmentItems(message).length, 0),
      attachmentCounts: messages.reduce((counts, message) => {
        for (const attachment of messageAttachmentItems(message)) counts[attachment.kind] = (counts[attachment.kind] || 0) + 1;
        return counts;
      }, {}),
      warnings: [],
      messages
    };
  }

  return {
    normaliseTimestamp,
    extractMessageText,
    extractAttachmentMetadata,
    messageAttachmentItems,
    normaliseMessage,
    resolveMappingBranch,
    dedupeMessages,
    collectPaginatedMessages,
    buildCapture
  };
});

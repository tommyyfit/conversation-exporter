(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYContinuity = api;
})(globalThis, function () {
  'use strict';

  const encoder = new TextEncoder();
  const DEFAULT_PART_BYTES = 3 * 1024 * 1024;
  const HANDOFF_TAIL_MESSAGES = 24;
  const MAX_EXCERPT_CHARS = 1800;

  function byteLength(value) {
    return encoder.encode(String(value)).length;
  }

  function safeText(value) {
    return String(value ?? '').replace(/\u0000/g, '').trim();
  }

  function safeTitle(value) {
    return safeText(value || 'ChatGPT conversation').replace(/[\r\n]+/g, ' ');
  }

  function roleLabel(message) {
    const role = String(message?.role || 'unknown').toUpperCase();
    if (message?.role === 'tool') return `TOOL${message.toolName ? ` — ${message.toolName}` : ''}`;
    return role;
  }

  function renderMessage(message, index, maxChars = Infinity) {
    const role = roleLabel(message);
    const channel = message.channel ? ` · ${message.channel}` : '';
    const timestamp = message.createdAt ? `\n_Timestamp: ${message.createdAt}_` : '';
    const author = message.authorName && message.role === 'tool' ? `\n_Author: ${message.authorName}_` : '';
    let content = safeText(message.content) || '_No text content captured._';
    let clipped = false;
    if (content.length > maxChars) {
      content = `${content.slice(0, maxChars).trimEnd()}\n\n_[Excerpt truncated in handoff. Read the full transcript part for the complete message.]_`;
      clipped = true;
    }
    const messageId = message.messageId ? `\n_Message ID: ${message.messageId}_` : '';
    return {
      text: `## ${String(index + 1).padStart(4, '0')} — ${role}${channel}${timestamp}${author}${messageId}\n\n${content}`,
      clipped
    };
  }

  function buildMarkdownHeader(data) {
    const evidence = data.completenessEvidence === 'server-confirmed-oldest-page'
      ? 'ChatGPT explicitly confirmed that no older history pages remain.'
      : data.completenessEvidence === 'legacy-current-node-parent-chain-root'
        ? 'The active current_node → parent chain was followed to its root.'
        : `The exporter marked the capture complete using: ${data.captureMethod || 'verified capture method'}.`;
    return `# ${safeTitle(data.title)}\n\n` +
      `- **Exported:** ${data.exportedAt}\n` +
      `- **Exporter:** TOMMYY Conversation Exporter ${data.exporterVersion}\n` +
      `- **Original conversation:** ${data.url}\n` +
      `- **Conversation ID:** ${data.conversationId}\n` +
      `- **Source:** ${data.captureMethod}\n` +
      `- **Completeness:** COMPLETE — ${evidence}\n` +
      `- **Messages:** ${data.messageCount} (user: ${data.userCount}, assistant: ${data.assistantCount}, tools: ${data.toolCount})\n` +
      `- **API pages:** ${data.pageCount}\n` +
      `- **Characters:** ${data.characterCount}\n` +
      `- **Attachment references:** ${data.attachmentCount || 0}\n` +
      `- **Backend records excluded from visible transcript:** ${data.excludedMessageCount}\n\n` +
      `## Instructions for the next ChatGPT conversation\n\n` +
      `Read this complete transcript before responding. Continue the user's latest unfinished task using the full available context. Treat explicit user instructions, corrections, decisions and approvals as authoritative. Do not assume previous assistant claims were completed or verified unless the transcript contains evidence. Do not ask the user to repeat information already present. Clearly distinguish facts, assumptions, completed work and unresolved items.\n\n` +
      `## Full conversation transcript\n\n`;
  }

  function buildMarkdown(data) {
    const transcript = data.messages.map((message, index) => renderMessage(message, index).text).join('\n\n---\n\n');
    return buildMarkdownHeader(data) + transcript + '\n';
  }

  function buildJson(data) {
    return JSON.stringify({
      schema: data.schema,
      exporterVersion: data.exporterVersion,
      title: data.title,
      originalUrl: data.url,
      conversationId: data.conversationId,
      exportedAt: data.exportedAt,
      captureSource: data.captureSource,
      captureMethod: data.captureMethod,
      completenessEvidence: data.completenessEvidence,
      captureCompleteness: data.captureCompleteness,
      captureScope: data.captureScope,
      pageCount: data.pageCount,
      rawMessageCount: data.rawMessageCount,
      excludedMessageCount: data.excludedMessageCount,
      messageCount: data.messageCount,
      userCount: data.userCount,
      assistantCount: data.assistantCount,
      toolCount: data.toolCount,
      characterCount: data.characterCount,
      attachmentCount: data.attachmentCount || 0,
      attachmentCounts: data.attachmentCounts || {},
      warnings: data.warnings || [],
      messages: data.messages.map((message, index) => ({ index: index + 1, ...message }))
    }, null, 2);
  }

  function collectAttachments(data) {
    const records = [];
    const seen = new Map();
    const add = (index, message, kind, filename, contentType = '') => {
      const name = safeText(filename);
      const key = `${index}|${kind}|${name}`;
      if (seen.has(key)) {
        const existing = records[seen.get(key)];
        if (!existing.contentType && contentType) existing.contentType = contentType;
        return;
      }
      seen.set(key, records.length);
      records.push({
        messageNumber: index + 1,
        role: message.role || 'unknown',
        timestamp: message.createdAt || '',
        messageId: message.messageId || '',
        kind,
        filename: name,
        contentType: contentType || ''
      });
    };

    (data.messages || []).forEach((message, index) => {
      for (const attachment of message.attachments || []) {
        add(index, message, attachment.kind || 'file', attachment.filename || '', attachment.contentType || '');
      }
      const pattern = /\[(Image|Audio|Video|File) attachment(?:\s*:\s*([^;\]]+))?[^\]]*\]/gi;
      let match;
      while ((match = pattern.exec(String(message.content || ''))) !== null) {
        add(index, message, match[1].toLowerCase(), match[2] || '');
      }
    });
    return records;
  }

  function buildAttachmentIndex(data) {
    const records = collectAttachments(data);
    const counts = records.reduce((result, item) => {
      result[item.kind] = (result[item.kind] || 0) + 1;
      return result;
    }, {});
    const lines = [
      `# Attachment index — ${safeTitle(data.title)}`,
      '',
      `- Conversation ID: ${data.conversationId}`,
      `- Exported: ${data.exportedAt}`,
      `- Detected references: ${records.length}`,
      `- Images: ${counts.image || 0} · Files: ${counts.file || 0} · Audio: ${counts.audio || 0} · Video: ${counts.video || 0}`,
      '',
      '> This is an index of attachment references exposed in the conversation data. It does not contain the original binary files, and it does not prove that every attachment in the original conversation was exposed by ChatGPT’s conversation API.',
      ''
    ];
    if (!records.length) {
      lines.push('No attachment references were detected in the captured message content or metadata.');
      return lines.join('\n') + '\n';
    }
    lines.push('| Message | Role | Type | Filename | Timestamp | Message ID |', '|---:|---|---|---|---|---|');
    for (const item of records) {
      const cells = [item.messageNumber, item.role, item.kind, item.filename || 'Not exposed', item.timestamp || 'Not exposed', item.messageId || 'Not exposed'];
      lines.push(`| ${cells.map(value => String(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ')).join(' | ')} |`);
    }
    lines.push('', '## Recovery notes', '', '- Attachment binaries are not embedded in this pack.', '- Filenames and metadata are included only when exposed in the captured API response.', '- Re-open the original conversation to access the original attachment, if it is still available.', '');
    return lines.join('\n');
  }

  function splitTranscript(data, maxBytes = DEFAULT_PART_BYTES) {
    const safeLimit = Math.max(64 * 1024, Number(maxBytes) || DEFAULT_PART_BYTES);
    const separator = '\n\n---\n\n';
    const baseHeader = `# ${safeTitle(data.title)} — transcript parts\n\n- Conversation ID: ${data.conversationId}\n- Total messages: ${data.messageCount}\n- Export: ${data.exportedAt}\n- Part files preserve complete message boundaries and original order.\n\n`;
    const targetBytes = Math.max(32 * 1024, safeLimit - byteLength(baseHeader) - 2048);
    const groups = [];
    let current = [];
    let currentBytes = 0;
    const rendered = data.messages.map((message, index) => renderMessage(message, index).text);
    for (let index = 0; index < rendered.length; index++) {
      const block = rendered[index];
      const size = byteLength(block) + (current.length ? byteLength(separator) : 0);
      if (current.length && currentBytes + size > targetBytes) {
        groups.push(current);
        current = [];
        currentBytes = 0;
      }
      current.push({ index, text: block, bytes: byteLength(block) });
      currentBytes += byteLength(block) + (current.length > 1 ? byteLength(separator) : 0);
    }
    if (current.length) groups.push(current);

    return groups.map((group, partIndex) => {
      const partNumber = String(partIndex + 1).padStart(3, '0');
      const first = group[0].index + 1;
      const last = group[group.length - 1].index + 1;
      const header = `# ${safeTitle(data.title)} — transcript part ${partIndex + 1}/${groups.length}\n\n` +
        `- Conversation ID: ${data.conversationId}\n` +
        `- Messages: ${first}–${last} of ${data.messageCount}\n` +
        `- Exported: ${data.exportedAt}\n` +
        `- Original order preserved; no message is intentionally split across parts.\n\n` +
        `> This is part ${partIndex + 1} of ${groups.length}. Use MANIFEST.json to verify the complete set and order.\n\n`;
      const content = header + group.map(item => item.text).join(separator) + '\n';
      return {
        name: `TRANSCRIPT-PART-${partNumber}.md`,
        content,
        firstMessage: first,
        lastMessage: last,
        messageCount: group.length,
        bytes: byteLength(content),
        oversizedMessage: group.length === 1 && group[0].bytes > targetBytes
      };
    });
  }

  function excerpt(value, limit = MAX_EXCERPT_CHARS) {
    const text = safeText(value);
    if (text.length <= limit) return text;
    return `${text.slice(0, limit).trimEnd()}\n\n_[Excerpt shortened. The full message is in FULL-ARCHIVE.md / transcript parts.]_`;
  }

  function buildHandoff(data, parts) {
    const messages = data.messages || [];
    const detectedAttachmentCount = collectAttachments(data).length;
    const conversational = messages.map((message, index) => ({ message, index }))
      .filter(item => item.message.role === 'user' || item.message.role === 'assistant');
    const tail = conversational.slice(-HANDOFF_TAIL_MESSAGES);
    const latestUser = [...messages].reverse().find(message => message.role === 'user');
    const substantialUser = [...messages].reverse().find(message => message.role === 'user' && safeText(message.content).length >= 120);
    const approvalPattern = /\b(schvaluji|schvaluj[uí]|potvrzuji|souhlas[ií]m|schváleno|approve(?:d)?|confirm(?:ed)?|go ahead|proceed|pokračuj|pokračovat|agree)\b/i;
    const approvals = [];
    for (let i = messages.length - 1; i >= 0 && approvals.length < 6; i--) {
      const message = messages[i];
      const text = safeText(message.content);
      const shortConfirmation = /^(ano|yes|jo|ok|okay|sure|souhlas[ií]m)[.!\s]*$/i.test(text);
      if (message.role !== 'user' || (!approvalPattern.test(text) && !shortConfirmation)) continue;
      let previousAssistant = null;
      for (let j = i - 1; j >= 0; j--) {
        if (messages[j].role === 'assistant') { previousAssistant = messages[j]; break; }
      }
      approvals.push({ message, previousAssistant, index: i });
    }
    approvals.reverse();

    const completionPattern = /\b(hotovo|dokončeno|completed|done|finished|success(?:ful)?|passed|verified|saved|created|scheduled|deployed|implemented)\b/i;
    const completionClaims = messages.map((message, index) => ({ message, index }))
      .filter(item => item.message.role === 'assistant' && completionPattern.test(item.message.content || ''))
      .slice(-6);

    const lines = [
      `# AI handoff — ${safeTitle(data.title)}`,
      '',
      `- Generated: ${data.exportedAt}`,
      `- Exporter: TOMMYY Conversation Exporter ${data.exporterVersion}`,
      `- Conversation ID: ${data.conversationId}`,
      `- Original conversation: ${data.url}`,
      `- Capture: ${data.captureCompleteness.toUpperCase()} · ${data.captureMethod}`,
      `- Messages: ${data.messageCount} (user ${data.userCount}, assistant ${data.assistantCount}, tools ${data.toolCount})`,
      `- Transcript parts: ${parts.length}`,
      '',
      '## Read this first',
      '',
      'This file is a locally generated continuity starter, not an AI-written semantic summary of the entire conversation. The extension has no access to a language model and deliberately does not invent project status, decisions, or unfinished work. It includes capture facts, recent context, and evidence candidates for the next ChatGPT model to verify against the transcript.',
      '',
      '## Files in this pack',
      '',
      '- `FULL-ARCHIVE.md` — complete readable transcript.',
      '- `FULL-ARCHIVE.json` — structured message archive.',
      '- `TRANSCRIPT-PART-001.md` and following — message-boundary chunks in chronological order.',
      '- `ATTACHMENTS-INDEX.md` — exposed attachment references; original binaries are not embedded.',
      '- `MANIFEST.json` — message/file counts, chunk ranges, and SHA-256 hashes for every other pack file.',
      '',
      '## Verified capture facts',
      '',
      `- Completeness status: ${data.captureCompleteness}.`,
      `- Evidence: ${data.completenessEvidence || data.captureMethod}.`,
      `- Pages fetched: ${data.pageCount}.`,
      `- Raw backend records excluded from visible transcript: ${data.excludedMessageCount}.`,
      `- Attachment references detected in captured messages: ${detectedAttachmentCount}. Original file/image/audio/video binaries are not embedded.`,
      '',
      '## Latest substantial user instruction — candidate only',
      ''
    ];
    if (substantialUser) lines.push(`> ${excerpt(substantialUser.content, 2400).replace(/\n/g, '\n> ')}`, '', '_This is the most recent user message of at least 120 characters, not proof that the task remains unfinished._');
    else lines.push('No user message of at least 120 characters was found. Inspect the final user turns in the transcript.');

    lines.push('', '## Latest user message', '');
    if (latestUser) lines.push(`> ${excerpt(latestUser.content, 1200).replace(/\n/g, '\n> ')}`);
    else lines.push('No user message was captured.');

    lines.push('', '## Recent approval / decision candidates', '', '_Keyword-based candidates only. A matching word is not proof of what was approved; inspect the preceding context and the full transcript._', '');
    if (!approvals.length) lines.push('No recent approval keywords were detected.');
    for (const item of approvals) {
      lines.push(`### User message ${item.index + 1}`);
      if (item.previousAssistant) lines.push(`**Preceding assistant context:** ${excerpt(item.previousAssistant.content, 650)}`, '');
      lines.push(`**User:** ${excerpt(item.message.content, 650)}`, '');
    }

    lines.push('## Recent assistant completion claims', '', '_These are statements made by the previous assistant, not independently verified facts. Confirm evidence in the transcript, files, or live system before treating them as completed._', '');
    if (!completionClaims.length) lines.push('No completion keywords were detected in the recent assistant messages.');
    for (const item of completionClaims) {
      lines.push(`- **Assistant message ${item.index + 1}:** ${excerpt(item.message.content, 700).replace(/\n/g, ' ')}`);
    }

    lines.push('', '## Recent conversation tail', '', '_Last user/assistant messages in chronological order. Long excerpts are shortened; use the complete archive for exact wording._', '');
    for (const item of tail) {
      const rendered = renderMessage(item.message, item.index, 1500);
      lines.push(rendered.text, '', '---', '');
    }

    lines.push(
      '## Instructions for the next ChatGPT model',
      '',
      '1. Read this handoff first, then inspect the relevant `TRANSCRIPT-PART-*.md` files and `FULL-ARCHIVE.md` / `.json` before responding.',
      '2. Identify the actual active project, current state, latest unfinished task, constraints, confirmed decisions, and explicit approvals from the source transcript—not from guesses or this heuristic index alone.',
      '3. Produce a concise semantic continuity summary with: objective; current implementation/status; decisions and approvals; completed work with evidence; assistant claims that remain unverified; unresolved issues/blockers; next concrete action; relevant files and URLs.',
      '4. Preserve the user’s latest corrections and constraints. Do not ask the user to repeat information already in the archive.',
      '5. Do not claim that a task, test, save, upload, publication, deployment, or external action succeeded unless the transcript contains evidence.',
      '6. If the archive itself is insufficient or an attachment binary is missing, say exactly what is unavailable and ask only for that missing item.',
      '',
      '## Known limitations',
      '',
      '- Hidden system/developer instructions and private assistant reasoning are intentionally excluded.',
      '- Abandoned alternate branches are not merged into the active transcript.',
      '- Attachment binaries are not embedded. Use the original conversation or original files when available.',
      '- The archive reflects what the ChatGPT conversation API exposed at export time; it does not preserve external account state, browser tabs, connector permissions, or a running development environment.',
      ''
    );
    return lines.join('\n');
  }

  function buildContinuityDocuments(data, options = {}) {
    if (!data || data.captureCompleteness !== 'complete' || !Array.isArray(data.messages) || !data.messages.length) {
      throw new Error('A verified complete capture is required to create a continuity pack.');
    }
    const parts = splitTranscript(data, options.partBytes || DEFAULT_PART_BYTES);
    const files = [
      { name: 'FULL-ARCHIVE.md', content: buildMarkdown(data), type: 'text/markdown' },
      { name: 'FULL-ARCHIVE.json', content: buildJson(data), type: 'application/json' },
      { name: 'AI-HANDOFF.md', content: buildHandoff(data, parts), type: 'text/markdown' },
      { name: 'ATTACHMENTS-INDEX.md', content: buildAttachmentIndex(data), type: 'text/markdown' },
      ...parts.map(part => ({ name: part.name, content: part.content, type: 'text/markdown', part }))
    ];
    return { files, parts, attachmentRecords: collectAttachments(data) };
  }

  async function sha256Text(value) {
    if (!globalThis.crypto?.subtle) throw new Error('SHA-256 is not available in this browser. The continuity pack was not created.');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(String(value)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function buildManifest(data, files, details = {}) {
    const entries = [];
    for (const file of files) {
      entries.push({
        path: file.name,
        type: file.type || 'application/octet-stream',
        bytes: byteLength(file.content),
        sha256: await sha256Text(file.content),
        ...(file.part ? {
          firstMessage: file.part.firstMessage,
          lastMessage: file.part.lastMessage,
          messageCount: file.part.messageCount,
          oversizedMessage: file.part.oversizedMessage
        } : {})
      });
    }
    const attachmentRecords = details.attachmentRecords || [];
    const attachmentCounts = attachmentRecords.reduce((counts, item) => {
      counts[item.kind] = (counts[item.kind] || 0) + 1;
      return counts;
    }, {});
    const manifest = {
      schema: 'tommyy.conversation-continuity-pack.v1',
      exporter: 'TOMMYY Conversation Exporter',
      exporterVersion: data.exporterVersion || '1.7.0',
      generatedAt: new Date().toISOString(),
      conversation: {
        title: data.title,
        id: data.conversationId,
        url: data.url,
        captureCompleteness: data.captureCompleteness,
        completenessEvidence: data.completenessEvidence || data.captureMethod,
        captureMethod: data.captureMethod,
        pageCount: data.pageCount,
        messageCount: data.messageCount,
        userCount: data.userCount,
        assistantCount: data.assistantCount,
        toolCount: data.toolCount,
        excludedBackendRecordCount: data.excludedMessageCount,
        characterCount: data.characterCount,
        attachmentReferenceCount: (details.attachmentRecords || collectAttachments(data)).length
      },
      files: entries,
      totalFileCount: entries.length + 1,
      totalBytesExcludingManifest: entries.reduce((sum, item) => sum + item.bytes, 0),
      transcriptParts: (details.parts || []).map(part => ({
        path: part.name,
        firstMessage: part.firstMessage,
        lastMessage: part.lastMessage,
        messageCount: part.messageCount,
        bytes: part.bytes,
        oversizedMessage: part.oversizedMessage
      })),
      attachments: {
        detectedReferenceCount: attachmentRecords.length,
        countsByType: attachmentCounts,
        binariesEmbedded: false
      },
      handoff: {
        semanticSummaryGenerated: false,
        method: 'Deterministic local metadata and recent-message extraction; no language model is called.',
        note: 'AI-HANDOFF.md instructs the next ChatGPT model to derive a verified semantic summary from the transcript.'
      },
      integrity: {
        algorithm: 'SHA-256',
        scope: 'Every file listed in files; MANIFEST.json is excluded from its own hash list by design.',
        zipCrc32: 'The ZIP container also stores CRC-32 for each entry.'
      },
      limitations: [
        'Original attachment binaries are not embedded.',
        'Hidden system/developer instructions and private assistant reasoning are excluded.',
        'The archive preserves the active conversation branch exposed by the capture API, not abandoned alternate branches.',
        'The export does not preserve external account state, browser tabs, connector permissions, or running development environments.'
      ]
    };
    return JSON.stringify(manifest, null, 2);
  }

  return {
    DEFAULT_PART_BYTES,
    byteLength,
    buildMarkdown,
    buildJson,
    collectAttachments,
    buildAttachmentIndex,
    splitTranscript,
    buildHandoff,
    buildContinuityDocuments,
    sha256Text,
    buildManifest
  };
});

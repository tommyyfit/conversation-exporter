importScripts('db.js', 'page-request.js');

const ALLOWED_HOSTS = new Set(['chatgpt.com', 'chat.openai.com']);
const ALLOWED_ROUTES = new Set([
  '/backend-api/conversations/{conversation_id}',
  '/backend-api/conversations/{conversation_id}/messages',
  '/backend-api/conversation/{conversation_id}'
]);

async function configureSidePanel() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.warn('TOMMYY side panel setup:', error?.message || String(error));
  }
}

chrome.runtime.onInstalled.addListener(() => { configureSidePanel(); });
chrome.runtime.onStartup.addListener(() => { configureSidePanel(); });
configureSidePanel();

function isChatGPTSender(sender) {
  try {
    const url = new URL(sender?.url || sender?.tab?.url || '');
    return ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

const JOB_PATCH_FIELDS = new Set([
  'title', 'url', 'projectId', 'status', 'pageCount', 'rawMessageCount',
  'seenCursors', 'hasPreviousPage', 'nextCursor', 'pageOrder',
  'captureMethod', 'completenessEvidence', 'error', 'retryNotice',
  'lastRetryError', 'resumedAt', 'completedAt', 'startedAt'
]);

function cleanJobPatch(value) {
  const patch = {};
  if (!value || typeof value !== 'object') return patch;
  for (const [key, item] of Object.entries(value)) {
    if (!JOB_PATCH_FIELDS.has(key)) continue;
    if (key === 'status' && !['running', 'paused', 'fallback', 'complete'].includes(item)) continue;
    if (key === 'pageCount' || key === 'rawMessageCount') {
      const number = Number(item);
      if (Number.isInteger(number) && number >= 0 && number <= 1000000) patch[key] = number;
      continue;
    }
    if (key === 'seenCursors') {
      if (Array.isArray(item)) patch[key] = item.slice(-1000).map(value => String(value).slice(0, 4096));
      continue;
    }
    if (key === 'hasPreviousPage') {
      if (typeof item === 'boolean' || item === null) patch[key] = item;
      continue;
    }
    if (key === 'nextCursor') {
      patch[key] = item == null ? null : String(item).slice(0, 4096);
      continue;
    }
    if (typeof item === 'string') patch[key] = item.slice(0, key === 'error' || key === 'lastRetryError' ? 1200 : 2000);
  }
  return patch;
}

function safeProjectId(value) {
  const projectId = String(value || '');
  if (!projectId) return '';
  if (!/^g-p-[a-zA-Z0-9_-]{4,160}$/.test(projectId)) throw new Error('Invalid ChatGPT project identifier.');
  return projectId;
}

async function runPageRequest(message, sender) {
  if (!sender?.tab?.id || !isChatGPTSender(sender)) throw new Error('The request must originate from an open ChatGPT tab.');
  const path = String(message.path || '');
  const route = String(message.route || '');
  if (!path.startsWith('/backend-api/') || path.startsWith('//') || path.includes('\\') || !ALLOWED_ROUTES.has(route)) {
    throw new Error('The requested ChatGPT API route is not allowed.');
  }
  const senderConversationId = new URL(sender.url || sender.tab.url).pathname.match(/\/c\/([a-z0-9_-]{8,})/i)?.[1] || '';
  const pathConversationId = path.match(/\/conversations?\/([^/?]+)/i)?.[1] || '';
  if (!senderConversationId || decodeURIComponent(pathConversationId) !== senderConversationId) {
    throw new Error('The requested API conversation does not match the open ChatGPT conversation.');
  }
  const projectId = safeProjectId(message.projectId);
  const results = await chrome.scripting.executeScript({
    target: { tabId: sender.tab.id },
    world: 'MAIN',
    func: TOMMYYPageRequest,
    args: [path, route, projectId]
  });
  const result = results?.[0]?.result;
  if (!result) throw new Error('ChatGPT did not return a response. Keep the original conversation tab open and retry.');
  return result;
}

async function notifyJob(job) {
  try {
    await chrome.runtime.sendMessage({ type: 'JOB_UPDATED', job });
  } catch {
    // The side panel may be closed; the durable state is already in IndexedDB.
  }
}

async function requireCaptureAgentSender(sender, conversationId, requireMatchingConversation = true) {
  if (!sender?.tab?.id || !isChatGPTSender(sender)) throw new Error('Only the ChatGPT capture agent can update capture progress.');
  const job = await TOMMYYDB.getJob(conversationId);
  if (!job) throw new Error('The export job no longer exists.');
  if (job.tabId !== sender.tab.id) throw new Error('This capture is attached to a different ChatGPT tab.');
  if (requireMatchingConversation) {
    let senderConversationId = '';
    try { senderConversationId = new URL(sender.url || sender.tab.url).pathname.match(/\/c\/([a-z0-9_-]{8,})/i)?.[1] || ''; } catch { /* invalid sender URL */ }
    if (senderConversationId !== String(conversationId)) throw new Error('The source tab navigated away from this conversation. Saved pages are safe; reopen the conversation to resume.');
  }
  return job;
}

async function handleMessage(message, sender) {
  switch (message?.type) {
    case 'PAGE_REQUEST':
      return runPageRequest(message, sender);

    case 'DB_GET_JOB':
      return { job: await TOMMYYDB.getJob(message.conversationId) };

    case 'DB_GET_JOBS':
      return { jobs: await TOMMYYDB.listJobs() };

    case 'DB_RESET_JOB': {
      if (!sender?.tab?.id || !isChatGPTSender(sender)) throw new Error('A capture can only start from a ChatGPT tab.');
      const conversationId = String(message.job?.conversationId || '');
      let senderConversationId = '';
      try { senderConversationId = new URL(sender.url || sender.tab.url).pathname.match(/\/c\/([a-z0-9_-]{8,})/i)?.[1] || ''; } catch { /* invalid sender URL */ }
      if (!conversationId || senderConversationId !== conversationId) throw new Error('The active tab does not match the conversation selected for capture.');
      const existingJob = conversationId ? await TOMMYYDB.getJob(conversationId) : null;
      if (existingJob?.status === 'running' && existingJob.tabId !== sender.tab.id) {
        throw new Error('This conversation is already being captured in another tab. Resume or pause that capture first.');
      }
      const job = {
        ...message.job,
        conversationId,
        tabId: sender.tab.id,
        status: 'running',
        pageCount: 0,
        rawMessageCount: 0,
        seenCursors: [],
        hasPreviousPage: null,
        nextCursor: null,
        error: '',
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      if (!job.conversationId) throw new Error('Conversation ID is missing.');
      await TOMMYYDB.resetJob(job);
      await notifyJob(job);
      return { job };
    }

    case 'DB_SAVE_PAGE': {
      const conversationId = String(message.conversationId || '');
      const job = await requireCaptureAgentSender(sender, conversationId);
      const pageIndex = Number(message.pageIndex);
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex > 1000) throw new Error('Invalid history page index.');
      if (pageIndex !== job.pageCount) throw new Error('A history page arrived out of order or was duplicated. Capture stopped to protect transcript integrity.');
      if (!Array.isArray(message.page?.messages)) throw new Error('ChatGPT returned an invalid history page.');
      const patch = cleanJobPatch(message.jobPatch);
      const updatedJob = { ...job, ...patch, conversationId, tabId: sender.tab.id, pageCount: Math.max(job.pageCount, pageIndex + 1), rawMessageCount: Number(patch.rawMessageCount ?? job.rawMessageCount), updatedAt: new Date().toISOString() };
      await TOMMYYDB.savePage(conversationId, pageIndex, message.page, updatedJob);
      await notifyJob(updatedJob);
      return { job: updatedJob };
    }

    case 'DB_REBIND_JOB': {
      if (!sender?.tab?.id || !isChatGPTSender(sender)) throw new Error('Only a ChatGPT conversation tab can resume this export.');
      const conversationId = String(message.conversationId || '');
      let senderConversationId = '';
      try { senderConversationId = new URL(sender.url || sender.tab.url).pathname.match(/\/c\/([a-z0-9_-]{8,})/i)?.[1] || ''; } catch { /* invalid sender URL */ }
      if (!conversationId || senderConversationId !== conversationId) throw new Error('The active tab does not match the saved conversation.');
      const existing = await TOMMYYDB.getJob(conversationId);
      if (!existing) throw new Error('No saved export progress exists for this conversation.');
      const rebound = await TOMMYYDB.updateJob(conversationId, { tabId: sender.tab.id, status: 'running', error: '', resumedAt: new Date().toISOString() });
      await notifyJob(rebound);
      return { job: rebound };
    }

    case 'DB_REPLACE_WITH_LEGACY': {
      const conversationId = String(message.conversationId || '');
      const job = await requireCaptureAgentSender(sender, conversationId);
      if (!Array.isArray(message.page?.messages) || !message.page.messages.length) throw new Error('The legacy history response contained no exportable messages.');
      const patch = cleanJobPatch(message.jobPatch);
      const updatedJob = {
        ...job,
        ...patch,
        conversationId,
        tabId: sender.tab.id,
        status: 'running',
        pageCount: 1,
        rawMessageCount: Number(patch.rawMessageCount || message.page.messages.length),
        hasPreviousPage: false,
        nextCursor: null,
        pageOrder: 'chronological',
        updatedAt: new Date().toISOString()
      };
      await TOMMYYDB.replaceWithSinglePage(conversationId, message.page, updatedJob);
      await notifyJob(updatedJob);
      return { job: updatedJob };
    }

    case 'DB_UPDATE_JOB': {
      const conversationId = String(message.conversationId || '');
      await requireCaptureAgentSender(sender, conversationId);
      const updated = await TOMMYYDB.updateJob(conversationId, cleanJobPatch(message.patch));
      await notifyJob(updated);
      return { job: updated };
    }

    case 'DB_COMPLETE_JOB': {
      const conversationId = String(message.conversationId || '');
      await requireCaptureAgentSender(sender, conversationId);
      const updated = await TOMMYYDB.updateJob(conversationId, {
        ...cleanJobPatch(message.patch),
        status: 'complete',
        error: '',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      await notifyJob(updated);
      return { job: updated };
    }

    case 'DB_FAIL_JOB': {
      const conversationId = String(message.conversationId || '');
      await requireCaptureAgentSender(sender, conversationId, false);
      const updated = await TOMMYYDB.updateJob(conversationId, {
        status: 'paused',
        error: String(message.error || 'Capture interrupted.').slice(0, 1200),
        updatedAt: new Date().toISOString()
      });
      await notifyJob(updated);
      return { job: updated };
    }

    case 'DB_DELETE_JOB': {
      await TOMMYYDB.deleteJob(String(message.conversationId || ''));
      return { deleted: true };
    }

    default:
      return undefined;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message?.type || message.type === 'JOB_UPDATED') return false;
  handleMessage(message, sender)
    .then(result => sendResponse({ ok: true, ...(result || {}) }))
    .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
  return true;
});

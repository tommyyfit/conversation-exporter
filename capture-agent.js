(() => {
  'use strict';
  if (globalThis.__TOMMYY_CAPTURE_AGENT__) return;
  globalThis.__TOMMYY_CAPTURE_AGENT__ = true;

  let activeRun = null;
  let pauseRequested = false;

  function conversationIdFromUrl(url) {
    try {
      const parsed = new URL(url);
      const match = parsed.pathname.match(/\/c\/([a-z0-9_-]{8,})/i);
      return match?.[1] || '';
    } catch {
      return '';
    }
  }

  async function send(type, payload = {}) {
    const response = await chrome.runtime.sendMessage({ type, ...payload });
    if (!response?.ok) {
      const error = new Error(response?.error || `Extension request failed: ${type}`);
      if (response?.status) error.status = response.status;
      if (response?.retryAfter) error.retryAfter = response.retryAfter;
      throw error;
    }
    return response;
  }

  async function apiRequest(path, route, projectId, onRetry) {
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await send('PAGE_REQUEST', { path, route, projectId });
        return response.body;
      } catch (error) {
        lastError = error;
        const retryable = [408, 425, 429, 500, 502, 503, 504].includes(error?.status);
        if (!retryable || attempt === 3) throw error;
        let delay = 800 * (2 ** (attempt - 1));
        if (error.retryAfter) {
          const seconds = Number(error.retryAfter);
          if (Number.isFinite(seconds)) delay = Math.max(delay, seconds * 1000);
          else {
            const date = Date.parse(error.retryAfter);
            if (Number.isFinite(date)) delay = Math.max(delay, date - Date.now());
          }
        }
        if (typeof onRetry === 'function') onRetry(attempt, error);
        await new Promise(resolve => setTimeout(resolve, Math.min(Math.max(delay, 500), 30000)));
      }
    }
    throw lastError || new Error('ChatGPT request failed.');
  }

  function unwrap(value) {
    return window.TOMMYYCaptureEngine.unwrap(value);
  }

  async function fetchInitial(context, onRetry) {
    const path = `/backend-api/conversations/${encodeURIComponent(context.conversationId)}?num_turns=100&include_has_versions=true`;
    return unwrap(await apiRequest(path, '/backend-api/conversations/{conversation_id}', context.projectId, onRetry));
  }

  async function fetchOlder(context, cursor, onRetry) {
    const encoded = encodeURIComponent(cursor);
    const candidates = [
      {
        path: `/backend-api/conversations/${encodeURIComponent(context.conversationId)}/messages?before=${encoded}&num_turns=100&include_has_versions=true`,
        route: '/backend-api/conversations/{conversation_id}/messages'
      },
      {
        path: `/backend-api/conversations/${encodeURIComponent(context.conversationId)}?before=${encoded}&num_turns=100&include_has_versions=true`,
        route: '/backend-api/conversations/{conversation_id}'
      }
    ];
    const errors = [];
    for (const candidate of candidates) {
      try {
        return unwrap(await apiRequest(candidate.path, candidate.route, context.projectId, onRetry));
      } catch (error) {
        errors.push(error);
        if (![400, 404, 405].includes(error?.status)) throw error;
      }
    }
    throw new Error(`Older-history routes were unavailable. ${errors.map(error => error.message).join(' | ')}`);
  }

  async function fetchLegacy(context, onRetry) {
    const path = `/backend-api/conversation/${encodeURIComponent(context.conversationId)}`;
    return unwrap(await apiRequest(path, '/backend-api/conversation/{conversation_id}', context.projectId, onRetry));
  }

  async function runCapture(message, onStarted) {
    const context = {
      ...message.context,
      tabId: Number(message.context?.tabId || -1)
    };
    const conversationId = String(context.conversationId || '');
    if (!conversationId || conversationIdFromUrl(location.href) !== conversationId) {
      throw new Error('The active ChatGPT tab no longer matches the conversation selected for export. Return to the original conversation and retry.');
    }

    if (message.resume) {
      await send('DB_REBIND_JOB', { conversationId });
    }

    const store = {
      async getJob(id) {
        const response = await send('DB_GET_JOB', { conversationId: id });
        return response.job;
      },
      async resetJob(job) {
        const response = await send('DB_RESET_JOB', { job });
        return response.job;
      },
      async savePage(id, pageIndex, page, job) {
        const response = await send('DB_SAVE_PAGE', {
          conversationId: id,
          pageIndex,
          page,
          jobPatch: job
        });
        return response.job;
      },
      async replaceWithLegacy(id, page, job) {
        const response = await send('DB_REPLACE_WITH_LEGACY', { conversationId: id, page, jobPatch: job });
        return response.job;
      },
      async updateJob(id, job) {
        const response = await send('DB_UPDATE_JOB', { conversationId: id, patch: job });
        return response.job;
      },
      async completeJob(id, job) {
        const response = await send('DB_COMPLETE_JOB', { conversationId: id, patch: job });
        return response.job;
      },
      async failJob(id, error) {
        const response = await send('DB_FAIL_JOB', { conversationId: id, error });
        return response.job;
      }
    };

    const result = await window.TOMMYYCaptureEngine.run({
      context,
      resume: Boolean(message.resume),
      store,
      fetchInitial: () => fetchInitial(context, (attempt, error) => send('DB_UPDATE_JOB', {
        conversationId,
        patch: { status: 'running', retryNotice: `Temporary server response. Retry ${attempt}/3.`, lastRetryError: error.message }
      }).catch(() => {})),
      fetchOlder: cursor => fetchOlder(context, cursor, (attempt, error) => send('DB_UPDATE_JOB', {
        conversationId,
        patch: { status: 'running', retryNotice: `Temporary server response. Retry ${attempt}/3.`, lastRetryError: error.message }
      }).catch(() => {})),
      fetchLegacy: () => fetchLegacy(context),
      resolveLegacyBranch: value => window.TOMMYYConversationCore.resolveMappingBranch(value),
      shouldPause: () => pauseRequested,
      onProgress: () => {
        // First progress event means the job metadata has been durably created/rebound.
        if (typeof onStarted === 'function') onStarted();
      },
      maxPages: 1000
    });

    if (typeof onStarted === 'function') onStarted();
    return result;
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'PING_AGENT') {
      sendResponse({ ok: true, running: Boolean(activeRun), pauseRequested });
      return false;
    }

    if (message?.type === 'PAUSE_CAPTURE') {
      pauseRequested = true;
      sendResponse({ ok: true, accepted: true, running: Boolean(activeRun) });
      return false;
    }

    if (message?.type === 'START_CAPTURE') {
      if (activeRun) {
        sendResponse({ ok: true, alreadyRunning: true });
        return false;
      }
      pauseRequested = false;
      let responseSent = false;
      const respondOnce = value => {
        if (responseSent) return;
        responseSent = true;
        sendResponse(value);
      };
      activeRun = runCapture(message, () => respondOnce({ ok: true, started: true }))
        .catch(async error => {
          try {
            await send('DB_FAIL_JOB', {
              conversationId: String(message.context?.conversationId || ''),
              error: error?.message || String(error)
            });
          } catch { /* the tab may have navigated away; already-saved pages remain resumable */ }
          respondOnce({ ok: false, error: error?.message || String(error) });
          return { status: 'paused', error: error?.message || String(error) };
        })
        .finally(() => { activeRun = null; });
      return true;
    }

    return false;
  });
})();

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYCaptureEngine = api;
})(globalThis, function () {
  'use strict';

  function unwrap(value) {
    if (value?.conversation && typeof value.conversation === 'object') return value.conversation;
    if (value?.data?.conversation && typeof value.data.conversation === 'object') return value.data.conversation;
    if (value?.data && typeof value.data === 'object' && (Array.isArray(value.data.messages) || value.data.mapping)) return value.data;
    return value;
  }

  function pageInfoOf(page) {
    return page?.page_info || page?.pageInfo || null;
  }

  function validatePage(page, label) {
    const body = unwrap(page);
    if (!Array.isArray(body?.messages)) throw new Error(`${label} did not contain a messages array.`);
    const info = pageInfoOf(body);
    if (!info || typeof info.has_previous_page !== 'boolean') {
      throw new Error(`${label} omitted verifiable pagination metadata.`);
    }
    if (info.has_previous_page && (typeof info.start_cursor !== 'string' || !info.start_cursor)) {
      throw new Error(`${label} says older messages exist but supplied no pagination cursor.`);
    }
    if (body.messages.length === 0) {
      throw new Error(`${label} returned an empty history page. The exporter cannot use it to prove complete ordering.`);
    }
    return { body, info };
  }

  function makeBaseJob(context) {
    const now = new Date().toISOString();
    return {
      conversationId: String(context.conversationId),
      title: String(context.title || 'ChatGPT conversation'),
      url: String(context.url || ''),
      projectId: String(context.projectId || ''),
      tabId: Number(context.tabId),
      status: 'running',
      pageCount: 0,
      rawMessageCount: 0,
      seenCursors: [],
      hasPreviousPage: null,
      nextCursor: null,
      pageOrder: 'newest-first',
      captureMethod: '',
      completenessEvidence: '',
      error: '',
      startedAt: now,
      updatedAt: now
    };
  }

  async function run(options) {
    const {
      context,
      store,
      fetchInitial,
      fetchOlder,
      fetchLegacy,
      resolveLegacyBranch,
      onProgress = () => {},
      shouldPause = () => false,
      maxPages = 1000
    } = options || {};

    if (!context?.conversationId || !store || typeof fetchInitial !== 'function' || typeof fetchOlder !== 'function') {
      throw new Error('The capture engine is missing required conversation or storage functions.');
    }

    const makeStorageError = (operation, error) => {
      const wrapped = new Error(`Could not persist local capture data while ${operation}: ${error?.message || String(error)}. Previously committed pages were retained where the transaction could not commit.`);
      wrapped.storageFailure = true;
      return wrapped;
    };
    const persistPage = async (pageIndex, page, pageJob) => {
      try { await store.savePage(context.conversationId, pageIndex, page, pageJob); }
      catch (error) { throw makeStorageError(`saving history page ${pageIndex + 1}`, error); }
    };
    const persistJob = async patch => {
      try { return await store.updateJob(context.conversationId, patch); }
      catch (error) { throw makeStorageError('updating capture progress', error); }
    };
    const persistComplete = async completed => {
      try { return await store.completeJob(context.conversationId, completed); }
      catch (error) { throw makeStorageError('marking the capture complete', error); }
    };

    let shouldResume = Boolean(options?.resume);
    let job = shouldResume ? await store.getJob(context.conversationId) : null;
    if (shouldResume && (!job || !job.pageCount)) shouldResume = false;
    if (shouldResume && job?.status === 'complete') return job;

    if (!shouldResume) {
      job = makeBaseJob(context);
      await store.resetJob(job);
      onProgress(job);
    } else {
      job = {
        ...job,
        tabId: Number(context.tabId),
        title: String(context.title || job.title || 'ChatGPT conversation'),
        url: String(context.url || job.url || ''),
        projectId: String(context.projectId || job.projectId || ''),
        status: 'running',
        error: '',
        resumedAt: new Date().toISOString()
      };
      await persistJob(job);
      onProgress(job);
    }

    const tryLegacyFallback = async pluralError => {
      if (typeof fetchLegacy !== 'function' || typeof resolveLegacyBranch !== 'function' || typeof store.replaceWithLegacy !== 'function') {
        try { await store.failJob(context.conversationId, pluralError?.message || 'Paginated capture failed.'); } catch { /* retain the original failure */ }
        throw pluralError;
      }
      try {
        onProgress({ ...job, status: 'fallback', error: 'Checking the legacy full-history route…' });
        const legacy = unwrap(await fetchLegacy());
        const rawMessages = resolveLegacyBranch(legacy);
        if (!Array.isArray(rawMessages) || rawMessages.length === 0) throw new Error('The legacy conversation tree contained no visible messages.');
        const fallbackJob = {
          ...job,
          title: String(legacy.title || legacy.name || job.title),
          status: 'running',
          pageCount: 1,
          rawMessageCount: rawMessages.length,
          seenCursors: [],
          hasPreviousPage: false,
          nextCursor: null,
          pageOrder: 'chronological',
          captureMethod: 'Authenticated ChatGPT legacy conversation API · active parent chain reached the root',
          completenessEvidence: 'legacy-current-node-parent-chain-root',
          error: '',
          retryNotice: ''
        };
        await store.replaceWithLegacy(context.conversationId, {
          messages: rawMessages,
          pageInfo: { has_previous_page: false, start_cursor: null }
        }, fallbackJob);
        const completed = {
          ...fallbackJob,
          status: 'complete',
          completedAt: new Date().toISOString(),
          error: ''
        };
        await persistComplete(completed);
        onProgress(completed);
        return completed;
      } catch (legacyError) {
        const combined = new Error(
          `A complete export could not be verified. No partial transcript is available for download.\n\nPaginated API: ${pluralError?.message || 'failed'}\nLegacy API: ${legacyError?.message || String(legacyError)}`
        );
        try { await store.failJob(context.conversationId, combined.message); } catch { /* keep the original fallback failure */ }
        throw combined;
      }
    };

    try {
      if (job.pageCount === 0) {
        let first;
        try {
          first = validatePage(await fetchInitial(), 'The initial ChatGPT history page');
        } catch (error) {
          return await tryLegacyFallback(error);
        }
        const initialJob = {
          ...job,
          title: String(first.body.title || first.body.name || job.title),
          pageCount: 1,
          rawMessageCount: first.body.messages.length,
          hasPreviousPage: first.info.has_previous_page,
          nextCursor: first.info.has_previous_page ? first.info.start_cursor : null,
          seenCursors: [],
          pageOrder: 'newest-first',
          captureMethod: 'Authenticated ChatGPT conversation API · paginated history · server confirmed oldest page',
          completenessEvidence: 'server-confirmed-oldest-page',
          retryNotice: ''
        };
        await persistPage(0, {
          messages: first.body.messages,
          pageInfo: first.info
        }, initialJob);
        job = initialJob;
        onProgress(job);
        if (shouldPause()) {
          const paused = { ...job, status: 'paused', error: 'Paused by user. Saved pages are safe; resume to continue.' };
          await persistJob(paused);
          onProgress(paused);
          return paused;
        }
      }

      const seenCursors = new Set(Array.isArray(job.seenCursors) ? job.seenCursors : []);
      while (job.hasPreviousPage === true) {
        if (shouldPause()) {
          const paused = { ...job, status: 'paused', error: 'Paused by user. Saved pages are safe; resume to continue.' };
          await persistJob(paused);
          onProgress(paused);
          return paused;
        }
        if (job.pageCount >= maxPages) throw new Error(`Safety stop: more than ${maxPages} history pages. The export was not marked complete.`);
        const cursor = job.nextCursor;
        if (typeof cursor !== 'string' || !cursor) throw new Error('ChatGPT says older messages exist but no usable cursor was saved.');
        if (seenCursors.has(cursor)) throw new Error('ChatGPT repeated a pagination cursor. Export paused to prevent an incomplete or duplicated transcript.');

        let older;
        try {
          older = validatePage(await fetchOlder(cursor), `Older history page ${job.pageCount + 1}`);
        } catch (error) {
          return await tryLegacyFallback(error);
        }
        const nextSeen = [...seenCursors, cursor];
        const nextJob = {
          ...job,
          pageCount: job.pageCount + 1,
          rawMessageCount: job.rawMessageCount + older.body.messages.length,
          hasPreviousPage: older.info.has_previous_page,
          nextCursor: older.info.has_previous_page ? older.info.start_cursor : null,
          seenCursors: nextSeen,
          error: '',
          retryNotice: ''
        };
        await persistPage(job.pageCount, {
          messages: older.body.messages,
          pageInfo: older.info
        }, nextJob);
        job = nextJob;
        seenCursors.add(cursor);
        onProgress(job);

        if (shouldPause()) {
          const paused = { ...job, status: 'paused', error: 'Paused by user. Saved pages are safe; resume to continue.' };
          await persistJob(paused);
          onProgress(paused);
          return paused;
        }
      }

      if (job.hasPreviousPage !== false) throw new Error('ChatGPT did not confirm that the oldest history page was reached.');
      const completed = {
        ...job,
        status: 'complete',
        error: '',
        completedAt: new Date().toISOString(),
        captureMethod: job.captureMethod || 'Authenticated ChatGPT conversation API · paginated history · server confirmed oldest page',
        completenessEvidence: job.completenessEvidence || 'server-confirmed-oldest-page'
      };
      await persistComplete(completed);
      onProgress(completed);
      return completed;
    } catch (error) {
      // A local write failure must never trigger a fallback that could replace saved pages.
      if (error?.storageFailure) {
        const paused = { ...job, status: 'paused', error: error.message };
        try { await store.failJob(context.conversationId, error.message); } catch { /* the database may be unavailable */ }
        onProgress(paused);
        throw error;
      }
      // A paused job is resumable. If pagination fails, try the full legacy tree before giving up.
      if (shouldPause()) {
        const paused = { ...job, status: 'paused', error: 'Paused by user. Saved pages are safe; resume to continue.' };
        await persistJob(paused);
        onProgress(paused);
        return paused;
      }
      return await tryLegacyFallback(error);
    }
  }

  return { unwrap, pageInfoOf, validatePage, run };
});

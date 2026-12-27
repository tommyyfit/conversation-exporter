const assert = require('node:assert/strict');
const engine = require('../capture-engine.js');

function memoryStore() {
  const jobs = new Map();
  const pages = new Map();
  return {
    jobs,
    pages,
    async getJob(id) { return jobs.get(id) || null; },
    async resetJob(job) { const reset = { ...structuredClone(job), pageCount: 0, rawMessageCount: 0, seenCursors: [], hasPreviousPage: null, nextCursor: null, status: 'running' }; jobs.set(job.conversationId, reset); pages.set(job.conversationId, []); return reset; },
    async savePage(id, pageIndex, page, job) {
      const existing = jobs.get(id);
      assert.equal(pageIndex, existing.pageCount, 'pages must be saved in strict order');
      const list = pages.get(id) || [];
      list[pageIndex] = structuredClone({ ...page, pageIndex });
      pages.set(id, list);
      jobs.set(id, structuredClone(job));
    },
    async replaceWithLegacy(id, page, job) {
      pages.set(id, [structuredClone({ ...page, pageIndex: 0 })]);
      jobs.set(id, structuredClone(job));
      return job;
    },
    async updateJob(id, patch) {
      const next = { ...jobs.get(id), ...structuredClone(patch) };
      jobs.set(id, next);
      return next;
    },
    async completeJob(id, patch) {
      const next = { ...jobs.get(id), ...structuredClone(patch), status: 'complete' };
      jobs.set(id, next);
      return next;
    },
    async failJob(id, error) {
      const next = { ...jobs.get(id), status: 'paused', error };
      jobs.set(id, next);
      return next;
    }
  };
}

const context = {
  conversationId: 'conversation-12345678',
  title: 'Capture Engine Test',
  url: 'https://chatgpt.com/c/conversation-12345678',
  projectId: '',
  tabId: 7
};

function page(ids, hasPrevious, cursor) {
  return {
    title: 'Capture Engine Test',
    messages: ids.map(id => ({ id, author: { role: id.startsWith('u') ? 'user' : 'assistant' }, content: { parts: [id] } })),
    page_info: { has_previous_page: hasPrevious, start_cursor: cursor || null }
  };
}

(async () => {
  // New paginated capture persists every page in newest-to-oldest fetch order.
  {
    const store = memoryStore();
    const fetched = [];
    const result = await engine.run({
      context,
      store,
      fetchInitial: async () => page(['a3', 'u4'], true, 'cursor-3'),
      fetchOlder: async cursor => { fetched.push(cursor); return page(['u1', 'a2'], false); },
      fetchLegacy: async () => { throw new Error('legacy should not be used'); },
      resolveLegacyBranch: () => [],
      onProgress: () => {}
    });
    assert.equal(result.status, 'complete');
    assert.equal(result.pageCount, 2);
    assert.equal(result.rawMessageCount, 4);
    assert.deepEqual(fetched, ['cursor-3']);
    assert.equal(store.pages.get(context.conversationId).length, 2);
    assert.equal(store.jobs.get(context.conversationId).completenessEvidence, 'server-confirmed-oldest-page');
  }

  // A pause after a saved page survives; resume continues from the stored cursor without refetching page 1.
  {
    const store = memoryStore();
    let saved = 0;
    const first = await engine.run({
      context,
      store,
      fetchInitial: async () => page(['a3', 'u4'], true, 'cursor-3'),
      fetchOlder: async () => { throw new Error('must not fetch before resume'); },
      shouldPause: () => saved > 0,
      onProgress: job => { if (job.pageCount) saved = job.pageCount; }
    });
    assert.equal(first.status, 'paused');
    assert.equal(first.pageCount, 1);
    assert.equal(store.pages.get(context.conversationId).length, 1);

    const resumed = await engine.run({
      context: { ...context, tabId: 8 },
      resume: true,
      store,
      fetchInitial: async () => { throw new Error('resume must not refetch the first page'); },
      fetchOlder: async cursor => { assert.equal(cursor, 'cursor-3'); return page(['u1', 'a2'], false); },
      fetchLegacy: async () => { throw new Error('legacy should not be used'); },
      resolveLegacyBranch: () => [],
      onProgress: () => {}
    });
    assert.equal(resumed.status, 'complete');
    assert.equal(resumed.pageCount, 2);
    assert.equal(resumed.tabId, 8);
  }

  // A failed plural endpoint falls back to the legacy active-node chain and records its distinct proof.
  {
    const store = memoryStore();
    const legacyMessages = [{ id: 'u1', author: { role: 'user' }, content: { parts: ['legacy'] } }];
    const result = await engine.run({
      context,
      store,
      fetchInitial: async () => { throw new Error('plural 404'); },
      fetchOlder: async () => { throw new Error('not used'); },
      fetchLegacy: async () => ({ title: 'Legacy', mapping: { node: { id: 'node', parent: null, message: legacyMessages[0] } }, current_node: 'node' }),
      resolveLegacyBranch: () => legacyMessages,
      onProgress: () => {}
    });
    assert.equal(result.status, 'complete');
    assert.equal(result.pageOrder, 'chronological');
    assert.equal(result.completenessEvidence, 'legacy-current-node-parent-chain-root');
    assert.equal(store.pages.get(context.conversationId).length, 1);
  }

  // A local storage failure must preserve committed pages and must not trigger the legacy replacement route.
  {
    const store = memoryStore();
    const originalSavePage = store.savePage.bind(store);
    let legacyCalls = 0;
    store.savePage = async (id, pageIndex, page, job) => {
      if (pageIndex === 1) throw new Error('QuotaExceededError');
      return originalSavePage(id, pageIndex, page, job);
    };
    await assert.rejects(() => engine.run({
      context,
      store,
      fetchInitial: async () => page(['a3'], true, 'cursor-3'),
      fetchOlder: async () => page(['u1'], false),
      fetchLegacy: async () => { legacyCalls++; throw new Error('must not try legacy after a local write failure'); },
      resolveLegacyBranch: () => [],
      onProgress: () => {}
    }), /Could not persist local capture data while saving history page 2/);
    assert.equal(legacyCalls, 0);
    assert.equal(store.jobs.get(context.conversationId).status, 'paused');
    assert.equal(store.pages.get(context.conversationId).length, 1, 'previously committed pages must remain intact');
  }

  // Repeated cursors cannot be marked complete; a failed legacy fallback leaves a resumable paused job.
  {
    const store = memoryStore();
    await assert.rejects(() => engine.run({
      context,
      store,
      fetchInitial: async () => page(['a2'], true, 'repeat'),
      fetchOlder: async () => page(['u1'], true, 'repeat'),
      fetchLegacy: async () => { throw new Error('legacy unavailable'); },
      resolveLegacyBranch: () => [],
      onProgress: () => {}
    }), /Paginated API|repeated a pagination cursor/);
    assert.equal(store.jobs.get(context.conversationId).status, 'paused');
    assert.equal(store.pages.get(context.conversationId).length, 2);
  }

  console.log('PASS: background-safe capture engine, page-by-page persistence, pause/resume, atomic legacy fallback, storage-failure preservation, and repeated-cursor protection.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

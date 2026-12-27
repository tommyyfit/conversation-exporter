(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYDB = api;
})(globalThis, function () {
  'use strict';

  const DB_NAME = 'tommyy-conversation-exporter';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDatabase() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is unavailable in this extension context.'));
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('jobs')) {
          db.createObjectStore('jobs', { keyPath: 'conversationId' });
        }
        if (!db.objectStoreNames.contains('pages')) {
          const pages = db.createObjectStore('pages', { keyPath: 'id' });
          pages.createIndex('conversationId', 'conversationId', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('Could not open the local export database.'));
      };
      request.onblocked = () => { dbPromise = null; reject(new Error('The local export database upgrade is blocked by another extension window. Close and reopen the side panel.')); };
    });
    return dbPromise;
  }

  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
      transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction was aborted.'));
    });
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
    });
  }

  async function getJob(conversationId) {
    const db = await openDatabase();
    const transaction = db.transaction('jobs', 'readonly');
    const done = transactionDone(transaction);
    const result = await requestResult(transaction.objectStore('jobs').get(String(conversationId)));
    await done;
    return result || null;
  }

  async function listJobs() {
    const db = await openDatabase();
    const transaction = db.transaction('jobs', 'readonly');
    const done = transactionDone(transaction);
    const result = await requestResult(transaction.objectStore('jobs').getAll());
    await done;
    return (result || []).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  async function getPages(conversationId) {
    const db = await openDatabase();
    const transaction = db.transaction('pages', 'readonly');
    const done = transactionDone(transaction);
    const index = transaction.objectStore('pages').index('conversationId');
    const result = await requestResult(index.getAll(String(conversationId)));
    await done;
    return (result || []).sort((a, b) => a.pageIndex - b.pageIndex);
  }

  async function putJob(job) {
    if (!job?.conversationId) throw new Error('A conversation ID is required to save an export job.');
    const db = await openDatabase();
    const transaction = db.transaction('jobs', 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore('jobs').put({ ...job, updatedAt: new Date().toISOString() });
    await done;
    return job;
  }

  async function resetJob(job) {
    if (!job?.conversationId) throw new Error('A conversation ID is required to start an export.');
    const db = await openDatabase();
    const transaction = db.transaction(['jobs', 'pages'], 'readwrite');
    const done = transactionDone(transaction);
    const jobs = transaction.objectStore('jobs');
    const pages = transaction.objectStore('pages');
    const cursorRequest = pages.index('conversationId').openCursor(String(job.conversationId));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    jobs.put({ ...job, updatedAt: new Date().toISOString() });
    await done;
    return job;
  }

  async function savePage(conversationId, pageIndex, page, job) {
    if (!conversationId || !Number.isInteger(pageIndex) || pageIndex < 0 || !Array.isArray(page?.messages)) {
      throw new Error('The saved history page has invalid metadata.');
    }
    const db = await openDatabase();
    const transaction = db.transaction(['jobs', 'pages'], 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore('pages').put({
      id: `${conversationId}::${String(pageIndex).padStart(6, '0')}`,
      conversationId: String(conversationId),
      pageIndex,
      messages: page.messages,
      pageInfo: page.pageInfo || null,
      savedAt: new Date().toISOString()
    });
    if (job) transaction.objectStore('jobs').put({ ...job, updatedAt: new Date().toISOString() });
    await done;
    return true;
  }

  async function replaceWithSinglePage(conversationId, page, job) {
    if (!conversationId || !Array.isArray(page?.messages) || !page.messages.length || !job?.conversationId) {
      throw new Error('The replacement history page has invalid metadata.');
    }
    const db = await openDatabase();
    const transaction = db.transaction(['jobs', 'pages'], 'readwrite');
    const done = transactionDone(transaction);
    const pages = transaction.objectStore('pages');
    const jobs = transaction.objectStore('jobs');
    const cursorRequest = pages.index('conversationId').openCursor(String(conversationId));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        pages.put({
          id: `${conversationId}::000000`,
          conversationId: String(conversationId),
          pageIndex: 0,
          messages: page.messages,
          pageInfo: page.pageInfo || null,
          savedAt: new Date().toISOString()
        });
        jobs.put({ ...job, updatedAt: new Date().toISOString() });
      }
    };
    await done;
    return true;
  }

  async function updateJob(conversationId, patch) {
    const db = await openDatabase();
    const transaction = db.transaction('jobs', 'readwrite');
    const store = transaction.objectStore('jobs');
    let updated = null;
    let missing = false;
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => {
        if (missing || !updated) reject(new Error('The export job no longer exists. Start a new capture.'));
        else resolve(updated);
      };
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
      transaction.onabort = () => reject(transaction.error || new Error(missing ? 'The export job no longer exists. Start a new capture.' : 'IndexedDB transaction was aborted.'));
      const request = store.get(String(conversationId));
      request.onsuccess = () => {
        const existing = request.result;
        if (!existing) {
          missing = true;
          transaction.abort();
          return;
        }
        updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
        store.put(updated);
      };
      request.onerror = () => reject(request.error || new Error('Could not read the export job.'));
    });
  }

  async function deleteJob(conversationId) {
    const db = await openDatabase();
    const transaction = db.transaction(['jobs', 'pages'], 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore('jobs').delete(String(conversationId));
    const cursorRequest = transaction.objectStore('pages').index('conversationId').openCursor(String(conversationId));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    await done;
    return true;
  }

  return { DB_NAME, DB_VERSION, openDatabase, getJob, listJobs, getPages, putJob, resetJob, savePage, replaceWithSinglePage, updateJob, deleteJob };
});

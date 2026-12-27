(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYDB = api;
})(globalThis, function () {
  'use strict';
  const DB_NAME = 'tommyy-conversation-exporter';
  const DB_VERSION = 3;
  let dbPromise = null;
  function openDatabase() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        // Preserve v1 stores so updating from v1.7.0 does not destroy locally saved data.
        if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'conversationId' });
        if (!db.objectStoreNames.contains('pages')) {
          const pages = db.createObjectStore('pages', { keyPath: 'id' });
          pages.createIndex('conversationId', 'conversationId', { unique: false });
        }
        if (!db.objectStoreNames.contains('imports')) db.createObjectStore('imports', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('conversations')) {
          const conversations = db.createObjectStore('conversations', { keyPath: 'key' });
          conversations.createIndex('importId', 'importId', { unique: false });
          conversations.createIndex('conversationId', 'conversationId', { unique: false });
        }
        if (!db.objectStoreNames.contains('conversationIndex')) {
          const index = db.createObjectStore('conversationIndex', { keyPath: 'key' });
          index.createIndex('importId', 'importId', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => { dbPromise = null; reject(request.error || new Error('Could not open local storage.')); };
      request.onblocked = () => { dbPromise = null; reject(new Error('The local database upgrade is blocked. Close other extension windows and retry.')); };
    });
    return dbPromise;
  }
  function done(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
      transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction was aborted.'));
    });
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
    });
  }
  async function getImport(id) {
    const db = await openDatabase(); const tx = db.transaction('imports', 'readonly'); const finished = done(tx);
    const value = await requestValue(tx.objectStore('imports').get(String(id))); await finished; return value || null;
  }
  async function putImport(record) {
    if (!record?.id) throw new Error('An archive ID is required.');
    const db = await openDatabase(); const tx = db.transaction('imports', 'readwrite'); const finished = done(tx);
    tx.objectStore('imports').put({ ...record, updatedAt: new Date().toISOString() }); await finished; return record;
  }
  async function updateImport(id, patch) {
    const db = await openDatabase(); const tx = db.transaction('imports', 'readwrite'); const store = tx.objectStore('imports');
    let updated = null;
    const finished = new Promise((resolve, reject) => {
      tx.oncomplete = () => updated ? resolve(updated) : reject(new Error('The imported archive no longer exists.'));
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction was aborted.'));
    });
    const request = store.get(String(id));
    request.onsuccess = () => {
      if (!request.result) { tx.abort(); return; }
      updated = { ...request.result, ...patch, id: String(id), updatedAt: new Date().toISOString() };
      store.put(updated);
    };
    request.onerror = () => tx.abort();
    return finished;
  }
  async function listImports() {
    const db = await openDatabase(); const tx = db.transaction('imports', 'readonly'); const finished = done(tx);
    const values = await requestValue(tx.objectStore('imports').getAll()); await finished;
    return (values || []).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  async function putImportedConversation(record) {
    if (!record?.key || !record?.importId || !record?.capture) throw new Error('Imported conversation record is invalid.');
    const db = await openDatabase(); const tx = db.transaction(['conversations', 'conversationIndex'], 'readwrite'); const finished = done(tx);
    tx.objectStore('conversations').put(record);
    tx.objectStore('conversationIndex').put({ key: record.key, importId: record.importId, conversationId: record.conversationId, title: record.title, createdAt: record.createdAt, updatedAt: record.updatedAt, messageCount: record.messageCount, userCount: record.userCount, assistantCount: record.assistantCount, toolCount: record.toolCount });
    await finished; return record;
  }
  async function listImportedConversations(importId) {
    const db = await openDatabase(); const tx = db.transaction('conversationIndex', 'readonly'); const finished = done(tx);
    const values = await requestValue(tx.objectStore('conversationIndex').index('importId').getAll(String(importId))); await finished;
    return (values || []).sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')) || String(a.title).localeCompare(String(b.title)));
  }
  async function getImportedConversation(importId, conversationId) {
    const db = await openDatabase(); const tx = db.transaction('conversations', 'readonly'); const finished = done(tx);
    const value = await requestValue(tx.objectStore('conversations').get(`${importId}::${conversationId}`)); await finished; return value || null;
  }
  async function deleteImport(importId) {
    const db = await openDatabase(); const tx = db.transaction(['imports', 'conversations', 'conversationIndex'], 'readwrite'); const finished = done(tx);
    tx.objectStore('imports').delete(String(importId));
    for (const storeName of ['conversations', 'conversationIndex']) {
      const request = tx.objectStore(storeName).index('importId').openCursor(IDBKeyRange.only(String(importId)));
      request.onsuccess = () => { const cursor = request.result; if (cursor) { cursor.delete(); cursor.continue(); } };
    }
    await finished; return true;
  }
  return { DB_NAME, DB_VERSION, openDatabase, getImport, putImport, updateImport, listImports, putImportedConversation, listImportedConversations, getImportedConversation, deleteImport };
});

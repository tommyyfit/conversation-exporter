const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class FakeRequest {
  constructor() { this.result = undefined; this.error = null; this.onsuccess = null; this.onerror = null; }
}

class FakeTransaction {
  constructor(db, names, mode) {
    this.db = db;
    this.names = Array.isArray(names) ? names : [names];
    this.mode = mode;
    this.pending = 0;
    this.done = false;
    this.aborted = false;
    this.error = null;
    this.oncomplete = null;
    this.onerror = null;
    this.onabort = null;
  }
  objectStore(name) {
    if (!this.names.includes(name)) throw new Error(`Store ${name} is outside this transaction`);
    return new FakeObjectStore(this, this.db.stores.get(name));
  }
  enqueue(request, action) {
    this.pending++;
    queueMicrotask(() => {
      if (this.aborted) return;
      try {
        request.result = action();
        request.onsuccess?.({ target: request });
        this.pending--;
        this.maybeComplete();
      } catch (error) {
        request.error = error;
        this.error = error;
        request.onerror?.({ target: request });
        this.pending--;
        this.onerror?.({ target: this });
        this.maybeComplete();
      }
    });
    return request;
  }
  maybeComplete() {
    if (this.pending !== 0 || this.done || this.aborted) return;
    queueMicrotask(() => {
      if (this.pending !== 0 || this.done || this.aborted) return;
      this.done = true;
      this.oncomplete?.({ target: this });
    });
  }
  abort() {
    if (this.done || this.aborted) return;
    this.aborted = true;
    this.error = new Error('AbortError');
    queueMicrotask(() => this.onabort?.({ target: this }));
  }
}

class FakeObjectStore {
  constructor(transaction, map) { this.transaction = transaction; this.map = map; }
  createIndex(name) { return new FakeIndex(this.transaction, this.map); }
  put(value) {
    const request = new FakeRequest();
    return this.transaction.enqueue(request, () => {
      const key = value.id || value.conversationId;
      this.map.set(key, structuredClone(value));
      return key;
    });
  }
  get(key) {
    const request = new FakeRequest();
    return this.transaction.enqueue(request, () => {
      const value = this.map.get(key);
      return value ? structuredClone(value) : undefined;
    });
  }
  getAll() {
    const request = new FakeRequest();
    return this.transaction.enqueue(request, () => [...this.map.values()].map(value => structuredClone(value)));
  }
  delete(key) {
    const request = new FakeRequest();
    return this.transaction.enqueue(request, () => { this.map.delete(key); return undefined; });
  }
  index(name) {
    if (name !== 'conversationId') throw new Error(`Unknown index: ${name}`);
    return new FakeIndex(this.transaction, this.map);
  }
}

class FakeIndex {
  constructor(transaction, map) { this.transaction = transaction; this.map = map; }
  getAll(value) {
    const request = new FakeRequest();
    return this.transaction.enqueue(request, () => [...this.map.values()].filter(item => item.conversationId === value).map(item => structuredClone(item)));
  }
  openCursor(value) {
    const request = new FakeRequest();
    const matches = [...this.map.entries()].filter(([, item]) => item.conversationId === value);
    this.transaction.pending++;
    let index = 0;
    const advance = () => queueMicrotask(() => {
      if (this.transaction.aborted) return;
      if (index >= matches.length) {
        request.result = null;
        request.onsuccess?.({ target: request });
        this.transaction.pending--;
        this.transaction.maybeComplete();
        return;
      }
      const [key, value] = matches[index];
      request.result = {
        value: structuredClone(value),
        delete: () => this.map.delete(key),
        continue: () => { index++; advance(); }
      };
      request.onsuccess?.({ target: request });
    });
    advance();
    return request;
  }
}

class FakeDatabase {
  constructor() {
    this.stores = new Map();
    this.objectStoreNames = { contains: name => this.stores.has(name) };
    this.onversionchange = null;
  }
  createObjectStore(name) { this.stores.set(name, new Map()); return new FakeObjectStore(new FakeTransaction(this, [name], 'readwrite'), this.stores.get(name)); }
  transaction(names, mode) { return new FakeTransaction(this, names, mode); }
  close() {}
}

const fakeIndexedDB = {
  db: null,
  open() {
    const request = new FakeRequest();
    queueMicrotask(() => {
      if (!this.db) {
        this.db = new FakeDatabase();
        request.result = this.db;
        request.onupgradeneeded?.({ target: request });
      }
      request.result = this.db;
      request.onsuccess?.({ target: request });
    });
    return request;
  }
};

const context = { indexedDB: fakeIndexedDB, console, Promise, Date, String, Number, Object, Array, Error, Map, Set, structuredClone, queueMicrotask };
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(require.resolve('../db.js'), 'utf8'), context, { filename: 'db.js' });
const db = context.TOMMYYDB;

(async () => {
  const id = 'db-test-12345678';
  const job = { conversationId: id, status: 'running', pageCount: 0, rawMessageCount: 0, tabId: 7 };
  await db.resetJob(job);
  await db.savePage(id, 0, { messages: [{ id: 'm1' }], pageInfo: { has_previous_page: true, start_cursor: 'c1' } }, { ...job, pageCount: 1, rawMessageCount: 1 });
  await db.savePage(id, 1, { messages: [{ id: 'm2' }], pageInfo: { has_previous_page: false, start_cursor: null } }, { ...job, pageCount: 2, rawMessageCount: 2 });
  const storedJob = await db.getJob(id);
  const pages = await db.getPages(id);
  assert.equal(storedJob.pageCount, 2);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].messages[0].id, 'm1');
  assert.equal(pages[1].messages[0].id, 'm2');
  await db.replaceWithSinglePage(id, { messages: [{ id: 'legacy-root' }], pageInfo: { has_previous_page: false, start_cursor: null } }, {
    ...storedJob,
    pageCount: 1,
    rawMessageCount: 1,
    pageOrder: 'chronological',
    hasPreviousPage: false,
    nextCursor: null
  });
  const replacedPages = await db.getPages(id);
  assert.equal(replacedPages.length, 1);
  assert.equal(replacedPages[0].messages[0].id, 'legacy-root');
  const replacedJob = await db.getJob(id);
  assert.equal(replacedJob.pageCount, 1);
  const updated = await db.updateJob(id, { status: 'complete', hasPreviousPage: false });
  assert.equal(updated.status, 'complete');
  assert.equal((await db.listJobs()).length, 1);
  await db.deleteJob(id);
  assert.equal(await db.getJob(id), null);
  assert.equal((await db.getPages(id)).length, 0);
  console.log('PASS: IndexedDB contract — reset, atomic page/job save, ordered retrieval, atomic legacy replacement, update, list and delete.');
})().catch(error => { console.error(error); process.exitCode = 1; });

const $ = id => document.getElementById(id);
let imports = [];
let activeImportId = '';
let conversations = [];
let selectedConversationId = '';
let importWorker = null;
let packWorker = null;
let isImporting = false;

function formatNumber(value) { return new Intl.NumberFormat().format(Number(value) || 0); }
function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 512 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (512 * 1024 * 1024)).toFixed(2)} GB`;
}
function setMessage(element, message, state = '') {
  element.textContent = message || '';
  element.classList.toggle('error', state === 'error');
  element.classList.toggle('success', state === 'success');
}
function safeDate(value) {
  if (!value) return 'Date not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date not available' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}
function showProgress(visible, title = '', detail = '', count = '', percent = 0) {
  $('importProgress').hidden = !visible;
  $('progressTitle').textContent = title;
  $('progressDetail').textContent = detail;
  $('progressCount').textContent = count;
  $('progressFill').style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

async function refreshImports(preferredId = activeImportId) {
  imports = await TOMMYYDB.listImports();
  $('libraryPanel').hidden = imports.length === 0;
  $('archiveCount').textContent = String(imports.length);
  if (!imports.length) {
    activeImportId = '';
    conversations = [];
    selectedConversationId = '';
    $('selectedPanel').hidden = true;
    return;
  }
  activeImportId = imports.some(item => item.id === preferredId) ? preferredId : imports[0].id;
  renderArchiveList();
  await loadConversations();
}

function renderArchiveList() {
  const host = $('archiveList');
  host.replaceChildren();
  for (const item of imports) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'archive-chip';
    button.setAttribute('aria-pressed', String(item.id === activeImportId));
    const name = document.createElement('strong');
    name.textContent = item.fileName || 'ChatGPT export';
    const meta = document.createElement('small');
    meta.textContent = `${formatNumber(item.conversationCount)} chats`;
    button.append(name, meta);
    button.addEventListener('click', () => {
      activeImportId = item.id;
      selectedConversationId = '';
      renderArchiveList();
      loadConversations();
    });
    host.append(button);
  }
}

async function loadConversations() {
  if (!activeImportId) return;
  conversations = await TOMMYYDB.listImportedConversations(activeImportId);
  $('conversationHeading').textContent = `${formatNumber(conversations.length)} conversations`;
  renderConversations();
  const currentExists = conversations.some(item => item.conversationId === selectedConversationId);
  if (!currentExists) selectedConversationId = '';
  if (!selectedConversationId && conversations.length) selectedConversationId = conversations[0].conversationId;
  if (selectedConversationId) await selectConversation(selectedConversationId);
  else $('selectedPanel').hidden = true;
}

function renderConversations() {
  const query = $('searchInput').value.trim().toLowerCase();
  const filtered = conversations.filter(item => String(item.title || '').toLowerCase().includes(query));
  const host = $('conversationList');
  host.replaceChildren();
  $('emptySearch').hidden = filtered.length !== 0 || !query;
  for (const item of filtered) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'conversation-row';
    button.setAttribute('aria-pressed', String(item.conversationId === selectedConversationId));
    const copy = document.createElement('span');
    copy.style.minWidth = '0';
    const name = document.createElement('span');
    name.className = 'conversation-title';
    name.textContent = item.title || 'Untitled conversation';
    const sub = document.createElement('span');
    sub.className = 'conversation-sub';
    sub.textContent = `${safeDate(item.updatedAt || item.createdAt)} · ${formatNumber(item.userCount)} user messages`;
    copy.append(name, sub);
    const count = document.createElement('span');
    count.className = 'conversation-count';
    count.textContent = `${formatNumber(item.messageCount)} msgs`;
    button.append(copy, count);
    button.addEventListener('click', () => selectConversation(item.conversationId));
    host.append(button);
  }
}

async function selectConversation(conversationId) {
  selectedConversationId = String(conversationId);
  renderConversations();
  const record = await TOMMYYDB.getImportedConversation(activeImportId, selectedConversationId);
  if (!record?.capture) {
    $('selectedPanel').hidden = true;
    setMessage($('importMessage'), 'This conversation could not be loaded from local storage.', 'error');
    return;
  }
  const capture = record.capture;
  $('selectedPanel').hidden = false;
  $('selectedTitle').textContent = capture.title || 'Untitled conversation';
  $('selectedDate').textContent = safeDate(capture.updatedAt || capture.createdAt);
  $('selectedCounts').textContent = `${formatNumber(capture.messageCount)} messages · ${formatNumber(capture.characterCount)} characters`;
  const first = capture.messages[0];
  const last = capture.messages[capture.messages.length - 1];
  $('firstPreview').textContent = first ? `${String(first.role).toUpperCase()}: ${String(first.content || '[No text content]').slice(0, 320)}` : 'No message preview available.';
  $('lastPreview').textContent = last ? `${String(last.role).toUpperCase()}: ${String(last.content || '[No text content]').slice(0, 320)}` : 'No message preview available.';
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function startImport(file) {
  if (!file) return;
  if (!/\.zip$/i.test(file.name) && file.type !== 'application/zip') {
    setMessage($('importMessage'), 'Choose the original ChatGPT export ZIP file.', 'error');
    return;
  }
  if (file.size < 22 || file.size > 512 * 1024 * 1024) {
    setMessage($('importMessage'), 'The ZIP must be larger than 22 bytes and no larger than 512 MB.', 'error');
    return;
  }
  if (isImporting) return;
  isImporting = true;
  $('dropZone').disabled = true;
  setMessage($('importMessage'), '');
  showProgress(true, 'Reading your archive…', 'The file is processed locally in a separate worker.', 'Preparing', 2);
  importWorker = new Worker(chrome.runtime.getURL('import-worker.js'));
  importWorker.onmessage = async event => {
    const data = event.data || {};
    if (data.type === 'progress') {
      const progress = Number(data.processed) || 0;
      const percent = data.total ? (progress / data.total) * 100 : Math.min(92, 8 + Math.log2(progress + 1) * 12);
      showProgress(true, data.stage === 'reading' ? 'Reading conversation data…' : 'Importing conversations…', data.message || 'Processing locally.', `${formatNumber(progress)} processed`, percent);
    } else if (data.type === 'complete') {
      importWorker?.terminate(); importWorker = null; isImporting = false; $('dropZone').disabled = false;
      showProgress(false);
      const count = data.summary?.conversationCount || 0;
      const warnings = data.summary?.warningCount || 0;
      setMessage($('importMessage'), data.alreadyImported ? `This archive is already in your library (${formatNumber(count)} conversations).` : `Imported ${formatNumber(count)} conversations${warnings ? ` with ${warnings} warning(s)` : ''}.`, warnings ? '' : 'success');
      await refreshImports(data.importId);
    } else if (data.type === 'error') {
      importWorker?.terminate(); importWorker = null; isImporting = false; $('dropZone').disabled = false;
      showProgress(false);
      setMessage($('importMessage'), `${data.message} Any conversations already saved remain available. Select the same ZIP again to resume.`, 'error');
      await refreshImports(activeImportId);
    }
  };
  importWorker.onerror = async event => {
    importWorker?.terminate(); importWorker = null; isImporting = false; $('dropZone').disabled = false;
    showProgress(false);
    setMessage($('importMessage'), event.message || 'The import worker stopped unexpectedly. Re-select the ZIP to resume.', 'error');
    await refreshImports(activeImportId);
  };
  file.arrayBuffer().then(buffer => importWorker?.postMessage({ type: 'IMPORT', buffer, fileName: file.name }, [buffer])).catch(error => {
    importWorker?.terminate(); importWorker = null; isImporting = false; $('dropZone').disabled = false;
    showProgress(false); setMessage($('importMessage'), error.message || 'Could not read the selected ZIP.', 'error');
  });
}

function buildDownload(format) {
  if (!activeImportId || !selectedConversationId || packWorker) return;
  const buttons = ['downloadPack', 'downloadMarkdown', 'downloadJson'].map($);
  buttons.forEach(button => { button.disabled = true; });
  setMessage($('downloadMessage'), 'Preparing your archive locally…');
  packWorker = new Worker(chrome.runtime.getURL('pack-worker.js'));
  packWorker.onmessage = event => {
    const data = event.data || {};
    if (data.type === 'progress') {
      setMessage($('downloadMessage'), data.message || 'Preparing files…');
    } else if (data.type === 'complete') {
      downloadBlob(data.filename, data.blob);
      setMessage($('downloadMessage'), `Downloaded ${data.filename} · ${formatNumber(data.summary?.messageCount)} messages.`, 'success');
      finishWorker();
    } else if (data.type === 'error') {
      setMessage($('downloadMessage'), data.message, 'error');
      finishWorker();
    }
  };
  packWorker.onerror = event => {
    setMessage($('downloadMessage'), event.message || 'Archive generation failed.', 'error');
    finishWorker();
  };
  packWorker.postMessage({ importId: activeImportId, conversationId: selectedConversationId, format });
  function finishWorker() {
    packWorker?.terminate(); packWorker = null;
    buttons.forEach(button => { button.disabled = false; });
  }
}

async function deleteSelectedArchive() {
  const archive = imports.find(item => item.id === activeImportId);
  if (!archive) return;
  const count = archive.conversationCount || 0;
  if (!confirm(`Delete the imported archive “${archive.fileName}” and its ${count} locally stored conversation(s)? This does not delete your original ZIP or ChatGPT conversations.`)) return;
  await TOMMYYDB.deleteImport(activeImportId);
  activeImportId = '';
  selectedConversationId = '';
  setMessage($('importMessage'), 'The selected archive and its local conversation copies were deleted.', 'success');
  await refreshImports();
}

function bindEvents() {
  $('dropZone').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', event => {
    const file = event.target.files?.[0];
    startImport(file);
    event.target.value = '';
  });
  $('dropZone').addEventListener('dragover', event => { event.preventDefault(); $('dropZone').classList.add('dragging'); });
  $('dropZone').addEventListener('dragleave', () => $('dropZone').classList.remove('dragging'));
  $('dropZone').addEventListener('drop', event => {
    event.preventDefault(); $('dropZone').classList.remove('dragging');
    startImport(event.dataTransfer?.files?.[0]);
  });
  $('searchInput').addEventListener('input', renderConversations);
  $('downloadPack').addEventListener('click', () => buildDownload('pack'));
  $('downloadMarkdown').addEventListener('click', () => buildDownload('markdown'));
  $('downloadJson').addEventListener('click', () => buildDownload('json'));
  $('deleteArchiveButton').addEventListener('click', deleteSelectedArchive);
}

async function init() {
  bindEvents();
  try { await refreshImports(''); }
  catch (error) { setMessage($('importMessage'), error.message || 'Could not open local archive storage.', 'error'); }
}
init();

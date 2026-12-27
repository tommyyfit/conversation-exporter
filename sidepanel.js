const $ = id => document.getElementById(id);
let activeTab = null;
let activeContext = null;
let selectedJob = null;
let displayState = 'idle';
let summary = null;
let summaryFor = '';
let summaryLoadingFor = '';
let summaryFailedFor = '';
let activePackWorker = null;
let pendingConversationId = '';

function formatNumber(value) {
  return new Intl.NumberFormat().format(Number(value) || 0);
}

function getConversationContext(tab) {
  const parsed = new URL(tab.url);
  if (!['chatgpt.com', 'chat.openai.com'].includes(parsed.hostname)) {
    throw new Error('Open a ChatGPT conversation to start a new capture.');
  }
  const match = parsed.pathname.match(/\/c\/([a-z0-9_-]{8,})/i);
  if (!match) throw new Error('Open the specific ChatGPT conversation you want to export.');
  const components = parsed.pathname.split('/').filter(Boolean);
  const marker = components.lastIndexOf('c');
  const projectId = components.slice(0, marker).find(component => component.startsWith('g-p-')) || '';
  return {
    conversationId: match[1],
    projectId,
    url: parsed.href,
    title: String(tab.title || 'ChatGPT conversation').replace(/\s*[|—-]\s*ChatGPT\s*$/i, '').trim() || 'ChatGPT conversation',
    tabId: tab.id
  };
}

function setStatus(text, state = 'idle', detail = '') {
  $('statusText').textContent = text;
  $('statusDetail').textContent = detail;
  $('statusDot').className = `status-dot ${state}`.trim();
}

function setJobMessage(text, isError = false) {
  $('jobMessage').textContent = text;
  $('jobMessage').classList.toggle('error', isError);
}

function setDownloadMessage(text, isError = false) {
  $('downloadMessage').textContent = text;
  $('downloadMessage').classList.toggle('error', isError);
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] || null;
}

async function getAgentStatus(tabId) {
  if (!Number.isInteger(Number(tabId))) return null;
  try {
    return await chrome.tabs.sendMessage(Number(tabId), { type: 'PING_AGENT' });
  } catch {
    return null;
  }
}

async function waitForJob(conversationId, attempts = 20) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const job = await TOMMYYDB.getJob(conversationId);
    if (job) return job;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return null;
}

async function ensureAgent(tabId) {
  let ping = await getAgentStatus(tabId);
  if (ping?.ok) return true;
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    files: ['core.js', 'capture-engine.js', 'capture-agent.js']
  });
  ping = await getAgentStatus(tabId);
  if (!ping?.ok) throw new Error('Could not start the capture agent in the ChatGPT tab. Reload the page and try again.');
  return true;
}

async function loadCurrentState() {
  activeTab = await getActiveTab();
  activeContext = null;
  if (activeTab?.url) {
    try { activeContext = getConversationContext(activeTab); }
    catch { /* The active tab may be another site or the ChatGPT home page. */ }
  }

  const jobs = await TOMMYYDB.listJobs();
  if (activeContext) {
    selectedJob = await TOMMYYDB.getJob(activeContext.conversationId);
    if (!selectedJob) selectedJob = jobs.find(job => job.status === 'running') || jobs.find(job => job.status === 'paused') || null;
  } else {
    selectedJob = jobs.find(job => job.status === 'running') || jobs.find(job => job.status === 'paused') || jobs[0] || null;
  }

  displayState = selectedJob?.status || 'idle';
  if (selectedJob?.status === 'running') {
    const ping = await getAgentStatus(selectedJob.tabId);
    if (!ping?.ok || !ping.running) displayState = 'interrupted';
  }
  await render();
}

function render() {
  const sameConversation = Boolean(activeContext && selectedJob && activeContext.conversationId === selectedJob.conversationId);
  const job = selectedJob;
  const status = displayState || job?.status || 'idle';

  if (job && status === 'running') {
    setStatus(sameConversation ? 'Capturing full conversation' : 'Capture running in background', 'busy', 'Switching tabs is safe. Saved pages are independent of this panel.');
  } else if (job && status === 'interrupted') {
    setStatus('Saved progress available', 'bad', 'The source tab was reloaded or closed. Resume when the same conversation is open.');
  } else if (job && status === 'paused') {
    setStatus('Capture paused', 'idle', sameConversation ? activeContext.title : 'Saved pages are ready to resume.');
  } else if (sameConversation && status === 'complete') {
    setStatus('Complete history saved', 'good', activeContext.title);
  } else if (activeContext) {
    setStatus('ChatGPT conversation detected', 'good', activeContext.title);
  } else if (job) {
    setStatus('Saved conversation available', 'idle', 'Open its ChatGPT tab to resume or download.');
  } else {
    setStatus('Waiting for ChatGPT', 'idle', 'Open a conversation, or keep browsing while a saved capture runs.');
  }

  if (!job) {
    $('jobTitle').textContent = activeContext ? 'Ready for a full export' : 'Ready when you are';
    $('jobSubtitle').textContent = activeContext ? activeContext.title : 'Open a ChatGPT conversation to start capturing its full history.';
    $('progressPanel').hidden = true;
    $('captureMetrics').hidden = true;
    $('resultsPanel').hidden = true;
    $('startButton').hidden = false;
    $('startButton').disabled = !activeContext;
    $('startButton').querySelector('span:last-child').textContent = 'Start full capture';
    $('resumeButton').hidden = true;
    $('pauseButton').hidden = true;
    $('freshButton').hidden = true;
    $('deleteCaptureButton').hidden = true;
    setJobMessage('Switching tabs or closing this panel will not stop a capture. Each completed API page is saved locally.');
    return;
  }

  $('jobTitle').textContent = job.title || 'ChatGPT conversation';
  $('jobSubtitle').textContent = `Conversation · ${job.conversationId}`;
  $('captureMetrics').hidden = !job.pageCount;
  $('metricPages').textContent = formatNumber(job.pageCount);
  $('metricMessages').textContent = formatNumber(job.rawMessageCount);
  $('metricSaved').textContent = formatNumber(job.pageCount);

  const isRunning = status === 'running';
  const isPaused = status === 'paused' || status === 'interrupted';
  const isComplete = status === 'complete';
  $('progressPanel').hidden = !(isRunning || isPaused || status === 'fallback');
  $('progressLabel').textContent = isRunning ? 'Fetching conversation history' : isPaused ? 'Capture paused · progress saved' : 'Checking fallback history route';
  $('progressPage').textContent = `${formatNumber(job.pageCount)} page${job.pageCount === 1 ? '' : 's'} saved`;
  $('progressMessages').textContent = `${formatNumber(job.rawMessageCount)} raw messages saved`;
  $('progressElapsed').textContent = isRunning ? 'Saved after every page' : 'Resume to continue from the last saved page';
  $('progressFill').classList.toggle('indeterminate', isRunning || status === 'fallback');
  $('progressFill').style.width = isRunning || status === 'fallback' ? '34%' : '0%';

  const canStartDifferent = Boolean(activeContext && !sameConversation && !isRunning && job.status !== 'running');
  const canStartSame = Boolean(activeContext && sameConversation && !isComplete && !isRunning && !isPaused);
  $('startButton').hidden = !(canStartDifferent || canStartSame);
  $('startButton').disabled = !activeContext || (isRunning && !sameConversation);
  $('startButton').querySelector('span:last-child').textContent = 'Start full capture';
  $('resumeButton').hidden = !isPaused;
  $('pauseButton').hidden = !isRunning;
  $('freshButton').hidden = !((isComplete || isPaused) && sameConversation);
  $('deleteCaptureButton').hidden = !(isPaused || isComplete);
  $('resultsPanel').hidden = !isComplete;

  if (isRunning) {
    setJobMessage(job.retryNotice || 'This capture runs in the original ChatGPT tab. Switching tabs is safe; keep that ChatGPT tab open.');
  } else if (isPaused) {
    setJobMessage(job.error || 'Saved pages are safe. Resume to continue from the last confirmed cursor.', Boolean(job.error));
  } else if (isComplete) {
    setJobMessage('ChatGPT confirmed that the oldest history page was reached. The saved pages are ready for export.');
  } else {
    setJobMessage(job.error || 'Ready to continue.');
  }

  if (isComplete) {
    if (summaryFor !== job.conversationId && summaryLoadingFor !== job.conversationId && summaryFailedFor !== job.conversationId) loadSummary(job.conversationId);
  } else {
    summary = null;
    summaryFor = '';
    summaryFailedFor = '';
  }
}

async function loadSummary(conversationId) {
  summaryLoadingFor = conversationId;
  summary = null;
  const worker = new Worker(chrome.runtime.getURL('pack-worker.js'));
  worker.onmessage = event => {
    const data = event.data || {};
    if (data.type === 'summary') {
      summary = data.summary;
      summaryFor = conversationId;
      summaryLoadingFor = '';
      summaryFailedFor = '';
      if (selectedJob?.conversationId === conversationId && selectedJob.status === 'complete') renderSummary();
      worker.terminate();
    } else if (data.type === 'error') {
      summaryLoadingFor = '';
      summaryFailedFor = conversationId;
      setDownloadMessage(data.message, true);
      worker.terminate();
    }
  };
  worker.onerror = error => {
    summaryLoadingFor = '';
    summaryFailedFor = conversationId;
    setDownloadMessage(error.message || 'Could not load capture summary.', true);
    worker.terminate();
  };
  worker.postMessage({ type: 'BUILD', conversationId, format: 'summary' });
}

function renderSummary() {
  if (!summary) return;
  $('resultMessages').textContent = formatNumber(summary.messageCount);
  $('resultUsers').textContent = formatNumber(summary.userCount);
  $('resultAssistant').textContent = formatNumber(summary.assistantCount);
  $('resultTools').textContent = formatNumber(summary.toolCount);
  $('firstPreview').textContent = summary.firstPreview || 'No text preview available.';
  $('lastPreview').textContent = summary.lastPreview || 'No text preview available.';
}

async function startCapture(resume = false) {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error('No active browser tab.');
  const context = getConversationContext(tab);
  activeTab = tab;
  activeContext = context;
  if (!resume && selectedJob?.status === 'running' && selectedJob.conversationId !== context.conversationId) {
    throw new Error('Another conversation is already being captured. Pause or finish it before starting a second capture.');
  }
  if (!resume && selectedJob?.conversationId === context.conversationId && selectedJob.pageCount > 0) {
    if (!confirm('Start a fresh capture and replace the pages already saved for this conversation?')) return;
  }
  await ensureAgent(tab.id);
  pendingConversationId = context.conversationId;
  const response = await chrome.tabs.sendMessage(tab.id, {
    type: 'START_CAPTURE',
    context,
    resume
  });
  if (!response?.ok || response.alreadyRunning) {
    pendingConversationId = '';
    throw new Error(response?.error || 'A capture is already finishing in this tab. Wait a moment and retry.');
  }
  selectedJob = await waitForJob(context.conversationId) || selectedJob;
  pendingConversationId = '';
  if (!selectedJob || selectedJob.conversationId !== context.conversationId) throw new Error('The capture did not create a saved job. Retry or reload the extension.');
  displayState = selectedJob.status === 'complete' ? 'complete' : selectedJob.status === 'paused' ? 'paused' : 'running';
  render();
  setJobMessage(selectedJob.status === 'complete' ? 'The complete history was captured successfully.' : resume ? 'Resuming from the last saved page…' : 'Capture started. You can switch tabs; the ChatGPT tab will continue fetching history.');
}

async function resumeCapture() {
  if (!selectedJob) return;
  activeTab = await getActiveTab();
  activeContext = null;
  if (activeTab?.url) {
    try { activeContext = getConversationContext(activeTab); }
    catch { /* use the saved source tab below */ }
  }
  let targetTab = null;
  if (activeContext?.conversationId === selectedJob.conversationId) targetTab = activeTab;
  if (!targetTab && Number.isInteger(Number(selectedJob.tabId))) {
    try { targetTab = await chrome.tabs.get(Number(selectedJob.tabId)); }
    catch { targetTab = null; }
  }
  if (!targetTab?.id || !targetTab.url) throw new Error('Open the original ChatGPT conversation first, then choose Resume saved capture.');
  const context = getConversationContext(targetTab);
  if (context.conversationId !== selectedJob.conversationId) throw new Error('The selected tab is a different conversation. Open the saved conversation to resume.');
  activeTab = targetTab;
  activeContext = context;
  await ensureAgent(targetTab.id);
  pendingConversationId = context.conversationId;
  const response = await chrome.tabs.sendMessage(targetTab.id, { type: 'START_CAPTURE', context, resume: true });
  if (!response?.ok || response.alreadyRunning) {
    pendingConversationId = '';
    throw new Error(response?.error || 'This conversation is already being captured in that tab.');
  }
  selectedJob = await waitForJob(context.conversationId) || await TOMMYYDB.getJob(context.conversationId);
  pendingConversationId = '';
  if (!selectedJob || selectedJob.conversationId !== context.conversationId) throw new Error('The saved capture could not be reloaded.');
  displayState = selectedJob.status === 'complete' ? 'complete' : selectedJob.status === 'paused' ? 'paused' : 'running';
  render();
}

async function pauseCapture() {
  if (!selectedJob) return;
  try {
    const response = await chrome.tabs.sendMessage(Number(selectedJob.tabId), { type: 'PAUSE_CAPTURE' });
    if (!response?.ok) throw new Error('The capture agent did not accept the pause request.');
    setJobMessage('Pause requested. The current page will finish and then progress will be saved.');
  } catch (error) {
    throw new Error(`Could not reach the source ChatGPT tab. Saved pages remain safe. ${error?.message || ''}`);
  }
}

async function freshCapture() {
  if (!activeContext) throw new Error('Open the conversation you want to recapture.');
  await startCapture(false);
}

async function deleteSavedCapture() {
  if (!selectedJob) return;
  if (displayState === 'running') throw new Error('Pause the capture before deleting its saved pages.');
  const title = selectedJob.title || 'this conversation';
  if (!confirm(`Delete the locally saved pages for “${title}”? This cannot be undone. Your original ChatGPT conversation will not be changed.`)) return;
  await TOMMYYDB.deleteJob(selectedJob.conversationId);
  selectedJob = null;
  displayState = 'idle';
  summary = null;
  summaryFor = '';
  summaryFailedFor = '';
  setDownloadMessage('Local capture deleted. The original ChatGPT conversation is unchanged.');
  await loadCurrentState();
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

function buildDownload(format) {
  if (!selectedJob || selectedJob.status !== 'complete') return;
  if (activePackWorker) activePackWorker.terminate();
  const buttons = ['downloadPackButton', 'downloadMarkdownButton', 'downloadJsonButton'];
  buttons.forEach(id => { $(id).disabled = true; });
  setDownloadMessage(format === 'pack' ? 'Preparing the complete continuity pack…' : 'Preparing the complete archive…');
  const worker = new Worker(chrome.runtime.getURL('pack-worker.js'));
  activePackWorker = worker;
  worker.onmessage = event => {
    const data = event.data || {};
    if (data.type === 'progress') {
      setDownloadMessage(data.message || 'Preparing download…');
    } else if (data.type === 'complete') {
      downloadBlob(data.filename, data.blob);
      const summaryText = data.summary?.messageCount
        ? `${formatNumber(data.summary.messageCount)} messages · ${formatNumber(data.summary.pageCount || selectedJob.pageCount)} pages`
        : 'Archive prepared';
      setDownloadMessage(`Download started · ${summaryText}${data.summary?.fileCount ? ` · ${data.summary.fileCount} files` : ''}${data.summary?.compression ? ` · ${data.summary.compression}` : ''}`);
      worker.terminate();
      if (activePackWorker === worker) activePackWorker = null;
      buttons.forEach(id => { $(id).disabled = false; });
    } else if (data.type === 'error') {
      setDownloadMessage(data.message || 'The download could not be prepared.', true);
      worker.terminate();
      if (activePackWorker === worker) activePackWorker = null;
      buttons.forEach(id => { $(id).disabled = false; });
    }
  };
  worker.onerror = error => {
    setDownloadMessage(error.message || 'The archive worker failed.', true);
    worker.terminate();
    if (activePackWorker === worker) activePackWorker = null;
    buttons.forEach(id => { $(id).disabled = false; });
  };
  worker.postMessage({ type: 'BUILD', conversationId: selectedJob.conversationId, format });
}

async function refreshJob() {
  if (!selectedJob?.conversationId) return;
  const previousDisplayState = displayState;
  const latest = await TOMMYYDB.getJob(selectedJob.conversationId);
  if (!latest) return;
  const changed = latest.updatedAt !== selectedJob.updatedAt || latest.status !== selectedJob.status || latest.pageCount !== selectedJob.pageCount;
  selectedJob = latest;
  if (latest.status === 'running') {
    const ping = await getAgentStatus(latest.tabId);
    displayState = ping?.ok && ping.running ? 'running' : 'interrupted';
  } else {
    displayState = latest.status;
  }
  if (changed || previousDisplayState !== displayState || (latest.status === 'complete' && !summary && summaryFailedFor !== latest.conversationId)) render();
}

function showError(error) {
  setJobMessage(error?.message || String(error), true);
}

$('startButton').addEventListener('click', () => startCapture(false).catch(showError));
$('resumeButton').addEventListener('click', () => resumeCapture().catch(showError));
$('pauseButton').addEventListener('click', () => pauseCapture().catch(showError));
$('freshButton').addEventListener('click', () => freshCapture().catch(showError));
$('deleteCaptureButton').addEventListener('click', () => deleteSavedCapture().catch(showError));
$('downloadPackButton').addEventListener('click', () => buildDownload('pack'));
$('downloadMarkdownButton').addEventListener('click', () => buildDownload('markdown'));
$('downloadJsonButton').addEventListener('click', () => buildDownload('json'));

chrome.runtime.onMessage.addListener(message => {
  if (message?.type === 'JOB_UPDATED' && (message.job?.conversationId === selectedJob?.conversationId || message.job?.conversationId === pendingConversationId)) {
    selectedJob = message.job;
    displayState = message.job.status;
    render();
  }
});

chrome.tabs.onActivated.addListener(async () => {
  try {
    const next = await getActiveTab();
    activeTab = next;
    activeContext = null;
    if (next?.url) {
      try { activeContext = getConversationContext(next); }
      catch { /* browsing outside a ChatGPT conversation */ }
    }
    if (activeContext) {
      const activeJob = await TOMMYYDB.getJob(activeContext.conversationId);
      if (activeJob) selectedJob = activeJob;
      else if (selectedJob?.status !== 'running') selectedJob = null;
    } else if (selectedJob?.status !== 'running') {
      selectedJob = null;
    }
    render();
  } catch (error) {
    setStatus('Could not inspect active tab', 'bad', error?.message || '');
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (tabId !== activeTab?.id || (!changeInfo.url && changeInfo.status !== 'complete')) return;
  try {
    activeTab = await chrome.tabs.get(tabId);
    activeContext = null;
    try { activeContext = getConversationContext(activeTab); } catch { /* not a conversation page */ }
    if (activeContext) {
      const existing = await TOMMYYDB.getJob(activeContext.conversationId);
      if (existing) selectedJob = existing;
      else if (selectedJob?.status !== 'running') selectedJob = null;
    } else if (selectedJob?.status !== 'running') {
      selectedJob = null;
    }
    render();
  } catch { /* tab may have closed */ }
});

(async () => {
  try {
    await loadCurrentState();
    setInterval(() => refreshJob().catch(() => {}), 1200);
  } catch (error) {
    setStatus('Local database unavailable', 'bad', error?.message || '');
    setJobMessage('The local IndexedDB store could not be opened. Reload the extension and retry.', true);
  }
})();

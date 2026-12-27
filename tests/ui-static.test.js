const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const agent = fs.readFileSync(path.join(root, 'capture-agent.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'pack-worker.js'), 'utf8');

assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, '1.7.0');
assert.equal(manifest.minimum_chrome_version, '116');
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'sidePanel']);
assert.deepEqual(manifest.host_permissions, ['https://chatgpt.com/*', 'https://chat.openai.com/*']);
assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
assert.equal(manifest.background.service_worker, 'background.js');
assert.equal(manifest.action.default_popup, undefined, 'the fragile popup must be removed');
assert.equal(manifest.content_scripts, undefined, 'the capture agent is injected only on demand');

for (const size of [16, 32, 48, 128]) {
  const iconPath = path.join(root, 'icons', `icon-${size}.png`);
  assert.ok(fs.existsSync(iconPath), `missing ${size}px extension icon`);
  const png = fs.readFileSync(iconPath);
  assert.equal(png.readUInt32BE(16), size);
  assert.equal(png.readUInt32BE(20), size);
}

for (const id of ['startButton', 'resumeButton', 'pauseButton', 'freshButton', 'deleteCaptureButton', 'downloadPackButton', 'downloadMarkdownButton', 'downloadJsonButton', 'progressPanel', 'resultsPanel']) {
  assert.match(html, new RegExp(`id="${id}"`), `missing side panel control: ${id}`);
}
assert.match(html, /icons\/icon-128\.png/);
assert.match(html, /Switching browser tabs will not stop a capture/);
assert.match(sidepanel, /new Worker\(chrome\.runtime\.getURL\('pack-worker\.js'\)\)/);
assert.match(sidepanel, /chrome\.tabs\.sendMessage/);
assert.match(sidepanel, /chrome\.scripting\.executeScript/);
assert.match(agent, /TOMMYYCaptureEngine\.run/);
assert.match(agent, /DB_SAVE_PAGE/);
assert.match(background, /pageIndex !== job\.pageCount/);
assert.match(background, /senderConversationId/);
assert.match(worker, /TOMMYYDB\.getPages/);
assert.match(worker, /capture\.captureCompleteness !== 'complete'/);
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
const jsIds = new Set([...sidepanel.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]));
for (const id of jsIds) assert.ok(htmlIds.has(id), `sidepanel.js references missing HTML id: ${id}`);

const scripts = ['db.js', 'background.js', 'capture-engine.js', 'capture-agent.js', 'sidepanel.js', 'pack-worker.js', 'page-request.js', 'core.js', 'continuity.js', 'zip.js'];
for (const script of scripts) assert.ok(fs.existsSync(path.join(root, script)), `missing script: ${script}`);
console.log('PASS: MV3 Side Panel manifest, least-privilege permissions, icon assets, persistent capture controls, page persistence and worker packaging wiring.');

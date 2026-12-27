const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, '2.0.0');
assert.deepEqual(manifest.permissions, ['sidePanel']);
assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
assert.match(html, /ChatGPT export ZIP/i);
assert.match(html, /Continuity Pack/);
assert.match(html, /No ChatGPT session access/);
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
const referenced = [...js.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]);
for (const id of referenced) assert.ok(ids.has(id), `Missing UI element: ${id}`);
for (const size of [16,32,48,128,256]) {
  const icon = fs.readFileSync(path.join(root, 'icons', `icon-${size}.png`));
  assert.equal(icon.readUInt32BE(16), size);
  assert.equal(icon.readUInt32BE(20), size);
}
for (const file of ['SOURCE-MANIFEST.sha256','README.md','LICENSE','PRIVACY.md','SECURITY.md','CONTRIBUTING.md','CODE_OF_CONDUCT.md','SUPPORT.md','ROADMAP.md','CITATION.cff','docs/ARCHITECTURE.md','docs/INSTALLATION.md','docs/EXPORT-FORMAT.md','.github/workflows/ci.yml','.github/workflows/release.yml']) assert.ok(fs.existsSync(path.join(root,file)), `Missing project file: ${file}`);
const manifestLines = fs.readFileSync(path.join(root, 'SOURCE-MANIFEST.sha256'), 'utf8').trim().split(/\r?\n/);
const listed = new Map(manifestLines.map(line => { const match = line.match(/^([0-9a-f]{64})  \.\/(.+)$/); assert.ok(match, `Invalid source checksum line: ${line}`); return [match[2], match[1]]; }));
for (const [file, digest] of listed) {
  const raw = fs.readFileSync(path.join(root, file));
  const normalized = file.toLowerCase().endsWith('.png') ? raw : Buffer.from(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  const actual = crypto.createHash('sha256').update(normalized).digest('hex');
  assert.equal(actual, digest, `Source checksum mismatch: ${file}`);
}
assert.ok(listed.size > 20);
console.log('PASS: Manifest V3, minimal permission set, Side Panel UI wiring, icons, documentation and source SHA-256 manifest.');

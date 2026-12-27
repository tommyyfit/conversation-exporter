const assert = require('node:assert/strict');
const zip = require('../zip.js');
const reader = require('../zip-reader.js');

(async () => {
  const archive = await zip.createZip([
    { name: 'conversations.json', content: '[{"id":"fixture"}]' },
    { name: 'nested/notes.txt', content: 'local archive fixture\n'.repeat(50) }
  ]);
  const bytes = new Uint8Array(await archive.blob.arrayBuffer());
  const entries = reader.listEntries(bytes);
  assert.equal(entries.length, 2);
  const jsonEntry = entries.find(entry => entry.name === 'conversations.json');
  assert.equal(new TextDecoder().decode(await reader.extractEntry(bytes, jsonEntry)), '[{"id":"fixture"}]');
  const noteEntry = entries.find(entry => entry.name === 'nested/notes.txt');
  assert.match(new TextDecoder().decode(await reader.extractEntry(bytes, noteEntry)), /local archive fixture/);

  const corrupted = new Uint8Array(bytes);
  const localStart = jsonEntry.localOffset + 30 + new DataView(corrupted.buffer).getUint16(jsonEntry.localOffset + 26, true) + new DataView(corrupted.buffer).getUint16(jsonEntry.localOffset + 28, true);
  corrupted[localStart] ^= 0x20;
  await assert.rejects(() => reader.extractEntry(corrupted, jsonEntry), /CRC-32|size check/);

  const unsafe = new Uint8Array(bytes);
  const name = new TextEncoder().encode('../evil.txt.......');
  // Replacing a central-directory filename with a traversal segment is rejected before extraction.
  const central = unsafe.findIndex((value, index) => value === 0x50 && unsafe[index + 1] === 0x4b && unsafe[index + 2] === 0x01 && unsafe[index + 3] === 0x02);
  assert.ok(central >= 0);
  const view = new DataView(unsafe.buffer);
  const nameLength = view.getUint16(central + 28, true);
  assert.equal(name.length, nameLength);
  unsafe.set(name, central + 46);
  assert.throws(() => reader.listEntries(unsafe), /Unsafe path/);

  console.log('PASS: ZIP central directory, DEFLATE/STORE extraction, CRC verification and unsafe path rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });

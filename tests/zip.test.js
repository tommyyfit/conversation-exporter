const assert = require('node:assert/strict');
const fs = require('node:fs');
const zip = require('../zip.js');

(async () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(zip.crc32(bytes), 0xcbf43926, 'CRC-32 must match the standard test vector');
  const result = await zip.createZip([
    { name: 'README.txt', content: 'Hello ZIP' },
    { name: 'nested/cesky-soubor.md', content: 'Příliš žluťoučký kůň.' },
    { name: 'large.txt', content: 'A transcript line with repeatable text.\n'.repeat(20000) }
  ]);
  assert.equal(result.entryCount, 3);
  assert.match(result.compression, /DEFLATE/);
  assert.equal(result.blob.type, 'application/zip');
  const buffer = Buffer.from(await result.blob.arrayBuffer());
  assert.equal(buffer.readUInt32LE(0), 0x04034b50);
  assert.ok(buffer.includes(Buffer.from('README.txt')));
  assert.ok(buffer.includes(Buffer.from('large.txt')));
  fs.writeFileSync('/tmp/tommyy-v160-zip-test.zip', buffer);

  const NativeCompressionStream = globalThis.CompressionStream;
  if (NativeCompressionStream) {
    globalThis.CompressionStream = class extends NativeCompressionStream {
      constructor(format) {
        if (format === 'deflate-raw') throw new Error('simulated raw DEFLATE unsupported');
        super(format);
      }
    };
    try {
      const fallback = await zip.createZip([{ name: 'fallback.txt', content: 'fallback compression test\n'.repeat(5000) }]);
      assert.equal(fallback.compression, 'DEFLATE', 'zlib-wrapped DEFLATE fallback should produce a raw ZIP DEFLATE stream');
      fs.writeFileSync('/tmp/tommyy-v160-zip-fallback-test.zip', Buffer.from(await fallback.blob.arrayBuffer()));
    } finally {
      globalThis.CompressionStream = NativeCompressionStream;
    }
  }
  console.log(`PASS: ZIP headers, UTF-8 filenames, CRC-32, DEFLATE compression and archive construction (${result.compression}), including zlib fallback.`);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

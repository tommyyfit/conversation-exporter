(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYZip = api;
})(globalThis, function () {
  'use strict';

  const encoder = new TextEncoder();
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear());
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time, date: day };
  }

  function write16(view, offset, value) { view.setUint16(offset, value & 0xffff, true); }
  function write32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }

  async function streamCompression(raw, format) {
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function compress(raw) {
    if (typeof CompressionStream !== 'undefined') {
      try {
        const compressed = await streamCompression(raw, 'deflate-raw');
        if (compressed.length < raw.length) return { bytes: compressed, method: 8, label: 'DEFLATE' };
      } catch {
        // Some Chromium builds expose zlib-wrapped DEFLATE but not raw DEFLATE.
        try {
          const wrapped = await streamCompression(raw, 'deflate');
          // ZIP method 8 expects the raw DEFLATE stream: strip the 2-byte zlib header and 4-byte Adler-32 trailer.
          if (wrapped.length > 6) {
            const rawDeflate = wrapped.subarray(2, wrapped.length - 4);
            if (rawDeflate.length < raw.length) return { bytes: rawDeflate, method: 8, label: 'DEFLATE (zlib wrapper removed)' };
          }
        } catch { /* Fall back to standards-compliant ZIP STORE. */ }
      }
    }
    return { bytes: raw, method: 0, label: 'STORE' };
  }

  async function createZip(entries, onProgress) {
    if (!Array.isArray(entries) || !entries.length) throw new Error('No files were supplied for the ZIP archive.');
    if (entries.length > 65535) throw new Error('The ZIP archive contains too many files.');

    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    const methods = new Set();
    const stamp = dosDateTime();

    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const name = String(entry.name || '').replace(/^\/+/, '');
      if (!name || name.includes('..') || name.includes('\\')) throw new Error(`Unsafe ZIP path: ${name}`);
      const nameBytes = encoder.encode(name);
      if (nameBytes.length > 65535) throw new Error(`ZIP filename is too long: ${name}`);
      const raw = encoder.encode(String(entry.content ?? ''));
      if (raw.length > 0xffffffff) throw new Error(`ZIP64 would be required for ${name}; export stopped.`);
      const checksum = crc32(raw);
      const packed = await compress(raw);
      if (packed.bytes.length > 0xffffffff) throw new Error(`ZIP64 would be required for ${name}; export stopped.`);
      methods.add(packed.method);

      const localHeader = new Uint8Array(30);
      const localView = new DataView(localHeader.buffer);
      write32(localView, 0, 0x04034b50);
      write16(localView, 4, 20);
      write16(localView, 6, 0x0800);
      write16(localView, 8, packed.method);
      write16(localView, 10, stamp.time);
      write16(localView, 12, stamp.date);
      write32(localView, 14, checksum);
      write32(localView, 18, packed.bytes.length);
      write32(localView, 22, raw.length);
      write16(localView, 26, nameBytes.length);
      write16(localView, 28, 0);
      localParts.push(localHeader, nameBytes, packed.bytes);

      const centralHeader = new Uint8Array(46);
      const centralView = new DataView(centralHeader.buffer);
      write32(centralView, 0, 0x02014b50);
      write16(centralView, 4, 20);
      write16(centralView, 6, 20);
      write16(centralView, 8, 0x0800);
      write16(centralView, 10, packed.method);
      write16(centralView, 12, stamp.time);
      write16(centralView, 14, stamp.date);
      write32(centralView, 16, checksum);
      write32(centralView, 20, packed.bytes.length);
      write32(centralView, 24, raw.length);
      write16(centralView, 28, nameBytes.length);
      write16(centralView, 30, 0);
      write16(centralView, 32, 0);
      write16(centralView, 34, 0);
      write16(centralView, 36, 0);
      write32(centralView, 38, 0);
      write32(centralView, 42, localOffset);
      centralParts.push(centralHeader, nameBytes);

      localOffset += localHeader.length + nameBytes.length + packed.bytes.length;
      if (typeof onProgress === 'function') onProgress(index + 1, entries.length, name);
    }

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    if (localOffset > 0xffffffff || centralSize > 0xffffffff) throw new Error('The continuity pack exceeds the supported ZIP32 size.');
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    write32(endView, 0, 0x06054b50);
    write16(endView, 4, 0);
    write16(endView, 6, 0);
    write16(endView, 8, entries.length);
    write16(endView, 10, entries.length);
    write32(endView, 12, centralSize);
    write32(endView, 16, localOffset);
    write16(endView, 20, 0);

    return {
      blob: new Blob([...localParts, ...centralParts, end], { type: 'application/zip' }),
      compression: methods.size > 1 ? 'MIXED (DEFLATE + STORE)' : (methods.has(8) ? 'DEFLATE' : 'STORE'),
      entryCount: entries.length
    };
  }

  return { crc32, createZip };
});

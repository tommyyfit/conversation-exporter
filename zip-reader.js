(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TOMMYYZipReader = api;
})(globalThis, function () {
  'use strict';

  const MAX_ENTRIES = 100000;
  const MAX_ENTRY_BYTES = 512 * 1024 * 1024;
  const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
  const decoder = new TextDecoder('utf-8');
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
  function viewOf(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  function safeName(name) {
    const normal = String(name).replace(/\\/g, '/');
    if (!normal || normal.includes('\0') || normal.startsWith('/') || /^[a-zA-Z]:/.test(normal) || normal.split('/').some(part => part === '..')) {
      throw new Error(`Unsafe path in ZIP archive: ${name}`);
    }
    return normal;
  }
  function findEndRecord(bytes) {
    const view = viewOf(bytes);
    const min = Math.max(0, bytes.length - 65557);
    for (let offset = bytes.length - 22; offset >= min; offset--) {
      if (view.getUint32(offset, true) === 0x06054b50) {
        const commentLength = view.getUint16(offset + 20, true);
        if (offset + 22 + commentLength === bytes.length) return offset;
      }
    }
    throw new Error('This file is not a valid ZIP archive (end record not found).');
  }
  function zip64Values(extra, needUncompressed, needCompressed, needOffset, needDisk) {
    const view = viewOf(extra);
    let offset = 0;
    while (offset + 4 <= extra.length) {
      const id = view.getUint16(offset, true);
      const size = view.getUint16(offset + 2, true);
      const start = offset + 4;
      if (start + size > extra.length) throw new Error('Invalid ZIP extra-field length.');
      if (id === 0x0001) {
        let cursor = start;
        const result = {};
        const read64 = key => {
          if (cursor + 8 > start + size) throw new Error('Incomplete ZIP64 metadata.');
          const value = view.getBigUint64(cursor, true); cursor += 8;
          if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('This ZIP archive is too large for this browser.');
          result[key] = Number(value);
        };
        if (needUncompressed) read64('uncompressedSize');
        if (needCompressed) read64('compressedSize');
        if (needOffset) read64('localOffset');
        if (needDisk) {
          if (cursor + 4 > start + size) throw new Error('Incomplete ZIP64 disk metadata.');
          result.diskStart = view.getUint32(cursor, true);
        }
        return result;
      }
      offset = start + size;
    }
    throw new Error('ZIP64 entry metadata is missing.');
  }
  function listEntries(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = viewOf(bytes);
    const end = findEndRecord(bytes);
    const disk = view.getUint16(end + 4, true);
    const centralDisk = view.getUint16(end + 6, true);
    let diskEntries = view.getUint16(end + 8, true);
    let totalEntries = view.getUint16(end + 10, true);
    let centralSize = view.getUint32(end + 12, true);
    let centralOffset = view.getUint32(end + 16, true);
    if (disk !== 0 || centralDisk !== 0) throw new Error('Multi-disk ZIP archives are not supported.');
    if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
      const locatorOffset = end - 20;
      if (locatorOffset < 0 || view.getUint32(locatorOffset, true) !== 0x07064b50) throw new Error('ZIP64 end locator is missing.');
      const zip64OffsetBig = view.getBigUint64(locatorOffset + 8, true);
      if (zip64OffsetBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP64 directory offset is too large.');
      const zip64Offset = Number(zip64OffsetBig);
      if (view.getUint32(zip64Offset, true) !== 0x06064b50) throw new Error('ZIP64 end record is invalid.');
      const zip64Disk = view.getUint32(zip64Offset + 16, true);
      const zip64CentralDisk = view.getUint32(zip64Offset + 20, true);
      if (zip64Disk !== 0 || zip64CentralDisk !== 0) throw new Error('Multi-disk ZIP64 archives are not supported.');
      const count = view.getBigUint64(zip64Offset + 32, true);
      const size = view.getBigUint64(zip64Offset + 40, true);
      const offset = view.getBigUint64(zip64Offset + 48, true);
      if (count > BigInt(MAX_ENTRIES) || size > BigInt(Number.MAX_SAFE_INTEGER) || offset > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP64 archive exceeds supported safety limits.');
      totalEntries = Number(count); diskEntries = totalEntries; centralSize = Number(size); centralOffset = Number(offset);
    }
    if (diskEntries !== totalEntries) throw new Error('The ZIP central directory is incomplete.');
    if (totalEntries > MAX_ENTRIES) throw new Error(`Archive contains too many entries (limit ${MAX_ENTRIES}).`);
    if (centralOffset + centralSize > bytes.length || centralOffset < 0) throw new Error('ZIP central directory points outside the file.');
    const entries = [];
    let offset = centralOffset;
    let totalUncompressed = 0;
    for (let index = 0; index < totalEntries; index++) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) throw new Error('Invalid ZIP central directory entry.');
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const crc = view.getUint32(offset + 16, true);
      let compressedSize = view.getUint32(offset + 20, true);
      let uncompressedSize = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      let diskStart = view.getUint16(offset + 34, true);
      let localOffset = view.getUint32(offset + 42, true);
      const endOffset = offset + 46 + nameLength + extraLength + commentLength;
      if (endOffset > bytes.length) throw new Error('Truncated ZIP central directory entry.');
      const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
      const name = safeName(decoder.decode(nameBytes));
      const extra = bytes.subarray(offset + 46 + nameLength, offset + 46 + nameLength + extraLength);
      const needUncompressed = uncompressedSize === 0xffffffff;
      const needCompressed = compressedSize === 0xffffffff;
      const needOffset = localOffset === 0xffffffff;
      const needDisk = diskStart === 0xffff;
      if (needUncompressed || needCompressed || needOffset || needDisk) {
        const z64 = zip64Values(extra, needUncompressed, needCompressed, needOffset, needDisk);
        if (needUncompressed) uncompressedSize = z64.uncompressedSize;
        if (needCompressed) compressedSize = z64.compressedSize;
        if (needOffset) localOffset = z64.localOffset;
        if (needDisk) diskStart = z64.diskStart;
      }
      if (diskStart !== 0) throw new Error('Multi-disk ZIP entries are not supported.');
      if (flags & (0x0001 | 0x0040)) throw new Error(`Encrypted ZIP entries are not supported: ${name}`);
      if (method !== 0 && method !== 8) throw new Error(`Unsupported ZIP compression method ${method}: ${name}`);
      if (uncompressedSize > MAX_ENTRY_BYTES) throw new Error(`ZIP entry exceeds the ${MAX_ENTRY_BYTES / 1024 / 1024} MiB safety limit: ${name}`);
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > MAX_TOTAL_BYTES) throw new Error('The uncompressed archive exceeds the 1 GiB safety limit.');
      if (!name.endsWith('/')) entries.push({ name, flags, method, crc, compressedSize, uncompressedSize, localOffset });
      offset = endOffset;
    }
    return entries;
  }
  async function inflateRaw(data) {
    if (typeof DecompressionStream !== 'undefined') {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if (typeof require === 'function') {
      const zlib = require('node:zlib');
      return new Uint8Array(zlib.inflateRawSync(Buffer.from(data)));
    }
    throw new Error('This browser does not support raw DEFLATE ZIP extraction.');
  }
  async function extractEntry(input, entry) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = viewOf(bytes);
    const offset = entry.localOffset;
    if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) throw new Error(`Invalid local ZIP header: ${entry.name}`);
    const localFlags = view.getUint16(offset + 6, true);
    const localMethod = view.getUint16(offset + 8, true);
    const localNameLength = view.getUint16(offset + 26, true);
    const localExtraLength = view.getUint16(offset + 28, true);
    if (localMethod !== entry.method || (localFlags & (0x0001 | 0x0040))) throw new Error(`ZIP local header disagrees with central directory: ${entry.name}`);
    if (offset + 30 + localNameLength > bytes.length) throw new Error(`ZIP local filename is truncated: ${entry.name}`);
    const localName = decoder.decode(bytes.subarray(offset + 30, offset + 30 + localNameLength));
    if (localName !== entry.name) throw new Error(`ZIP filename mismatch: ${entry.name}`);
    const start = offset + 30 + localNameLength + localExtraLength;
    const end = start + entry.compressedSize;
    if (end > bytes.length || end < start) throw new Error(`ZIP entry data is truncated: ${entry.name}`);
    const packed = bytes.subarray(start, end);
    const output = entry.method === 0 ? new Uint8Array(packed) : await inflateRaw(packed);
    if (output.length !== entry.uncompressedSize) throw new Error(`ZIP size check failed: ${entry.name}`);
    if (crc32(output) !== entry.crc) throw new Error(`ZIP CRC-32 verification failed: ${entry.name}`);
    return output;
  }
  return { crc32, listEntries, extractEntry, MAX_ENTRY_BYTES, MAX_TOTAL_BYTES };
});

/* Dolly24-Kinetic — Pure Vanilla JS PKZIP Store Writer (Zero External Dependencies)
 * Creates standards-compliant .zip archives using uncompressed STORE (method 0)
 * with exact IEEE 802.3 CRC-32 checksums, readable by Windows, macOS, Linux, Python zipfile.
 *
 * Works in Browser (window.Dolly24Zip) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Dolly24Zip = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CRC_TABLE = new Uint32Array(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    // Fallback for legacy environments without TextEncoder
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        var next = str.charCodeAt(++i);
        var cp = 0x10000 + (((code & 0x3FF) << 10) | (next & 0x3FF));
        out.push(
          0xF0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3F),
          0x80 | ((cp >> 6) & 0x3F),
          0x80 | (cp & 0x3F)
        );
      } else {
        out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(out);
  }

  function toUint8(data) {
    if (data instanceof Uint8Array) {
      return data;
    }
    if (data instanceof ArrayBuffer) {
      return new Uint8Array(data);
    }
    if (typeof data === 'string') {
      return encodeUtf8(data);
    }
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    throw new TypeError('Unsupported ZIP entry data type');
  }

  function dosDateTime(dateObj) {
    var d = dateObj || new Date(2026, 11, 28, 12, 0, 0);
    var year = Math.max(1980, d.getFullYear()) - 1980;
    var month = d.getMonth() + 1;
    var day = d.getDate();
    var hours = d.getHours();
    var minutes = d.getMinutes();
    var seconds = Math.floor(d.getSeconds() / 2);
    return {
      dosDate: ((year << 9) | (month << 5) | day) & 0xFFFF,
      dosTime: ((hours << 11) | (minutes << 5) | seconds) & 0xFFFF
    };
  }

  function buildZipBytes(entries, dateObj) {
    var stamp = dosDateTime(dateObj);
    var prepared = [];
    var totalLocalSize = 0;
    var totalCentralSize = 0;

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var cleanName = String(entry.name).replace(/\\/g, '/').replace(/^\/+/, '');
      var nameBytes = encodeUtf8(cleanName);
      var dataBytes = toUint8(entry.data);
      var checksum = crc32(dataBytes);
      prepared.push({
        nameBytes: nameBytes,
        dataBytes: dataBytes,
        crc: checksum,
        localOffset: totalLocalSize
      });
      totalLocalSize += 30 + nameBytes.length + dataBytes.length;
      totalCentralSize += 46 + nameBytes.length;
    }

    var totalSize = totalLocalSize + totalCentralSize + 22;
    var buffer = new Uint8Array(totalSize);
    var view = new DataView(buffer.buffer);
    var offset = 0;

    // Local file headers + payloads
    for (var j = 0; j < prepared.length; j++) {
      var item = prepared[j];
      view.setUint32(offset, 0x04034B50, true);      // Local file header signature
      view.setUint16(offset + 4, 20, true);          // Version needed to extract (2.0)
      view.setUint16(offset + 6, 0x0800, true);      // General purpose bit flag (UTF-8)
      view.setUint16(offset + 8, 0, true);           // Compression method (0 = STORE)
      view.setUint16(offset + 10, stamp.dosTime, true);
      view.setUint16(offset + 12, stamp.dosDate, true);
      view.setUint32(offset + 14, item.crc, true);
      view.setUint32(offset + 18, item.dataBytes.length, true); // Compressed size
      view.setUint32(offset + 22, item.dataBytes.length, true); // Uncompressed size
      view.setUint16(offset + 26, item.nameBytes.length, true);
      view.setUint16(offset + 28, 0, true);          // Extra field length
      offset += 30;

      buffer.set(item.nameBytes, offset);
      offset += item.nameBytes.length;
      buffer.set(item.dataBytes, offset);
      offset += item.dataBytes.length;
    }

    var centralOffset = offset;

    // Central directory headers
    for (var c = 0; c < prepared.length; c++) {
      var cdItem = prepared[c];
      view.setUint32(offset, 0x02014B50, true);      // Central directory header signature
      view.setUint16(offset + 4, 20, true);          // Version made by
      view.setUint16(offset + 6, 20, true);          // Version needed
      view.setUint16(offset + 8, 0x0800, true);      // UTF-8 flag
      view.setUint16(offset + 10, 0, true);          // Method STORE
      view.setUint16(offset + 12, stamp.dosTime, true);
      view.setUint16(offset + 14, stamp.dosDate, true);
      view.setUint32(offset + 16, cdItem.crc, true);
      view.setUint32(offset + 20, cdItem.dataBytes.length, true);
      view.setUint32(offset + 24, cdItem.dataBytes.length, true);
      view.setUint16(offset + 28, cdItem.nameBytes.length, true);
      view.setUint16(offset + 30, 0, true);          // Extra field length
      view.setUint16(offset + 32, 0, true);          // File comment length
      view.setUint16(offset + 34, 0, true);          // Disk number start
      view.setUint16(offset + 36, 0, true);          // Internal file attrs
      view.setUint32(offset + 38, 0, true);          // External file attrs
      view.setUint32(offset + 42, cdItem.localOffset, true);
      offset += 46;

      buffer.set(cdItem.nameBytes, offset);
      offset += cdItem.nameBytes.length;
    }

    // End of central directory record
    view.setUint32(offset, 0x06054B50, true);        // EOCD signature
    view.setUint16(offset + 4, 0, true);             // Disk number
    view.setUint16(offset + 6, 0, true);             // Disk with CD start
    view.setUint16(offset + 8, prepared.length, true);
    view.setUint16(offset + 10, prepared.length, true);
    view.setUint32(offset + 12, totalCentralSize, true);
    view.setUint32(offset + 16, centralOffset, true);
    view.setUint16(offset + 20, 0, true);            // Comment length

    return buffer;
  }

  function buildZipBlob(entries, dateObj) {
    var bytes = buildZipBytes(entries, dateObj);
    return new Blob([bytes], { type: 'application/zip' });
  }

  return {
    crc32: crc32,
    buildZipBytes: buildZipBytes,
    buildZipBlob: buildZipBlob
  };
}));

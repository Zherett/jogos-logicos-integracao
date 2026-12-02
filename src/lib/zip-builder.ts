/**
 * Empacotador ZIP puro em TypeScript (browser-safe e Node-safe, zero dependências externas).
 * Usa método Store (0 = sem compressão adicional), ideal para imagens PNG que já são comprimidas.
 */

export interface ZipInputFile {
  name: string;
  data: Uint8Array;
  modifiedAt?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeDosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return {
    time: ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f),
    date: (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f),
  };
}

/**
 * Gera os bytes de um arquivo `.zip` válido a partir de uma lista de arquivos.
 */
export function buildZipArchive(files: readonly ZipInputFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  const usedNames = new Set<string>();

  let offset = 0;
  let centralSize = 0;
  let entryCount = 0;

  for (let i = 0; i < files.length; i++) {
    const entry = files[i];
    if (!entry || !(entry.data instanceof Uint8Array)) continue;

    let cleanName = String(entry.name || `arquivo_${i + 1}.bin`)
      .replace(/\\/g, "/")
      .replace(/^\/+/, "");
    if (!cleanName) cleanName = `arquivo_${i + 1}.bin`;
    if (usedNames.has(cleanName)) {
      const dot = cleanName.lastIndexOf(".");
      cleanName =
        dot > 0
          ? `${cleanName.slice(0, dot)}_${i + 1}${cleanName.slice(dot)}`
          : `${cleanName}_${i + 1}`;
    }
    usedNames.add(cleanName);

    const nameBytes = encoder.encode(cleanName);
    const data = entry.data;
    const crc = computeCrc32(data);
    const { time: dosTime, date: dosDate } = encodeDosDateTime(entry.modifiedAt ?? new Date());
    const flags = 0x0800; // UTF-8 filename encoding

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true); // signature
    ldv.setUint16(4, 20, true); // version needed to extract (2.0)
    ldv.setUint16(6, flags, true);
    ldv.setUint16(8, 0, true); // compression method: 0 (store)
    ldv.setUint16(10, dosTime, true);
    ldv.setUint16(12, dosDate, true);
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, data.length, true); // compressed size
    ldv.setUint32(22, data.length, true); // uncompressed size
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true); // extra field length
    localHeader.set(nameBytes, 30);

    // Central Directory File Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true); // signature
    cdv.setUint16(4, 20, true); // version made by
    cdv.setUint16(6, 20, true); // version needed
    cdv.setUint16(8, flags, true);
    cdv.setUint16(10, 0, true); // compression method: 0 (store)
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, data.length, true);
    cdv.setUint32(24, data.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true); // extra len
    cdv.setUint16(32, 0, true); // comment len
    cdv.setUint16(34, 0, true); // disk number start
    cdv.setUint16(36, 0, true); // internal attrs
    cdv.setUint32(38, 0, true); // external attrs
    cdv.setUint32(42, offset, true); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, data);
    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
    centralSize += centralHeader.length;
    entryCount += 1;
  }

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true); // disk number
  edv.setUint16(6, 0, true); // start disk
  edv.setUint16(8, entryCount, true);
  edv.setUint16(10, entryCount, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true); // comment length

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

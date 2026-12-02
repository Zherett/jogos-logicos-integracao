import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildZipArchive, computeCrc32 } from "./zip-builder.ts";

describe("Empacotador ZIP puro (zip-builder)", () => {
  it("computeCrc32 calcula CRC-32 padrão IEEE 802.3", () => {
    const bytes = new TextEncoder().encode("123456789");
    assert.equal(computeCrc32(bytes), 0xcbf43926);
  });

  it("buildZipArchive gera cabeçalhos válidos, Central Directory e preserva bytes intactos", () => {
    const fileA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fileB = new TextEncoder().encode("CODIGO-PROMO-01");

    const zip = buildZipArchive([
      { name: "01_A124C.png", data: fileA, modifiedAt: new Date("2026-12-01T12:00:00.000Z") },
      { name: "lista/codigos.txt", data: fileB, modifiedAt: new Date("2026-12-01T12:00:00.000Z") },
    ]);

    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // Primeiro Local File Header: PK\x03\x04
    assert.equal(dv.getUint32(0, true), 0x04034b50);

    // End of Central Directory nos últimos 22 bytes: PK\x05\x06
    const eocdOffset = zip.length - 22;
    assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50);
    assert.equal(dv.getUint16(eocdOffset + 8, true), 2);
    assert.equal(dv.getUint16(eocdOffset + 10, true), 2);

    const centralDirOffset = dv.getUint32(eocdOffset + 16, true);
    assert.equal(dv.getUint32(centralDirOffset, true), 0x02014b50);

    // Verifica que os dados dos dois arquivos existem integralmente nos blocos locais
    const firstNameLen = dv.getUint16(26, true);
    const firstDataStart = 30 + firstNameLen;
    assert.deepEqual(zip.slice(firstDataStart, firstDataStart + fileA.length), fileA);

    const secondOffset = firstDataStart + fileA.length;
    assert.equal(dv.getUint32(secondOffset, true), 0x04034b50);
    const secondNameLen = dv.getUint16(secondOffset + 26, true);
    const secondDataStart = secondOffset + 30 + secondNameLen;
    assert.deepEqual(zip.slice(secondDataStart, secondDataStart + fileB.length), fileB);
  });
});

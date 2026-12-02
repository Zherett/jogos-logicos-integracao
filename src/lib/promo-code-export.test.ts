import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPromoQrPayload,
  formatPromoCodesListText,
  groupPromoCodesByBatch,
  sanitizeBatchFilename,
} from "./promo-code-export.ts";
import type { PromoCodeItem } from "./promo-codes.ts";

function makePromo(overrides: Partial<PromoCodeItem>): PromoCodeItem {
  return {
    id: "pc_1",
    code: "A234B-C567D",
    cleanCode: "A234BC567D",
    pattern: "padrao_1",
    batchId: "batch_gincana",
    batchName: "Gincana 2026",
    allowMultiplePerStudent: false,
    status: "active",
    rewards: { xp: 50, points: 25, coins: 10 },
    createdAt: "2026-12-01T14:00:00.000Z",
    createdBy: "admin",
    ...overrides,
  };
}

describe("Exportação e Agrupamento por Lote de Códigos Promocionais (promo-code-export)", () => {
  it("groupPromoCodesByBatch agrupa por lote, ignora ocultos e ordena do mais recente ao mais antigo", () => {
    const codes: PromoCodeItem[] = [
      makePromo({
        id: "1",
        code: "AAAA-1111",
        batchId: "batch_old",
        batchName: "Lote Antigo",
        status: "claimed",
        createdAt: "2026-11-15T10:00:00.000Z",
      }),
      makePromo({
        id: "2",
        code: "BBBB-2222",
        batchId: "batch_new",
        batchName: "Lote Novo",
        status: "active",
        createdAt: "2026-12-01T16:00:00.000Z",
      }),
      makePromo({
        id: "3",
        code: "CCCC-3333",
        batchId: "batch_new",
        batchName: "Lote Novo",
        status: "claimed",
        createdAt: "2026-12-01T16:00:00.000Z",
      }),
      makePromo({
        id: "4",
        code: "DDDD-4444",
        batchId: "batch_new",
        batchName: "Lote Novo",
        hiddenForAdmin: true,
        createdAt: "2026-12-01T16:00:00.000Z",
      }),
    ];

    const batches = groupPromoCodesByBatch(codes);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].batchName, "Lote Novo");
    assert.equal(batches[0].totalCount, 2);
    assert.equal(batches[0].activeCount, 1);
    assert.equal(batches[0].claimedCount, 1);
    assert.equal(batches[1].batchName, "Lote Antigo");
    assert.equal(batches[1].claimedCount, 1);
  });

  it("buildPromoQrPayload monta URL com ?code=... no modo url e código puro no modo code", () => {
    const asUrl = buildPromoQrPayload("a234b-c567d", {
      mode: "url",
      baseUrl: "https://semed.github.io/desafios/#/home",
    });
    assert.equal(asUrl, "https://semed.github.io/desafios/?code=A234B-C567D");

    const asCode = buildPromoQrPayload("a234b-c567d", { mode: "code" });
    assert.equal(asCode, "A234B-C567D");
  });

  it("formatPromoCodesListText gera lista limpa (.txt) e planilha completa (.csv)", () => {
    const items: PromoCodeItem[] = [
      makePromo({ code: "A234B-C567D", status: "active" }),
      makePromo({
        id: "pc_2",
        code: "E345F-G678H",
        status: "claimed",
        claimedByNick: "Ana",
        claimedBySchool: "Maria de Nazaré",
      }),
    ];

    const txt = formatPromoCodesListText(items, "txt");
    assert.equal(txt, "A234B-C567D\nE345F-G678H");

    const csv = formatPromoCodesListText(items, "csv");
    assert.ok(csv.includes("Codigo;Lote;Status"));
    assert.ok(csv.includes("A234B-C567D;Gincana 2026;Ativo"));
    assert.ok(csv.includes("E345F-G678H;Gincana 2026;Resgatado"));
    assert.ok(csv.includes("Ana"));
  });

  it("sanitizeBatchFilename normaliza acentos e caracteres especiais", () => {
    assert.equal(sanitizeBatchFilename("Gincana Lógica — 1º Semestre!"), "gincana-logica-1-semestre");
  });
});

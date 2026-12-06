/**
 * Utilitários de agrupamento por lote e exportação de Códigos Promocionais (Lista, QR Code, PNG e ZIP).
 */
import QRCode from "qrcode";
import type { PromoCodeItem, PromoCodeRewardPayload } from "./promo-codes.ts";
import { buildZipArchive, type ZipInputFile } from "./zip-builder.ts";

export type PromoCardContentMode = "both" | "qr_only" | "code_only";
export type PromoQrPayloadMode = "url" | "code";

export interface PromoBatchSummary {
  batchKey: string;
  batchId?: string;
  batchName: string;
  createdAt: string;
  totalCount: number;
  activeCount: number;
  claimedCount: number;
  allowMultiplePerStudent: boolean;
  rewardSummary: string;
  codes: PromoCodeItem[];
}

export function formatPromoRewardSummary(rewards: PromoCodeRewardPayload): string {
  const parts: string[] = [];
  if ((rewards.xp ?? 0) > 0) parts.push(`+${rewards.xp} XP`);
  if ((rewards.points ?? 0) > 0) parts.push(`+${rewards.points} pts`);
  if ((rewards.coins ?? 0) > 0) parts.push(`+${rewards.coins} moedas`);
  if (rewards.rewardItem) {
    parts.push(`${rewards.rewardItem.quantity}x ${rewards.rewardItem.label}`);
  } else if (rewards.chestName) {
    parts.push(`${rewards.chestQuantity ?? 1}x ${rewards.chestName}`);
  }
  return parts.length > 0 ? parts.join(" • ") : "Recompensa especial";
}

/**
 * Agrupa os códigos visíveis por lote (usando `batchId` quando presente ou `batchName`),
 * ordenando do lote mais recente ao mais antigo.
 */
export function groupPromoCodesByBatch(codes: readonly PromoCodeItem[]): PromoBatchSummary[] {
  const map = new Map<string, PromoBatchSummary>();

  for (const item of codes) {
    if (!item || item.hiddenForAdmin) continue;
    const cleanName = String(item.batchName || "Lote sem nome").trim() || "Lote sem nome";
    const batchKey = item.batchId ? `id:${item.batchId}` : `name:${cleanName.toLowerCase()}`;

    let group = map.get(batchKey);
    if (!group) {
      group = {
        batchKey,
        batchId: item.batchId,
        batchName: cleanName,
        createdAt: item.createdAt || new Date(0).toISOString(),
        totalCount: 0,
        activeCount: 0,
        claimedCount: 0,
        allowMultiplePerStudent: Boolean(item.allowMultiplePerStudent),
        rewardSummary: formatPromoRewardSummary(item.rewards),
        codes: [],
      };
      map.set(batchKey, group);
    }

    group.codes.push(item);
    group.totalCount += 1;
    if (item.status === "claimed") {
      group.claimedCount += 1;
    } else {
      group.activeCount += 1;
    }
    if (Date.parse(item.createdAt) > Date.parse(group.createdAt)) {
      group.createdAt = item.createdAt;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const tA = Date.parse(a.createdAt) || 0;
    const tB = Date.parse(b.createdAt) || 0;
    if (tB !== tA) return tB - tA;
    return a.batchName.localeCompare(b.batchName, "pt-BR", { sensitivity: "base" });
  });
}

export function resolveDefaultPromoBaseUrl(): string {
  if (typeof window === "undefined" || !window.location) return "";
  try {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return `${window.location.origin}${window.location.pathname}`;
  }
}

/**
 * Monta o conteúdo embutido dentro do QR Code (URL direta `?code=...` ou texto puro do código).
 */
export function buildPromoQrPayload(
  code: string,
  options: { mode?: PromoQrPayloadMode; baseUrl?: string } = {},
): string {
  const cleanCode = String(code || "").trim().toUpperCase();
  const mode = options.mode ?? "url";
  if (mode === "code") return cleanCode;
  const rawBase = (options.baseUrl ?? resolveDefaultPromoBaseUrl()).trim();
  if (!rawBase) return cleanCode;
  const baseWithoutHash = rawBase.split("#")[0];
  const sep = baseWithoutHash.includes("?") ? "&" : "?";
  return `${baseWithoutHash}${sep}code=${encodeURIComponent(cleanCode)}`;
}

function escapeCsvCell(value: string): string {
  if (/[;"\n\r,]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Formata uma lista de códigos para download em `.txt` ou `.csv`.
 */
export function formatPromoCodesListText(
  codes: readonly PromoCodeItem[],
  format: "txt" | "csv",
): string {
  if (format === "txt") {
    return codes.map((c) => c.code).join("\n");
  }
  const header = "Codigo;Lote;Status;Recompensa;Regra;ResgatadoPor;Escola;DataResgate";
  const rows = codes.map((c) => {
    const statusLabel = c.status === "claimed" ? "Resgatado" : "Ativo";
    const ruleLabel = c.allowMultiplePerStudent ? "Multiplos por aluno" : "1x por aluno";
    const rewardLabel = formatPromoRewardSummary(c.rewards);
    const studentLabel = c.claimedByFullName || c.claimedByNick || "";
    const claimedAt = c.claimedAt ? new Date(c.claimedAt).toLocaleString("pt-BR") : "";
    return [
      c.code,
      c.batchName,
      statusLabel,
      rewardLabel,
      ruleLabel,
      studentLabel,
      c.claimedBySchool || "",
      claimedAt,
    ]
      .map((cell) => escapeCsvCell(String(cell)))
      .join(";");
  });
  return `\uFEFF${[header, ...rows].join("\n")}`;
}

export function sanitizeBatchFilename(name: string): string {
  const slug = String(name || "lote-codigos")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "lote-codigos";
}

export interface PromoCardRenderOptions {
  contentMode: PromoCardContentMode;
  qrMode?: PromoQrPayloadMode;
  baseUrl?: string;
  includeBatchName?: boolean;
}

export interface PromoCardLayout {
  width: number;
  height: number;
  cutBorder: { x: number; y: number; width: number; height: number };
  batchNameY: number | null;
  qrBox: { x: number; y: number; size: number } | null;
  codeY: number | null;
  showBatchName: boolean;
  showRewardInfo: false;
}

/**
 * Calcula as dimensões e posições exatas do cartão limpo de impressão/recorte:
 * apenas borda externa quadrada/retangular de recorte, QR Code e/ou código abaixo
 * e (opcionalmente) o nome do lote, nunca exibindo informações de premiação.
 */
export function computePromoCardLayout(options: {
  contentMode: PromoCardContentMode;
  includeBatchName?: boolean;
}): PromoCardLayout {
  const showBatchName = Boolean(options.includeBatchName);
  const { contentMode } = options;
  const width = 600;
  const height =
    contentMode === "both"
      ? showBatchName
        ? 656
        : 600
      : contentMode === "qr_only"
        ? showBatchName
          ? 644
          : 600
        : showBatchName
          ? 300
          : 240;

  const cutBorder = {
    x: 20,
    y: 20,
    width: width - 40,
    height: height - 40,
  };

  const batchNameY = showBatchName ? 68 : null;

  let qrBox: { x: number; y: number; size: number } | null = null;
  if (contentMode === "both") {
    const size = 416;
    qrBox = {
      x: (width - size) / 2,
      y: showBatchName ? 96 : 48,
      size,
    };
  } else if (contentMode === "qr_only") {
    const size = 480;
    qrBox = {
      x: (width - size) / 2,
      y: showBatchName ? 104 : 60,
      size,
    };
  }

  let codeY: number | null = null;
  if (contentMode === "both") {
    codeY = showBatchName ? 586 : 534;
  } else if (contentMode === "code_only") {
    codeY = showBatchName ? 196 : 138;
  }

  return {
    width,
    height,
    cutBorder,
    batchNameY,
    qrBox,
    codeY,
    showBatchName,
    showRewardInfo: false,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Falha ao carregar imagem do QR Code."));
    img.src = src;
  });
}

/**
 * Renderiza um cartão PNG limpo para impressão e recorte (QR Code, código ou ambos),
 * envolto por uma borda externa quadrada/retangular de corte e sem dados da premiação.
 */
export async function renderPromoCardDataUrl(
  item: PromoCodeItem,
  options: PromoCardRenderOptions,
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("Renderização de cartão PNG disponível apenas no navegador.");
  }

  const { contentMode, qrMode = "url", baseUrl, includeBatchName = false } = options;
  const layout = computePromoCardLayout({ contentMode, includeBatchName });
  const { width, height, cutBorder, batchNameY, qrBox, codeY, showBatchName } = layout;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contexto Canvas 2D indisponível neste navegador.");
  }

  // Fundo branco puro para impressão econômica e limpa
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Quadrado/retângulo maior externo servindo como guia de recorte após impressão
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#1e293b";
  ctx.strokeRect(cutBorder.x, cutBorder.y, cutBorder.width, cutBorder.height);

  // Nome do lote (opcional — desmarcado por padrão)
  if (showBatchName && batchNameY !== null) {
    ctx.fillStyle = "#334155";
    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const rawBatch = String(item.batchName || "").trim();
    const batchLabel = rawBatch.length > 36 ? `${rawBatch.slice(0, 34)}…` : rawBatch;
    if (batchLabel) {
      ctx.fillText(batchLabel, width / 2, batchNameY);
    }
  }

  // QR Code limpo
  if (qrBox) {
    const payload = buildPromoQrPayload(item.code, { mode: qrMode, baseUrl });
    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: qrBox.size,
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
    const qrImg = await loadImage(qrDataUrl);
    ctx.drawImage(qrImg, qrBox.x, qrBox.y, qrBox.size, qrBox.size);
  }

  // Código escrito logo abaixo do QR Code (ou centralizado no modo somente código)
  if (codeY !== null) {
    ctx.fillStyle = "#000000";
    ctx.font =
      contentMode === "code_only"
        ? "900 48px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
        : "900 44px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(item.code, width / 2, codeY);
  }

  return canvas.toDataURL("image/png");
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(",");
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Gera todas as imagens PNG de um lote e empacota em um único arquivo `.zip` pronto para download.
 */
export async function buildPromoBatchZipBlob(
  items: readonly PromoCodeItem[],
  options: PromoCardRenderOptions,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const zipFiles: ZipInputFile[] = [];
  const total = items.length;
  for (let i = 0; i < total; i++) {
    const item = items[i];
    const dataUrl = await renderPromoCardDataUrl(item, options);
    const pngBytes = dataUrlToUint8Array(dataUrl);
    const idxPad = String(i + 1).padStart(String(total).length < 2 ? 2 : String(total).length, "0");
    zipFiles.push({
      name: `${idxPad}_${item.code}.png`,
      data: pngBytes,
      modifiedAt: new Date(),
    });
    onProgress?.(i + 1, total);
  }
  const zipBytes = buildZipArchive(zipFiles);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return new Blob([copy.buffer], { type: "application/zip" });
}

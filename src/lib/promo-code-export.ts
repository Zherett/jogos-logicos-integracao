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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Falha ao carregar imagem do QR Code."));
    img.src = src;
  });
}

export interface PromoCardRenderOptions {
  contentMode: PromoCardContentMode;
  qrMode?: PromoQrPayloadMode;
  baseUrl?: string;
}

/**
 * Renderiza um cartão PNG em alta resolução contendo Código Visível, QR Code ou Ambos.
 */
export async function renderPromoCardDataUrl(
  item: PromoCodeItem,
  options: PromoCardRenderOptions,
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("Renderização de cartão PNG disponível apenas no navegador.");
  }

  const { contentMode, qrMode = "url", baseUrl } = options;
  const width = 680;
  const height = contentMode === "both" ? 820 : contentMode === "qr_only" ? 680 : 380;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contexto Canvas 2D indisponível neste navegador.");
  }

  // Fundo externo limpo para corte/impressão
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  // Cartão branco principal com borda
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#cbd5e1";
  ctx.stroke();

  // Cabeçalho colorido SEMED
  ctx.save();
  drawRoundedRect(ctx, 20, 20, width - 40, 112, 28);
  ctx.clip();
  const grad = ctx.createLinearGradient(20, 20, width - 20, 132);
  grad.addColorStop(0, "#7e22ce");
  grad.addColorStop(1, "#2563eb");
  ctx.fillStyle = grad;
  ctx.fillRect(20, 20, width - 40, 112);
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DESAFIOS DE LÓGICA SEMED • CÓDIGO PROMOCIONAL", width / 2, 62);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 26px system-ui, -apple-system, sans-serif";
  const maxBatchTitle = item.batchName.length > 34 ? `${item.batchName.slice(0, 32)}…` : item.batchName;
  ctx.fillText(maxBatchTitle, width / 2, 102);

  // Selo de recompensa
  const rewardText = formatPromoRewardSummary(item.rewards);
  drawRoundedRect(ctx, 56, 152, width - 112, 50, 14);
  ctx.fillStyle = "#fef3c7";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#f59e0b";
  ctx.stroke();

  ctx.fillStyle = "#92400e";
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  const trimmedReward = rewardText.length > 48 ? `${rewardText.slice(0, 46)}…` : rewardText;
  ctx.fillText(`🎁 ${trimmedReward}`, width / 2, 184);

  if (contentMode === "qr_only" || contentMode === "both") {
    const payload = buildPromoQrPayload(item.code, { mode: qrMode, baseUrl });
    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 390,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    });
    const qrImg = await loadImage(qrDataUrl);
    const qrSize = 370;
    const qrX = (width - qrSize) / 2;
    const qrY = 224;

    drawRoundedRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 20);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();

    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  if (contentMode === "code_only" || contentMode === "both") {
    const boxY = contentMode === "both" ? 634 : 226;
    drawRoundedRect(ctx, 56, boxY, width - 112, 92, 18);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#94a3b8";
    ctx.stroke();

    ctx.fillStyle = "#475569";
    ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
    ctx.fillText("DIGITE OU ESCANEIE NO MENU DO JOGO", width / 2, boxY + 26);

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 38px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText(item.code, width / 2, boxY + 70);
  }

  // Rodapé discreto
  ctx.fillStyle = "#64748b";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  const footerText =
    contentMode === "qr_only"
      ? "Escaneie o QR Code com a câmera ou no botão Resgatar Código"
      : "Válido no Portal Desafios de Lógica SEMED Coari";
  ctx.fillText(footerText, width / 2, height - 38);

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

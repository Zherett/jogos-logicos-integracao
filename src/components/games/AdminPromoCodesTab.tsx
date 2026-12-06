import { useState, useMemo, useEffect, useRef } from "react";
import {
  KeyRound,
  Plus,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  Ticket,
  Coins,
  Zap,
  Package,
  Search,
  Filter,
  Layers,
  ShieldCheck,
  ExternalLink,
  QrCode,
  Download,
  FileArchive,
  FileText,
  Printer,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PromoCodeRedeemDialog } from "./PromoCodeRedeemDialog";
import {
  buildPromoBatchZipBlob,
  formatPromoCodesListText,
  groupPromoCodesByBatch,
  renderPromoCardDataUrl,
  sanitizeBatchFilename,
  type PromoCardContentMode,
  type PromoQrPayloadMode,
} from "@/lib/promo-code-export";
import { mergeWithDefaultCardPacks } from "@/lib/cards-catalog";
import { mergeWithDefaultChests } from "@/lib/chests-catalog";
import { usePlayerAuth } from "@/lib/player-auth";
import {
  archiveOldClaimedPromoCodes,
  generatePromoCodesBatch,
  loadLocalPromoCodes,
  measurePromoCatalogBytes,
  deletePromoCode,
  saveLocalPromoCodes,
  syncPromoCodesToPlayFab,
  fetchPromoCodesFromPlayFab,
  PROMO_CHEST_PRESETS,
  PROMO_CODE_PATTERN_NAMES,
  type PromoCodePattern,
  type PromoCodeItem,
  type PromoRewardItemCategory,
  type PromoRewardItemPayload,
} from "@/lib/promo-codes";

export function AdminPromoCodesTab() {
  const auth = usePlayerAuth();
  const availablePacks = useMemo(
    () => mergeWithDefaultCardPacks(auth.adminConfig.cardPacks),
    [auth.adminConfig.cardPacks],
  );
  const availableChests = useMemo(() => {
    const merged = mergeWithDefaultChests(auth.adminConfig.chestsCatalog);
    if (merged.length > 0) {
      return merged.map((c) => ({ id: c.id, label: c.name }));
    }
    return [...PROMO_CHEST_PRESETS];
  }, [auth.adminConfig.chestsCatalog]);
  const [codes, setCodes] = useState<PromoCodeItem[]>(() => loadLocalPromoCodes());
  const [filterStatus, setFilterStatus] = useState<"ALL" | "active" | "claimed" | "batch">("ALL");
  const [selectedBatchKey, setSelectedBatchKey] = useState<string>("");
  const [batchStatusSubFilter, setBatchStatusSubFilter] = useState<"ALL" | "active" | "claimed">("ALL");
  const [searchFilter, setSearchFilter] = useState("");
  const [visibleLimit, setVisibleLimit] = useState<number>(100);
  const [syncing, setSyncing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const generatingRef = useRef(false);
  const deletingIdRef = useRef<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [testRedeemOpen, setTestRedeemOpen] = useState(false);

  // Estados do modal de exportação em Lote / QR Codes / ZIP
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportBatchKey, setExportBatchKey] = useState<string>("");
  const [exportScope, setExportScope] = useState<"active" | "all">("active");
  const [exportContentMode, setExportContentMode] = useState<PromoCardContentMode>("both");
  const [exportQrMode, setExportQrMode] = useState<PromoQrPayloadMode>("url");
  const [exportIncludeBatchName, setExportIncludeBatchName] = useState(false);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [printingCards, setPrintingCards] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  // Form states for batch generation
  const [batchName, setBatchName] = useState("Gincana de Lógica 2026");
  const [pattern, setPattern] = useState<PromoCodePattern>("padrao_1");
  const [batchCount, setBatchCount] = useState<number>(10);
  const [rewardXp, setRewardXp] = useState<number>(50);
  const [rewardPoints, setRewardPoints] = useState<number>(25);
  const [rewardCoins, setRewardCoins] = useState<number>(0);
  const [itemCategory, setItemCategory] = useState<"none" | PromoRewardItemCategory>("none");
  const [selectedItemId, setSelectedItemId] = useState<string>("");
  const [itemQuantity, setItemQuantity] = useState<number>(1);
  const [allowMultiplePerStudent, setAllowMultiplePerStudent] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetchPromoCodesFromPlayFab().then((refreshed) => {
      setCodes([...refreshed]);
    });
  }, []);

  function flash(msg: string) {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 4000);
  }

  async function handleGenerate() {
    if (generatingRef.current) return;
    const safeCount = Math.floor(Number(batchCount) || 0);
    if (safeCount <= 0 || safeCount > 200) {
      flash("A quantidade deve estar entre 1 e 200 códigos por lote.");
      return;
    }

    const safeXp = Math.max(0, Math.floor(Number(rewardXp) || 0));
    const safePoints = Math.max(0, Math.floor(Number(rewardPoints) || 0));
    const safeCoins = Math.max(0, Math.floor(Number(rewardCoins) || 0));

    let rewardItem: PromoRewardItemPayload | undefined;
    let chestNameLegacy: string | undefined;
    let chestQtyLegacy: number | undefined;
    const safeQty = Math.max(1, Math.min(99, Math.floor(Number(itemQuantity) || 1)));

    if (itemCategory === "chest") {
      const found = availableChests.find((c) => c.id === selectedItemId) ?? availableChests[0];
      if (found) {
        rewardItem = { category: "chest", itemId: found.id, label: found.label, quantity: safeQty };
        chestNameLegacy = found.label;
        chestQtyLegacy = safeQty;
      }
    } else if (itemCategory === "card_pack") {
      const found = availablePacks.find((p) => p.id === selectedItemId) ?? availablePacks[0];
      if (found) {
        rewardItem = { category: "card_pack", itemId: found.id, label: found.name, quantity: safeQty };
      }
    }

    generatingRef.current = true;
    setGenerating(true);
    try {
      const created = generatePromoCodesBatch({
        count: safeCount,
        pattern,
        batchName,
        allowMultiplePerStudent,
        rewards: {
          xp: safeXp,
          points: safePoints,
          ...(safeCoins > 0 ? { coins: safeCoins } : {}),
          chestName: chestNameLegacy,
          chestQuantity: chestQtyLegacy,
          rewardItem,
        },
        createdBy: "admin",
      });

      const updated = loadLocalPromoCodes();
      setCodes([...updated]);
      const synced = await syncPromoCodesToPlayFab();
      flash(
        synced
          ? `✅ Lote com ${created.length} códigos gerado e salvo na nuvem PlayFab!`
          : `✅ Lote com ${created.length} códigos gerado localmente (PlayFab offline).`,
      );
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }

  async function handleDeleteCode(id: string) {
    if (deletingIdRef.current === id) return;
    deletingIdRef.current = id;
    setDeletingId(id);
    try {
      const res = deletePromoCode(id);
      const updated = loadLocalPromoCodes();
      setCodes([...updated]);
      const synced = await syncPromoCodesToPlayFab();
      if (!synced) {
        flash("⚠️ Código removido localmente, mas não foi possível sincronizar com a nuvem PlayFab.");
        return;
      }
      flash(
        res.mode === "hard_deleted"
          ? "🗑️ Código ativo excluído permanentemente (local e nuvem)."
          : "👁️ Código resgatado arquivado/ocultado do painel com sucesso.",
      );
    } finally {
      if (deletingIdRef.current === id) {
        deletingIdRef.current = null;
        setDeletingId(null);
      }
    }
  }

  async function handleRefreshCloud() {
    setSyncing(true);
    try {
      const refreshed = await fetchPromoCodesFromPlayFab();
      setCodes(refreshed);
      flash(`☁️ ${refreshed.length} códigos sincronizados com a nuvem PlayFab!`);
    } finally {
      setSyncing(false);
    }
  }

  const catalogKb = useMemo(
    () => Math.round((measurePromoCatalogBytes(codes) / 1024) * 10) / 10,
    [codes],
  );

  async function handleArchiveOldClaimed() {
    const { remaining, archivedCount } = archiveOldClaimedPromoCodes(loadLocalPromoCodes());
    if (archivedCount === 0) {
      flash("Nenhum código resgatado há mais de 90 dias para arquivar.");
      return;
    }
    saveLocalPromoCodes(remaining);
    setCodes([...remaining]);
    const synced = await syncPromoCodesToPlayFab();
    flash(
      synced
        ? `🧹 ${archivedCount} código(s) antigo(s) arquivado(s) na nuvem!`
        : `🧹 ${archivedCount} código(s) antigo(s) arquivado(s) localmente.`,
    );
  }

  const batches = useMemo(() => groupPromoCodesByBatch(codes), [codes]);

  useEffect(() => {
    if (batches.length === 0) {
      setSelectedBatchKey("");
      return;
    }
    if (!batches.some((b) => b.batchKey === selectedBatchKey)) {
      setSelectedBatchKey(batches[0].batchKey);
    }
  }, [batches, selectedBatchKey]);

  const activeBatchSummary = useMemo(
    () => batches.find((b) => b.batchKey === selectedBatchKey) ?? batches[0] ?? null,
    [batches, selectedBatchKey],
  );

  // Filtra os códigos visíveis para o ADM (exclui soft-deleted hiddenForAdmin)
  const visibleCodes = useMemo(() => {
    return codes.filter((c) => {
      if (c.hiddenForAdmin) return false;
      if (filterStatus === "active" && c.status !== "active") return false;
      if (filterStatus === "claimed" && c.status !== "claimed") return false;
      if (filterStatus === "batch") {
        if (!activeBatchSummary) return false;
        const itemBatchKey = c.batchId
          ? `id:${c.batchId}`
          : `name:${String(c.batchName || "Lote sem nome").trim().toLowerCase()}`;
        if (itemBatchKey !== activeBatchSummary.batchKey) return false;
        if (batchStatusSubFilter === "active" && c.status !== "active") return false;
        if (batchStatusSubFilter === "claimed" && c.status !== "claimed") return false;
      }
      if (searchFilter.trim()) {
        const s = searchFilter.toLowerCase().trim();
        const mCode = c.code.toLowerCase().includes(s);
        const mBatch = c.batchName.toLowerCase().includes(s);
        const mStudent = (c.claimedByFullName || c.claimedByNick || "").toLowerCase().includes(s);
        if (!mCode && !mBatch && !mStudent) return false;
      }
      return true;
    });
  }, [codes, filterStatus, activeBatchSummary, batchStatusSubFilter, searchFilter]);

  useEffect(() => {
    setVisibleLimit(100);
  }, [filterStatus, selectedBatchKey, batchStatusSubFilter, searchFilter]);

  const exportTargetBatch = useMemo(() => {
    if (exportBatchKey && exportBatchKey !== "__VISIBLE__") {
      return batches.find((b) => b.batchKey === exportBatchKey) ?? null;
    }
    return null;
  }, [batches, exportBatchKey]);

  const exportCandidateCodes = useMemo(() => {
    const baseList =
      exportBatchKey === "__VISIBLE__"
        ? visibleCodes
        : exportTargetBatch?.codes ?? visibleCodes;
    return exportScope === "active"
      ? baseList.filter((c) => c.status === "active")
      : baseList;
  }, [exportBatchKey, exportTargetBatch, visibleCodes, exportScope]);

  const exportPreviewItem = exportCandidateCodes[0] ?? null;

  useEffect(() => {
    if (!exportModalOpen || !exportPreviewItem) {
      setExportPreviewUrl(null);
      return;
    }
    let cancelled = false;
    void renderPromoCardDataUrl(exportPreviewItem, {
      contentMode: exportContentMode,
      qrMode: exportQrMode,
      includeBatchName: exportIncludeBatchName,
    })
      .then((url) => {
        if (!cancelled) setExportPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setExportPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [exportModalOpen, exportPreviewItem, exportContentMode, exportQrMode, exportIncludeBatchName]);

  function openExportModal(preferredBatchKey?: string) {
    if (preferredBatchKey) {
      setExportBatchKey(preferredBatchKey);
    } else if (filterStatus === "batch" && activeBatchSummary) {
      setExportBatchKey(activeBatchSummary.batchKey);
    } else if (batches.length > 0) {
      setExportBatchKey(batches[0].batchKey);
    } else {
      setExportBatchKey("__VISIBLE__");
    }
    setExportProgress(null);
    setExportModalOpen(true);
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resolveExportBaseFilename(): string {
    const label = exportTargetBatch?.batchName ?? "codigos-filtrados";
    return `${sanitizeBatchFilename(label)}-${exportCandidateCodes.length}-codigos`;
  }

  async function handleDownloadZipImages() {
    if (exportCandidateCodes.length === 0 || exportingZip) return;
    setExportingZip(true);
    setExportProgress({ done: 0, total: exportCandidateCodes.length });
    try {
      const zipBlob = await buildPromoBatchZipBlob(
        exportCandidateCodes,
        {
          contentMode: exportContentMode,
          qrMode: exportQrMode,
          includeBatchName: exportIncludeBatchName,
        },
        (done, total) => setExportProgress({ done, total }),
      );
      triggerBlobDownload(zipBlob, `${resolveExportBaseFilename()}.zip`);
      flash(`📦 Arquivo ZIP com ${exportCandidateCodes.length} imagem(ns) PNG baixado!`);
    } catch (err) {
      flash(
        `⚠️ Erro ao gerar arquivo ZIP: ${err instanceof Error ? err.message : "falha inesperada"}`,
      );
    } finally {
      setExportingZip(false);
      setExportProgress(null);
    }
  }

  function handleDownloadListFile(format: "txt" | "csv") {
    if (exportCandidateCodes.length === 0) return;
    const text = formatPromoCodesListText(exportCandidateCodes, format);
    const mime = format === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8";
    triggerBlobDownload(new Blob([text], { type: mime }), `${resolveExportBaseFilename()}.${format}`);
    flash(`📄 Lista em ${format.toUpperCase()} (${exportCandidateCodes.length} códigos) baixada!`);
  }

  async function handlePrintBatchCards() {
    if (exportCandidateCodes.length === 0 || printingCards) return;
    const printWin = window.open("", "_blank", "width=960,height=720");
    if (!printWin) {
      flash("⚠️ O navegador bloqueou a janela de impressão. Libere pop-ups para imprimir.");
      return;
    }
    setPrintingCards(true);
    setExportProgress({ done: 0, total: exportCandidateCodes.length });
    try {
      const dataUrls: string[] = [];
      for (let i = 0; i < exportCandidateCodes.length; i++) {
        const url = await renderPromoCardDataUrl(exportCandidateCodes[i], {
          contentMode: exportContentMode,
          qrMode: exportQrMode,
          includeBatchName: exportIncludeBatchName,
        });
        dataUrls.push(url);
        setExportProgress({ done: i + 1, total: exportCandidateCodes.length });
      }
      const title = exportTargetBatch?.batchName ?? "Códigos Promocionais SEMED";
      const safeTitle = title.replace(/[<>&"']/g, "");
      const imgTags = dataUrls
        .map(
          (src, i) =>
            `<div class="card"><img src="${src}" alt="Código ${i + 1}" /></div>`,
        )
        .join("");
      printWin.document.open();
      printWin.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #fff; }
    .header { text-align: center; margin-bottom: 10px; font-size: 13px; color: #334155; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .card { break-inside: avoid; page-break-inside: avoid; text-align: center; }
    .card img { width: 100%; height: auto; border-radius: 0; display: block; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="header no-print"><b>${safeTitle}</b> • ${dataUrls.length} cartão(ões)</div>
  <div class="grid">${imgTags}</div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`);
      printWin.document.close();
    } catch {
      printWin.close();
      flash("⚠️ Não foi possível preparar os cartões para impressão.");
    } finally {
      setPrintingCards(false);
      setExportProgress(null);
    }
  }

  async function handleCopyAllActive() {
    const actives = visibleCodes.filter((c) => c.status === "active").map((c) => c.code);
    if (actives.length === 0) {
      flash("Nenhum código ativo para copiar.");
      return;
    }
    const text = actives.join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) {
          flash("Não foi possível copiar automaticamente os códigos.");
          return;
        }
      } catch {
        flash("Não foi possível copiar os códigos para a área de transferência.");
        return;
      }
    }
    setCopiedBatch(true);
    setTimeout(() => setCopiedBatch(false), 3000);
    flash(`📋 ${actives.length} código(s) copiado(s) para a área de transferência!`);
  }

  return (
    <div className="space-y-6">
      {/* CABEÇALHO */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
        <div>
          <h3 className="font-display text-lg font-black text-foreground flex items-center gap-2">
            <Ticket className="h-5 w-5 text-fuchsia-500" />
            Gerador & Gestão de Códigos Promocionais
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Crie lotes de códigos com máscaras criptográficas de alta entropia para cartões escolares e eventos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
              catalogKb >= 85
                ? "border-destructive/50 bg-destructive/10 text-destructive"
                : catalogKb >= 65
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-border bg-secondary/40 text-muted-foreground"
            }`}
            title="Uso estimado do SharedGroup SEMED_PROMO_CODES_V1 (limite PlayFab: 100 KB)"
          >
            Uso: {catalogKb} KB / 100 KB
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleArchiveOldClaimed}
            className="rounded-xl text-xs font-bold h-9"
            title="Remove códigos já resgatados há mais de 90 dias para liberar espaço na nuvem"
          >
            Arquivar +90d
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setTestRedeemOpen(true)}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 hover:bg-fuchsia-500/20"
            title="Abrir a tela de resgate de código diretamente para testar"
          >
            <Ticket className="h-3.5 w-3.5 text-fuchsia-500" />
            Testar Resgate
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshCloud}
            disabled={syncing}
            className="rounded-xl text-xs font-bold gap-1.5 h-9"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin text-primary" : "text-muted-foreground"}`} />
            {syncing ? "Sincronizando..." : "Sincronizar Nuvem"}
          </Button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs font-bold text-foreground animate-fade-in">
          {feedbackMsg}
        </div>
      )}

      {/* BLOCO 1: CRIAÇÃO EM LOTE */}
      <div className="rounded-2xl border bg-card/60 p-4 space-y-4 shadow-xs">
        <h4 className="font-display text-sm font-black text-foreground flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-fuchsia-500" />
          Gerar Novo Lote de Códigos
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Nome do Lote / Evento:</Label>
            <Input
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="Ex: Gincana de Lógica - 5º Ano"
              className="h-9 text-xs rounded-xl"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Padrão de Código (Máscara):</Label>
            <select
              value={pattern}
              onChange={(e) => setPattern(e.target.value as PromoCodePattern)}
              className="w-full h-9 text-xs font-bold rounded-xl border bg-background px-2.5 text-foreground"
            >
              {Object.entries(PROMO_CODE_PATTERN_NAMES).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.name} • Ex: {info.example}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Quantidade de Códigos:</Label>
            <Input
              type="number"
              min={1}
              max={200}
              value={batchCount}
              onChange={(e) => setBatchCount(Number(e.target.value))}
              className="h-9 text-xs rounded-xl font-bold"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Experiência (XP):</Label>
            <Input
              type="number"
              min={0}
              value={rewardXp}
              onChange={(e) => setRewardXp(Number(e.target.value))}
              className="h-9 text-xs rounded-xl font-bold"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Pontos de Carreira:</Label>
            <Input
              type="number"
              min={0}
              value={rewardPoints}
              onChange={(e) => setRewardPoints(Number(e.target.value))}
              className="h-9 text-xs rounded-xl font-bold"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Moedas:</Label>
            <Input
              type="number"
              min={0}
              value={rewardCoins}
              onChange={(e) => setRewardCoins(Math.max(0, Number(e.target.value) || 0))}
              className="h-9 text-xs rounded-xl font-bold"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-muted-foreground">Itens (Opcional):</Label>
            <select
              value={itemCategory}
              onChange={(e) => {
                const nextCat = e.target.value as "none" | PromoRewardItemCategory;
                setItemCategory(nextCat);
                if (nextCat === "chest") {
                  setSelectedItemId(availableChests[0]?.id ?? "");
                } else if (nextCat === "card_pack") {
                  setSelectedItemId(availablePacks[0]?.id ?? "");
                } else {
                  setSelectedItemId("");
                }
              }}
              className="w-full h-9 rounded-xl border bg-background px-3 text-xs font-semibold"
            >
              <option value="none">Nenhum item</option>
              <option value="chest">Baús</option>
              <option value="card_pack">Pacotes de Cartas</option>
            </select>
          </div>
        </div>

        {itemCategory !== "none" && (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3 rounded-xl border border-border/70 bg-background/50 p-2.5">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-muted-foreground">
                {itemCategory === "chest" ? "Selecionar Baú:" : "Selecionar Pacote de Cartas:"}
              </Label>
              <select
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                className="w-full h-9 rounded-xl border bg-background px-3 text-xs font-semibold"
              >
                {itemCategory === "chest"
                  ? availableChests.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))
                  : availablePacks.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.cardsPerPack} cartas)
                      </option>
                    ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-muted-foreground">Quantidade:</Label>
              <Input
                type="number"
                min={1}
                max={99}
                value={itemQuantity}
                onChange={(e) => setItemQuantity(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                className="h-9 text-xs rounded-xl font-bold"
              />
            </div>
          </div>
        )}

        {/* REGULAMENTO DE RESGATE POR ALUNO (PODE MARCAR E DESMARCAR) */}
        <div className="rounded-xl border border-border/80 bg-background/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <input
              id="toggle-multiple-redeem"
              type="checkbox"
              checked={allowMultiplePerStudent}
              onChange={(e) => setAllowMultiplePerStudent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-fuchsia-600 focus:ring-fuchsia-500 cursor-pointer"
            />
            <label htmlFor="toggle-multiple-redeem" className="cursor-pointer select-none">
              <div className="text-xs font-black text-foreground flex items-center gap-1.5">
                Permitir múltiplos resgates desta mesma leva por aluno
                {allowMultiplePerStudent ? (
                  <span className="rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-blue-400 px-2 py-0.2 text-[9px] font-black uppercase">
                    Múltiplos liberados
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 px-2 py-0.2 text-[9px] font-black uppercase">
                    1x por aluno (Trava anti-acúmulo)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {allowMultiplePerStudent
                  ? "Ativado: O mesmo aluno poderá resgatar 2 ou mais códigos deste mesmo lote (ideal para recargas/prêmios cumulativos)."
                  : "Desativado (Padrão): Cada aluno só poderá resgatar no máximo 1 código gerado nesta leva (ideal para gincanas e premiações únicas)."}
              </p>
            </label>
          </div>

          <div className="shrink-0 flex justify-end">
            <Button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="rounded-xl h-9 px-4 text-xs font-display font-extrabold gap-2 bg-fuchsia-600 hover:bg-fuchsia-700 text-white shadow-md cursor-pointer"
            >
              <Plus className="h-4 w-4" /> {generating ? "Gerando..." : "Gerar Lote de Códigos"}
            </Button>
          </div>
        </div>
      </div>

      {/* BLOCO 2: LISTAGEM E RASTREAMENTO */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 bg-background border p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterStatus("ALL")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                filterStatus === "ALL" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Todos ({codes.filter((c) => !c.hiddenForAdmin).length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("active")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                filterStatus === "active" ? "bg-emerald-600 text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Ativos ({codes.filter((c) => !c.hiddenForAdmin && c.status === "active").length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("claimed")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                filterStatus === "claimed" ? "bg-purple-600 text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Resgatados ({codes.filter((c) => !c.hiddenForAdmin && c.status === "claimed").length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("batch")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 ${
                filterStatus === "batch" ? "bg-fuchsia-600 text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Layers className="h-3 w-3" />
              Por Lote ({batches.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Buscar código ou aluno..."
                className="h-8 pl-8 text-xs rounded-xl w-44 sm:w-48"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyAllActive}
              className="rounded-xl text-xs font-bold gap-1.5 h-8 cursor-pointer"
              title="Copiar todos os códigos ativos visíveis"
            >
              {copiedBatch ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              Copiar Ativos
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={visibleCodes.length === 0 && batches.length === 0}
              onClick={() => openExportModal()}
              className="rounded-xl text-xs font-bold gap-1.5 h-8 bg-fuchsia-600 hover:bg-fuchsia-700 text-white cursor-pointer"
              title="Baixar lista ou gerar imagens PNG / QR Codes em arquivo ZIP"
            >
              <QrCode className="h-3.5 w-3.5" />
              QR Codes / Exportar
            </Button>
          </div>
        </div>

        {/* SELETOR E RESUMO DE LOTE QUANDO NA PÍLULA "POR LOTE" */}
        {filterStatus === "batch" && (
          <div className="rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-3.5 space-y-3">
            {batches.length === 0 ? (
              <div className="text-xs text-muted-foreground text-center py-2">
                Nenhum lote criado até o momento. Gere um lote acima para gerenciar e exportar os QR Codes.
              </div>
            ) : (
              <>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex-1 space-y-1 min-w-[220px]">
                    <Label className="text-[11px] font-extrabold uppercase tracking-wide text-fuchsia-700 dark:text-fuchsia-300">
                      Selecionar Lote Criado
                    </Label>
                    <select
                      value={activeBatchSummary?.batchKey ?? ""}
                      onChange={(e) => setSelectedBatchKey(e.target.value)}
                      className="w-full h-9 rounded-xl border bg-background px-3 text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      {batches.map((b) => (
                        <option key={b.batchKey} value={b.batchKey}>
                          {b.batchName} ({b.activeCount} ativos / {b.totalCount} total) —{" "}
                          {new Date(b.createdAt).toLocaleDateString("pt-BR")}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 lg:pt-5">
                    {(
                      [
                        { id: "ALL", label: `Todos (${activeBatchSummary?.totalCount ?? 0})` },
                        { id: "active", label: `Ativos (${activeBatchSummary?.activeCount ?? 0})` },
                        { id: "claimed", label: `Resgatados (${activeBatchSummary?.claimedCount ?? 0})` },
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setBatchStatusSubFilter(sub.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                          batchStatusSubFilter === sub.id
                            ? "border-fuchsia-500 bg-fuchsia-600 text-white"
                            : "bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeBatchSummary && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background/80 px-3 py-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-foreground">
                        {activeBatchSummary.batchName}{" "}
                        <span className="text-[11px] font-normal text-muted-foreground">
                          • Criado em {new Date(activeBatchSummary.createdAt).toLocaleString("pt-BR")}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Recompensa: <b className="text-foreground">{activeBatchSummary.rewardSummary}</b> •{" "}
                        {activeBatchSummary.allowMultiplePerStudent
                          ? "Múltiplos resgates por aluno"
                          : "1 código por aluno"}
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openExportModal(activeBatchSummary.batchKey)}
                      className="rounded-xl text-xs font-extrabold gap-1.5 bg-fuchsia-600 hover:bg-fuchsia-700 text-white cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exportar Lote (ZIP / QR Code / Lista)
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {visibleCodes.length === 0 ? (
          <div className="rounded-2xl border bg-card/40 p-8 text-center text-xs text-muted-foreground">
            Nenhum código encontrado com os filtros selecionados.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/40 font-bold text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Código</th>
                  <th className="px-3 py-2.5">Lote / Evento</th>
                  <th className="px-3 py-2.5">Recompensa</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Resgatado Por</th>
                  <th className="px-3 py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleCodes.slice(0, visibleLimit).map((item) => (
                  <tr key={item.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-mono font-black text-foreground">{item.code}</td>
                    <td className="px-3 py-2.5 text-muted-foreground font-medium">
                      <div>{item.batchName}</div>
                      <div className="mt-0.5">
                        {item.allowMultiplePerStudent ? (
                          <span className="rounded-md bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 px-1.5 py-0.2 text-[9px] font-bold">
                            Múltiplos
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 px-1.5 py-0.2 text-[9px] font-bold">
                            1x por aluno
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-bold">
                      <span className="text-amber-500">+{item.rewards.xp} XP</span>
                      {item.rewards.points > 0 && <span className="text-yellow-500 ml-1.5">+{item.rewards.points} pts</span>}
                      {(item.rewards.coins ?? 0) > 0 && (
                        <span className="text-amber-400 ml-1.5">+{item.rewards.coins} moedas</span>
                      )}
                      {item.rewards.rewardItem ? (
                        <span className="text-primary ml-1.5">
                          • {item.rewards.rewardItem.category === "card_pack" ? "🃏" : "🎁"}{" "}
                          {item.rewards.rewardItem.quantity}x {item.rewards.rewardItem.label}
                        </span>
                      ) : item.rewards.chestName ? (
                        <span className="text-primary ml-1.5">
                          • 🎁 {item.rewards.chestQuantity ?? 1}x {item.rewards.chestName}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      {item.status === "active" ? (
                        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                          Ativo
                        </span>
                      ) : (
                        <span className="rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-black text-purple-600 dark:text-purple-400">
                          Resgatado
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {item.claimedByNick ? (
                        <div>
                          <div className="font-bold text-foreground">
                            {item.claimedByFullName || item.claimedByNick} ({item.claimedByNick})
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {item.claimedBySchool} • {item.claimedAt ? new Date(item.claimedAt).toLocaleDateString("pt-BR") : ""}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-[11px]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === item.id}
                        onClick={() => handleDeleteCode(item.id)}
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        title={
                          item.status === "active"
                            ? "Excluir permanentemente (Hard Delete)"
                            : "Ocultar do painel (Soft Delete preservando integridade)"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {visibleCodes.length > visibleLimit && (
          <div className="flex justify-center pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVisibleLimit((n) => n + 100)}
              className="rounded-xl text-xs font-bold"
            >
              Mostrar mais códigos (exibindo {Math.min(visibleLimit, visibleCodes.length)} de{" "}
              {visibleCodes.length})
            </Button>
          </div>
        )}
      </div>

      {/* MODAL DE EXPORTAÇÃO DE LOTE (QR CODES / IMAGENS ZIP / LISTA / IMPRESSÃO) */}
      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-black flex items-center gap-2">
              <QrCode className="h-5 w-5 text-fuchsia-500" />
              Exportar Códigos Promocionais & QR Codes
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
            {/* Coluna de Opções */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Lote ou Seleção</Label>
                <select
                  value={exportBatchKey}
                  onChange={(e) => setExportBatchKey(e.target.value)}
                  className="w-full h-9 rounded-xl border bg-background px-3 text-xs font-bold text-foreground"
                >
                  {batches.map((b) => (
                    <option key={b.batchKey} value={b.batchKey}>
                      {b.batchName} ({b.activeCount} ativos / {b.totalCount} total)
                    </option>
                  ))}
                  <option value="__VISIBLE__">
                    Lista filtrada atual ({visibleCodes.length} código(s))
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Quais códigos incluir</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExportScope("active")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      exportScope === "active"
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Somente Ativos
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope("all")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      exportScope === "all"
                        ? "border-primary bg-primary/15 text-primary"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Todos do Lote
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Visual de cada imagem / cartão</Label>
                <div className="space-y-1.5">
                  {(
                    [
                      {
                        id: "both",
                        title: "Código Visível + QR Code (Ambos)",
                        desc: "Layout limpo com QR Code, código escrito abaixo e borda quadrada de recorte.",
                      },
                      {
                        id: "qr_only",
                        title: "Somente QR Code",
                        desc: "Cartão limpo apenas com QR Code e borda de recorte (sem código visível).",
                      },
                      {
                        id: "code_only",
                        title: "Somente Código Visível",
                        desc: "Cartão limpo apenas com o código impresso em destaque e borda de recorte.",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportContentMode(opt.id)}
                      className={`w-full text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                        exportContentMode === opt.id
                          ? "border-fuchsia-500 bg-fuchsia-500/10"
                          : "bg-background hover:bg-muted/40"
                      }`}
                    >
                      <div className="text-xs font-extrabold text-foreground">{opt.title}</div>
                      <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border bg-background/80 p-2.5 cursor-pointer select-none hover:bg-muted/30 transition-colors">
                <input
                  type="checkbox"
                  checked={exportIncludeBatchName}
                  onChange={(e) => setExportIncludeBatchName(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-fuchsia-600 cursor-pointer"
                />
                <span className="space-y-0.5">
                  <span className="block text-xs font-extrabold text-foreground">
                    Incluir nome do lote no cartão
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    Opcional (desmarcado por padrão). Exibe apenas o nome do lote acima do QR/código, sem revelar a premiação.
                  </span>
                </span>
              </label>

              {exportContentMode !== "code_only" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Conteúdo do QR Code</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setExportQrMode("url")}
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-all cursor-pointer ${
                        exportQrMode === "url"
                          ? "border-primary bg-primary/15 text-primary"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Link direto (?code=...)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportQrMode("code")}
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-all cursor-pointer ${
                        exportQrMode === "code"
                          ? "border-primary bg-primary/15 text-primary"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Somente texto do código
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-xl border bg-muted/40 px-3 py-2 text-xs font-semibold text-foreground">
                Total selecionado para gerar: <b>{exportCandidateCodes.length}</b> código(s)
              </div>
            </div>

            {/* Coluna de Prévia & Botões de Download */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                  Prévia do 1º Cartão
                </Label>
                <div className="rounded-2xl border bg-muted/30 p-3 flex items-center justify-center min-h-[260px]">
                  {exportPreviewItem && exportPreviewUrl ? (
                    <img
                      src={exportPreviewUrl}
                      alt={`Prévia do código ${exportPreviewItem.code}`}
                      className="max-h-[290px] w-auto rounded-none shadow-sm border"
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground text-center">
                      Nenhum código disponível neste filtro para pré-visualizar.
                    </span>
                  )}
                </div>
              </div>

              {exportProgress && (
                <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-2 text-xs font-bold text-fuchsia-700 dark:text-fuchsia-300">
                  Gerando cartões: {exportProgress.done} / {exportProgress.total}...
                </div>
              )}

              <div className="space-y-2">
                <Button
                  type="button"
                  disabled={exportCandidateCodes.length === 0 || exportingZip || printingCards}
                  onClick={() => void handleDownloadZipImages()}
                  className="w-full rounded-xl h-10 text-xs font-display font-extrabold gap-2 bg-fuchsia-600 hover:bg-fuchsia-700 text-white cursor-pointer"
                >
                  <FileArchive className="h-4 w-4" />
                  {exportingZip
                    ? "Gerando arquivo ZIP..."
                    : `Baixar Todas as Imagens (.ZIP — ${exportCandidateCodes.length} PNGs)`}
                </Button>

                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportCandidateCodes.length === 0 || exportingZip || printingCards}
                    onClick={() => handleDownloadListFile("txt")}
                    className="rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Lista .TXT
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportCandidateCodes.length === 0 || exportingZip || printingCards}
                    onClick={() => handleDownloadListFile("csv")}
                    className="rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Planilha .CSV
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportCandidateCodes.length === 0 || exportingZip || printingCards}
                    onClick={() => void handlePrintBatchCards()}
                    className="rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir A4
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL DE RESGATE DIRETO PARA TESTE DO ADMINISTRADOR */}
      <PromoCodeRedeemDialog
        open={testRedeemOpen}
        onOpenChange={setTestRedeemOpen}
        onRewardClaimed={() => setCodes([...loadLocalPromoCodes()])}
      />
    </div>
  );
}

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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PromoCodeRedeemDialog } from "./PromoCodeRedeemDialog";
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
  const [filterStatus, setFilterStatus] = useState<"ALL" | "active" | "claimed">("ALL");
  const [searchFilter, setSearchFilter] = useState("");
  const [visibleLimit, setVisibleLimit] = useState<number>(100);
  const [syncing, setSyncing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const generatingRef = useRef(false);
  const deletingIdRef = useRef<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [testRedeemOpen, setTestRedeemOpen] = useState(false);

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

  // Filtra os códigos visíveis para o ADM (exclui soft-deleted hiddenForAdmin)
  const visibleCodes = useMemo(() => {
    return codes.filter((c) => {
      if (c.hiddenForAdmin) return false;
      if (filterStatus === "active" && c.status !== "active") return false;
      if (filterStatus === "claimed" && c.status !== "claimed") return false;
      if (searchFilter.trim()) {
        const s = searchFilter.toLowerCase().trim();
        const mCode = c.code.toLowerCase().includes(s);
        const mBatch = c.batchName.toLowerCase().includes(s);
        const mStudent = (c.claimedByFullName || c.claimedByNick || "").toLowerCase().includes(s);
        if (!mCode && !mBatch && !mStudent) return false;
      }
      return true;
    });
  }, [codes, filterStatus, searchFilter]);

  useEffect(() => {
    setVisibleLimit(100);
  }, [filterStatus, searchFilter]);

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
          <div className="flex items-center gap-1 bg-background border p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterStatus("ALL")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                filterStatus === "ALL" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Todos ({codes.filter((c) => !c.hiddenForAdmin).length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("active")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                filterStatus === "active" ? "bg-emerald-600 text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Ativos ({codes.filter((c) => !c.hiddenForAdmin && c.status === "active").length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("claimed")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                filterStatus === "claimed" ? "bg-purple-600 text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Resgatados ({codes.filter((c) => !c.hiddenForAdmin && c.status === "claimed").length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Buscar código ou aluno..."
                className="h-8 pl-8 text-xs rounded-xl w-48"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyAllActive}
              className="rounded-xl text-xs font-bold gap-1.5 h-8"
              title="Copiar todos os códigos ativos visíveis"
            >
              {copiedBatch ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              Copiar Ativos
            </Button>
          </div>
        </div>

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

      {/* MODAL DE RESGATE DIRETO PARA TESTE DO ADMINISTRADOR */}
      <PromoCodeRedeemDialog
        open={testRedeemOpen}
        onOpenChange={setTestRedeemOpen}
        onRewardClaimed={() => setCodes([...loadLocalPromoCodes()])}
      />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Eye,
  Package,
  Sparkles,
  Lock,
  Check,
  X,
  Image as ImageIcon,
  Save,
  Download,
  Upload,
  RefreshCw,
  AlertTriangle,
  Users,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  CARD_COLOR_VARIANTS,
  CARD_PACK_COLORS,
  CARD_PACK_COLOR_META,
  CARD_PACK_ICONS,
  CARD_RARITIES,
  CARD_RARITY_META,
  computeCardsDiscoveryReport,
  createCardBatch,
  DEFAULT_CARD_FOIL_CHANCE_PERCENT,
  editCardDefinition,
  exportCardsCatalogBackup,
  generateMissingFoilDuplicates,
  mergeCardsCatalog,
  mergeWithDefaultCardPacks,
  openCardPack,
  parseCardsCatalogBackup,
  resolveCardBgClass,
  sumPackProbabilities,
  validatePackProbabilities,
  type CardColorVariant,
  type CardDefinition,
  type CardImageFit,
  type CardPackColorId,
  type CardPackDefinition,
  type CardPackIconId,
  type CardRarity,
  type DungeonCardSkillId,
  type PackProbabilities,
} from "@/lib/cards-catalog";
import { DUNGEON_CARD_SKILL_LIST } from "@/lib/dungeon-config";
import { resolveCardDungeonBonus } from "@/lib/dungeon-engine";
import type { PlatformAdminConfig } from "@/lib/game-codes";
import { usePlayerAuth } from "@/lib/player-auth";
import {
  getAllRegisteredPlayers,
  getLastAdminCloudSyncError,
  type PlayerProfile,
  type PushAdminConfigOptions,
} from "@/lib/playfab";
import { CollectibleCardView } from "./CollectibleCardView";
import { CardPagination, paginateItems } from "./CardPagination";
import { PackIconSvg, PackOpeningModal, type PackOpenOutcome } from "./PackOpeningModal";

interface AdminCardsTabProps {
  draft: PlatformAdminConfig;
  setDraft: React.Dispatch<React.SetStateAction<PlatformAdminConfig>>;
  onSaveConfig: (
    nextCfg: PlatformAdminConfig,
    options?: PushAdminConfigOptions,
  ) => Promise<void> | void;
  students?: PlayerProfile[];
  syncingStudents?: boolean;
  onSyncStudents?: () => Promise<void> | void;
}

export function AdminCardsTab({
  draft,
  setDraft,
  onSaveConfig,
  students,
  syncingStudents = false,
  onSyncStudents,
}: AdminCardsTabProps) {
  const auth = usePlayerAuth();
  const cards = useMemo(() => draft.cardsCatalog ?? [], [draft.cardsCatalog]);
  const packs = useMemo(() => mergeWithDefaultCardPacks(draft.cardPacks), [draft.cardPacks]);

  // Sub-aba do gerenciador
  const [section, setSection] = useState<"cartas" | "pacotes">("cartas");

  // Formulário de Carta (Criar / Editar)
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardName, setCardName] = useState("");
  const [cardDesc, setCardDesc] = useState("");
  const [cardRarity, setCardRarity] = useState<CardRarity>("comum");
  const [cardImageUrl, setCardImageUrl] = useState("");
  const [cardImageFit, setCardImageFit] = useState<CardImageFit>("contain-blur");
  const [cardColorVariant, setCardColorVariant] = useState<CardColorVariant>(1);
  const [createNormal, setCreateNormal] = useState(true);
  const [cardFoil, setCardFoil] = useState(true);
  const [cardExcludeFromRarityPacks, setCardExcludeFromRarityPacks] = useState(false);
  const [cardDungeonSkill, setCardDungeonSkill] = useState<DungeonCardSkillId | "">("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [rarityFilter, setRarityFilter] = useState<CardRarity | "todas">("todas");
  const [discoveryFilter, setDiscoveryFilter] = useState<"todas" | "descobertas" | "faltando">("todas");
  const [includeAdminAndTest, setIncludeAdminAndTest] = useState(false);
  const [localSyncingStudents, setLocalSyncingStudents] = useState(false);
  const [cardsPage, setCardsPage] = useState(1);
  const [previewModalCard, setPreviewModalCard] = useState<CardDefinition | null>(null);
  const [pendingImportBackup, setPendingImportBackup] = useState<{
    cards: CardDefinition[];
    skippedCount: number;
  } | null>(null);

  // Formulário de Pacote (Criar Especial / Editar)
  const [editingPackId, setEditingPackId] = useState<string | null>(null);
  const [isPackFormOpen, setIsPackFormOpen] = useState(false);
  const [packName, setPackName] = useState("");
  const [packDesc, setPackDesc] = useState("");
  const [packCardsCount, setPackCardsCount] = useState<number>(5);
  const [packPriceCoins, setPackPriceCoins] = useState<number>(40);
  const [packShowInStore, setPackShowInStore] = useState<boolean>(true);
  const [packFeaturedInStore, setPackFeaturedInStore] = useState<boolean>(false);
  const [packEnabled, setPackEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cloudFeedback, setCloudFeedback] = useState<string | null>(null);
  const [packProbs, setPackProbs] = useState<PackProbabilities>({
    comum: 40,
    incomum: 30,
    rara: 20,
    epica: 8,
    lendaria: 2,
  });
  const [packUseAllCards, setPackUseAllCards] = useState(true);
  const [packSelectedCardIds, setPackSelectedCardIds] = useState<string[]>([]);
  const [packIcon, setPackIcon] = useState<CardPackIconId>("layers");
  const [packColorTheme, setPackColorTheme] = useState<CardPackColorId>("teal");
  const [packIsFoil, setPackIsFoil] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);

  // Modal de Teste de Abertura de Pacote (ADM)
  const [packToTestOpen, setPackToTestOpen] = useState<CardPackDefinition | null>(null);

  const effectiveStudents = useMemo(
    () => (Array.isArray(students) ? students : getAllRegisteredPlayers()),
    [students],
  );

  const discoveryReport = useMemo(
    () =>
      computeCardsDiscoveryReport(cards, effectiveStudents, {
        includeAdminAndTest,
      }),
    [cards, effectiveStudents, includeAdminAndTest],
  );

  const exclusiveCardsCount = useMemo(
    () => cards.filter((c) => Boolean(c.excludeFromRarityPacks)).length,
    [cards],
  );

  const openPoolEligibleByRarity = useMemo(() => {
    const counts: Record<CardRarity, number> = {
      comum: 0,
      incomum: 0,
      rara: 0,
      epica: 0,
      lendaria: 0,
    };
    for (const c of cards) {
      if (!c.excludeFromRarityPacks) {
        counts[c.rarity] += 1;
      }
    }
    return counts;
  }, [cards]);

  const openPackMissingRarities = useMemo(() => {
    if (!packUseAllCards) return [] as CardRarity[];
    return CARD_RARITIES.filter(
      (r) => (Number(packProbs[r]) || 0) > 0 && openPoolEligibleByRarity[r] === 0,
    );
  }, [packUseAllCards, packProbs, openPoolEligibleByRarity]);

  const raritiesOnlyExclusive = useMemo(() => {
    return CARD_RARITIES.filter((r) => {
      const hasAny = cards.some((c) => c.rarity === r);
      return hasAny && openPoolEligibleByRarity[r] === 0;
    });
  }, [cards, openPoolEligibleByRarity]);

  const filteredCards = useMemo(() => {
    return cards.filter((c) => {
      if (rarityFilter !== "todas" && c.rarity !== rarityFilter) return false;
      if (discoveryFilter === "descobertas") {
        return Boolean(discoveryReport.byCardId[c.id]?.discovered);
      }
      if (discoveryFilter === "faltando") {
        return !discoveryReport.byCardId[c.id]?.discovered;
      }
      return true;
    });
  }, [cards, rarityFilter, discoveryFilter, discoveryReport]);

  async function handleSyncStudentsClick() {
    if (!onSyncStudents || syncingStudents || localSyncingStudents) return;
    setLocalSyncingStudents(true);
    try {
      await onSyncStudents();
    } finally {
      setLocalSyncingStudents(false);
    }
  }

  const autoSeededRef = useRef(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const missingFoilCount = useMemo(
    () => generateMissingFoilDuplicates(cards).addedCount,
    [cards],
  );

  useEffect(() => {
    if (autoSeededRef.current) return;
    if (cards.length === 0 || draft.foilDuplicatesSeededV2) return;
    autoSeededRef.current = true;
    const { updatedCatalog, addedCount } = generateMissingFoilDuplicates(cards);
    const nextCfg: PlatformAdminConfig = {
      ...draft,
      cardsCatalog: addedCount > 0 ? updatedCatalog : cards,
      foilDuplicatesSeededV2: true,
    };
    setDraft(nextCfg);
    void onSaveConfig(nextCfg, { domain: "cards", allowCardsCatalogWrite: addedCount > 0 });
  }, [cards, draft, onSaveConfig, setDraft]);

  async function persistConfig(
    nextCfg: PlatformAdminConfig,
    successMsg?: string,
    options?: PushAdminConfigOptions,
  ) {
    setSaving(true);
    setCloudFeedback(null);
    try {
      setDraft(nextCfg);
      await onSaveConfig(nextCfg, options);
      const cloudErr = getLastAdminCloudSyncError();
      if (cloudErr) {
        setCloudFeedback(`⚠️ Salvo apenas localmente — erro ao publicar no PlayFab: ${cloudErr}`);
      } else if (successMsg) {
        setCloudFeedback(successMsg);
      }
    } finally {
      setSaving(false);
    }
  }

  function handleExportCardsBackup() {
    if (cards.length === 0) {
      setCloudFeedback("⚠️ Não há cartas no catálogo para exportar.");
      return;
    }
    const json = exportCardsCatalogBackup(cards);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `cartas-catalogo-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setCloudFeedback(`💾 Backup exportado com ${cards.length} carta(s)! Guarde o arquivo em local seguro.`);
  }

  async function executeCardsBackupImport(
    importedCards: CardDefinition[],
    skippedCount: number,
    mode: "merge" | "replace",
  ) {
    const merged = mergeCardsCatalog(cards, importedCards, mode);
    const nextCfg: PlatformAdminConfig = {
      ...draft,
      cardsCatalog: merged.cards,
    };
    const skippedHint = skippedCount > 0 ? ` (${skippedCount} ignorada(s))` : "";
    setPendingImportBackup(null);
    await persistConfig(
      nextCfg,
      `✅ Catálogo restaurado na nuvem! ${merged.cards.length} carta(s) ativas (+${merged.addedCount} adicionada(s), ${merged.updatedCount} atualizada(s))${skippedHint}.`,
      { allowCardsCatalogWrite: true },
    );
  }

  async function handleImportCardsBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCloudFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseCardsCatalogBackup(text);
      if (parsed.error || parsed.cards.length === 0) {
        setCloudFeedback(`⚠️ ${parsed.error ?? "Nenhuma carta válida encontrada no backup."}`);
        return;
      }

      if (cards.length === 0) {
        await executeCardsBackupImport(parsed.cards, parsed.skippedCount, "replace");
        return;
      }

      setPendingImportBackup({
        cards: parsed.cards,
        skippedCount: parsed.skippedCount,
      });
    } catch (err) {
      setCloudFeedback(
        `⚠️ Erro ao ler arquivo de backup: ${err instanceof Error ? err.message : "arquivo inválido."}`,
      );
    }
  }

  async function handleGenerateMissingFoils() {
    const { updatedCatalog, addedCount } = generateMissingFoilDuplicates(cards);
    if (addedCount <= 0) return;
    const nextCfg: PlatformAdminConfig = {
      ...draft,
      cardsCatalog: updatedCatalog,
      foilDuplicatesSeededV2: true,
    };
    await persistConfig(nextCfg, `✨ ${addedCount} carta(s) Foil geradas e sincronizadas!`, {
      allowCardsCatalogWrite: true,
    });
  }

  function resetCardForm() {
    setEditingCardId(null);
    setCardName("");
    setCardDesc("");
    setCardRarity("comum");
    setCardImageUrl("");
    setCardImageFit("contain-blur");
    setCardColorVariant(1);
    setCreateNormal(true);
    setCardFoil(true);
    setCardExcludeFromRarityPacks(false);
    setCardDungeonSkill("");
    setCardError(null);
  }

  function startEditCard(card: CardDefinition) {
    setEditingCardId(card.id);
    setCardName(card.name);
    setCardDesc(card.description);
    setCardRarity(card.rarity);
    setCardImageUrl(card.imageUrl);
    setCardImageFit(card.imageFit ?? "contain-blur");
    setCardColorVariant(card.colorVariant === 2 || card.colorVariant === 3 ? card.colorVariant : 1);
    setCardFoil(Boolean(card.isFoil));
    setCardExcludeFromRarityPacks(Boolean(card.excludeFromRarityPacks));
    setCardDungeonSkill(card.dungeonSkillId ?? "");
    setCardError(null);
    setSection("cartas");
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    setCardError(null);

    let nextCards: CardDefinition[];
    if (editingCardId) {
      const existing = cards.find((c) => c.id === editingCardId);
      if (!existing) return;
      const res = editCardDefinition(existing, {
        name: cardName,
        description: cardDesc,
        imageUrl: cardImageUrl,
        imageFit: cardImageFit,
        colorVariant: cardColorVariant,
        isFoil: cardFoil,
        excludeFromRarityPacks: cardExcludeFromRarityPacks,
        dungeonSkillId: cardDungeonSkill ? cardDungeonSkill : null,
      });
      if (!res.card) {
        setCardError(res.error ?? "Erro ao atualizar carta.");
        return;
      }
      nextCards = cards.map((c) => (c.id === editingCardId ? res.card! : c));
    } else {
      const res = createCardBatch({
        name: cardName,
        description: cardDesc,
        rarity: cardRarity,
        imageUrl: cardImageUrl,
        imageFit: cardImageFit,
        colorVariant: cardColorVariant,
        createNormal,
        createFoil: cardFoil,
        excludeFromRarityPacks: cardExcludeFromRarityPacks,
        dungeonSkillId: cardDungeonSkill ? cardDungeonSkill : null,
      });
      if (res.error || res.cards.length === 0) {
        setCardError(res.error ?? "Erro ao criar carta.");
        return;
      }
      nextCards = [...res.cards, ...cards];
    }

    const nextCfg: PlatformAdminConfig = { ...draft, cardsCatalog: nextCards };
    await persistConfig(
      nextCfg,
      editingCardId ? "✅ Carta atualizada na nuvem!" : "✅ Carta criada e publicada na nuvem!",
      { allowCardsCatalogWrite: true },
    );
    resetCardForm();
  }

  async function handleDeleteCard(cardId: string) {
    const card = cards.find((c) => c.id === cardId);
    if (!window.confirm(`Deseja excluir a carta "${card?.name ?? cardId}"?`)) return;
    const nextCards = cards.filter((c) => c.id !== cardId);
    if (nextCards.length === 0) {
      if (
        !window.confirm(
          "Atenção: esta é a ÚLTIMA carta do catálogo. Confirmar esvaziamento completo do catálogo de cartas na nuvem?",
        )
      ) {
        return;
      }
    }
    // Remove referências órfãs desta carta nos pools de pacotes
    const nextPacks = packs.map((p) =>
      Array.isArray(p.cardIds) ? { ...p, cardIds: p.cardIds.filter((id) => id !== cardId) } : p,
    );
    const nextCfg: PlatformAdminConfig = { ...draft, cardsCatalog: nextCards, cardPacks: nextPacks };
    await persistConfig(nextCfg, "🗑️ Carta removida do catálogo e dos pacotes.", {
      allowCardsCatalogWrite: true,
      allowEmptyCardsCatalog: nextCards.length === 0,
    });
    if (editingCardId === cardId) resetCardForm();
  }

  function startNewSpecialPack() {
    setEditingPackId(null);
    setPackName("");
    setPackDesc("");
    setPackCardsCount(5);
    setPackPriceCoins(40);
    setPackShowInStore(true);
    setPackFeaturedInStore(false);
    setPackEnabled(true);
    setPackProbs({ comum: 40, incomum: 30, rara: 20, epica: 8, lendaria: 2 });
    setPackUseAllCards(true);
    setPackSelectedCardIds([]);
    setPackIcon("layers");
    setPackColorTheme("teal");
    setPackIsFoil(false);
    setPackError(null);
    setIsPackFormOpen(true);
  }

  function startEditPack(pack: CardPackDefinition) {
    setEditingPackId(pack.id);
    setPackName(pack.name);
    setPackDesc(pack.description);
    setPackCardsCount(pack.cardsPerPack || 5);
    setPackPriceCoins(Math.max(1, Math.floor(Number(pack.priceCoins) || 40)));
    setPackShowInStore(pack.showInStore !== false);
    setPackFeaturedInStore(Boolean(pack.featuredInStore));
    setPackEnabled(pack.enabled);
    setPackProbs({ ...pack.probabilities });
    const hasCustomPool = Array.isArray(pack.cardIds) && pack.cardIds.length > 0;
    setPackUseAllCards(!hasCustomPool);
    setPackSelectedCardIds(hasCustomPool ? [...pack.cardIds!] : []);
    setPackIcon(pack.icon ?? "layers");
    setPackColorTheme(pack.colorTheme ?? "teal");
    setPackIsFoil(Boolean(pack.isFoil));
    setPackError(null);
    setIsPackFormOpen(true);
  }

  async function handleSavePack(e: React.FormEvent) {
    e.preventDefault();
    setPackError(null);

    if (!packName.trim()) {
      setPackError("Informe o nome do pacote.");
      return;
    }
    const check = validatePackProbabilities(packProbs);
    if (!check.valid) {
      setPackError(check.error ?? "As probabilidades devem somar 100%.");
      return;
    }
    if (!packUseAllCards && packSelectedCardIds.length === 0) {
      setPackError("Selecione pelo menos 1 carta para este pacote ou marque 'Todas as cartas'.");
      return;
    }

    const now = new Date().toISOString();
    const existing = editingPackId ? packs.find((p) => p.id === editingPackId) : null;

    const newPack: CardPackDefinition = {
      ...(existing ?? {}),
      id: existing?.id ?? `pack_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: packName.trim(),
      description: packDesc.trim(),
      isDefault: existing?.isDefault ?? false,
      cardsPerPack: Math.max(1, Math.min(20, Math.floor(packCardsCount || 5))),
      probabilities: { ...packProbs },
      cardIds: packUseAllCards ? null : [...packSelectedCardIds],
      pricePoints: existing?.pricePoints ?? 0,
      priceCoins: Math.max(1, Math.floor(packPriceCoins || 40)),
      showInStore: packShowInStore,
      featuredInStore: packFeaturedInStore,
      icon: packIcon,
      colorTheme: packColorTheme,
      isFoil: packIsFoil,
      enabled: packEnabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const nextPacks = existing
      ? packs.map((p) => (p.id === existing.id ? newPack : p))
      : [...packs, newPack];

    const nextCfg: PlatformAdminConfig = { ...draft, cardPacks: nextPacks };
    await persistConfig(
      nextCfg,
      existing ? "✅ Pacote atualizado na nuvem!" : "✅ Pacote criado e publicado na nuvem!",
    );
    setIsPackFormOpen(false);
    setEditingPackId(null);
  }

  async function handleDeleteSpecialPack(packId: string) {
    const pack = packs.find((p) => p.id === packId);
    if (!pack || pack.isDefault) return;
    if (!window.confirm(`Deseja excluir o pacote especial "${pack.name}"?`)) return;
    const nextPacks = packs.filter((p) => p.id !== packId || p.isDefault);
    const nextCfg: PlatformAdminConfig = { ...draft, cardPacks: nextPacks };
    await persistConfig(nextCfg, "🗑️ Pacote especial removido.");
  }

  function handleTestOpenPack(pack: CardPackDefinition) {
    setPackError(null);
    setPackToTestOpen(pack);
  }

  async function confirmTestOpenPack(pack: CardPackDefinition): Promise<PackOpenOutcome | null> {
    // Simulação pura de teste ADM: NÃO altera o inventário nem salva cartas na conta real
    const foilChance = draft.cardFoilChancePercent ?? DEFAULT_CARD_FOIL_CHANCE_PERCENT;
    const res = openCardPack(pack, cards, {}, Math.random, foilChance);
    if (res.error) {
      setPackError(res.error);
      setPackToTestOpen(null);
      return null;
    }
    return {
      drawn: res.drawnCards,
      newlyDiscovered: res.newlyDiscoveredIds,
      openedCount: 1,
    };
  }

  const probsTotal = sumPackProbabilities(packProbs);
  const isShopReleased = Boolean(draft.rolloutFlags?.enableShopForStudents);

  return (
    <div className="space-y-4">
      {/* Banner Dinâmico de Status */}
      <div
        className={`rounded-2xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
          isShopReleased
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-amber-500/40 bg-amber-500/10"
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Lock className={`h-4 w-4 shrink-0 ${isShopReleased ? "text-emerald-500" : "text-amber-500"}`} />
          <span>
            {isShopReleased
              ? "Sistema de Cartas & Pacotes ativo para todos os alunos na Loja e Inventário."
              : "Sistema de Cartas em modo privado: visível apenas para ADM e perfis de teste do ADM."}
          </span>
        </div>
        <span className="font-mono text-[11px] font-bold text-muted-foreground">
          {cards.length} carta(s) • {packs.length} pacote(s)
        </span>
      </div>

      {cloudFeedback && (
        <div
          className={`rounded-2xl border px-3 py-2 text-xs font-bold ${
            cloudFeedback.startsWith("⚠️")
              ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {cloudFeedback}
        </div>
      )}

      {/* Sub-navegação Cartas vs Pacotes */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-secondary p-1">
        <button
          type="button"
          onClick={() => setSection("cartas")}
          className={`rounded-xl py-2 text-xs sm:text-sm font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
            section === "cartas"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          Cartas ({cards.length})
        </button>
        <button
          type="button"
          onClick={() => setSection("pacotes")}
          className={`rounded-xl py-2 text-xs sm:text-sm font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
            section === "pacotes"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Package className="h-4 w-4" />
          Pacotes ({packs.length})
        </button>
      </div>

      {section === "cartas" ? (
        <div className="space-y-5">
          {/* Formulário + Prévia ao Vivo */}
          <form
            onSubmit={handleSaveCard}
            className="rounded-3xl border bg-card p-4 sm:p-5 grid gap-5 md:grid-cols-[1fr_220px]"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm sm:text-base font-black text-foreground">
                  {editingCardId ? "Editar Carta Existente" : "Criar Nova Carta"}
                </h3>
                {editingCardId && (
                  <Button type="button" variant="ghost" size="sm" onClick={resetCardForm}>
                    <X className="h-3.5 w-3.5 mr-1" /> Cancelar edição
                  </Button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="card-name">Nome da Carta</Label>
                  <Input
                    id="card-name"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Ex: Robô Lógico"
                    required
                    className="rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="card-rarity" className="flex items-center gap-1.5">
                    Raridade
                    {editingCardId && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        <Lock className="h-3 w-3" /> Travada na edição
                      </span>
                    )}
                  </Label>
                  <select
                    id="card-rarity"
                    value={cardRarity}
                    disabled={Boolean(editingCardId)}
                    onChange={(e) => setCardRarity(e.target.value as CardRarity)}
                    className="h-10 w-full rounded-xl border bg-background px-3 text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {CARD_RARITIES.map((r) => (
                      <option key={r} value={r}>
                        {CARD_RARITY_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {cardRarity !== "comum" && (
                <div className="space-y-1.5">
                  <Label>Modo de Coloração (Degradê)</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {CARD_COLOR_VARIANTS.map((variant) => {
                      const active = cardColorVariant === variant;
                      const swatchBg = resolveCardBgClass(cardRarity, variant);
                      return (
                        <button
                          key={variant}
                          type="button"
                          onClick={() => setCardColorVariant(variant)}
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-bold transition-all ${
                            active
                              ? "border-primary ring-2 ring-primary/30 bg-primary/10 text-primary"
                              : "bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <span
                            className={`h-5 w-5 shrink-0 rounded-md border border-white/30 shadow-xs ${swatchBg}`}
                          />
                          <span>Variação {variant}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="card-img">Link da Imagem ou GIF (HTTPS)</Label>
                <Input
                  id="card-img"
                  value={cardImageUrl}
                  onChange={(e) => setCardImageUrl(e.target.value)}
                  placeholder="https://media.giphy.com/..."
                  required
                  className="rounded-xl font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label>Enquadramento da Imagem</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCardImageFit("contain-blur")}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                      cardImageFit === "contain-blur"
                        ? "border-primary bg-primary/15 text-primary"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Centralizada com Blur
                    <span className="block text-[10px] font-normal opacity-80">
                      Mostra inteira sem cortar
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardImageFit("cover")}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                      cardImageFit === "cover"
                        ? "border-primary bg-primary/15 text-primary"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Preencher tudo
                    <span className="block text-[10px] font-normal opacity-80">
                      Ajusta cortando as bordas
                    </span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="card-desc">Descrição</Label>
                <textarea
                  id="card-desc"
                  rows={3}
                  value={cardDesc}
                  onChange={(e) => setCardDesc(e.target.value)}
                  placeholder="Breve história ou poder da carta"
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="card-dungeon-skill">
                  Habilidade na Masmorra (Opcional)
                </Label>
                <select
                  id="card-dungeon-skill"
                  value={cardDungeonSkill}
                  onChange={(e) =>
                    setCardDungeonSkill((e.target.value || "") as DungeonCardSkillId | "")
                  }
                  className="h-10 w-full rounded-xl border bg-background px-3 text-xs sm:text-sm font-semibold"
                >
                  <option value="">Automática (padrão da carta)</option>
                  {DUNGEON_CARD_SKILL_LIST.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.emoji} {sk.name} — {sk.shortDesc}
                    </option>
                  ))}
                </select>
              </div>

              {!editingCardId && (
                <label
                  htmlFor="card-normal"
                  className="flex items-center justify-between gap-3 rounded-xl border bg-background/70 px-3 py-2.5 cursor-pointer transition-colors hover:bg-secondary/40"
                >
                  <span className="flex items-center gap-2 text-xs font-bold text-foreground">
                    Versão Normal (sem Foil)
                    <span className="text-[10px] font-normal text-muted-foreground">
                      Cria a carta padrão na cor base escolhida
                    </span>
                  </span>
                  <input
                    id="card-normal"
                    type="checkbox"
                    checked={createNormal}
                    onChange={(e) => setCreateNormal(e.target.checked)}
                    className="h-4 w-4 accent-primary cursor-pointer"
                  />
                </label>
              )}

              <label
                htmlFor="card-foil"
                className="flex items-center justify-between gap-3 rounded-xl border bg-background/70 px-3 py-2.5 cursor-pointer transition-colors hover:bg-secondary/40"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  Carta Brilhante (Foil)
                  <span className="text-[10px] font-normal text-muted-foreground">
                    Efeito holográfico e brilho deslizante
                  </span>
                </span>
                <input
                  id="card-foil"
                  type="checkbox"
                  checked={cardFoil}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCardFoil(checked);
                    if (checked && !editingCardId) {
                      setCreateNormal(true);
                    }
                  }}
                  className="h-4 w-4 accent-amber-500 cursor-pointer"
                />
              </label>

              <label
                htmlFor="card-exclude-rarity-packs"
                className="flex items-center justify-between gap-3 rounded-xl border bg-background/70 px-3 py-2.5 cursor-pointer transition-colors hover:bg-secondary/40"
              >
                <span className="flex items-start gap-2 text-xs font-bold text-foreground">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
                  <span>
                    Exclusiva de pacotes específicos (não cai por raridade)
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Fica fora dos pacotes abertos por raridade; só pode sair em pacotes onde esta carta for selecionada manualmente.
                    </span>
                  </span>
                </span>
                <input
                  id="card-exclude-rarity-packs"
                  type="checkbox"
                  checked={cardExcludeFromRarityPacks}
                  onChange={(e) => setCardExcludeFromRarityPacks(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-rose-500 cursor-pointer"
                />
              </label>

              {cardError && (
                <p className="rounded-xl bg-destructive/15 px-3 py-2 text-xs font-semibold text-destructive">
                  {cardError}
                </p>
              )}

              <Button type="submit" disabled={saving} className="rounded-xl font-bold">
                {saving ? (
                  <>Salvando...</>
                ) : editingCardId ? (
                  <>
                    <Save className="h-4 w-4 mr-1.5" /> Salvar Alterações
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-1.5" /> Criar Carta
                  </>
                )}
              </Button>
            </div>

            {/* Prévia Ao Vivo */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-center">
                Prévia da Carta
              </span>
              <CollectibleCardView
                card={{
                  name: cardName,
                  description: cardDesc,
                  rarity: cardRarity,
                  imageUrl: cardImageUrl,
                  imageFit: cardImageFit,
                  colorVariant: cardColorVariant,
                  isFoil: cardFoil,
                }}
              />
            </div>
          </form>

          {/* Galeria de Cartas Criadas */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-display text-sm font-extrabold text-foreground">
                  Catálogo de Cartas ({filteredCards.length})
                </h4>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleImportCardsBackupFile(e)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving || cards.length === 0}
                  onClick={handleExportCardsBackup}
                  className="h-7 rounded-lg text-[11px] font-bold"
                  title="Baixa um backup JSON completo de todas as cartas do catálogo"
                >
                  <Download className="h-3 w-3 mr-1" />
                  Exportar Backup
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => backupFileInputRef.current?.click()}
                  className="h-7 rounded-lg text-[11px] font-bold border-primary/40 text-primary"
                  title="Importa/restaura cartas de um arquivo JSON de backup (ou cache exportado), preservando os IDs originais"
                >
                  <Upload className="h-3 w-3 mr-1" />
                  Restaurar JSON
                </Button>
                {missingFoilCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleGenerateMissingFoils()}
                    className="h-7 rounded-lg text-[11px] font-bold border-amber-500/40 text-amber-600 dark:text-amber-400"
                  >
                    <Sparkles className="h-3 w-3 mr-1" />
                    Gerar Pares Faltantes ({missingFoilCount})
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["todas", ...CARD_RARITIES] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRarityFilter(r);
                      setCardsPage(1);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                      rarityFilter === r
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r === "todas" ? "Todas" : CARD_RARITY_META[r].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Painel de Descoberta dos Jogadores (em Pílulas) */}
            <div className="rounded-2xl border bg-card/70 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoveryFilter("todas");
                      setCardsPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition-colors ${
                      discoveryFilter === "todas"
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Package className="h-3 w-3" />
                    Todas ({discoveryReport.totalCatalogCards})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoveryFilter("descobertas");
                      setCardsPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition-colors ${
                      discoveryFilter === "descobertas"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20"
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Descobertas ({discoveryReport.discoveredCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoveryFilter("faltando");
                      setCardsPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition-colors ${
                      discoveryFilter === "faltando"
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    Faltam descobrir ({discoveryReport.undiscoveredCount})
                  </button>
                  <span className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/50 px-3 py-1 text-[11px] font-semibold text-muted-foreground">
                    <Users className="h-3 w-3" />
                    {discoveryReport.totalCopiesInCirculation} cópia(s) em {discoveryReport.playersEvaluatedCount} jogador(es)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAdminAndTest}
                      onChange={(e) => setIncludeAdminAndTest(e.target.checked)}
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                    Incluir ADM/Teste
                  </label>
                  {onSyncStudents && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={syncingStudents || localSyncingStudents}
                      onClick={() => void handleSyncStudentsClick()}
                      className="h-7 rounded-full text-[11px] font-bold"
                      title="Sincroniza os perfis dos jogadores na nuvem para atualizar as descobertas"
                    >
                      <RefreshCw
                        className={`h-3 w-3 mr-1 ${syncingStudents || localSyncingStudents ? "animate-spin" : ""}`}
                      />
                      {syncingStudents || localSyncingStudents ? "Atualizando..." : "Atualizar"}
                    </Button>
                  )}
                </div>
              </div>

              {raritiesOnlyExclusive.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    Aviso: todas as cartas de raridade{" "}
                    <strong>
                      {raritiesOnlyExclusive.map((r) => CARD_RARITY_META[r].label).join(", ")}
                    </strong>{" "}
                    estão marcadas como exclusivas. Em pacotes abertos por raridade, o sorteio fará fallback para outra raridade disponível.
                  </span>
                </div>
              )}
            </div>

            {filteredCards.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-8 text-center text-xs text-muted-foreground">
                Nenhuma carta encontrada neste filtro.
              </div>
            ) : (
              (() => {
                const cardsPagination = paginateItems(filteredCards, cardsPage);
                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {cardsPagination.pageItems.map((card) => {
                  const dungeonBonus = resolveCardDungeonBonus(card);
                  const discoveryStat = discoveryReport.byCardId[card.id] ?? {
                    cardId: card.id,
                    discovered: false,
                    totalCopies: 0,
                    uniqueOwners: 0,
                  };
                  return (
                  <div key={card.id} className="flex flex-col gap-1.5 h-full">
                    <CollectibleCardView
                      card={card}
                      compact
                      onClick={() => setPreviewModalCard(card)}
                    />
                    <div className="px-1 flex flex-col items-center gap-1">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          {dungeonBonus.skillEmoji} {dungeonBonus.skillName} (+{dungeonBonus.totalPowerPercent}%)
                        </span>
                        {card.excludeFromRarityPacks && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                            title="Não cai em pacotes abertos por raridade; apenas em pacotes selecionados"
                          >
                            <Lock className="h-2.5 w-2.5" /> Exclusiva
                          </span>
                        )}
                      </div>
                      <div className="w-full flex items-center justify-center">
                        {discoveryStat.discovered ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                            title={`${discoveryStat.totalCopies} cópia(s) distribuída(s) entre ${discoveryStat.uniqueOwners} jogador(es)`}
                          >
                            <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                            {discoveryStat.totalCopies} obtida{discoveryStat.totalCopies === 1 ? "" : "s"} • {discoveryStat.uniqueOwners} jog.
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"
                            title="Nenhum jogador obteve esta carta ainda"
                          >
                            <Clock className="h-2.5 w-2.5 shrink-0" />
                            Não descoberta (0)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-1 px-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 flex-1 text-[11px] rounded-lg"
                        onClick={() => setPreviewModalCard(card)}
                      >
                        <Eye className="h-3 w-3 mr-1" /> Ver
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 flex-1 text-[11px] rounded-lg"
                        onClick={() => startEditCard(card)}
                      >
                        <Pencil className="h-3 w-3 mr-1" /> Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-destructive hover:bg-destructive/10 rounded-lg"
                        onClick={() => void handleDeleteCard(card.id)}
                        title="Excluir carta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  );
                })}
                    </div>
                    <CardPagination
                      totalItems={filteredCards.length}
                      currentPage={cardsPagination.currentPage}
                      totalPages={cardsPagination.totalPages}
                      startItem={cardsPagination.startItem}
                      endItem={cardsPagination.endItem}
                      onPageChange={setCardsPage}
                    />
                  </div>
                );
              })()
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-black text-foreground">
                Pacotes de Cartas (5 Padrão + Especiais)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Cada pacote entrega 5 cartas com probabilidades configuráveis por raridade.
              </p>
            </div>
            <Button type="button" size="sm" onClick={startNewSpecialPack} className="rounded-xl font-bold">
              <Plus className="h-4 w-4 mr-1" /> Criar Pacote Especial
            </Button>
          </div>

          {isPackFormOpen && (
            <form onSubmit={handleSavePack} className="rounded-3xl border bg-card p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-black text-foreground">
                  {editingPackId ? "Editar Pacote" : "Novo Pacote Especial"}
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsPackFormOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Nome do Pacote</Label>
                  <Input
                    value={packName}
                    onChange={(e) => setPackName(e.target.value)}
                    placeholder="Ex: Pacote Festival de Lógica"
                    required
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Descrição</Label>
                  <Input
                    value={packDesc}
                    onChange={(e) => setPackDesc(e.target.value)}
                    placeholder="Descrição do pacote"
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Cartas por Pacote</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={packCardsCount}
                    onChange={(e) => setPackCardsCount(Number(e.target.value))}
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Preço na Loja (Moedas)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={packPriceCoins}
                    onChange={(e) => setPackPriceCoins(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    className="rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={packShowInStore}
                      onChange={(e) => setPackShowInStore(e.target.checked)}
                      className="h-4 w-4 accent-primary cursor-pointer"
                    />
                    Exibir para venda na Loja
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={packFeaturedInStore}
                      onChange={(e) => setPackFeaturedInStore(e.target.checked)}
                      className="h-4 w-4 accent-amber-500 cursor-pointer"
                    />
                    Destacar na Vitrine da Loja
                  </label>
                </div>
              </div>

              {/* Aparência do Pacote (Ícone, Cor/Degradê, Foil e Mini Prévia) */}
              <div className="rounded-2xl border bg-secondary/20 p-3 grid gap-4 md:grid-cols-[1fr_110px] items-center">
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-foreground">Ícone do Pacote</span>
                    <div className="flex flex-wrap gap-1.5">
                      {CARD_PACK_ICONS.map((item) => {
                        const active = packIcon === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            title={item.label}
                            onClick={() => setPackIcon(item.id)}
                            className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                              active
                                ? "border-primary bg-primary/15 text-primary"
                                : "bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <PackIconSvg icon={item.id} className="h-3.5 w-3.5" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-foreground">Cor / Degradê do Pacote</span>
                    <div className="flex flex-wrap gap-2">
                      {CARD_PACK_COLORS.map((c) => {
                        const active = packColorTheme === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            title={c.label}
                            onClick={() => setPackColorTheme(c.id)}
                            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition-all ${
                              active
                                ? "border-primary ring-2 ring-primary/30 bg-background text-foreground"
                                : "bg-background/70 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <span className={`h-3.5 w-3.5 rounded-full border border-white/30 ${c.swatchClass}`} />
                            <span>{c.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label
                    htmlFor="pack-foil"
                    className="flex items-center justify-between gap-2 rounded-xl border bg-background/70 px-3 py-2 cursor-pointer hover:bg-secondary/40"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Sparkles className="h-4 w-4 text-amber-500" />
                      Pacote Brilhante (Foil)
                    </span>
                    <input
                      id="pack-foil"
                      type="checkbox"
                      checked={packIsFoil}
                      onChange={(e) => setPackIsFoil(e.target.checked)}
                      className="h-4 w-4 accent-amber-500 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Mini Prévia do Pacote */}
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Prévia
                  </span>
                  <div
                    className={`relative flex h-28 w-20 items-center justify-center overflow-hidden rounded-xl border border-white/15 shadow-md ${
                      CARD_PACK_COLOR_META[packColorTheme].gradientClass
                    }`}
                  >
                    {packIsFoil && (
                      <>
                        <div className="card-foil-gradient pointer-events-none absolute inset-0 z-10" />
                        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                          <div className="card-foil-shimmer absolute inset-y-0 w-1/2 opacity-75" />
                        </div>
                      </>
                    )}
                    <div
                      className={`relative z-20 grid h-10 w-10 place-items-center rounded-xl border ${
                        CARD_PACK_COLOR_META[packColorTheme].iconBoxClass
                      }`}
                    >
                      <PackIconSvg
                        icon={packIcon}
                        className={`h-5 w-5 ${CARD_PACK_COLOR_META[packColorTheme].iconClass}`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Editor de Porcentagens */}
              <div className="rounded-2xl border bg-secondary/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Probabilidades por Raridade (%)</span>
                  <span
                    className={`font-mono ${
                      Math.abs(probsTotal - 100) <= 0.05
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }`}
                  >
                    Soma: {probsTotal}% / 100%
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {CARD_RARITIES.map((r) => (
                    <div key={r} className="space-y-1">
                      <Label className="text-[11px]">{CARD_RARITY_META[r].label} (%)</Label>
                      <Input
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        value={packProbs[r]}
                        onChange={(e) =>
                          setPackProbs((prev) => ({
                            ...prev,
                            [r]: Number(e.target.value) || 0,
                          }))
                        }
                        className="h-9 rounded-xl font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Seleção de Cartas do Pacote */}
              <div className="rounded-2xl border bg-secondary/20 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Cartas disponíveis neste pacote</span>
                  <div className="flex items-center gap-2 text-xs">
                    <span>Todas as cartas</span>
                    <Switch checked={packUseAllCards} onCheckedChange={setPackUseAllCards} />
                  </div>
                </div>
                {packUseAllCards && exclusiveCardsCount > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Cartas marcadas como <strong>Exclusivas</strong> ({exclusiveCardsCount}) ficam automaticamente de fora deste pacote aberto por raridade.
                  </p>
                )}
                {packUseAllCards && openPackMissingRarities.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      Atenção: não há cartas elegíveis (não-exclusivas) para{" "}
                      <strong>
                        {openPackMissingRarities.map((r) => CARD_RARITY_META[r].label).join(", ")}
                      </strong>
                      . Se cair essa raridade no sorteio, o sistema fará fallback para a raridade disponível mais próxima.
                    </span>
                  </div>
                )}
                {!packUseAllCards && (
                  <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
                    {cards.map((c) => {
                      const selected = packSelectedCardIds.includes(c.id);
                      const rarityMeta = CARD_RARITY_META[c.rarity];
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setPackSelectedCardIds((prev) =>
                              selected ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                            )
                          }
                          className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                            selected
                              ? "border-primary bg-primary/10 text-foreground"
                              : "bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Check className={`h-3 w-3 shrink-0 ${selected ? "opacity-100 text-primary" : "opacity-20"}`} />
                            <span className="truncate">{c.name}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${rarityMeta.badgeClass}`}>
                              {rarityMeta.label}
                            </span>
                            {c.isFoil && (
                              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300">
                                Foil
                              </span>
                            )}
                            {c.excludeFromRarityPacks && (
                              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 dark:text-rose-300">
                                Exclusiva
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Switch checked={packEnabled} onCheckedChange={setPackEnabled} />
                  <span>Pacote Ativo</span>
                </div>
                <Button type="submit" disabled={saving} className="rounded-xl font-bold">
                  <Save className="h-4 w-4 mr-1.5" /> {saving ? "Salvando..." : "Salvar Pacote"}
                </Button>
              </div>

              {packError && (
                <p className="rounded-xl bg-destructive/15 px-3 py-2 text-xs font-semibold text-destructive">
                  {packError}
                </p>
              )}
            </form>
          )}

          {/* Lista de Pacotes */}
          <div className="grid gap-3 sm:grid-cols-2">
            {packs.map((pack) => (
              <div
                key={pack.id}
                className="rounded-2xl border bg-card p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-extrabold text-foreground">
                      {pack.name}
                    </h4>
                    <span className="rounded-full border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {pack.isDefault ? "Padrão" : "Especial"} • {pack.cardsPerPack} cartas
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{pack.description}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {CARD_RARITIES.map((r) => (
                      <span
                        key={r}
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${CARD_RARITY_META[r].badgeClass}`}
                      >
                        {CARD_RARITY_META[r].label}: {pack.probabilities[r]}%
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 flex-1 rounded-xl text-xs font-bold"
                    onClick={() => void handleTestOpenPack(pack)}
                    disabled={cards.length === 0}
                    title={cards.length === 0 ? "Crie pelo menos 1 carta na aba Cartas para testar" : undefined}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1" />
                    {cards.length === 0 ? "Sem cartas no catálogo" : "Testar Abertura"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 rounded-xl text-xs"
                    onClick={() => startEditPack(pack)}
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Editar
                  </Button>
                  {!pack.isDefault && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-destructive hover:bg-destructive/10 rounded-xl"
                      onClick={() => void handleDeleteSpecialPack(pack.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Seguro de Escolha de Modo de Importação de Backup de Cartas */}
      <Dialog
        open={Boolean(pendingImportBackup)}
        onOpenChange={(v) => {
          if (!v) setPendingImportBackup(null);
        }}
      >
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-extrabold">
              Importar Backup de Cartas
            </DialogTitle>
          </DialogHeader>
          {pendingImportBackup && (
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">
                Encontradas <b className="text-foreground">{pendingImportBackup.cards.length}</b> carta(s) válida(s)
                no arquivo{pendingImportBackup.skippedCount > 0 ? ` (${pendingImportBackup.skippedCount} ignorada(s))` : ""}.
                Atualmente existem <b className="text-foreground">{cards.length}</b> carta(s) no catálogo.
              </p>
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  disabled={saving}
                  className="rounded-xl font-bold"
                  onClick={() =>
                    void executeCardsBackupImport(
                      pendingImportBackup.cards,
                      pendingImportBackup.skippedCount,
                      "merge",
                    )
                  }
                >
                  Mesclar com as cartas atuais (Recomendado)
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={saving}
                  className="rounded-xl font-bold"
                  onClick={() =>
                    void executeCardsBackupImport(
                      pendingImportBackup.cards,
                      pendingImportBackup.skippedCount,
                      "replace",
                    )
                  }
                >
                  Substituir todo o catálogo atual
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  className="rounded-xl font-semibold"
                  onClick={() => setPendingImportBackup(null)}
                >
                  Cancelar (não alterar nada)
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de Prévia Ampliada da Carta */}
      <Dialog open={Boolean(previewModalCard)} onOpenChange={(v) => !v && setPreviewModalCard(null)}>
        <DialogContent className="max-w-xs rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-extrabold">Prévia da Carta</DialogTitle>
          </DialogHeader>
          {previewModalCard && <CollectibleCardView card={previewModalCard} />}
        </DialogContent>
      </Dialog>

      {/* Modal Interativo de Teste de Abertura de Pacote */}
      <PackOpeningModal
        pack={packToTestOpen}
        titlePrefix="Prévia de Abertura"
        onConfirmOpen={confirmTestOpenPack}
        onClose={() => setPackToTestOpen(null)}
      />
    </div>
  );
}

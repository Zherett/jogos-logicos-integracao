// Módulo de análise de vendas da Loja de Moedas para o Painel ADM.
// Browser-safe (sem dependências de DOM/React) para reutilização direta na UI e em testes automatizados.

import { mergeWithDefaultCardPacks, type CardPackDefinition } from "./cards-catalog.ts";
import { normalizeCardPackId } from "./chests-catalog.ts";
import {
  mergeWithDefaultAuras,
  mergeWithDefaultAvatars,
  type AuraDefinition,
  type AvatarDefinition,
  type StorePurchaseRecord,
} from "./cosmetics-catalog.ts";
import { isAdminOrTestAccount, nickSlug } from "./player-profile.ts";

export type StoreAnalyticsItemKind = "avatar" | "aura" | "pack";

export type StoreAnalyticsSortBy = "quantity" | "coins" | "name";

export interface StoreAnalyticsPlayerSlice {
  id?: string;
  nick?: string;
  nickNormalized?: string;
  full_name?: string;
  school?: string | null;
  grade?: string | null;
  isAdmin?: boolean;
  deletedAt?: string | null;
  coinsSpentTotal?: number;
  purchasedCosmeticIds?: string[];
  purchasedPackCounts?: Record<string, number>;
  storeCoinsSpentByItem?: Record<string, number>;
  storePurchaseHistory?: StorePurchaseRecord[];
}

export interface StoreAnalyticsCatalogInput {
  avatarsCatalog?: AvatarDefinition[] | null;
  aurasCatalog?: AuraDefinition[] | null;
  cardPacks?: CardPackDefinition[] | null;
}

export interface StoreAnalyticsBuyerEntry {
  playerId: string;
  nick: string;
  school?: string;
  quantity: number;
  coinsSpent: number;
  hasEstimatedCoins: boolean;
  lastPurchasedAt?: string | null;
  purchaseTimestamps?: string[];
}

export interface StoreAnalyticsPurchaseEntry {
  id: string;
  kind: StoreAnalyticsItemKind;
  itemId: string;
  itemName: string;
  playerId: string;
  nick: string;
  school?: string;
  quantity: number;
  coinsSpent: number;
  hasEstimatedCoins: boolean;
  purchasedAt: string | null;
  isLegacyWithoutTimestamp: boolean;
  isRemovedFromCatalog: boolean;
}

export interface StoreAnalyticsItemSummary {
  key: string;
  itemId: string;
  kind: StoreAnalyticsItemKind;
  name: string;
  currentPriceCoins: number | null;
  quantitySold: number;
  coinsSpent: number;
  hasEstimatedCoins: boolean;
  isRemovedFromCatalog: boolean;
  buyers: StoreAnalyticsBuyerEntry[];
}

export interface StoreAnalyticsCategoryTotals {
  units: number;
  coinsSpent: number;
  distinctItems: number;
}

export interface StoreAnalyticsReport {
  totalCoinsSpent: number;
  totalItemsPurchased: number;
  distinctItemsPurchased: number;
  uniqueBuyersCount: number;
  analyzedPlayersCount: number;
  excludedAdminAndTestCount: number;
  untrackedLegacyCoins: number;
  byKind: Record<StoreAnalyticsItemKind, StoreAnalyticsCategoryTotals>;
  items: StoreAnalyticsItemSummary[];
  purchases: StoreAnalyticsPurchaseEntry[];
}

interface ItemAccumulator {
  key: string;
  itemId: string;
  kind: StoreAnalyticsItemKind;
  name: string;
  currentPriceCoins: number | null;
  quantitySold: number;
  coinsSpent: number;
  hasEstimatedCoins: boolean;
  isRemovedFromCatalog: boolean;
  buyersByPlayerId: Map<string, StoreAnalyticsBuyerEntry>;
}

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function fallbackRemovedItemName(kind: StoreAnalyticsItemKind, itemId: string): string {
  const kindLabel = kind === "avatar" ? "Avatar" : kind === "aura" ? "Aura" : "Pacote";
  return `${kindLabel} removido (${itemId})`;
}

function resolveTrackedCoins(
  spentMap: Record<string, number> | undefined,
  key: string,
  fallbackEstimatedCoins: number,
): { coins: number; estimated: boolean } {
  if (spentMap && typeof spentMap === "object") {
    const raw = Number(spentMap[key]);
    if (Number.isFinite(raw) && raw > 0) {
      return { coins: Math.floor(raw), estimated: false };
    }
  }
  return {
    coins: Math.max(0, Math.floor(Number(fallbackEstimatedCoins) || 0)),
    estimated: true,
  };
}

function mergeTimestampsDesc(
  current: readonly string[] | undefined,
  incoming: readonly string[] | undefined,
): string[] {
  const unique = new Set<string>();
  for (const ts of [...(current ?? []), ...(incoming ?? [])]) {
    if (typeof ts === "string" && Number.isFinite(Date.parse(ts))) {
      unique.add(ts);
    }
  }
  return Array.from(unique).sort((a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0));
}

function upsertBuyer(
  acc: ItemAccumulator,
  buyer: StoreAnalyticsBuyerEntry,
): void {
  const existing = acc.buyersByPlayerId.get(buyer.playerId);
  if (existing) {
    existing.quantity += buyer.quantity;
    existing.coinsSpent += buyer.coinsSpent;
    existing.hasEstimatedCoins = existing.hasEstimatedCoins || buyer.hasEstimatedCoins;
    if (!existing.school && buyer.school) {
      existing.school = buyer.school;
    }
    const mergedTs = mergeTimestampsDesc(existing.purchaseTimestamps, buyer.purchaseTimestamps);
    if (mergedTs.length > 0) {
      existing.purchaseTimestamps = mergedTs;
      existing.lastPurchasedAt = mergedTs[0];
    } else if (buyer.lastPurchasedAt && !existing.lastPurchasedAt) {
      existing.lastPurchasedAt = buyer.lastPurchasedAt;
    }
    return;
  }
  const mergedTs = mergeTimestampsDesc(
    buyer.purchaseTimestamps,
    buyer.lastPurchasedAt ? [buyer.lastPurchasedAt] : undefined,
  );
  acc.buyersByPlayerId.set(buyer.playerId, {
    ...buyer,
    lastPurchasedAt: mergedTs[0] ?? buyer.lastPurchasedAt ?? null,
    purchaseTimestamps: mergedTs,
  });
}

export function computeStoreSalesReport(
  players: readonly StoreAnalyticsPlayerSlice[],
  catalog: StoreAnalyticsCatalogInput = {},
  options: { includeAdminAndTest?: boolean } = {},
): StoreAnalyticsReport {
  const includeAdminAndTest = Boolean(options.includeAdminAndTest);

  const avatars = mergeWithDefaultAvatars(catalog.avatarsCatalog);
  const auras = mergeWithDefaultAuras(catalog.aurasCatalog);
  const packs = mergeWithDefaultCardPacks(catalog.cardPacks);

  const avatarById = new Map<string, AvatarDefinition>(avatars.map((a) => [a.id, a]));
  const auraById = new Map<string, AuraDefinition>(auras.map((a) => [a.id, a]));
  const packById = new Map<string, CardPackDefinition>(packs.map((p) => [p.id, p]));

  const itemMap = new Map<string, ItemAccumulator>();
  const uniqueBuyerKeys = new Set<string>();
  const purchases: StoreAnalyticsPurchaseEntry[] = [];

  let analyzedPlayersCount = 0;
  let excludedAdminAndTestCount = 0;
  let totalCoinsSpent = 0;
  let totalUntrackedLegacyCoins = 0;

  function ensureAccumulator(
    key: string,
    itemId: string,
    kind: StoreAnalyticsItemKind,
  ): ItemAccumulator {
    const existing = itemMap.get(key);
    if (existing) return existing;

    let name = fallbackRemovedItemName(kind, itemId);
    let currentPriceCoins: number | null = null;
    let isRemovedFromCatalog = true;

    if (kind === "avatar") {
      const def = avatarById.get(itemId);
      if (def) {
        name = def.name;
        currentPriceCoins = Math.max(0, Math.floor(Number(def.priceCoins) || 0));
        isRemovedFromCatalog = false;
      }
    } else if (kind === "aura") {
      const def = auraById.get(itemId);
      if (def) {
        name = def.name;
        currentPriceCoins = Math.max(0, Math.floor(Number(def.priceCoins) || 0));
        isRemovedFromCatalog = false;
      }
    } else {
      const def = packById.get(itemId);
      if (def) {
        name = def.name;
        currentPriceCoins = Math.max(0, Math.floor(Number(def.priceCoins) || 0));
        isRemovedFromCatalog = false;
      }
    }

    const created: ItemAccumulator = {
      key,
      itemId,
      kind,
      name,
      currentPriceCoins,
      quantitySold: 0,
      coinsSpent: 0,
      hasEstimatedCoins: false,
      isRemovedFromCatalog,
      buyersByPlayerId: new Map(),
    };
    itemMap.set(key, created);
    return created;
  }

  // Deduplica snapshots repetidos do mesmo jogador (ex: pf_local_* + playfabId) e ignora lixeira (deletedAt)
  const dedupedPlayers = new Map<string, StoreAnalyticsPlayerSlice>();
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p || p.deletedAt) continue;
    const rawKey = String(p.nickNormalized || p.nick || p.id || `player_${i}`);
    const canonicalKey = nickSlug(rawKey) || rawKey.toLowerCase().trim() || `player_${i}`;
    const existing = dedupedPlayers.get(canonicalKey);
    if (!existing) {
      dedupedPlayers.set(canonicalKey, p);
      continue;
    }
    const existingSpent = Number(existing.coinsSpentTotal) || 0;
    const nextSpent = Number(p.coinsSpentTotal) || 0;
    const existingItems =
      (Array.isArray(existing.purchasedCosmeticIds) ? existing.purchasedCosmeticIds.length : 0) +
      Object.keys(existing.purchasedPackCounts ?? {}).length;
    const nextItems =
      (Array.isArray(p.purchasedCosmeticIds) ? p.purchasedCosmeticIds.length : 0) +
      Object.keys(p.purchasedPackCounts ?? {}).length;
    const existingHistory = Array.isArray(existing.storePurchaseHistory) ? existing.storePurchaseHistory.length : 0;
    const nextHistory = Array.isArray(p.storePurchaseHistory) ? p.storePurchaseHistory.length : 0;
    if (
      nextSpent > existingSpent ||
      (nextSpent === existingSpent && nextItems > existingItems) ||
      (nextSpent === existingSpent && nextItems === existingItems && nextHistory > existingHistory)
    ) {
      dedupedPlayers.set(canonicalKey, p);
    }
  }

  for (const [canonicalKey, p] of dedupedPlayers.entries()) {
    if (!includeAdminAndTest && isAdminOrTestAccount(p)) {
      excludedAdminAndTestCount += 1;
      continue;
    }
    analyzedPlayersCount += 1;

    const playerKey = canonicalKey;
    const playerNick = String(p.nick || p.full_name || p.id || "Aluno").trim() || "Aluno";
    const playerSpent = Number.isFinite(Number(p.coinsSpentTotal))
      ? Math.max(0, Math.floor(Number(p.coinsSpentTotal)))
      : 0;
    totalCoinsSpent += playerSpent;

    let playerTrackedItemCoins = 0;
    let playerMadePurchase = playerSpent > 0;

    // Agrupa registros de horário do jogador por chave normalizada (`avatar:id`, `aura:id`, `pack:id`)
    const historyByItemKey = new Map<string, StorePurchaseRecord[]>();
    if (Array.isArray(p.storePurchaseHistory)) {
      for (const rec of p.storePurchaseHistory) {
        if (!rec || typeof rec !== "object") continue;
        const recKind = rec.kind === "avatar" || rec.kind === "aura" || rec.kind === "pack" ? rec.kind : null;
        const rawItemId = typeof rec.itemId === "string" ? rec.itemId.trim() : "";
        const tsMs = rec.purchasedAt ? Date.parse(rec.purchasedAt) : NaN;
        if (!recKind || !rawItemId || !Number.isFinite(tsMs)) continue;
        const normItemId = recKind === "pack" ? normalizeCardPackId(rawItemId) : rawItemId;
        const normKey = `${recKind}:${normItemId}`;
        const list = historyByItemKey.get(normKey) ?? [];
        list.push({
          ...rec,
          itemId: normItemId,
          purchasedAt: new Date(tsMs).toISOString(),
        });
        historyByItemKey.set(normKey, list);
      }
      for (const list of historyByItemKey.values()) {
        list.sort((a, b) => (Date.parse(b.purchasedAt) || 0) - (Date.parse(a.purchasedAt) || 0));
      }
    }
    const consumedHistoryKeys = new Set<string>();

    function recordOrderBreakdownForItem(args: {
      acc: ItemAccumulator;
      normalizedKey: string;
      totalQty: number;
      totalCoins: number;
      hasEstimated: boolean;
    }): { lastPurchasedAt: string | null; purchaseTimestamps: string[] } {
      const { acc, normalizedKey, totalQty, totalCoins, hasEstimated } = args;
      consumedHistoryKeys.add(normalizedKey);
      const recs = historyByItemKey.get(normalizedKey) ?? [];
      let coveredQty = 0;
      let coveredCoins = 0;
      const timestamps: string[] = [];

      for (const rec of recs) {
        const q = Math.max(1, Math.floor(Number(rec.quantity) || 1));
        const c = Math.max(0, Math.floor(Number(rec.coinsSpent) || 0));
        coveredQty += q;
        coveredCoins += c;
        timestamps.push(rec.purchasedAt);
        purchases.push({
          id: `${playerKey}:${rec.id}`,
          kind: acc.kind,
          itemId: acc.itemId,
          itemName: acc.isRemovedFromCatalog && rec.itemName ? rec.itemName : acc.name,
          playerId: playerKey,
          nick: playerNick,
          school: p.school ?? undefined,
          quantity: q,
          coinsSpent: c,
          hasEstimatedCoins: false,
          purchasedAt: rec.purchasedAt,
          isLegacyWithoutTimestamp: false,
          isRemovedFromCatalog: acc.isRemovedFromCatalog,
        });
      }

      if (totalQty > coveredQty) {
        const missingQty = totalQty - coveredQty;
        const missingCoins = Math.max(0, totalCoins - coveredCoins);
        purchases.push({
          id: `${playerKey}:legacy:${normalizedKey}`,
          kind: acc.kind,
          itemId: acc.itemId,
          itemName: acc.name,
          playerId: playerKey,
          nick: playerNick,
          school: p.school ?? undefined,
          quantity: missingQty,
          coinsSpent: missingCoins,
          hasEstimatedCoins: hasEstimated || coveredQty > 0,
          purchasedAt: null,
          isLegacyWithoutTimestamp: true,
          isRemovedFromCatalog: acc.isRemovedFromCatalog,
        });
      }

      return {
        lastPurchasedAt: timestamps[0] ?? null,
        purchaseTimestamps: timestamps,
      };
    }

    // 1. Cosméticos comprados na loja (avatares e auras)
    const rawCosmetics = Array.isArray(p.purchasedCosmeticIds) ? p.purchasedCosmeticIds : [];
    const seenCosmeticKeys = new Set<string>();
    for (const rawKey of rawCosmetics) {
      if (typeof rawKey !== "string") continue;
      const cleanKey = rawKey.trim();
      if (!cleanKey || seenCosmeticKeys.has(cleanKey)) continue;

      let kind: StoreAnalyticsItemKind | null = null;
      let itemId = "";
      if (cleanKey.startsWith("avatar:")) {
        kind = "avatar";
        itemId = cleanKey.slice("avatar:".length).trim();
      } else if (cleanKey.startsWith("aura:")) {
        kind = "aura";
        itemId = cleanKey.slice("aura:".length).trim();
      }
      if (!kind || !itemId) continue;

      const normalizedKey = `${kind}:${itemId}`;
      if (seenCosmeticKeys.has(normalizedKey)) continue;
      seenCosmeticKeys.add(cleanKey);
      seenCosmeticKeys.add(normalizedKey);

      const acc = ensureAccumulator(normalizedKey, itemId, kind);
      const { coins, estimated } = resolveTrackedCoins(
        p.storeCoinsSpentByItem,
        normalizedKey,
        acc.currentPriceCoins ?? 0,
      );

      acc.quantitySold += 1;
      acc.coinsSpent += coins;
      acc.hasEstimatedCoins = acc.hasEstimatedCoins || estimated;
      playerTrackedItemCoins += coins;
      playerMadePurchase = true;

      const timing = recordOrderBreakdownForItem({
        acc,
        normalizedKey,
        totalQty: 1,
        totalCoins: coins,
        hasEstimated: estimated,
      });

      upsertBuyer(acc, {
        playerId: playerKey,
        nick: playerNick,
        school: p.school ?? undefined,
        quantity: 1,
        coinsSpent: coins,
        hasEstimatedCoins: estimated,
        lastPurchasedAt: timing.lastPurchasedAt,
        purchaseTimestamps: timing.purchaseTimestamps,
      });
    }

    // 2. Pacotes de cartas comprados na loja (normalizando IDs legados)
    if (p.purchasedPackCounts && typeof p.purchasedPackCounts === "object") {
      const normalizedPacks = new Map<string, { qty: number; rawTrackedCoins: number; hasRawTracked: boolean }>();
      for (const [rawPackId, rawQty] of Object.entries(p.purchasedPackCounts)) {
        const trimmedRawId = String(rawPackId).trim();
        const qty = Math.floor(Number(rawQty));
        if (!trimmedRawId || !Number.isFinite(qty) || qty <= 0) continue;
        const packId = normalizeCardPackId(trimmedRawId);
        const cur = normalizedPacks.get(packId) ?? { qty: 0, rawTrackedCoins: 0, hasRawTracked: false };
        cur.qty += qty;
        const legacySpent = p.storeCoinsSpentByItem?.[`pack:${trimmedRawId}`];
        if (
          trimmedRawId !== packId &&
          typeof legacySpent === "number" &&
          Number.isFinite(legacySpent) &&
          legacySpent >= 0
        ) {
          cur.rawTrackedCoins += Math.floor(legacySpent);
          cur.hasRawTracked = true;
        }
        normalizedPacks.set(packId, cur);
      }

      for (const [packId, info] of normalizedPacks.entries()) {
        const packKey = `pack:${packId}`;
        const acc = ensureAccumulator(packKey, packId, "pack");
        const directTracked = p.storeCoinsSpentByItem?.[packKey];
        let coins = 0;
        let estimated = false;
        if (typeof directTracked === "number" && Number.isFinite(directTracked) && directTracked >= 0) {
          coins = Math.floor(directTracked) + info.rawTrackedCoins;
        } else if (info.hasRawTracked) {
          coins = info.rawTrackedCoins;
        } else {
          const resCoins = resolveTrackedCoins(
            p.storeCoinsSpentByItem,
            packKey,
            (acc.currentPriceCoins ?? 0) * info.qty,
          );
          coins = resCoins.coins;
          estimated = resCoins.estimated;
        }

        acc.quantitySold += info.qty;
        acc.coinsSpent += coins;
        acc.hasEstimatedCoins = acc.hasEstimatedCoins || estimated;
        playerTrackedItemCoins += coins;
        playerMadePurchase = true;

        const timing = recordOrderBreakdownForItem({
          acc,
          normalizedKey: packKey,
          totalQty: info.qty,
          totalCoins: coins,
          hasEstimated: estimated,
        });

        upsertBuyer(acc, {
          playerId: playerKey,
          nick: playerNick,
          school: p.school ?? undefined,
          quantity: info.qty,
          coinsSpent: coins,
          hasEstimatedCoins: estimated,
          lastPurchasedAt: timing.lastPurchasedAt,
          purchaseTimestamps: timing.purchaseTimestamps,
        });
      }
    }

    // Fallback: se existir histórico de compras de um item não refletido em purchasedCosmeticIds/purchasedPackCounts
    for (const [normKey, recs] of historyByItemKey.entries()) {
      if (consumedHistoryKeys.has(normKey) || recs.length === 0) continue;
      const firstRec = recs[0];
      const acc = ensureAccumulator(normKey, firstRec.itemId, firstRec.kind);
      let recQty = 0;
      let recCoins = 0;
      const timestamps: string[] = [];
      for (const rec of recs) {
        const q = Math.max(1, Math.floor(Number(rec.quantity) || 1));
        const c = Math.max(0, Math.floor(Number(rec.coinsSpent) || 0));
        recQty += q;
        recCoins += c;
        timestamps.push(rec.purchasedAt);
        purchases.push({
          id: `${playerKey}:${rec.id}`,
          kind: acc.kind,
          itemId: acc.itemId,
          itemName: acc.isRemovedFromCatalog && rec.itemName ? rec.itemName : acc.name,
          playerId: playerKey,
          nick: playerNick,
          school: p.school ?? undefined,
          quantity: q,
          coinsSpent: c,
          hasEstimatedCoins: false,
          purchasedAt: rec.purchasedAt,
          isLegacyWithoutTimestamp: false,
          isRemovedFromCatalog: acc.isRemovedFromCatalog,
        });
      }
      acc.quantitySold += recQty;
      acc.coinsSpent += recCoins;
      playerTrackedItemCoins += recCoins;
      playerMadePurchase = true;
      upsertBuyer(acc, {
        playerId: playerKey,
        nick: playerNick,
        school: p.school ?? undefined,
        quantity: recQty,
        coinsSpent: recCoins,
        hasEstimatedCoins: false,
        lastPurchasedAt: timestamps[0] ?? null,
        purchaseTimestamps: timestamps,
      });
    }

    totalUntrackedLegacyCoins += Math.max(0, playerSpent - playerTrackedItemCoins);

    if (playerMadePurchase) {
      uniqueBuyerKeys.add(playerKey);
    }
  }

  const byKind: Record<StoreAnalyticsItemKind, StoreAnalyticsCategoryTotals> = {
    avatar: { units: 0, coinsSpent: 0, distinctItems: 0 },
    aura: { units: 0, coinsSpent: 0, distinctItems: 0 },
    pack: { units: 0, coinsSpent: 0, distinctItems: 0 },
  };

  let totalItemsPurchased = 0;
  const items: StoreAnalyticsItemSummary[] = [];

  for (const acc of itemMap.values()) {
    const buyers = Array.from(acc.buyersByPlayerId.values()).sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.coinsSpent - a.coinsSpent ||
        a.nick.localeCompare(b.nick, "pt-BR", { sensitivity: "base" }),
    );
    const summary: StoreAnalyticsItemSummary = {
      key: acc.key,
      itemId: acc.itemId,
      kind: acc.kind,
      name: acc.name,
      currentPriceCoins: acc.currentPriceCoins,
      quantitySold: acc.quantitySold,
      coinsSpent: acc.coinsSpent,
      hasEstimatedCoins: acc.hasEstimatedCoins,
      isRemovedFromCatalog: acc.isRemovedFromCatalog,
      buyers,
    };
    items.push(summary);
    totalItemsPurchased += summary.quantitySold;
    byKind[summary.kind].units += summary.quantitySold;
    byKind[summary.kind].coinsSpent += summary.coinsSpent;
    byKind[summary.kind].distinctItems += 1;
  }

  items.sort(
    (a, b) =>
      b.quantitySold - a.quantitySold ||
      b.coinsSpent - a.coinsSpent ||
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
  );

  purchases.sort((a, b) => {
    const tA = a.purchasedAt ? Date.parse(a.purchasedAt) || 0 : -1;
    const tB = b.purchasedAt ? Date.parse(b.purchasedAt) || 0 : -1;
    if (tB !== tA) return tB - tA;
    const byNick = a.nick.localeCompare(b.nick, "pt-BR", { sensitivity: "base" });
    if (byNick !== 0) return byNick;
    return a.itemName.localeCompare(b.itemName, "pt-BR", { sensitivity: "base" });
  });

  return {
    totalCoinsSpent,
    totalItemsPurchased,
    distinctItemsPurchased: items.length,
    uniqueBuyersCount: uniqueBuyerKeys.size,
    analyzedPlayersCount,
    excludedAdminAndTestCount,
    untrackedLegacyCoins: totalUntrackedLegacyCoins,
    byKind,
    items,
    purchases,
  };
}

/**
 * Formata data/hora de compra no fuso horário oficial de Coari (America/Manaus, UTC-4).
 */
export function formatStorePurchaseTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Anterior ao registro de horário";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Anterior ao registro de horário";
  return new Date(ms).toLocaleString("pt-BR", {
    timeZone: "America/Manaus",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function filterStorePurchaseOrders(
  purchases: readonly StoreAnalyticsPurchaseEntry[],
  filter: {
    kind?: "all" | StoreAnalyticsItemKind;
    search?: string;
  } = {},
): StoreAnalyticsPurchaseEntry[] {
  const kind = filter.kind ?? "all";
  const q = normalizeSearchText(filter.search ?? "");
  return purchases.filter((entry) => {
    if (kind !== "all" && entry.kind !== kind) return false;
    if (!q) return true;
    const hay = normalizeSearchText(
      `${entry.itemName} ${entry.itemId} ${entry.nick} ${entry.school ?? ""}`,
    );
    return hay.includes(q);
  });
}

export function filterAndSortStoreReportItems(
  items: readonly StoreAnalyticsItemSummary[],
  filter: {
    kind?: "all" | StoreAnalyticsItemKind;
    search?: string;
    sortBy?: StoreAnalyticsSortBy;
  } = {},
): StoreAnalyticsItemSummary[] {
  const kind = filter.kind ?? "all";
  const q = normalizeSearchText(filter.search ?? "");
  const sortBy = filter.sortBy ?? "quantity";

  const filtered = items.filter((item) => {
    if (kind !== "all" && item.kind !== kind) return false;
    if (!q) return true;
    const hay = normalizeSearchText(`${item.name} ${item.itemId}`);
    return hay.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "coins") {
      return (
        b.coinsSpent - a.coinsSpent ||
        b.quantitySold - a.quantitySold ||
        a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
      );
    }
    if (sortBy === "name") {
      return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
    }
    return (
      b.quantitySold - a.quantitySold ||
      b.coinsSpent - a.coinsSpent ||
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
    );
  });
}

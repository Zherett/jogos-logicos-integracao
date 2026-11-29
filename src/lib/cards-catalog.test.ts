import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CARD_PACK_COLOR_META,
  CARD_PACK_ICONS,
  CARD_RARITIES,
  CARD_RARITY_META,
  computeCardsDiscoveryReport,
  consumeAndOpenCardPack,
  consumeAndOpenCardPacksBatch,
  createCardBatch,
  createCardDefinition,
  DEFAULT_CARD_FOIL_CHANCE_PERCENT,
  DEFAULT_CARD_PACKS,
  deserializeCardsCatalogChunks,
  editCardDefinition,
  exportCardsCatalogBackup,
  generateMissingFoilDuplicates,
  groupDrawnCardsForBatchSummary,
  mergeCardsCatalog,
  mergeWithDefaultCardPacks,
  openCardPack,
  orderPackRevealCards,
  parseCardsCatalogBackup,
  resolveCardBgClass,
  resolvePackCardPool,
  serializeCardsCatalogChunks,
  summarizeAlbumCollection,
  sumPackProbabilities,
  validatePackProbabilities,
  type CardDefinition,
} from "./cards-catalog.ts";

describe("Sistema de Cartas Colecionáveis e Pacotes", () => {
  it("define os 5 pacotes padrão com 5 cartas e soma de probabilidades igual a 100%", () => {
    assert.equal(DEFAULT_CARD_PACKS.length, 5);
    for (const pack of DEFAULT_CARD_PACKS) {
      assert.equal(pack.cardsPerPack, 5);
      const check = validatePackProbabilities(pack.probabilities);
      assert.equal(check.valid, true, `${pack.name} deve somar 100% (atual: ${check.total}%)`);
      assert.equal(sumPackProbabilities(pack.probabilities), 100);
    }
  });

  it("define as cores de borda e fundo interno corretas para cada raridade", () => {
    assert.equal(CARD_RARITIES.length, 5);
    assert.match(CARD_RARITY_META.incomum.borderClass, /emerald/);
    assert.match(CARD_RARITY_META.incomum.cardBgClass, /emerald/);
    assert.match(CARD_RARITY_META.rara.borderClass, /yellow/);
    assert.match(CARD_RARITY_META.rara.cardBgClass, /yellow/);
    assert.match(CARD_RARITY_META.epica.borderClass, /purple/);
    assert.match(CARD_RARITY_META.epica.cardBgClass, /purple/);
    assert.match(CARD_RARITY_META.lendaria.borderClass, /red/);
    assert.match(CARD_RARITY_META.lendaria.cardBgClass, /red/);
  });

  it("permite editar nome, descrição, imagem e flag foil mantendo a raridade imutável", () => {
    const created = createCardDefinition({
      name: "Robô Guardião",
      description: "Defensor da lógica",
      rarity: "epica",
      imageUrl: "https://example.com/robo.gif",
      isFoil: true,
    });
    assert.ok(created.card);
    assert.equal(created.card.isFoil, true);

    const edited = editCardDefinition(created.card, {
      name: "Robô Guardião II",
      description: "Nova descrição",
      imageUrl: "https://example.com/robo2.gif",
      isFoil: false,
    });
    assert.ok(edited.card);
    assert.equal(edited.card.name, "Robô Guardião II");
    assert.equal(edited.card.description, "Nova descrição");
    assert.equal(edited.card.imageUrl, "https://example.com/robo2.gif");
    assert.equal(edited.card.isFoil, false);
    assert.equal(edited.card.rarity, "epica");
  });

  it("bloqueia URLs inseguras ao criar ou editar carta", () => {
    const bad = createCardDefinition({
      name: "Carta XSS",
      description: "Teste",
      rarity: "comum",
      imageUrl: "javascript:alert(1)",
    });
    assert.equal(bad.card, null);
    assert.ok(bad.error);

    const backslashRel = createCardDefinition({
      name: "Carta Bypass",
      description: "Teste",
      rarity: "comum",
      imageUrl: "/\\evil.com/x.png",
    });
    assert.equal(backslashRel.card, null);
  });

  it("abre pacote sorteando 5 cartas e acumulando quantidades repetidas", () => {
    const cards: CardDefinition[] = [
      createCardDefinition({ name: "C1", description: "d", rarity: "comum", imageUrl: "https://a.com/1.png" }).card!,
      createCardDefinition({ name: "I1", description: "d", rarity: "incomum", imageUrl: "https://a.com/2.png" }).card!,
      createCardDefinition({ name: "R1", description: "d", rarity: "rara", imageUrl: "https://a.com/3.png" }).card!,
      createCardDefinition({ name: "E1", description: "d", rarity: "epica", imageUrl: "https://a.com/4.gif" }).card!,
      createCardDefinition({ name: "L1", description: "d", rarity: "lendaria", imageUrl: "https://a.com/5.gif" }).card!,
    ];

    const pack = DEFAULT_CARD_PACKS[0];
    const firstOpen = openCardPack(pack, cards, {}, () => 0.1);
    assert.equal(firstOpen.drawnCards.length, 5);
    assert.equal(firstOpen.updatedCardsMap[cards[0].id], 5);
    assert.deepEqual(firstOpen.newlyDiscoveredIds, [cards[0].id]);

    const secondOpen = openCardPack(pack, cards, firstOpen.updatedCardsMap, () => 0.1);
    assert.equal(secondOpen.updatedCardsMap[cards[0].id], 10);
    assert.deepEqual(secondOpen.newlyDiscoveredIds, []);
  });

  it("preserva pacotes padrão ao mesclar com pacotes especiais criados pelo ADM", () => {
    const merged = mergeWithDefaultCardPacks([
      {
        id: "pack_natal",
        name: "Pacote Especial",
        description: "Evento",
        cardsPerPack: 5,
        probabilities: { comum: 20, incomum: 20, rara: 20, epica: 20, lendaria: 20 },
        cardIds: null,
        enabled: true,
        createdAt: "2026-11-18T00:00:00.000Z",
        updatedAt: "2026-11-18T00:00:00.000Z",
      },
    ]);
    assert.equal(merged.length, 6);
  });

  it("ordena cartas do pacote da menor para a maior raridade por padrão e suporta surpresa", () => {
    const cards: CardDefinition[] = [
      createCardDefinition({ name: "L1", description: "d", rarity: "lendaria", imageUrl: "https://a.com/5.gif" }).card!,
      createCardDefinition({ name: "C1", description: "d", rarity: "comum", imageUrl: "https://a.com/1.png" }).card!,
      createCardDefinition({ name: "R1", description: "d", rarity: "rara", imageUrl: "https://a.com/3.png" }).card!,
      createCardDefinition({ name: "I1", description: "d", rarity: "incomum", imageUrl: "https://a.com/2.png" }).card!,
      createCardDefinition({ name: "E1", description: "d", rarity: "epica", imageUrl: "https://a.com/4.gif" }).card!,
    ];

    // Padrão (sem surpresa): menor raridade primeiro, lendária por último
    const normalOrder = orderPackRevealCards(cards, () => 0.9);
    assert.deepEqual(
      normalOrder.map((c) => c.rarity),
      ["comum", "incomum", "rara", "epica", "lendaria"],
    );

    // Surpresa na frente (roll < 0.04)
    const frontSurprise = orderPackRevealCards(cards, () => 0.01);
    assert.equal(frontSurprise[0].rarity, "lendaria");

    // Surpresa no meio (0.04 <= roll < 0.16)
    const midSurprise = orderPackRevealCards(cards, () => 0.1);
    assert.equal(midSurprise[2].rarity, "lendaria");
  });

  it("consome 1 pacote fechado atomicamente e bloqueia quando não há estoque", () => {
    const card = createCardDefinition({
      name: "C1",
      description: "d",
      rarity: "comum",
      imageUrl: "https://a.com/1.png",
    }).card!;
    const pack = DEFAULT_CARD_PACKS[0];

    const emptyRes = consumeAndOpenCardPack(pack, [card], {}, {});
    assert.equal(emptyRes.drawnCards.length, 0);
    assert.ok(emptyRes.error);

    const okRes = consumeAndOpenCardPack(pack, [card], {}, { [pack.id]: 2 }, () => 0.1);
    assert.equal(okRes.drawnCards.length, 5);
    assert.equal(okRes.updatedUnopenedPacks[pack.id], 1);
    assert.equal(okRes.updatedCardsMap[card.id], 5);

    const lastRes = consumeAndOpenCardPack(pack, [card], okRes.updatedCardsMap, okRes.updatedUnopenedPacks, () => 0.1);
    assert.equal(lastRes.updatedUnopenedPacks[pack.id], undefined);
    assert.equal(lastRes.updatedCardsMap[card.id], 10);

    assert.ok(CARD_PACK_ICONS.length >= 9);
    assert.ok(CARD_PACK_COLOR_META.aurora.gradientClass.includes("bg-gradient-to-b"));
  });

  it("aplica 3 variações de degradê para raridades coloridas e persiste na criação/edição", () => {
    const v1 = resolveCardBgClass("rara", 1);
    const v2 = resolveCardBgClass("rara", 2);
    const v3 = resolveCardBgClass("rara", 3);
    assert.ok(v1.includes("bg-gradient-to-br"));
    assert.notEqual(v1, v2);
    assert.notEqual(v2, v3);

    const created = createCardDefinition({
      name: "Dragão Azul",
      description: "Degradê oceânico",
      rarity: "rara",
      imageUrl: "https://example.com/dragao.png",
      colorVariant: 2,
    });
    assert.ok(created.card);
    assert.equal(created.card.colorVariant, 2);

    const edited = editCardDefinition(created.card, { colorVariant: 3 });
    assert.ok(edited.card);
    assert.equal(edited.card.colorVariant, 3);
  });

  it("cria par Normal + Foil com IDs distintos e duplica cartas existentes sem duplicar repetidamente", () => {
    const pair = createCardBatch({
      name: "Fênix Solar",
      description: "Renascida das chamas",
      rarity: "epica",
      imageUrl: "https://example.com/fenix.png",
      colorVariant: 2,
      createNormal: true,
      createFoil: true,
    });
    assert.equal(pair.cards.length, 2);
    assert.notEqual(pair.cards[0].id, pair.cards[1].id);
    assert.equal(pair.cards[0].isFoil, false);
    assert.equal(pair.cards[1].isFoil, true);
    assert.equal(pair.cards[0].colorVariant, 2);
    assert.equal(pair.cards[1].colorVariant, 2);

    const onlyFoil = createCardBatch({
      name: "Somente Foil",
      description: "Exclusiva",
      rarity: "lendaria",
      imageUrl: "https://example.com/foil.png",
      createNormal: false,
      createFoil: true,
    });
    assert.equal(onlyFoil.cards.length, 1);
    assert.equal(onlyFoil.cards[0].isFoil, true);

    const baseNormal = createCardDefinition({
      name: "Carta Legada",
      description: "Sem foil ainda",
      rarity: "comum",
      imageUrl: "https://example.com/legada.png",
    }).card!;

    const firstSeed = generateMissingFoilDuplicates([baseNormal]);
    assert.equal(firstSeed.addedCount, 1);
    assert.equal(firstSeed.updatedCatalog.length, 2);
    assert.ok(firstSeed.updatedCatalog.some((c) => c.isFoil && c.name === "Carta Legada"));

    // Idempotente na segunda chamada
    const secondSeed = generateMissingFoilDuplicates(firstSeed.updatedCatalog);
    assert.equal(secondSeed.addedCount, 0);
    assert.equal(secondSeed.updatedCatalog.length, 2);

    // Também cria versão Normal (sem Foil) quando a carta existente é Foil
    const baseFoil = createCardDefinition({
      name: "Carta Foil Legada",
      description: "Sem versão normal ainda",
      rarity: "ouro" as any,
      imageUrl: "https://example.com/foil-legada.png",
      isFoil: true,
    });
    const foilCard = createCardDefinition({
      name: "Carta Foil Legada",
      description: "Sem versão normal ainda",
      rarity: "rara",
      imageUrl: "https://example.com/foil-legada.png",
      isFoil: true,
    }).card!;
    assert.equal(baseFoil.card?.isFoil, true);
    const reverseSeed = generateMissingFoilDuplicates([foilCard]);
    assert.equal(reverseSeed.addedCount, 1);
    assert.equal(reverseSeed.updatedCatalog.length, 2);
    assert.ok(reverseSeed.updatedCatalog.some((c) => !c.isFoil && c.name === "Carta Foil Legada"));
  });

  it("sorteia cartas com chance padrão de 30% Foil e 70% Normal (e aceita override de evento)", () => {
    assert.equal(DEFAULT_CARD_FOIL_CHANCE_PERCENT, 30);

    const turingPair = createCardBatch({
      name: "Alan Turing",
      description: "Pai da computação",
      rarity: "lendaria",
      imageUrl: "https://example.com/turing.png",
      createNormal: true,
      createFoil: true,
    }).cards;

    const pack = {
      ...DEFAULT_CARD_PACKS[0],
      cardsPerPack: 1,
      probabilities: { comum: 0, incomum: 0, rara: 0, epica: 0, lendaria: 100 },
    };

    // rng fixo em 0.25 -> 25 < 30 => Foil
    const foilDraw = openCardPack(pack, turingPair, {}, () => 0.25);
    assert.equal(foilDraw.drawnCards.length, 1);
    assert.equal(foilDraw.drawnCards[0].isFoil, true);

    // rng fixo em 0.35 -> 35 >= 30 => Normal
    const normalDraw = openCardPack(pack, turingPair, {}, () => 0.35);
    assert.equal(normalDraw.drawnCards.length, 1);
    assert.equal(normalDraw.drawnCards[0].isFoil, false);

    // Override de evento aumentando chance Foil para 80%: rng 0.50 -> 50 < 80 => Foil
    const eventDraw = openCardPack(pack, turingPair, {}, () => 0.50, 80);
    assert.equal(eventDraw.drawnCards.length, 1);
    assert.equal(eventDraw.drawnCards[0].isFoil, true);
  });

  it("abre vários pacotes em lote preservando NOVA! em cartas repetidas e agrupa com badge xN", () => {
    const c1 = createCardDefinition({
      name: "Transistor",
      description: "Semicondutor",
      rarity: "comum",
      imageUrl: "https://example.com/t.png",
    }).card!;
    const c2 = createCardDefinition({
      name: "Alan Turing",
      description: "Lenda",
      rarity: "lendaria",
      imageUrl: "https://example.com/a.png",
      isFoil: true,
    }).card!;

    const pack = {
      ...DEFAULT_CARD_PACKS[0],
      cardsPerPack: 2,
      probabilities: { comum: 100, incomum: 0, rara: 0, epica: 0, lendaria: 0 },
    };

    // Abre 3 pacotes -> 6 cartas comuns (todas c1)
    const batch = consumeAndOpenCardPacksBatch(
      pack,
      3,
      [c1, c2],
      {},
      { [pack.id]: 3 },
      () => 0.5,
    );
    assert.equal(batch.error, undefined);
    assert.equal(batch.openedCount, 3);
    assert.equal(batch.drawnCards.length, 6);
    assert.equal(batch.updatedUnopenedPacks[pack.id], undefined);
    assert.equal(batch.updatedCardsMap[c1.id], 6);
    // Mesmo repetindo 6 vezes no lote, c1 era inédita antes do lote -> continua em newlyDiscoveredIds
    assert.deepEqual(batch.newlyDiscoveredIds, [c1.id]);

    // Agrupamento com badge xN e ordenação por raridade decrescente
    const grouped = groupDrawnCardsForBatchSummary([c1, c1, c2, c1], [c1.id]);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].card.id, c2.id);
    assert.equal(grouped[0].count, 1);
    assert.equal(grouped[1].card.id, c1.id);
    assert.equal(grouped[1].count, 3);
    assert.equal(grouped[1].isNew, true);
  });

  it("particiona e reconstrói catálogos grandes em múltiplos chunks e detecta chunk faltante", () => {
    const manyCards: CardDefinition[] = Array.from({ length: 40 }, (_, idx) => ({
      id: `card_chunk_${idx}`,
      name: `Carta ${idx}`,
      description: `Descrição detalhada da carta ${idx} `.repeat(6),
      rarity: CARD_RARITIES[idx % CARD_RARITIES.length],
      imageUrl: `https://example.com/cards/${idx}.png`,
      imageFit: "contain-blur",
      colorVariant: 1,
      isFoil: idx % 2 === 1,
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }));

    // Limite pequeno (3.5 KB) para forçar vários chunks
    const serialized = serializeCardsCatalogChunks(manyCards, 3_500);
    assert.ok(serialized.meta.chunkCount >= 3, "Deve dividir em múltiplos chunks");
    assert.equal(serialized.meta.totalCards, 40);

    const restored = deserializeCardsCatalogChunks(
      JSON.stringify(serialized.meta),
      serialized.chunks,
    );
    assert.equal(restored.ok, true);
    assert.equal(restored.cards.length, 40);
    assert.deepEqual(
      restored.cards.map((c) => c.id),
      manyCards.map((c) => c.id),
    );

    // Se 1 chunk estiver ausente, deve falhar de forma segura (ok: false) em vez de retornar [] silenciosamente
    const corruptedChunks = [...serialized.chunks];
    corruptedChunks[1] = undefined as unknown as string;
    const partial = deserializeCardsCatalogChunks(
      JSON.stringify(serialized.meta),
      corruptedChunks,
    );
    assert.equal(partial.ok, false);
  });

  it("exporta, importa e mescla backup JSON de cartas preservando os IDs originais", () => {
    const c1: CardDefinition = {
      id: "card_1795281886942_50eay",
      name: "Robô Lógico",
      description: "Guardião da lógica",
      rarity: "rara",
      imageUrl: "https://example.com/robo.png",
      imageFit: "cover",
      colorVariant: 2,
      isFoil: false,
      createdAt: "2026-11-21T17:24:46.942Z",
      updatedAt: "2026-11-21T17:24:46.942Z",
    };
    const c2: CardDefinition = {
      id: "card_1795500054371_ozrd2",
      name: "Mestre Estelar",
      description: "Brilho foil",
      rarity: "lendaria",
      imageUrl: "https://example.com/mestre.gif",
      imageFit: "contain-blur",
      colorVariant: 3,
      isFoil: true,
      createdAt: "2026-11-24T06:00:54.371Z",
      updatedAt: "2026-11-24T06:00:54.371Z",
    };

    // 1) Backup oficial
    const exported = exportCardsCatalogBackup([c1, c2]);
    const parsed = parseCardsCatalogBackup(exported);
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.cards.length, 2);
    assert.equal(parsed.cards[0].id, c1.id);
    assert.equal(parsed.cards[1].id, c2.id);

    // 2) Dump bruto de localStorage (PlatformAdminConfig completo, inclusive string duplamente serializada)
    const doubleSerialized = JSON.stringify(JSON.stringify({ seasonId: 1, cardsCatalog: [c1] }));
    const parsedFromConsole = parseCardsCatalogBackup(doubleSerialized);
    assert.equal(parsedFromConsole.error, undefined);
    assert.equal(parsedFromConsole.cards.length, 1);
    assert.equal(parsedFromConsole.cards[0].id, c1.id);

    // 3) Merge mantém existentes e adiciona/atualiza por ID
    const merged = mergeCardsCatalog([c1], [{ ...c1, name: "Robô Lógico V2" }, c2], "merge");
    assert.equal(merged.cards.length, 2);
    assert.equal(merged.updatedCount, 1);
    assert.equal(merged.addedCount, 1);
    assert.equal(merged.cards[0].name, "Robô Lógico V2");
  });

  it("contabiliza cartas órfãs no álbum quando o catálogo está vazio ou incompleto", () => {
    const c1: CardDefinition = {
      id: "card_1",
      name: "Carta 1",
      description: "",
      rarity: "comum",
      imageUrl: "https://example.com/1.png",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    };

    const summaryEmpty = summarizeAlbumCollection([], { card_1: 3, card_2: 2 });
    assert.equal(summaryEmpty.discoveredCount, 0);
    assert.equal(summaryEmpty.ownedUniqueCount, 2);
    assert.equal(summaryEmpty.totalOwnedCopies, 5);
    assert.equal(summaryEmpty.missingFromCatalogUniqueCount, 2);
    assert.equal(summaryEmpty.missingFromCatalogCopies, 5);

    const summaryPartial = summarizeAlbumCollection([c1], { card_1: 3, card_2: 2 });
    assert.equal(summaryPartial.discoveredCount, 1);
    assert.equal(summaryPartial.missingFromCatalogUniqueCount, 1);
    assert.equal(summaryPartial.missingFromCatalogCopies, 2);
  });

  it("Bloco 1.3 (ECON-06/ECON-24): não sorteia Comum em pacote 0% comum, trata foil NaN, preserva defaults no merge e deduplica order", () => {
    const rara = createCardDefinition({
      name: "Rara Teste",
      description: "Teste",
      rarity: "rara",
      imageUrl: "https://example.com/rara.png",
      isFoil: false,
    }).card!;
    const raraFoil = createCardDefinition({
      name: "Rara Teste",
      description: "Teste",
      rarity: "rara",
      imageUrl: "https://example.com/rara.png",
      isFoil: true,
    }).card!;
    const comum = createCardDefinition({
      name: "Comum Teste",
      description: "Comum",
      rarity: "comum",
      imageUrl: "https://example.com/comum.png",
      isFoil: false,
    }).card!;

    // Soma 99.95% (incomum 50 + rara 49.95), comum = 0%; rng=0.9999 jamais pode cair para "comum"
    const supremoLikePack = {
      ...DEFAULT_CARD_PACKS[0],
      id: "pack_supremo_test",
      cardIds: undefined,
      cardsPerPack: 1,
      probabilities: { comum: 0, incomum: 50, rara: 49.95, epica: 0, lendaria: 0 },
    };
    const openEdge = openCardPack(supremoLikePack, [comum, rara], {}, () => 0.9999);
    assert.equal(openEdge.drawnCards.length, 1);
    assert.notEqual(openEdge.drawnCards[0].rarity, "comum");
    assert.equal(openEdge.drawnCards[0].rarity, "rara");

    // foilChancePercent inválido (NaN) deve usar fallback 30%: rng=0.1 -> Foil, rng=0.9 -> Normal
    const onlyRaraPack = {
      ...DEFAULT_CARD_PACKS[0],
      id: "pack_foil_nan",
      cardIds: undefined,
      cardsPerPack: 1,
      probabilities: { comum: 0, incomum: 0, rara: 100, epica: 0, lendaria: 0 },
    };
    const foilDraw = openCardPack(onlyRaraPack, [rara, raraFoil], {}, () => 0.1, Number.NaN);
    assert.equal(foilDraw.drawnCards[0].isFoil, true);
    const normalDraw = openCardPack(onlyRaraPack, [rara, raraFoil], {}, () => 0.9, Number.NaN);
    assert.equal(normalDraw.drawnCards[0].isFoil, false);

    // mergeWithDefaultCardPacks não deixa undefined apagar probabilidades padrão
    const mergedPacks = mergeWithDefaultCardPacks([
      {
        ...DEFAULT_CARD_PACKS[0],
        priceCoins: 99,
        probabilities: undefined as any,
      },
    ]);
    const p0 = mergedPacks.find((p) => p.id === DEFAULT_CARD_PACKS[0].id)!;
    assert.equal(p0.priceCoins, 99);
    assert.deepEqual(p0.probabilities, DEFAULT_CARD_PACKS[0].probabilities);

    // mergeCardsCatalog deduplica order mesmo quando existente tem IDs repetidos
    const dupRes = mergeCardsCatalog([rara, rara], [raraFoil], "merge");
    assert.equal(dupRes.cards.filter((c) => c.id === rara.id).length, 1);
    assert.equal(dupRes.cards.filter((c) => c.id === raraFoil.id).length, 1);

    // QUOTA-07: carta individual maior que safeLimit lança erro e deserialize exige totalCardsExpected exato
    const giantCard: CardDefinition = {
      ...rara,
      id: "card_giant",
      description: "X".repeat(3000),
    };
    assert.throws(() => serializeCardsCatalogChunks([giantCard], 2000), /excede o limite/);
    const badCount = deserializeCardsCatalogChunks(
      JSON.stringify({ version: 1, chunkCount: 1, totalCards: 5, updatedAt: "2026-11-27T00:00:00.000Z" }),
      [JSON.stringify([rara])],
    );
    assert.equal(badCount.ok, false);
  });

  it("exclui cartas com excludeFromRarityPacks de pacotes abertos por raridade (mesmo 100% lendária), mas permite em pacotes com cardIds", () => {
    const lendariaNormal = createCardDefinition({
      name: "Dragão Comum do Catálogo",
      description: "Lendária padrão",
      rarity: "lendaria",
      imageUrl: "https://example.com/dragao-padrao.png",
    }).card!;
    assert.equal(lendariaNormal.excludeFromRarityPacks, undefined);

    const lendariaExclusiva = createCardDefinition({
      name: "Dragão Exclusivo de Evento",
      description: "Só sai em pacote específico",
      rarity: "lendaria",
      imageUrl: "https://example.com/dragao-exclusivo.png",
      excludeFromRarityPacks: true,
    }).card!;
    assert.equal(lendariaExclusiva.excludeFromRarityPacks, true);

    const epicaPadrao = createCardDefinition({
      name: "Mago Épico",
      description: "Épica padrão",
      rarity: "epica",
      imageUrl: "https://example.com/mago.png",
    }).card!;

    const pack100Lendaria = {
      ...DEFAULT_CARD_PACKS[4],
      id: "pack_100_lendaria",
      cardIds: null,
      cardsPerPack: 5,
      probabilities: { comum: 0, incomum: 0, rara: 0, epica: 0, lendaria: 100 },
    };

    // Com 1 lendária padrão + 1 lendária exclusiva, apenas a padrão entra no pool aberto
    const poolAberto = resolvePackCardPool(pack100Lendaria, [lendariaNormal, lendariaExclusiva]);
    assert.deepEqual(
      poolAberto.map((c) => c.id),
      [lendariaNormal.id],
    );

    const abertoRes = openCardPack(pack100Lendaria, [lendariaNormal, lendariaExclusiva], {}, () => 0.5);
    assert.equal(abertoRes.drawnCards.length, 5);
    assert.ok(abertoRes.drawnCards.every((c) => c.id === lendariaNormal.id));

    // Mesmo se a exclusiva for a ÚNICA lendária do catálogo, o pacote 100% lendária jamais a sorteia (faz fallback para épica)
    const fallbackRes = openCardPack(pack100Lendaria, [epicaPadrao, lendariaExclusiva], {}, () => 0.2);
    assert.equal(fallbackRes.drawnCards.length, 5);
    assert.ok(fallbackRes.drawnCards.every((c) => c.id === epicaPadrao.id));

    // Em pacote específico com cardIds selecionando a carta exclusiva, ela entra normalmente
    const packEspecifico = {
      ...pack100Lendaria,
      id: "pack_evento_dragao",
      cardIds: [lendariaExclusiva.id],
    };
    const poolEspecifico = resolvePackCardPool(packEspecifico, [
      lendariaNormal,
      lendariaExclusiva,
      epicaPadrao,
    ]);
    assert.deepEqual(
      poolEspecifico.map((c) => c.id),
      [lendariaExclusiva.id],
    );
    const especificoRes = openCardPack(
      packEspecifico,
      [lendariaNormal, lendariaExclusiva, epicaPadrao],
      {},
      () => 0.5,
    );
    assert.equal(especificoRes.drawnCards.length, 5);
    assert.ok(especificoRes.drawnCards.every((c) => c.id === lendariaExclusiva.id));
  });

  it("propaga excludeFromRarityPacks em createCardBatch, permite editar e preserva no backup/restore JSON", () => {
    const batch = createCardBatch({
      name: "Fênix Exclusiva",
      description: "Normal e Foil exclusivas",
      rarity: "lendaria",
      imageUrl: "https://example.com/fenix.png",
      createNormal: true,
      createFoil: true,
      excludeFromRarityPacks: true,
    });
    assert.equal(batch.error, undefined);
    assert.equal(batch.cards.length, 2);
    assert.ok(batch.cards.every((c) => c.excludeFromRarityPacks === true));

    // Edição permite desmarcar e remarcar mantendo raridade imutável
    const normalCard = batch.cards.find((c) => !c.isFoil)!;
    const editedOff = editCardDefinition(normalCard, { excludeFromRarityPacks: false }).card!;
    assert.equal(editedOff.excludeFromRarityPacks, undefined);
    assert.equal(editedOff.rarity, "lendaria");

    const editedOn = editCardDefinition(editedOff, { excludeFromRarityPacks: true }).card!;
    assert.equal(editedOn.excludeFromRarityPacks, true);
    assert.equal(editedOn.rarity, "lendaria");

    // Backup/restore JSON preserva excludeFromRarityPacks
    const backupJson = exportCardsCatalogBackup([editedOn, editedOff]);
    const restored = parseCardsCatalogBackup(backupJson);
    assert.equal(restored.error, undefined);
    assert.equal(restored.cards.length, 1); // mesmo id -> deduplicado

    const foilCard = batch.cards.find((c) => c.isFoil)!;
    const backupPairJson = exportCardsCatalogBackup([editedOff, foilCard]);
    const restoredPair = parseCardsCatalogBackup(backupPairJson);
    assert.equal(restoredPair.cards.length, 2);
    const restoredNormal = restoredPair.cards.find((c) => c.id === editedOff.id)!;
    const restoredFoil = restoredPair.cards.find((c) => c.id === foilCard.id)!;
    assert.equal(restoredNormal.excludeFromRarityPacks, undefined);
    assert.equal(restoredFoil.excludeFromRarityPacks, true);
  });

  it("computeCardsDiscoveryReport consolida cartas descobertas, faltantes, cópias e filtro ADM/Teste", () => {
    const c1 = createCardDefinition({
      name: "Carta A",
      description: "A",
      rarity: "comum",
      imageUrl: "https://example.com/a.png",
    }).card!;
    const c2 = createCardDefinition({
      name: "Carta B",
      description: "B",
      rarity: "rara",
      imageUrl: "https://example.com/b.png",
    }).card!;
    const c3 = createCardDefinition({
      name: "Carta C",
      description: "C",
      rarity: "lendaria",
      imageUrl: "https://example.com/c.png",
    }).card!;

    const players = [
      { id: "p1", nick: "aluno1", cards: { [c1.id]: 3, [c2.id]: 1, carta_removida: 5 } },
      { id: "p2", nick: "aluno2", cards: { [c1.id]: 2 } },
      { id: "admin-1", nick: "adm", isAdmin: true, cards: { [c3.id]: 4 } },
    ];

    // Sem ADM/Teste (padrão)
    const reportStudents = computeCardsDiscoveryReport([c1, c2, c3], players);
    assert.equal(reportStudents.totalCatalogCards, 3);
    assert.equal(reportStudents.discoveredCount, 2);
    assert.equal(reportStudents.undiscoveredCount, 1);
    assert.equal(reportStudents.playersEvaluatedCount, 2);
    assert.equal(reportStudents.totalCopiesInCirculation, 6);
    assert.deepEqual(reportStudents.byCardId[c1.id], {
      cardId: c1.id,
      discovered: true,
      totalCopies: 5,
      uniqueOwners: 2,
    });
    assert.deepEqual(reportStudents.byCardId[c2.id], {
      cardId: c2.id,
      discovered: true,
      totalCopies: 1,
      uniqueOwners: 1,
    });
    assert.deepEqual(reportStudents.byCardId[c3.id], {
      cardId: c3.id,
      discovered: false,
      totalCopies: 0,
      uniqueOwners: 0,
    });

    // Incluindo ADM/Teste
    const reportAll = computeCardsDiscoveryReport([c1, c2, c3], players, {
      includeAdminAndTest: true,
    });
    assert.equal(reportAll.discoveredCount, 3);
    assert.equal(reportAll.undiscoveredCount, 0);
    assert.equal(reportAll.playersEvaluatedCount, 3);
    assert.equal(reportAll.totalCopiesInCirculation, 10);
    assert.equal(reportAll.byCardId[c3.id].totalCopies, 4);
    assert.equal(reportAll.byCardId[c3.id].uniqueOwners, 1);
  });
});

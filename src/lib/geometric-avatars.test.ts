import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GEOMETRIC_PALETTE_ID,
  GEOMETRIC_AVATAR_PALETTES,
  GEOMETRIC_AVATARS,
  getGeometricAvatarMeta,
  isFixedPaletteGeometricAvatar,
  resolveGeometricPalette,
} from "./geometric-avatars.ts";

describe("Catálogo de Emblemas Geométricos e Paletas Unificadas", () => {
  it("define exatamente 8 paletas harmonizadas com primary, secondary e surface válidos", () => {
    assert.equal(GEOMETRIC_AVATAR_PALETTES.length, 8);
    const ids = new Set(GEOMETRIC_AVATAR_PALETTES.map((p) => p.id));
    assert.equal(ids.size, 8);

    const hex6 = /^#[0-9a-fA-F]{6}$/;
    for (const palette of GEOMETRIC_AVATAR_PALETTES) {
      assert.match(palette.primary, hex6);
      assert.match(palette.secondary, hex6);
      assert.match(palette.surface, hex6);
      assert.ok(palette.name.trim().length > 0);
    }

    // Valida exemplos especificados pelo projeto
    const ciano = resolveGeometricPalette("ciano_arcano");
    assert.equal(ciano.primary, "#38BDF8");
    assert.equal(ciano.secondary, "#818CF8");
    assert.equal(ciano.surface, "#0C1A2A");

    const violeta = resolveGeometricPalette("violeta_etereo");
    assert.equal(violeta.primary, "#A855F7");
    assert.equal(violeta.secondary, "#F472B6");
    assert.equal(violeta.surface, "#1A102B");

    const ouro = resolveGeometricPalette("ouro_solar");
    assert.equal(ouro.primary, "#F59E0B");
    assert.equal(ouro.secondary, "#FB7185");
    assert.equal(ouro.surface, "#24180B");

    const esmeralda = resolveGeometricPalette("esmeralda");
    assert.equal(esmeralda.primary, "#10B981");
    assert.equal(esmeralda.secondary, "#38BDF8");
    assert.equal(esmeralda.surface, "#0B221C");
  });

  it("mapeia cores hexadecimais legadas e arbitrárias para paletas válidas sem quebrar contas antigas", () => {
    assert.equal(resolveGeometricPalette("#3b82f6").id, "ciano_arcano");
    assert.equal(resolveGeometricPalette("#10b981").id, "esmeralda");
    assert.equal(resolveGeometricPalette("#f59e0b").id, "ouro_solar");
    assert.equal(resolveGeometricPalette("#8b5cf6").id, "violeta_etereo");
    assert.equal(resolveGeometricPalette("#ec4899").id, "rosa_plasma");
    assert.equal(resolveGeometricPalette("#64748b").id, "aco_estelar");

    // Cor desconhecida cai no mais próximo; inválida cai no padrão
    assert.equal(resolveGeometricPalette("#ff0033").id, "rubi_carmesim");
    assert.equal(resolveGeometricPalette("invalido").id, DEFAULT_GEOMETRIC_PALETTE_ID);
    assert.equal(resolveGeometricPalette(null).id, DEFAULT_GEOMETRIC_PALETTE_ID);
  });

  it("contém exatamente 20 emblemas distintos respeitando os 4 tiers, modos de cor e faixas de preço", () => {
    assert.equal(GEOMETRIC_AVATARS.length, 20);
    assert.equal(new Set(GEOMETRIC_AVATARS.map((a) => a.id)).size, 20);
    assert.equal(new Set(GEOMETRIC_AVATARS.map((a) => a.catalogId)).size, 20);

    const basic = GEOMETRIC_AVATARS.filter((a) => a.tier === "basic");
    const medium = GEOMETRIC_AVATARS.filter((a) => a.tier === "medium");
    const advanced = GEOMETRIC_AVATARS.filter((a) => a.tier === "advanced");
    const special = GEOMETRIC_AVATARS.filter((a) => a.tier === "special");

    assert.equal(basic.length, 10);
    assert.equal(medium.length, 6);
    assert.equal(advanced.length, 2);
    assert.equal(special.length, 2);

    // 18 adaptáveis (10 + 6 + 2) e 2 especiais cintilantes (1 dourado + 1 arco-íris)
    assert.ok(basic.every((a) => a.colorMode === "adaptive" && a.priceCoins >= 150 && a.priceCoins <= 300));
    assert.ok(medium.every((a) => a.colorMode === "adaptive" && a.priceCoins >= 200 && a.priceCoins <= 400));
    assert.ok(advanced.every((a) => a.colorMode === "adaptive" && a.priceCoins >= 350 && a.priceCoins <= 500));

    assert.equal(special.filter((a) => a.colorMode === "gold").length, 1);
    assert.equal(special.filter((a) => a.colorMode === "rainbow").length, 1);
    assert.ok(special.every((a) => a.priceCoins === 600 && a.featured === true));
  });

  it("identifica corretamente metadados por avatarId ou catalogId e detecta paleta fixa", () => {
    const prisma = getGeometricAvatarMeta("prisma");
    assert.ok(prisma);
    assert.equal(prisma.catalogId, "avatar_geo_prisma");
    assert.equal(isFixedPaletteGeometricAvatar("prisma"), false);
    assert.equal(isFixedPaletteGeometricAvatar("avatar_geo_prisma"), false);

    const gold = getGeometricAvatarMeta("avatar_geo_soberano_solar");
    assert.ok(gold);
    assert.equal(gold.colorMode, "gold");
    assert.equal(isFixedPaletteGeometricAvatar("soberano_solar"), true);
    assert.equal(isFixedPaletteGeometricAvatar("avatar_geo_prisma_aurora"), true);
  });
});

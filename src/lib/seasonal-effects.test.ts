import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_SNOW_FLAKES,
  CARD_SNOW_FLAKES,
  getSnowFlakesForVariant,
  normalizeChristmasSnowMode,
  PAGE_SNOW_FLAKES,
  shouldShowChristmasSnow,
} from "./seasonal-effects.ts";

describe("Efeitos Sazonais — Neve Curta de Natal", () => {
  it("normaliza modos válidos e cai em 'off' para valores ausentes ou inválidos", () => {
    assert.equal(normalizeChristmasSnowMode(undefined), "off");
    assert.equal(normalizeChristmasSnowMode("invalid"), "off");
    assert.equal(normalizeChristmasSnowMode("off"), "off");
    assert.equal(normalizeChristmasSnowMode("admin"), "admin");
    assert.equal(normalizeChristmasSnowMode("all"), "all");
  });

  it("respeita Prévia só ADM, modo Todos e bloqueia sempre dentro dos jogos (isInMatch=true)", () => {
    // Desativada
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "off" } }, true, false), false);
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "off" } }, false, false), false);

    // Prévia só ADM
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "admin" } }, true, false), true);
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "admin" } }, false, false), false);
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "admin" } }, true, true), false);

    // Liberada para todos (fora de partidas)
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "all" } }, false, false), true);
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "all" } }, true, false), true);
    // Nunca aparece dentro dos jogos
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "all" } }, false, true), false);
    assert.equal(shouldShowChristmasSnow({ rolloutFlags: { christmasSnowMode: "all" } }, true, true), false);
  });

  it("possui variação orgânica nas alturas de dissipação dos flocos (sem corte uniforme) e queda curta", () => {
    for (const variant of ["page", "card", "avatar"] as const) {
      const flakes = getSnowFlakesForVariant(variant);
      assert.ok(flakes.length >= 6);
      const uniqueHeights = new Set(flakes.map((f) => f.fallDistance));
      // Garante variação real nas alturas onde cada floco desaparece
      assert.ok(uniqueHeights.size >= Math.min(flakes.length, 6));
      for (const f of flakes) {
        const px = Number.parseFloat(f.fallDistance);
        assert.ok(Number.isFinite(px) && px > 0);
        if (variant === "page") assert.ok(px <= 200);
        if (variant === "card") assert.ok(px <= 120);
        if (variant === "avatar") assert.ok(px <= 50);
      }
    }
    assert.equal(getSnowFlakesForVariant("page"), PAGE_SNOW_FLAKES);
    assert.equal(getSnowFlakesForVariant("card"), CARD_SNOW_FLAKES);
    assert.equal(getSnowFlakesForVariant("avatar"), AVATAR_SNOW_FLAKES);
  });
});

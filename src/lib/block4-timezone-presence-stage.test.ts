import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatDateTimeBR } from "./custom-events.ts";
import {
  __setOfficialClockOffsetForTests,
  detectOfficialClockSleepDrift,
  getCoariTimeParts,
  getOfficialNowMs,
  resetOfficialClockForTests,
  setOfficialClockSample,
  syncOfficialClock,
} from "./official-time.ts";
import {
  getLocalDateKey,
  isX1WindowOpen,
  stageForPlayer,
  stageForProfile,
} from "./player-profile.ts";
import {
  __setPlayFabServerClockOffsetForTests,
  getAuthoritativeDateKey,
  getAuthoritativeNow,
} from "./playfab.ts";
import { computePresenceStatus, recordPlayerHeartbeat } from "./presence.ts";
import { computeSeasonDates } from "./season-cycle.ts";

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

describe("Bloco 4 — Fuso Coari UTC-4, Presença Monotônica e Etapa", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;

  beforeEach(() => {
    const localStorage = new MemoryStorage();
    const sessionStorage = new MemoryStorage();
    (globalThis as { window: unknown }).window = {
      localStorage,
      sessionStorage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    (globalThis as { localStorage: unknown }).localStorage = localStorage;
    resetOfficialClockForTests();
  });

  afterEach(() => {
    resetOfficialClockForTests();
    (globalThis as { window: unknown }).window = originalWindow;
    (globalThis as { localStorage: unknown }).localStorage = originalLocalStorage;
  });

  it("A-03: getAuthoritativeNow preserva epoch UTC real e helpers respeitam Coari UTC-4", () => {
    const fixedServerUtcMs = Date.UTC(2026, 10, 24, 1, 30, 0); // 2026-11-23 21:30 em Coari (UTC-4)
    __setPlayFabServerClockOffsetForTests(fixedServerUtcMs - Date.now());

    const authNow = getAuthoritativeNow();
    assert.ok(Math.abs(authNow.getTime() - fixedServerUtcMs) < 1000);
    assert.equal(getAuthoritativeDateKey(authNow), "2026-11-23");
    assert.equal(getLocalDateKey(new Date(fixedServerUtcMs)), "2026-11-23");

    // Arena X1: 06:30 Coari (10:30Z) fechada; 07:30 Coari (11:30Z) aberta
    assert.equal(isX1WindowOpen(new Date("2026-10-31T10:30:00Z"), 7, 19, false), false);
    assert.equal(isX1WindowOpen(new Date("2026-10-31T11:30:00Z"), 7, 19, false), true);

    // Temporada de 14 dias ancorada em Coari UTC-4
    const baseCoari = new Date("2026-11-01T00:00:00-04:00");
    const { end } = computeSeasonDates(baseCoari, 14);
    const endCoari = getCoariTimeParts(end.getTime());
    assert.equal(endCoari.year, 2026);
    assert.equal(endCoari.month, 11);
    assert.equal(endCoari.day, 14);
    assert.equal(endCoari.hour, 23);
    assert.equal(endCoari.minute, 59);
    assert.equal(endCoari.second, 59);

    // Formatação de evento respeitando Coari UTC-4
    assert.equal(formatDateTimeBR("2026-11-24T02:15:00Z"), "23/11/2026 às 22:15");
  });

  it("M-08: stageForProfile respeita grade e stageForPlayer usa birthdate antes da sanitização LGPD", () => {
    assert.equal(
      stageForProfile({ school: "Outro", grade: "5º ano", ageStage: null }).id,
      "etapa_1",
    );
    assert.equal(
      stageForProfile({ school: "Nenhuma", grade: "7º ano", ageStage: null }).id,
      "etapa_2",
    );

    const refNow = new Date("2026-11-01T12:00:00Z");
    assert.equal(stageForPlayer("Outro", "2015-05-10", refNow).id, "etapa_1");
    assert.equal(stageForPlayer("Nenhuma", "", refNow).id, "etapa_3");
  });

  it("M-15: detectOfficialClockSleepDrift invalida cache do TTL para forçar re-sync após hibernação", async () => {
    const t0 = Date.UTC(2026, 11, 1, 14, 0, 0);
    setOfficialClockSample(t0, 0);

    let fetchCount = 0;
    await syncOfficialClock(async () => {
      fetchCount++;
      return t0 + 1000;
    });
    assert.equal(fetchCount, 0, "Dentro do TTL não deve rechamar fetcher antes do salto");

    const realDateNow = Date.now;
    try {
      Date.now = () => realDateNow() + 120_000; // simula máquina acordando +2 min depois
      assert.equal(detectOfficialClockSleepDrift(30_000), true);
      await syncOfficialClock(async () => {
        fetchCount++;
        return t0 + 120_000;
      });
      assert.equal(fetchCount, 1, "Após detectar sleep drift deve invalidar cache do TTL");
    } finally {
      Date.now = realDateNow;
    }
  });

  it("M-15: presence.ts usa getOfficialNowMs mesmo quando Date.now local está dessincronizado", () => {
    const serverNow = Date.UTC(2026, 11, 1, 15, 0, 0);
    __setOfficialClockOffsetForTests(serverNow - Date.now());

    const rec = recordPlayerHeartbeat("stu_1", {
      nick: "AlunoCoari",
      nickNormalized: "alunocoari",
    });
    assert.ok(rec);
    const officialNow = getOfficialNowMs();
    assert.ok(Math.abs(rec.lastSeenAt - officialNow) < 1000);
    assert.equal(computePresenceStatus(rec), "online");
  });
});

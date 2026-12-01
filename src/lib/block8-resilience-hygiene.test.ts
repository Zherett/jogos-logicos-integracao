import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { callPlayFabClient } from "./playfab.ts";
import { syncGameRecordsWithPlayFab, type AllGameRecords } from "./game-records.ts";
import { syncWeeklyTournamentWithPlayFab } from "./weekly-tournament.ts";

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

describe("Bloco 8 — Resiliência de Rede e Parsing Seguro", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const originalFetch = globalThis.fetch;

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

    localStorage.setItem(
      "desafios-playfab-session-v1",
      JSON.stringify({
        playerId: "aluno_net",
        playfabId: "ALUNO12345",
        sessionTicket: "ALUNO12345-186F63-TK",
        ticketIssuedAt: Date.now(),
      }),
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as { window: unknown }).window = originalWindow;
    (globalThis as { localStorage: unknown }).localStorage = originalLocalStorage;
  });

  it("callPlayFabClient trata HTTP 502 com corpo HTML sem lançar SyntaxError", async () => {
    globalThis.fetch = (async () =>
      new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch;

    const res = await callPlayFabClient("GetTitleData", { Keys: ["Config"] }, "ALUNO12345-186F63-TK");
    assert.equal(res.data, null);
    assert.ok(typeof res.error === "string" && res.error.includes("502"));
  });

  it("syncGameRecordsWithPlayFab retorna store local intacta se HTTP 200 vier com corpo não-JSON", async () => {
    let getCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/Client/GetSharedGroupData")) {
        getCalls++;
        return new Response("not-valid-json", {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        });
      }
      return new Response(JSON.stringify({ code: 200, data: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const initialStore: AllGameRecords = {};
    const out = await syncGameRecordsWithPlayFab(initialStore, true);
    assert.equal(getCalls, 1);
    assert.deepEqual(out, initialStore);
  });

  it("syncWeeklyTournamentWithPlayFab não lança erro se PlayFab responder HTTP 503 HTML", async () => {
    globalThis.fetch = (async () =>
      new Response("<html>Service Unavailable</html>", {
        status: 503,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch;

    await assert.doesNotReject(async () => {
      await syncWeeklyTournamentWithPlayFab(true);
    });
  });
});

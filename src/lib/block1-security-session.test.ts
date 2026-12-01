import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  callPlayFabClient,
  checkAdminPinRateLimit,
  clearCachedAdminPlayFabTicket,
  getAdminPin,
  getAdminPlayFabTicket,
  getViewerPlayFabTicket,
  playfabSignIn,
  playfabSignOut,
  recordAdminPinFailure,
  resetAdminPinRateLimit,
  setAdminPin,
  setAdminUnlockedSession,
  setCachedAdminPlayFabTicket,
} from "./playfab.ts";

const SESSION_KEY = "desafios-playfab-session-v1";

function setTestSession(
  sess: { playerId: string; sessionTicket?: string; playfabId?: string } | null,
) {
  if (!sess) {
    window.localStorage.removeItem(SESSION_KEY);
    return;
  }
  window.localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...sess, ticketIssuedAt: Date.now() }),
  );
}

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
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

const ADMIN_TICKET_KEY = "desafios-playfab-admin-ticket-v1";
const ADMIN_PIN_KEY = "desafios-playfab-admin-pin-v1";
const VIEWER_TICKET_KEY = "desafios-playfab-viewer-ticket-v1";
const VIEWER_PF_ID = "1B2E1517154B2D49";

describe("Bloco 1 — Segurança de Sessão, Privilégios ADM e Dispositivos Compartilhados", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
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
    clearCachedAdminPlayFabTicket();
    resetAdminPinRateLimit();
    setAdminUnlockedSession(false);
    setTestSession(null);
  });

  afterEach(() => {
    clearCachedAdminPlayFabTicket();
    resetAdminPinRateLimit();
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = originalWindow;
    }
  });

  it("C-02: playfabSignOut limpa ticket ADM em memória, sessionStorage e legado em localStorage", async () => {
    // Simula entrada legada em localStorage e sessão ADM ativa
    window.localStorage.setItem(
      ADMIN_TICKET_KEY,
      JSON.stringify({ ticket: "ADM1-186F63-OLD", at: Date.now(), owner: "josiney" }),
    );
    setAdminUnlockedSession(true);
    setTestSession({ playerId: "josiney", sessionTicket: "ADM1-186F63-TK", playfabId: "ADM1" });
    setCachedAdminPlayFabTicket("ADM1-186F63-TK", "josiney");

    assert.ok(window.sessionStorage.getItem(ADMIN_TICKET_KEY));
    assert.equal(window.localStorage.getItem(ADMIN_TICKET_KEY), null);

    playfabSignOut();

    assert.equal(window.sessionStorage.getItem(ADMIN_TICKET_KEY), null);
    assert.equal(window.localStorage.getItem(ADMIN_TICKET_KEY), null);

    // Loga como aluno comum na sequência: nunca deve herdar o ticket do ADM
    setTestSession({
      playerId: "aluno_joao",
      sessionTicket: "STU1-186F63-TK",
      playfabId: "STU1",
    });
    const resolvedTicket = await getAdminPlayFabTicket();
    assert.equal(resolvedTicket, "STU1-186F63-TK");
    assert.notEqual(resolvedTicket, "ADM1-186F63-TK");
  });

  it("C-02: getAdminPlayFabTicket bloqueia ticket ADM cacheado se sessão ativa for de aluno", async () => {
    setCachedAdminPlayFabTicket("ADM1-186F63-LEAK", "josiney");
    setAdminUnlockedSession(false);
    setTestSession({
      playerId: "maria_5ano",
      sessionTicket: "STU2-186F63-TK",
      playfabId: "STU2",
    });

    const ticket = await getAdminPlayFabTicket();
    assert.equal(ticket, "STU2-186F63-TK");
    assert.equal(window.sessionStorage.getItem(ADMIN_TICKET_KEY), null);
  });

  it("C-03: getAdminPin ignora override via localStorage e não usa 'SEMED26' como fallback", () => {
    window.localStorage.setItem(ADMIN_PIN_KEY, "HACKED");
    setAdminPin("CUSTOM123");

    const pin = getAdminPin();
    assert.equal(window.localStorage.getItem(ADMIN_PIN_KEY), null);
    assert.notEqual(pin.toUpperCase(), "HACKED");
    assert.notEqual(pin.toUpperCase(), "CUSTOM123");
    assert.notEqual(pin.toUpperCase(), "SEMED26");
  });

  it("C-03: playfabSignIn('josiney', ...) rejeita PIN forjado em localStorage", async () => {
    window.localStorage.setItem(ADMIN_PIN_KEY, "HACKED99");
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          code: 400,
          status: "BadRequest",
          error: "InvalidUsernameOrPassword",
          errorCode: 1003,
          errorMessage: "Invalid username or password",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;

    const res = await playfabSignIn("josiney", "HACKED99");
    assert.equal(res.account, null);
    assert.ok(res.error);
  });

  it("C-03: rate-limit de PIN ADM bloqueia após 5 falhas consecutivas e zera no reset", () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 4; i++) {
      const r = recordAdminPinFailure(t0 + i * 100);
      assert.equal(r.blocked, false);
    }
    const fifth = recordAdminPinFailure(t0 + 500);
    assert.equal(fifth.blocked, true);
    assert.equal(fifth.remainingSeconds, 60);

    const status = checkAdminPinRateLimit(t0 + 10_000);
    assert.equal(status.blocked, true);
    assert.equal(status.remainingSeconds, 51);

    resetAdminPinRateLimit();
    assert.equal(checkAdminPinRateLimit(t0 + 10_000).blocked, false);
  });

  it("A-07: fallback de 401 NotAuthorized (1075) de aluno preserva cache canônico do semedvisitante", async () => {
    const canonicalViewerTicket = `${VIEWER_PF_ID}-186F63-CANON`;
    window.localStorage.setItem(
      VIEWER_TICKET_KEY,
      JSON.stringify({ ticket: canonicalViewerTicket, at: Date.now() }),
    );
    // Hidrata cache em memória
    const hydrated = await getViewerPlayFabTicket();
    assert.equal(hydrated, canonicalViewerTicket);

    let loginCalls = 0;
    const calledTickets: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const authTicket =
        (init?.headers as Record<string, string> | undefined)?.["X-Authorization"] ?? "";
      calledTickets.push(authTicket);

      if (url.endsWith("/Client/LoginWithPlayFab")) {
        loginCalls++;
        return new Response(
          JSON.stringify({
            code: 200,
            data: { SessionTicket: canonicalViewerTicket, PlayFabId: VIEWER_PF_ID },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (authTicket === "STUDENT1-186F63-TK") {
        return new Response(
          JSON.stringify({
            code: 401,
            status: "Unauthorized",
            error: "NotAuthorized",
            errorCode: 1075,
            errorMessage: "NotAuthorized",
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({ code: 200, data: { Data: {} } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const res = await callPlayFabClient<{ Data?: Record<string, unknown> }>(
      "UpdateSharedGroupData",
      { SharedGroupId: "SEMED_ADMIN_NOTIFICATIONS_V1", Data: { k: "v" } },
      "STUDENT1-186F63-TK",
    );

    assert.equal(res.error, null);
    assert.equal(loginCalls, 0, "Não deve refazer LoginWithPlayFab quando viewer cacheado é válido");
    assert.deepEqual(calledTickets, ["STUDENT1-186F63-TK", canonicalViewerTicket]);
    assert.ok(
      window.localStorage.getItem(VIEWER_TICKET_KEY),
      "Cache do viewer em localStorage deve permanecer intacto",
    );
  });
});

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  CLOUD_SESSION_EXPIRED_EVENT,
  CLOUD_SESSION_TTL_MS,
  getActiveAccount,
  grantSpaceQuestAuraMedal,
  grantSpecialRobotMedal,
  hasValidCloudSessionTicket,
  loadStoredSession,
  playfabRecordMatch,
  playfabSaveDungeonProfileUpdate,
  playfabSignOut,
  playfabUnlockGames,
  playfabUpdatePlayerCards,
  syncActiveProfileChangeToPlayFab,
  type PlayerProfile,
  type StoredAccount,
} from "./playfab.ts";
import { DEFAULT_ADMIN_CONFIG, saveAdminConfig } from "./game-codes.ts";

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

const REG_KEY = "desafios-playfab-registry-v1";
const SESS_KEY = "desafios-playfab-session-v1";

function seedAccount(nick = "AlunoSessao", ticketIssuedAt?: number, sessionTicket?: string) {
  const slug = nick.toLowerCase();
  const profile: PlayerProfile = {
    id: `PF_${slug}`,
    playfabId: `PF_${slug}`,
    nick,
    nickNormalized: slug,
    full_name: "ALUNO S.",
    birthdate: "",
    school: "Raimundo Bezerra",
    grade: "6º ano",
    turma: "A",
    ageStage: "etapa_2",
    xp: 200,
    seasonXp: 200,
    level: 2,
    matchesPlayed: 3,
    wins: 2,
    coins: 50,
    cards: { c_base: 1 },
    badges: [],
    seasonId: DEFAULT_ADMIN_CONFIG.seasonId,
    unlockedMedals: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const acc: StoredAccount = {
    profile,
    passwordHash: "hash",
    unlocked: ["logica"],
    stats: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  window.localStorage.setItem(REG_KEY, JSON.stringify({ [slug]: acc }));
  window.localStorage.setItem(
    SESS_KEY,
    JSON.stringify({
      playerId: slug,
      ...(sessionTicket ? { sessionTicket } : {}),
      ...(typeof ticketIssuedAt === "number" ? { ticketIssuedAt } : {}),
      playfabId: profile.playfabId,
    }),
  );
  return { slug, profile };
}

describe("Bloqueio rígido de sessão expirada (24h) e limpeza da tela de login", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalFetch = globalThis.fetch;
  let dispatchedEvents: string[] = [];

  beforeEach(() => {
    const localStorage = new MemoryStorage();
    const sessionStorage = new MemoryStorage();
    dispatchedEvents = [];
    (globalThis as { window?: unknown }).window = {
      localStorage,
      sessionStorage,
      dispatchEvent: (ev: Event) => {
        dispatchedEvents.push(ev.type);
        return true;
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    saveAdminConfig({
      ...DEFAULT_ADMIN_CONFIG,
      playfabTitleId: "186F63",
    });
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: 200, status: "OK", data: {} }), {
        status: 200,
      })) as typeof fetch;
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = originalWindow;
    globalThis.fetch = originalFetch;
  });

  it("expira automaticamente o ticket após 24h (CLOUD_SESSION_TTL_MS) e dispara evento de expiração", () => {
    const baseMs = Date.UTC(2026, 10, 28, 12, 0, 0);
    seedAccount("Aluno24h", baseMs, "PF_ALUNO24H-186F63-TK1");

    assert.equal(hasValidCloudSessionTicket(baseMs + CLOUD_SESSION_TTL_MS - 1000), true);
    assert.equal(dispatchedEvents.includes(CLOUD_SESSION_EXPIRED_EVENT), false);

    // Ao atingir 24h exatas, expira o ticket e dispara CLOUD_SESSION_EXPIRED_EVENT
    assert.equal(hasValidCloudSessionTicket(baseMs + CLOUD_SESSION_TTL_MS), false);
    assert.equal(dispatchedEvents.includes(CLOUD_SESSION_EXPIRED_EVENT), true);
    assert.equal(loadStoredSession()?.sessionTicket, undefined);

    // O perfil continua identificável para exibir o modal de renovação de login
    assert.equal(getActiveAccount()?.profile.nick, "Aluno24h");
  });

  it("impede qualquer salvamento de progresso (local ou nuvem) enquanto a sessão estiver expirada", async () => {
    const expiredIssuedAt = Date.now() - CLOUD_SESSION_TTL_MS - 60_000;
    const { slug } = seedAccount("AlunoBloqueado", expiredIssuedAt, "PF_BLOQ-186F63-OLD");

    // 1. Registrar partida não salva XP, stats nem moedas
    const matchRes = await playfabRecordMatch({
      gameId: "logica",
      score: 500,
      level: 3,
      correct: 15,
      wrong: 0,
      won: true,
    });
    assert.equal(matchRes, null);

    // 2. Desbloquear jogos não altera lista
    const unlockRes = await playfabUnlockGames(["porcentagem", "minado"]);
    assert.deepEqual(unlockRes, []);

    // 3. Progresso de Dungeon não é salvo
    const dungeonRes = await playfabSaveDungeonProfileUpdate((p) => ({
      ...p,
      xp: p.xp + 999,
    }));
    assert.equal(dungeonRes, null);

    // 4. Medalhas especiais não são concedidas
    const robotMedal = await grantSpecialRobotMedal("m_rpg_ametista");
    assert.equal(robotMedal.success, false);
    const sqMedal = await grantSpaceQuestAuraMedal("sq_safira");
    assert.equal(sqMedal.success, false);

    // 5. Cartas (modo não-estrito retorna null; modo estrito lança erro)
    const cardsNonStrict = await playfabUpdatePlayerCards({ cards: { c_base: 99 } });
    assert.equal(cardsNonStrict, null);
    await assert.rejects(
      () => playfabUpdatePlayerCards({ cards: { c_base: 99 }, requireServerSync: true }),
      /Sessão expirada/i,
    );

    // 6. Alteração genérica de perfil (não-estrito ignora; estrito lança erro)
    const before = getActiveAccount()!.profile;
    await syncActiveProfileChangeToPlayFab({ ...before, coins: 9999 });
    await assert.rejects(
      () => syncActiveProfileChangeToPlayFab({ ...before, coins: 9999 }, { requireServerSync: true }),
      /Sessão expirada/i,
    );

    // Confirma que absolutamente nada foi alterado no registro da conta
    const regAfter = JSON.parse(window.localStorage.getItem(REG_KEY)!) as Record<string, StoredAccount>;
    assert.equal(regAfter[slug].profile.xp, 200);
    assert.equal(regAfter[slug].profile.matchesPlayed, 3);
    assert.equal(regAfter[slug].profile.coins, 50);
    assert.deepEqual(regAfter[slug].unlocked, ["logica"]);
    assert.deepEqual(regAfter[slug].profile.cards, { c_base: 1 });
    assert.equal(regAfter[slug].profile.unlockedMedals?.length ?? 0, 0);
  });

  it("ao recusar o login (signOut), desloga a conta e impede qualquer gravação posterior", async () => {
    const expiredIssuedAt = Date.now() - CLOUD_SESSION_TTL_MS - 5000;
    const { slug } = seedAccount("AlunoRecusa", expiredIssuedAt, "PF_REC-186F63-OLD");

    assert.equal(hasValidCloudSessionTicket(), false);
    playfabSignOut();

    assert.equal(getActiveAccount(), null);
    assert.equal(loadStoredSession(), null);

    const matchAfterLogout = await playfabRecordMatch({
      gameId: "logica",
      score: 300,
      level: 2,
      correct: 10,
      wrong: 0,
      won: true,
    });
    assert.equal(matchAfterLogout, null);

    const regAfter = JSON.parse(window.localStorage.getItem(REG_KEY)!) as Record<string, StoredAccount>;
    assert.equal(regAfter[slug].profile.xp, 200);
    assert.equal(regAfter[slug].profile.matchesPlayed, 3);
  });

  it("tela de login (PlayerAuthDialog.tsx) não exibe mais o Title ID do PlayFab", () => {
    const dialogPath = path.resolve("src/components/games/PlayerAuthDialog.tsx");
    const source = fs.readFileSync(dialogPath, "utf8");
    assert.equal(source.includes("getPlayFabTitleId"), false);
    assert.equal(source.includes("Nuvem PlayFab Conectada"), false);
  });
});

import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { mergeAdminConfigForCloudWrite } from "./admin-config-guard.ts";
import { DEFAULT_ADMIN_CONFIG, type PlatformAdminConfig } from "./game-codes.ts";
import type { AvatarDefinition } from "./cosmetics-catalog.ts";
import {
  isRecordScoreAllowed,
  MAX_ALLOWED_RECORD_SCORE_BY_GAME,
} from "./game-records.ts";
import { ALL_GAME_IDS } from "./game-storage.ts";
import {
  emptyStudentTrash,
  ROSTER_SHARED_GROUP_ID,
  setAdminUnlockedSession,
  setCachedAdminPlayFabTicket,
  clearCachedAdminPlayFabTicket,
} from "./playfab.ts";
import { getGameBestStatName } from "./playfab/quotas.ts";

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

function createStrictCloudScriptSandbox(adminIds: string[] = ["ADMIN_1"]) {
  const titleData: Record<string, string> = {};
  const titleInternalData: Record<string, string> = {
    AdminPlayFabIds: JSON.stringify(adminIds),
  };
  const userData = new Map<string, Record<string, { Value: string; LastUpdated: string }>>();
  const userReadOnlyData = new Map<string, Record<string, { Value: string; LastUpdated: string }>>();
  const userInternalData = new Map<string, Record<string, { Value: string; LastUpdated: string }>>();
  const statsByPlayer = new Map<string, Record<string, number>>();
  const sharedGroups = new Map<string, Record<string, { Value: string; LastUpdated: string }>>();
  const bannedUsers: Array<{ PlayFabId: string; Reason?: string }> = [];

  const getBucket = (
    map: Map<string, Record<string, { Value: string; LastUpdated: string }>>,
    id: string,
  ) => {
    let b = map.get(id);
    if (!b) {
      b = {};
      map.set(id, b);
    }
    return b;
  };

  const applyKV = (
    bucket: Record<string, { Value: string; LastUpdated: string }>,
    data?: Record<string, unknown>,
    keysToRemove?: string[],
  ) => {
    const count =
      (data ? Object.keys(data).length : 0) +
      (Array.isArray(keysToRemove) ? keysToRemove.length : 0);
    if (count > 10) {
      throw new Error(`PlayFab 10-key limit exceeded (${count} keys)`);
    }
    const nowIso = new Date().toISOString();
    if (data && typeof data === "object") {
      for (const [k, v] of Object.entries(data)) {
        if (v === null || v === undefined) delete bucket[k];
        else bucket[k] = { Value: String(v), LastUpdated: nowIso };
      }
    }
    if (Array.isArray(keysToRemove)) {
      for (const k of keysToRemove) delete bucket[k];
    }
  };

  const sandbox: {
    handlers: Record<string, (args?: unknown, context?: unknown) => unknown>;
    currentPlayerId: string;
    MAX_SCORE_BY_GAME?: Record<string, number>;
    server: Record<string, (req: Record<string, unknown>) => unknown>;
  } = {
    handlers: {},
    currentPlayerId: "STU_1",
    server: {
      GetTitleData: (req) => {
        const keys = Array.isArray(req.Keys) ? (req.Keys as string[]) : Object.keys(titleData);
        const Data: Record<string, string> = {};
        for (const k of keys) if (k in titleData) Data[k] = titleData[k];
        return { Data };
      },
      SetTitleData: (req) => {
        const k = String(req.Key ?? "");
        if (req.Value === null || req.Value === undefined) delete titleData[k];
        else titleData[k] = String(req.Value);
        return {};
      },
      GetTitleInternalData: (req) => {
        const keys = Array.isArray(req.Keys)
          ? (req.Keys as string[])
          : Object.keys(titleInternalData);
        const Data: Record<string, string> = {};
        for (const k of keys) if (k in titleInternalData) Data[k] = titleInternalData[k];
        return { Data };
      },
      SetTitleInternalData: (req) => {
        const k = String(req.Key ?? "");
        if (req.Value === null || req.Value === undefined) delete titleInternalData[k];
        else titleInternalData[k] = String(req.Value);
        return {};
      },
      GetUserData: (req) => ({
        Data: { ...getBucket(userData, String(req.PlayFabId ?? "")) },
      }),
      UpdateUserData: (req) => {
        applyKV(
          getBucket(userData, String(req.PlayFabId ?? "")),
          req.Data as Record<string, unknown> | undefined,
          req.KeysToRemove as string[] | undefined,
        );
        return {};
      },
      GetUserReadOnlyData: (req) => ({
        Data: { ...getBucket(userReadOnlyData, String(req.PlayFabId ?? "")) },
      }),
      UpdateUserReadOnlyData: (req) => {
        applyKV(
          getBucket(userReadOnlyData, String(req.PlayFabId ?? "")),
          req.Data as Record<string, unknown> | undefined,
          req.KeysToRemove as string[] | undefined,
        );
        return {};
      },
      GetUserInternalData: (req) => ({
        Data: { ...getBucket(userInternalData, String(req.PlayFabId ?? "")) },
      }),
      UpdateUserInternalData: (req) => {
        applyKV(
          getBucket(userInternalData, String(req.PlayFabId ?? "")),
          req.Data as Record<string, unknown> | undefined,
          req.KeysToRemove as string[] | undefined,
        );
        return {};
      },
      GetPlayerStatistics: (req) => {
        const st = statsByPlayer.get(String(req.PlayFabId ?? "")) ?? {};
        const names = Array.isArray(req.StatisticNames)
          ? (req.StatisticNames as string[])
          : Object.keys(st);
        return {
          Statistics: names
            .filter((n) => n in st)
            .map((n) => ({ StatisticName: n, Value: st[n] })),
        };
      },
      UpdatePlayerStatistics: (req) => {
        const pid = String(req.PlayFabId ?? "");
        const st = statsByPlayer.get(pid) ?? {};
        const arr = Array.isArray(req.Statistics)
          ? (req.Statistics as Array<{ StatisticName: string; Value: number }>)
          : [];
        for (const item of arr) st[item.StatisticName] = item.Value;
        statsByPlayer.set(pid, st);
        return {};
      },
      GetSharedGroupData: (req) => {
        const gid = String(req.SharedGroupId ?? "");
        const bucket = sharedGroups.get(gid) ?? {};
        const keys = Array.isArray(req.Keys) ? (req.Keys as string[]) : undefined;
        const Data: Record<string, { Value: string; LastUpdated: string }> = {};
        for (const [k, v] of Object.entries(bucket)) {
          if (!keys || keys.includes(k)) Data[k] = { ...v };
        }
        return { Data };
      },
      UpdateSharedGroupData: (req) => {
        applyKV(
          getBucket(sharedGroups, String(req.SharedGroupId ?? "")),
          req.Data as Record<string, unknown> | undefined,
          req.KeysToRemove as string[] | undefined,
        );
        return {};
      },
      BanUsers: (req) => {
        const bans = Array.isArray(req.Bans)
          ? (req.Bans as Array<{ PlayFabId: string; Reason?: string }>)
          : [];
        bannedUsers.push(...bans);
        return {};
      },
    },
  };

  const scriptPath = resolve(process.cwd(), "playfab/cloudscript.js");
  const code = readFileSync(scriptPath, "utf8");
  vm.runInNewContext(code, sandbox, { filename: "cloudscript.js" });

  const callHandler = <T = Record<string, unknown>>(
    name: string,
    playerId: string,
    args?: Record<string, unknown>,
  ): T => {
    sandbox.currentPlayerId = playerId;
    const fn = sandbox.handlers[name];
    assert.equal(typeof fn, "function", `Handler ${name} deve existir`);
    return fn(args ?? {}, {}) as T;
  };

  return {
    sandbox,
    callHandler,
    titleData,
    userData,
    sharedGroups,
    statsByPlayer,
    bannedUsers,
  };
}

describe("Bloco 2 — Contrato CloudScript, Config ADM, Cotas (10 chaves) e LGPD", () => {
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
  });

  afterEach(() => {
    clearCachedAdminPlayFabTicket();
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = originalWindow;
    }
  });

  it("C-01: SavePlatformAdminConfig aceita todos os domínios do cliente, clearFields e preserveIncomingRevision", () => {
    const env = createStrictCloudScriptSandbox(["ADMIN_1"]);

    const seed = env.callHandler<{ ok: boolean; configRevision: number }>(
      "SavePlatformAdminConfig",
      "ADMIN_1",
      {
        domain: "all",
        config: {
          configRevision: 0,
          masterCode: "SEMED26",
          x1Enabled: true,
          scheduledResetAt: "2026-12-31T00:00:00.000Z",
          adminMedalNotifications: [{ id: "n1" }],
          customMedals: [{ id: "m1" }],
        },
      },
    );
    assert.equal(seed.ok, true);
    assert.equal(seed.configRevision, 1);

    // Salva usando domínios reais do cliente ("core", "chests", "cosmetics", "routine", "packs", "medals")
    const coreRes = env.callHandler<{ ok: boolean; configRevision: number }>(
      "SavePlatformAdminConfig",
      "ADMIN_1",
      {
        domain: "core",
        preserveIncomingRevision: true,
        config: { configRevision: 2, masterCode: "NOVO99" },
      },
    );
    assert.equal(coreRes.ok, true);
    // preserveIncomingRevision=true não incrementa configRevision novamente
    assert.equal(coreRes.configRevision, 2);

    const chestsRes = env.callHandler<{ ok: boolean }>(
      "SavePlatformAdminConfig",
      "ADMIN_1",
      {
        domain: "chests",
        preserveIncomingRevision: true,
        config: { configRevision: 2, chestsCatalog: [{ id: "bau_1", name: "Baú Novo" }] },
      },
    );
    assert.equal(chestsRes.ok, true);

    const routineRes = env.callHandler<{ ok: boolean }>(
      "SavePlatformAdminConfig",
      "ADMIN_1",
      {
        domain: "routine",
        preserveIncomingRevision: true,
        config: {
          configRevision: 2,
          rolloutFlags: { enableShopForStudents: true },
        },
      },
    );
    assert.equal(routineRes.ok, true);

    const seasonClear = env.callHandler<{ ok: boolean }>(
      "SavePlatformAdminConfig",
      "ADMIN_1",
      {
        domain: "season",
        clearFields: ["scheduledResetAt"],
        config: { configRevision: 2, rankedSeasonCycleMode: "days" },
      },
    );
    assert.equal(seasonClear.ok, true);

    const got = env.callHandler<{ ok: boolean; config: Record<string, unknown> }>(
      "GetPlatformAdminConfig",
      "STU_1",
    );
    assert.equal(got.config.masterCode, "NOVO99");
    assert.equal((got.config.chestsCatalog as Array<{ id: string }>)[0].id, "bau_1");
    assert.equal(
      (got.config.rolloutFlags as { enableShopForStudents: boolean }).enableShopForStudents,
      true,
    );
    assert.equal(got.config.rankedSeasonCycleMode, "days");
    assert.equal("scheduledResetAt" in got.config, false);
  });

  it("C-05 & A-10: RecordMatchResult aceita Best_<jogo>_S<N> e tetos estão alinhados com game-records.ts", () => {
    const env = createStrictCloudScriptSandbox();
    const serverCaps = vm.runInNewContext("MAX_SCORE_BY_GAME", env.sandbox) as Record<string, number>;

    for (const gameId of ALL_GAME_IDS) {
      assert.equal(
        serverCaps[gameId],
        MAX_ALLOWED_RECORD_SCORE_BY_GAME[gameId],
        `Teto divergente para ${gameId}: CloudScript=${serverCaps[gameId]} vs client=${MAX_ALLOWED_RECORD_SCORE_BY_GAME[gameId]}`,
      );
    }
    assert.equal(isRecordScoreAllowed("rpg", 1450), true);

    const cfg = { seasonId: 1, useVersionedSeasonStats: false };
    const statGlobal = getGameBestStatName("logica", cfg);
    const statEtapa = getGameBestStatName("logica", cfg, "etapa_1");
    const rpgStat = getGameBestStatName("rpg", cfg, "etapa_2");

    const res = env.callHandler<{ ok: boolean }>("RecordMatchResult", "STU_1", {
      gameId: "rpg",
      score: 1450,
      statistics: [
        { StatisticName: statGlobal, Value: 450 },
        { StatisticName: statEtapa, Value: 480 },
        { StatisticName: rpgStat, Value: 1450 },
      ],
    });
    assert.equal(res.ok, true);
    const st = env.statsByPlayer.get("STU_1")!;
    assert.equal(st[statGlobal], 450);
    assert.equal(st[statEtapa], 480);
    assert.equal(st[rpgStat], 1450);
  });

  it("A-01 & A-02: AdminPurgeStudentAccount fatia >10 recibos em lotes de 10 e limpa PresenceHeartbeat", () => {
    const env = createStrictCloudScriptSandbox(["ADMIN_1"]);
    const pfId = "STU_PURGE_1";

    env.userData.set(pfId, {
      PlayerProfile: { Value: "{}", LastUpdated: new Date().toISOString() },
      PresenceHeartbeat: { Value: '{"nick":"joao"}', LastUpdated: new Date().toISOString() },
    });

    const notifBucket: Record<string, { Value: string; LastUpdated: string }> = {};
    for (let i = 0; i < 23; i++) {
      notifBucket[`inbox_read_joao_silva_msg_${i}`] = {
        Value: "{}",
        LastUpdated: new Date().toISOString(),
      };
    }
    env.sharedGroups.set("SEMED_ADMIN_NOTIFICATIONS_V1", notifBucket);
    env.sharedGroups.set("SEMED_PRESENCE_V2", {
      pres_joao_silva: { Value: "{}", LastUpdated: new Date().toISOString() },
    });

    const purgeRes = env.callHandler<{ ok: boolean; cleanedGroups: string[]; banned: boolean }>(
      "AdminPurgeStudentAccount",
      "ADMIN_1",
      {
        targetPlayFabId: pfId,
        studentId: "stu_id_1",
        nickNormalized: "joao_silva",
        nick: "João Silva",
        rankedSeasonId: 2,
      },
    );

    assert.equal(purgeRes.ok, true);
    assert.equal(purgeRes.banned, true);
    assert.equal(env.userData.get(pfId)?.PresenceHeartbeat, undefined);
    assert.equal(Object.keys(env.sharedGroups.get("SEMED_ADMIN_NOTIFICATIONS_V1")!).length, 0);
    assert.equal(env.sharedGroups.get("SEMED_PRESENCE_V2")?.pres_joao_silva, undefined);
  });

  it("A-01 & A-02: emptyStudentTrash fatia >10 KeysToRemove e aciona AdminPurgeStudentAccount", async () => {
    const trashRegistry: Record<string, unknown> = {};
    for (let i = 0; i < 7; i++) {
      const slug = `aluno_${i}`;
      const id = `id_${i}`;
      trashRegistry[slug] = {
        profile: {
          id,
          playfabId: `PF_${i}`,
          nick: `Aluno${i}`,
          nickNormalized: slug,
          full_name: `ALUNO ${i}`,
          school: "Agenor Smith",
          xp: 100,
          level: 2,
          wins: 1,
          matchesPlayed: 2,
          distinctGamesPlayed: 1,
          deletedAt: new Date().toISOString(),
        },
        unlocked: ["logica"],
        stats: [],
      };
    }
    window.localStorage.setItem("desafios-playfab-registry-v1", JSON.stringify(trashRegistry));
    setAdminUnlockedSession(true);
    setCachedAdminPlayFabTicket("ADMIN1-186F63-TK", "josiney");

    const updateBatches: number[] = [];
    const cloudScriptCalls: Array<{ fn: string; targetPlayFabId?: string | null }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      if (url.endsWith("/Client/UpdateSharedGroupData")) {
        const removeLen = Array.isArray(body.KeysToRemove) ? body.KeysToRemove.length : 0;
        assert.ok(removeLen <= 10, `Batch excedeu 10 chaves (${removeLen})`);
        assert.equal(body.SharedGroupId, ROSTER_SHARED_GROUP_ID);
        updateBatches.push(removeLen);
        return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
      }
      if (url.endsWith("/Client/ExecuteCloudScript")) {
        const fn = String(body.FunctionName ?? "");
        const param = (body.FunctionParameter ?? {}) as { targetPlayFabId?: string | null };
        cloudScriptCalls.push({ fn, targetPlayFabId: param.targetPlayFabId });
        return new Response(
          JSON.stringify({ code: 200, data: { FunctionResult: { ok: true } } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
    }) as typeof fetch;

    const res = await emptyStudentTrash();
    assert.equal(res.success, true);
    assert.equal(res.count, 7);
    assert.equal(res.cloudError, undefined);
    // 7 alunos * 2 chaves = 14 chaves -> deve ser enviado em 2 lotes (10 + 4)
    assert.deepEqual(updateBatches, [10, 4]);
    assert.equal(cloudScriptCalls.length, 7);
    assert.ok(cloudScriptCalls.every((c) => c.fn === "AdminPurgeStudentAccount"));
  });

  it("A-08: domain='season' preserva inboxMessages e domain='cosmetics' preserva rolloutFlags", () => {
    const remote: PlatformAdminConfig = {
      ...DEFAULT_ADMIN_CONFIG,
      configRevision: 4,
      inboxMessages: [{ id: "m1", title: "Aviso 1" }, { id: "m2", title: "Aviso 2" }],
      rolloutFlags: {
        enableDailyRoutineForStudents: true,
        enableCoinsWalletForStudents: true,
        enableDefaultAvatarForStudents: true,
        enableShopForStudents: true,
      },
    };

    const seasonRes = mergeAdminConfigForCloudWrite(
      remote,
      { ...DEFAULT_ADMIN_CONFIG, rankedSeasonId: 2, inboxMessages: [] },
      { domain: "season", allowSeasonChange: true },
    );
    assert.equal(seasonRes.merged.rankedSeasonId, 2);
    assert.equal(seasonRes.merged.inboxMessages?.length, 2);

    const cosmeticsRes = mergeAdminConfigForCloudWrite(
      remote,
      {
        ...DEFAULT_ADMIN_CONFIG,
        avatarsCatalog: [{ id: "av1", name: "Avatar", priceCoins: 50 } as AvatarDefinition],
        rolloutFlags: {
          enableDailyRoutineForStudents: false,
          enableCoinsWalletForStudents: false,
          enableDefaultAvatarForStudents: false,
          enableShopForStudents: false,
        },
      },
      { domain: "cosmetics" },
    );
    assert.equal(cosmeticsRes.merged.rolloutFlags?.enableShopForStudents, true);
    assert.equal(cosmeticsRes.merged.avatarsCatalog?.length, 1);
  });
});

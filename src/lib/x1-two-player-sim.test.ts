import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { resetOfficialClockForTests } from "./official-time.ts";
import { getX1ArenaTheme } from "./x1-arenas.ts";
import {
  confirmX1HostReady,
  consolidateAndFinishX1ByTimeout,
  consolidateX1FinishedMatch,
  createX1Room,
  forfeitX1DisconnectedOpponent,
  getX1LobbySnapshot,
  getX1Room,
  getX1ServerNow,
  joinX1RoomAsync,
  mergeX1RoomStates,
  openX1MinadoCard,
  startX1MatchAfterCountdown,
  submitX1RobotClashAnswer,
  syncX1ServerClockOffset,
  syncX1WithPlayFabCloud,
  timeoutX1MinadoTurnSelection,
  touchX1MatchHeartbeat,
  updateX1PlayerProgress,
  X1_COUNTDOWN_DURATION_SEC,
  X1_MATCH_DISCONNECT_TIMEOUT_MS,
  X1_MINADO_TURN_SELECT_TIMEOUT_SEC,
  type X1Room,
} from "./x1-challenge.ts";

const SESSION_KEY = "desafios-playfab-session-v1";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    dump: () => Object.fromEntries(store.entries()),
  };
}

interface SimulatedDevice {
  name: string;
  playerId: string;
  nick: string;
  school: string;
  ticket: string;
  clockSkewMs: number; // Diferença proposital do relógio local em relação ao servidor UTC real
  storage: ReturnType<typeof createMemoryStorage>;
}

/**
 * Simula o servidor PlayFab compartilhado (GetTime + SharedGroupData com verificação real de membros
 * + suporte opcional a injeção de HTTP 429 em GetTime).
 */
function createSharedPlayFabServer(
  getServerUtcMs: () => number,
  options?: { failFirstGetTimeWith429?: boolean },
) {
  const tickets: Record<string, string> = {
    TK_VIEWER: "1B2E1517154B2D49",
    TK_HOST: "PF_HOST_1",
    TK_GUEST: "PF_GUEST_2",
  };
  const groups = new Map<
    string,
    { members: Set<string>; data: Map<string, { Value: string; LastUpdated: string }> }
  >();
  const calls: Array<{
    endpoint: string;
    groupId?: string;
    keys?: string[];
    status: number;
  }> = [];
  let getTime429Remaining = options?.failFirstGetTimeWith429 ? 1 : 0;

  const ok = (data: unknown) =>
    new Response(JSON.stringify({ code: 200, status: "OK", data }), { status: 200 });
  const fail = (error: string, code = 1000, status = 400, headers?: Record<string, string>) =>
    new Response(
      JSON.stringify({ code: status, status: "Error", error, errorCode: code, errorMessage: error }),
      { status, headers },
    );

  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    const endpoint = url.split("/Client/")[1] ?? "";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const ticket = headers["X-Authorization"] ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : {};

    const record = (res: Response) => {
      calls.push({
        endpoint,
        groupId: typeof body.SharedGroupId === "string" ? body.SharedGroupId : undefined,
        keys: body.Data && typeof body.Data === "object" ? Object.keys(body.Data) : undefined,
        status: res.status,
      });
      return res;
    };

    if (endpoint === "LoginWithPlayFab") {
      if (body.Username === "semedvisitante") {
        return record(ok({ SessionTicket: "TK_VIEWER", PlayFabId: tickets.TK_VIEWER }));
      }
      return record(fail("InvalidUsernameOrPassword", 1142, 400));
    }

    const pfId = tickets[ticket];
    if (!pfId) return record(fail("NotAuthenticated", 1074, 401));

    if (endpoint === "GetTime") {
      if (getTime429Remaining > 0) {
        getTime429Remaining -= 1;
        return record(fail("APIClientRequestRateLimitExceeded", 1199, 429, { "Retry-After": "0" }));
      }
      return record(ok({ Time: new Date(getServerUtcMs()).toISOString() }));
    }

    const ts = new Date(getServerUtcMs()).toISOString();
    if (endpoint === "CreateSharedGroup") {
      const id = String(body.SharedGroupId);
      if (groups.has(id)) return record(fail("SharedGroupAlreadyExists", 1088, 400));
      groups.set(id, { members: new Set([pfId]), data: new Map() });
      return record(ok({ SharedGroupId: id }));
    }
    if (endpoint === "GetSharedGroupData") {
      const g = groups.get(String(body.SharedGroupId));
      if (!g) return record(ok({ Data: {} }));
      const Data: Record<string, { Value: string; LastUpdated: string }> = {};
      for (const [k, v] of g.data.entries()) Data[k] = v;
      return record(ok({ Data }));
    }
    if (endpoint === "UpdateSharedGroupData") {
      const id = String(body.SharedGroupId);
      const g = groups.get(id);
      if (!g) return record(fail("SharedGroupNotFound", 1087, 400));
      if (!g.members.has(pfId)) return record(fail("NotAuthorized", 1075, 403));
      if (Array.isArray(body.KeysToRemove)) {
        for (const k of body.KeysToRemove) g.data.delete(String(k));
      }
      for (const [k, v] of Object.entries((body.Data ?? {}) as Record<string, string>)) {
        g.data.set(k, { Value: v, LastUpdated: ts });
      }
      return record(ok({}));
    }
    return record(fail("UnknownEndpoint", 1000, 400));
  };

  return { fetchMock, groups, calls };
}

describe("Simulação End-to-End de Dois Jogadores Distintos no Modo X1 Online", () => {
  const realWindow = (globalThis as { window?: unknown }).window;
  const realLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const realFetch = globalThis.fetch;
  const realDateNow = Date.now;
  const realPerfNow = performance.now.bind(performance);

  let serverUtcMs = Date.UTC(2026, 11, 9, 15, 0, 0);
  let virtualPerfMs = 10_000;
  let activeDevice: SimulatedDevice | null = null;
  let pf: ReturnType<typeof createSharedPlayFabServer>;
  let hostDevice: SimulatedDevice;
  let guestDevice: SimulatedDevice;

  /** Alterna o contexto de execução para o dispositivo do Host ou do Guest (storage + relógio próprio). */
  async function asDevice<T>(device: SimulatedDevice, fn: () => Promise<T> | T): Promise<T> {
    activeDevice = device;
    (globalThis as { window: unknown }).window = {
      localStorage: device.storage,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
    (globalThis as { localStorage: unknown }).localStorage = device.storage;
    // Simula a calibração que cada navegador possui em sua própria memória JS
    resetOfficialClockForTests();
    await syncX1ServerClockOffset(true, 1);
    return await fn();
  }

  /** Avança simultaneamente o relógio real do servidor e o relógio monotônico de ambos os dispositivos. */
  function advanceRealTime(ms: number) {
    serverUtcMs += ms;
    virtualPerfMs += ms;
  }

  beforeEach(() => {
    serverUtcMs = Date.UTC(2026, 11, 9, 15, 0, 0);
    virtualPerfMs = 10_000;
    hostDevice = {
      name: "Celular do Host (+45s adiantado)",
      playerId: "host_joao",
      nick: "JoaoAzul",
      school: "Escola Raimundo Bezerra",
      ticket: "TK_HOST",
      clockSkewMs: +45_000,
      storage: createMemoryStorage(),
    };
    guestDevice = {
      name: "Tablet do Guest (-30s atrasado)",
      playerId: "guest_maria",
      nick: "MariaVermelha",
      school: "Escola Agenor Smith",
      ticket: "TK_GUEST",
      clockSkewMs: -30_000,
      storage: createMemoryStorage(),
    };
    hostDevice.storage.setItem(
      SESSION_KEY,
      JSON.stringify({ playerId: hostDevice.playerId, sessionTicket: hostDevice.ticket }),
    );
    guestDevice.storage.setItem(
      SESSION_KEY,
      JSON.stringify({ playerId: guestDevice.playerId, sessionTicket: guestDevice.ticket }),
    );

    pf = createSharedPlayFabServer(() => serverUtcMs);
    globalThis.fetch = pf.fetchMock;
    Date.now = () => serverUtcMs + (activeDevice?.clockSkewMs ?? 0);
    performance.now = () => virtualPerfMs;
  });

  afterEach(() => {
    Date.now = realDateNow;
    performance.now = realPerfNow;
    resetOfficialClockForTests();
    (globalThis as { window?: unknown }).window = realWindow;
    (globalThis as { localStorage?: unknown }).localStorage = realLocalStorage;
    globalThis.fetch = realFetch;
  });

  it("1. Início 100% simultâneo, deduplicação de handshake, startX1MatchAfterCountdown persistido e imunidade a salto de Date.now()", async () => {
    // Host (+45s) cria sala de Lógica
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: {
          playerId: hostDevice.playerId,
          nick: hostDevice.nick,
          school: hostDevice.school,
          level: 7,
          stage: "etapa_2",
        },
        gameId: "logica",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });

    advanceRealTime(1_200);

    // Guest (-30s) entra na sala via nuvem (aguardando handshake do Host)
    const guestJoined = await asDevice(guestDevice, async () => {
      const res = await joinX1RoomAsync({
        code: created.code,
        guest: {
          playerId: guestDevice.playerId,
          nick: guestDevice.nick,
          school: guestDevice.school,
          level: 6,
          stage: "etapa_2",
        },
      });
      assert.equal(res.error, null);
      assert.ok(res.room);
      assert.equal(res.room!.hostReady, false);
      assert.equal(res.room!.countdownEndsAtServerMs, null);
      return res.room!;
    });

    advanceRealTime(600);

    // Host sincroniza, detecta entrada do Guest e dispara 2 confirmX1HostReady concorrentes (simula X1ArenaDialog + X1MatchOverlay)
    const hostConfirmed = await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      const [c1, c2] = await Promise.all([
        confirmX1HostReady(created.code),
        confirmX1HostReady(created.code),
      ]);
      assert.ok(c1?.countdownEndsAtServerMs);
      assert.equal(c1!.countdownEndsAtServerMs, c2?.countdownEndsAtServerMs);
      return c1!;
    });

    advanceRealTime(700);

    // Guest sincroniza e recebe exatamente o MESMO countdownEndsAtServerMs sem reiniciar os 10s
    const guestSynced = await asDevice(guestDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      return getX1Room(created.code)!;
    });

    assert.equal(guestSynced.countdownEndsAtServerMs, hostConfirmed.countdownEndsAtServerMs);
    assert.equal(guestSynced.seed, hostConfirmed.seed);
    assert.equal(getX1ArenaTheme(guestSynced.seed).id, getX1ArenaTheme(hostConfirmed.seed).id);
    assert.deepEqual(guestSynced.questionList, hostConfirmed.questionList);
    assert.equal(guestSynced.questionList?.length, 25);

    // Checa contagem regressiva no mesmo instante real: ambos veem EXATAMENTE os mesmos ms restantes
    advanceRealTime(4_000);
    const hostRemMs = await asDevice(
      hostDevice,
      () => hostConfirmed.countdownEndsAtServerMs! - getX1ServerNow(),
    );
    const guestRemMs = await asDevice(
      guestDevice,
      () => guestSynced.countdownEndsAtServerMs! - getX1ServerNow(),
    );
    assert.equal(hostRemMs, guestRemMs);

    // Avança exatamente até o fim dos 10s da contagem regressiva
    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 - 4_700 + 50);

    // Ambos chamam startX1MatchAfterCountdown no instante 0: verifica que loadStore NÃO quebrou a transição!
    const hostStarted = await asDevice(hostDevice, async () => {
      const s = startX1MatchAfterCountdown(created.code)!;
      assert.equal(s.status, "playing");
      await new Promise((r) => setTimeout(r, 15));
      return s;
    });
    const guestStarted = await asDevice(guestDevice, async () => {
      const s = startX1MatchAfterCountdown(created.code)!;
      assert.equal(s.status, "playing");
      await new Promise((r) => setTimeout(r, 15));
      return s;
    });

    // Instante oficial de início da partida é 100% IDÊNTICO para os dois jogadores!
    assert.equal(hostStarted.startedAtServerMs, hostConfirmed.countdownEndsAtServerMs);
    assert.equal(guestStarted.startedAtServerMs, hostStarted.startedAtServerMs);

    // Verifica que o PlayFab recebeu status === "playing" persistido
    const cloudRoomJson = pf.groups.get(`x1_room_${created.code.toLowerCase()}`)?.data.get("Room")?.Value;
    assert.ok(cloudRoomJson);
    assert.equal(JSON.parse(cloudRoomJson!).status, "playing");

    // Teste de imunidade a tampering/ajuste de relógio local durante a partida:
    // Guest altera o relógio do aparelho em +5 minutos no meio do duelo, mas getX1ServerNow() monotônico não muda!
    const guestNowBeforeJump = await asDevice(guestDevice, () => {
      const before = getX1ServerNow();
      guestDevice.clockSkewMs += 5 * 60_000; // Salto abrupto de +5 min em Date.now()
      const after = getX1ServerNow();
      assert.equal(after, before, "getX1ServerNow() deve usar performance.now() e ignorar salto de Date.now()");
      return before;
    });
    assert.ok(guestNowBeforeJump > 0);
    assert.ok(guestJoined.code === created.code);
  });

  it("2. Batalha de Robôs (RPG): ordem cronológica real (serverTs) preserva Super Raio e elimina Split-Brain entre Host e Guest", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 8 },
        gameId: "rpg",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });

    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 8 },
      }),
    );

    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      await confirmX1HostReady(created.code);
    });
    await asDevice(guestDevice, () => syncX1WithPlayFabCloud(created.code));

    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 + 100);
    await asDevice(hostDevice, () => startX1MatchAfterCountdown(created.code));
    await asDevice(guestDevice, () => startX1MatchAfterCountdown(created.code));

    // Host acerta 3 seguidas muito rápido (t=1s, 2s, 3s) -> 50 -> 68 -> 86 -> SUPER RAIO (-3 HP) -> Guest cai 5->4->3->0 (KO!)
    advanceRealTime(1_000);
    await asDevice(hostDevice, () =>
      submitX1RobotClashAnswer({ code: created.code, playerId: hostDevice.playerId, isCorrect: true }),
    );
    advanceRealTime(1_000);
    await asDevice(hostDevice, () =>
      submitX1RobotClashAnswer({ code: created.code, playerId: hostDevice.playerId, isCorrect: true }),
    );
    advanceRealTime(1_000);
    const hostKo = await asDevice(hostDevice, async () => {
      const res = submitX1RobotClashAnswer({
        code: created.code,
        playerId: hostDevice.playerId,
        isCorrect: true,
      });
      await new Promise((r) => setTimeout(r, 20));
      return res;
    });
    assert.equal(hostKo.isSuperHit, true);
    assert.equal(hostKo.room?.status, "finished");
    assert.equal(hostKo.room?.guest?.hp, 0);

    // Guest responde a 1ª pergunta DEPOIS (t=4s), antes de saber do KO do Host!
    advanceRealTime(1_000);
    await asDevice(guestDevice, async () => {
      submitX1RobotClashAnswer({ code: created.code, playerId: guestDevice.playerId, isCorrect: true });
      await new Promise((r) => setTimeout(r, 20));
    });

    // Ambos executam consolidação final -> DEVEM convergir para o MESMO vencedor (Host) sem anular o Super Raio!
    const finalHostView = await asDevice(hostDevice, () =>
      consolidateX1FinishedMatch(created.code, hostDevice.playerId, 0),
    );
    const finalGuestView = await asDevice(guestDevice, () =>
      consolidateX1FinishedMatch(created.code, guestDevice.playerId, 0),
    );

    assert.equal(finalHostView?.status, "finished");
    assert.equal(finalGuestView?.status, "finished");
    assert.equal(finalHostView?.winnerId, hostDevice.playerId);
    assert.equal(finalGuestView?.winnerId, hostDevice.playerId);
    assert.equal(finalHostView?.guest?.hp, 0);
    assert.equal(finalGuestView?.guest?.hp, 0);
  });

  it("3. Corrida de Porcentagem: virada no último segundo converge para o mesmo vencedor e NÃO trafega LobbySnapshot durante playing", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 7 },
        gameId: "porcentagem",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });

    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 7 },
      }),
    );

    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      await confirmX1HostReady(created.code);
    });
    await asDevice(guestDevice, () => syncX1WithPlayFabCloud(created.code));

    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 + 100);
    await asDevice(hostDevice, () => startX1MatchAfterCountdown(created.code));
    await asDevice(guestDevice, () => startX1MatchAfterCountdown(created.code));
    await new Promise((r) => setTimeout(r, 20));

    // Marca quantas chamadas existiam antes de começar a jogar
    const callsBeforePlay = pf.calls.length;

    // Host faz 60 pts (4 acertos), Guest faz 45 pts (3 acertos)
    advanceRealTime(40_000);
    await asDevice(hostDevice, async () => {
      updateX1PlayerProgress({
        code: created.code,
        playerId: hostDevice.playerId,
        score: 60,
        correct: 4,
        wrong: 0,
        currentQuestionIdx: 4,
      });
      await new Promise((r) => setTimeout(r, 15));
      await syncX1WithPlayFabCloud(created.code);
    });
    await asDevice(guestDevice, async () => {
      updateX1PlayerProgress({
        code: created.code,
        playerId: guestDevice.playerId,
        score: 45,
        correct: 3,
        wrong: 0,
        currentQuestionIdx: 3,
      });
      await new Promise((r) => setTimeout(r, 15));
      await syncX1WithPlayFabCloud(created.code);
    });

    // Valida que durante "playing", NENHUMA escrita ao LobbySnapshot ou overwrite desnecessário da chave Room ocorreu!
    const callsDuringPlay = pf.calls.slice(callsBeforePlay);
    const lobbyWritesDuringPlay = callsDuringPlay.filter(
      (c) => c.endpoint === "UpdateSharedGroupData" && c.groupId === "X1_LOBBY_SEMED_V2",
    );
    const roomOverwritesDuringPlay = callsDuringPlay.filter(
      (c) =>
        c.endpoint === "UpdateSharedGroupData" &&
        c.groupId === `x1_room_${created.code.toLowerCase()}` &&
        c.keys?.includes("Room"),
    );
    assert.equal(lobbyWritesDuringPlay.length, 0, "Não deve trafegar LobbySnapshot durante partida ativa");
    assert.equal(roomOverwritesDuringPlay.length, 0, "Não deve sobrescrever Room inteira quando só HostState/GuestState mudaram");

    // No segundo 89, Guest vira para 75 pts (5 acertos)
    advanceRealTime(49_000);
    await asDevice(guestDevice, async () => {
      updateX1PlayerProgress({
        code: created.code,
        playerId: guestDevice.playerId,
        score: 75,
        correct: 5,
        wrong: 0,
        currentQuestionIdx: 5,
      });
      await new Promise((r) => setTimeout(r, 15));
    });

    // Tempo de 90s encerra -> ambos consolidam e finalizam simultaneamente
    advanceRealTime(1_500);
    const hostEnd = await asDevice(hostDevice, () =>
      consolidateAndFinishX1ByTimeout(created.code, hostDevice.playerId, 0),
    );
    const guestEnd = await asDevice(guestDevice, () =>
      consolidateAndFinishX1ByTimeout(created.code, guestDevice.playerId, 0),
    );

    assert.equal(hostEnd?.status, "finished");
    assert.equal(guestEnd?.status, "finished");
    assert.equal(hostEnd?.host.score, 60);
    assert.equal(hostEnd?.guest?.score, 75);
    assert.equal(guestEnd?.host.score, 60);
    assert.equal(guestEnd?.guest?.score, 75);
    assert.equal(hostEnd?.winnerId, guestDevice.playerId);
    assert.equal(guestEnd?.winnerId, guestDevice.playerId);
  });

  it("4. Campo Minado 1v1: tabuleiro idêntico, primeiro turno sem perda de segundos, imune a skew e heartbeat não reverte penalidade", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 6 },
        gameId: "minado",
        minadoGridSize: 6,
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });

    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 6 },
      }),
    );

    // Simula 3s de atraso no handshake do Host
    advanceRealTime(3_000);
    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      await confirmX1HostReady(created.code);
    });
    await asDevice(guestDevice, () => syncX1WithPlayFabCloud(created.code));

    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 + 50);
    const hostRoom = await asDevice(hostDevice, () => startX1MatchAfterCountdown(created.code)!);
    const guestRoom = await asDevice(guestDevice, () => startX1MatchAfterCountdown(created.code)!);

    // Tabuleiros 6x6 100% idênticos e turnStartedAtServerMs alinhado exatamente ao início da partida
    assert.equal(hostRoom.minadoState?.board.length, 36);
    assert.deepEqual(hostRoom.minadoState?.board, guestRoom.minadoState?.board);
    assert.equal(hostRoom.minadoState?.turnStartedAtServerMs, hostRoom.startedAtServerMs);
    assert.equal(guestRoom.minadoState?.turnStartedAtServerMs, guestRoom.startedAtServerMs);

    const firstTurnId = hostRoom.minadoState!.currentTurnPlayerId;
    const activeDev = firstTurnId === hostDevice.playerId ? hostDevice : guestDevice;
    const waitingDev = firstTurnId === hostDevice.playerId ? guestDevice : hostDevice;

    // Aos 5s de turno, mesmo se turnStartedAt local parecer 30s atrás (skew), timeoutX1MinadoTurnSelection NÃO dispara prematuramente!
    advanceRealTime(5_000);
    const noPremature = await asDevice(activeDev, () => {
      const r = getX1Room(created.code)!;
      r.minadoState!.turnStartedAt = Date.now() - 30_000;
      return timeoutX1MinadoTurnSelection(created.code).room!;
    });
    assert.equal(noPremature.minadoState?.currentTurnPlayerId, firstTurnId);

    // Jogador ativo envia heartbeat (com 0 erros) antes do timeout
    await asDevice(activeDev, async () => {
      touchX1MatchHeartbeat(created.code, activeDev.playerId);
      await new Promise((r) => setTimeout(r, 15));
    });

    // Passam os 25s reais -> oponente aplica timeout de turno (-2 pts, wrong = 1, vez passada)
    advanceRealTime(X1_MINADO_TURN_SELECT_TIMEOUT_SEC * 1000);
    await asDevice(waitingDev, async () => {
      await syncX1WithPlayFabCloud(created.code);
      const afterTimeout = timeoutX1MinadoTurnSelection(created.code).room!;
      assert.equal(afterTimeout.minadoState?.currentTurnPlayerId, waitingDev.playerId);
      await new Promise((r) => setTimeout(r, 20));
    });

    // Jogador ativo sincroniza da nuvem -> a penalidade em Room NÃO é revertida pelo HostState/GuestState do heartbeat!
    const syncedAfterPenalty = await asDevice(activeDev, async () => {
      await syncX1WithPlayFabCloud(created.code);
      return getX1Room(created.code)!;
    });
    const penalizedSide =
      firstTurnId === hostDevice.playerId ? syncedAfterPenalty.host : syncedAfterPenalty.guest!;
    assert.equal(penalizedSide.wrong, 1);
    assert.equal(syncedAfterPenalty.minadoState?.currentTurnPlayerId, waitingDev.playerId);

    // Próximo jogador abre uma carta válida no seu turno
    const firstBonus = syncedAfterPenalty.minadoState!.board.find((c) => c.kind === "bonus")!;
    const afterOpen = await asDevice(waitingDev, () =>
      openX1MinadoCard({ code: created.code, playerId: waitingDev.playerId, cardId: firstBonus.id }),
    );
    assert.equal(afterOpen.error, undefined);
    assert.ok(afterOpen.room?.minadoState?.revealed[firstBonus.id]);
  });

  it("5. Convite direto sob skew de 6 minutos entre relógios + calibração GetTime resistente a HTTP 429", async () => {
    // Recria servidor com HTTP 429 no primeiro GetTime e aumenta skew para 6 min de diferença (-3m vs +3m)
    pf = createSharedPlayFabServer(() => serverUtcMs, { failFirstGetTimeWith429: true });
    globalThis.fetch = pf.fetchMock;
    hostDevice.clockSkewMs = -3 * 60_000;
    guestDevice.clockSkewMs = +3 * 60_000;

    // Host cria sala com convite direto ao Guest (mesmo com 1º GetTime devolvendo 429!)
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 8 },
        gameId: "rpg",
        inviteTargetPlayerId: guestDevice.playerId,
        inviteTargetNick: guestDevice.nick,
      });
      await syncX1WithPlayFabCloud(r.code);
      await syncX1WithPlayFabCloud(null); // Publica convite no LobbySnapshot
      return r;
    });

    assert.ok(pf.calls.some((c) => c.endpoint === "GetTime" && c.status === 429));

    // Guest (6 minutos à frente no relógio local!) sincroniza o lobby e DEVE receber o convite e ver ~120s restantes
    const guestSnap = await asDevice(guestDevice, async () => {
      await syncX1WithPlayFabCloud(null);
      return getX1LobbySnapshot(guestDevice.playerId, guestDevice.nick);
    });

    assert.equal(
      guestSnap.myInvites.some((inv) => inv.roomCode === created.code),
      true,
      "Convite direto não pode ser descartado por diferença de 6 minutos entre relógios locais",
    );
    const openRoom = guestSnap.openRooms.find((r) => r.code === created.code);
    assert.ok(openRoom?.expiresAtServerMs);
    const secsLeftOnGuest = await asDevice(guestDevice, () =>
      Math.ceil((openRoom!.expiresAtServerMs! - getX1ServerNow()) / 1000),
    );
    assert.ok(
      secsLeftOnGuest >= 115 && secsLeftOnGuest <= 121,
      `Expiração no Guest deve ser ~120s (recebido: ${secsLeftOnGuest}s)`,
    );
  });

  it("6. Relógio adiantado antes do 1º GetTime NÃO congela getX1ServerNow() após calibração oficial", async () => {
    activeDevice = hostDevice;
    hostDevice.clockSkewMs = +5 * 60_000; // +5 min adiantado antes de calibrar
    (globalThis as { window: unknown }).window = {
      localStorage: hostDevice.storage,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
    (globalThis as { localStorage: unknown }).localStorage = hostDevice.storage;
    resetOfficialClockForTests();

    // Chamada antes da calibração lê o relógio local adiantado (+5 min)
    const beforeSync = getX1ServerNow();
    assert.ok(beforeSync >= serverUtcMs + 4 * 60_000);

    // Após calibração oficial via GetTime, deve descer imediatamente para serverUtcMs (sem congelar em beforeSync!)
    await syncX1ServerClockOffset(true, 1);
    const afterSync = getX1ServerNow();
    assert.ok(
      Math.abs(afterSync - serverUtcMs) < 1_000,
      `getX1ServerNow() deve alinhar ao servidor após GetTime (esperado ~${serverUtcMs}, recebido ${afterSync})`,
    );
  });

  it("7. REGRESSÃO-01: W.O. por desconexão (45s) funciona mesmo após o oponente ter enviado heartbeats anteriores", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 7 },
        gameId: "logica",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });
    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 7 },
      }),
    );
    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      await confirmX1HostReady(created.code);
    });
    await asDevice(guestDevice, () => syncX1WithPlayFabCloud(created.code));
    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 + 100);
    await asDevice(hostDevice, () => startX1MatchAfterCountdown(created.code));
    await asDevice(guestDevice, () => startX1MatchAfterCountdown(created.code));

    // Aos 5s de partida, Guest envia 1 heartbeat e depois DESCONECTA completamente
    advanceRealTime(5_000);
    await asDevice(guestDevice, async () => {
      touchX1MatchHeartbeat(created.code, guestDevice.playerId);
      await new Promise((r) => setTimeout(r, 15));
    });

    // Host sincroniza e observa esse heartbeat (persiste lastSeenAt do Guest localmente!)
    await asDevice(hostDevice, () => syncX1WithPlayFabCloud(created.code));

    // Passam 20s -> Host faz vários syncs da nuvem (onde o GuestState antigo ainda está gravado)
    advanceRealTime(20_000);
    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      const stillActive = forfeitX1DisconnectedOpponent(created.code, hostDevice.playerId, X1_MATCH_DISCONNECT_TIMEOUT_MS);
      assert.equal(stillActive, null, "Não deve dar W.O. antes de 45s sem novo pulso");
    });

    // Passam mais 27s (total 47s sem novo heartbeat do Guest) -> Host faz mais um sync e checa W.O.
    advanceRealTime(27_000);
    const woRoom = await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      return forfeitX1DisconnectedOpponent(created.code, hostDevice.playerId, X1_MATCH_DISCONNECT_TIMEOUT_MS);
    });
    assert.ok(woRoom, "W.O. deve disparar após 45s reais sem novo heartbeat mesmo com syncs periódicos da nuvem");
    assert.equal(woRoom!.status, "finished");
    assert.equal(woRoom!.winnerId, hostDevice.playerId);
    assert.equal(woRoom!.forfeitByPlayerId, guestDevice.playerId);
  });

  it("8. REGRESSÃO-02 & NOVO-03: sala desaparece do Lobby ao entrar o Guest e polling roomOnly de espera não trafega LobbySnapshot", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 7 },
        gameId: "rpg",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });

    // Polling rápido de espera (`roomOnly: true`) NÃO pode consultar nem gravar X1_LOBBY_SEMED_V2
    const callsBeforeWaitPoll = pf.calls.length;
    await asDevice(hostDevice, () => syncX1WithPlayFabCloud(created.code, { roomOnly: true }));
    const lobbyCallsDuringRoomOnly = pf.calls
      .slice(callsBeforeWaitPoll)
      .filter((c) => c.groupId === "X1_LOBBY_SEMED_V2");
    assert.equal(lobbyCallsDuringRoomOnly.length, 0, "roomOnly=true não deve trafegar LobbySnapshot");

    // Antes de o Guest entrar, um 3º observador vê a sala aberta no Lobby
    const viewerDevice: SimulatedDevice = {
      name: "Terceiro Aluno",
      playerId: "viewer_carlos",
      nick: "CarlosObs",
      school: "Escola C",
      ticket: "TK_HOST",
      clockSkewMs: 0,
      storage: createMemoryStorage(),
    };
    viewerDevice.storage.setItem(
      SESSION_KEY,
      JSON.stringify({ playerId: viewerDevice.playerId, sessionTicket: viewerDevice.ticket }),
    );
    const beforeJoinSnap = await asDevice(viewerDevice, async () => {
      await syncX1WithPlayFabCloud(null);
      return getX1LobbySnapshot(viewerDevice.playerId, viewerDevice.nick);
    });
    assert.equal(beforeJoinSnap.openRooms.some((r) => r.code === created.code), true);

    // Guest entra na sala -> LobbySnapshot deve ser atualizado 1 vez removendo a sala das abertas!
    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 7 },
      }),
    );

    const afterJoinSnap = await asDevice(viewerDevice, async () => {
      await syncX1WithPlayFabCloud(null);
      return getX1LobbySnapshot(viewerDevice.playerId, viewerDevice.nick);
    });
    assert.equal(
      afterJoinSnap.openRooms.some((r) => r.code === created.code),
      false,
      "Sala em countdown não pode permanecer listada como aberta no Lobby",
    );
  });

  it("9. NOVO-02: conflito de KO fantasma no RPG usa linha do tempo cronológica real (sortedEvents) em vez de finishedAtServerMs", () => {
    const baseRoom: X1Room = {
      code: "7788",
      matchInstanceId: "inst_rpg_conflict",
      gameId: "rpg",
      status: "finished",
      seed: 4242,
      createdAt: serverUtcMs,
      startedAt: serverUtcMs,
      startedAtServerMs: serverUtcMs,
      finishedAt: serverUtcMs + 9500,
      finishedAtServerMs: serverUtcMs + 9500,
      durationSec: 300,
      blueShare: 100,
      winnerId: "host_joao",
      host: {
        playerId: "host_joao",
        nick: "JoaoAzul",
        school: "Escola A",
        level: 7,
        score: 65,
        correct: 3,
        wrong: 0,
        hp: 5,
        maxHp: 5,
        finished: false,
        updatedAt: serverUtcMs + 9500,
      },
      guest: {
        playerId: "guest_maria",
        nick: "MariaVermelha",
        school: "Escola B",
        level: 7,
        score: 0,
        correct: 0,
        wrong: 0,
        hp: 0,
        maxHp: 5,
        finished: false,
        updatedAt: serverUtcMs,
      },
      // Host achou que deu Super Raio em t=9.5s (50->68->86->104 KO) sem saber que Guest já havia acertado em t=1s, 2s, 3s!
      rpgEvents: [
        { id: "host:1", role: "host", seq: 1, isCorrect: true, serverTs: serverUtcMs + 8_000 },
        { id: "host:2", role: "host", seq: 2, isCorrect: true, serverTs: serverUtcMs + 9_000 },
        { id: "host:3", role: "host", seq: 3, isCorrect: true, serverTs: serverUtcMs + 9_500 },
      ],
    };

    // Guest deu KO LEGÍTIMO muito antes (t=1s, 2s, 3s -> 50->32->14->-4 SUPER RAIO, Host HP=0!),
    // mesmo que seu finishedAtServerMs tenha sido carimbado tardiamente em t=10s por atraso de rede!
    const guestRealKo: X1Room = {
      ...structuredClone(baseRoom),
      finishedAt: serverUtcMs + 10_000,
      finishedAtServerMs: serverUtcMs + 10_000,
      blueShare: 0,
      winnerId: "guest_maria",
      host: { ...baseRoom.host, hp: 0, score: 0, correct: 0 },
      guest: { ...baseRoom.guest!, hp: 5, score: 65, correct: 3 },
      rpgEvents: [
        { id: "guest:1", role: "guest", seq: 1, isCorrect: true, serverTs: serverUtcMs + 1_000 },
        { id: "guest:2", role: "guest", seq: 2, isCorrect: true, serverTs: serverUtcMs + 2_000 },
        { id: "guest:3", role: "guest", seq: 3, isCorrect: true, serverTs: serverUtcMs + 3_000 },
      ],
    };

    const mergedFromHost = mergeX1RoomStates(baseRoom, guestRealKo, serverUtcMs + 10_500);
    const mergedFromGuest = mergeX1RoomStates(guestRealKo, baseRoom, serverUtcMs + 10_500);

    // Ambos DEVEM convergir para o KO legítimo do Guest (t=1s..3s), descartando o KO fantasma do Host!
    assert.equal(mergedFromHost.winnerId, "guest_maria");
    assert.equal(mergedFromGuest.winnerId, "guest_maria");
    assert.equal(mergedFromHost.host.hp, 0);
    assert.equal(mergedFromGuest.host.hp, 0);
  });

  it("10. NOVO-04: sanitização anti-cheat bloqueia placar forjado (score: 9999) na Corrida de Pontos", async () => {
    const created = await asDevice(hostDevice, async () => {
      const r = createX1Room({
        host: { playerId: hostDevice.playerId, nick: hostDevice.nick, school: hostDevice.school, level: 7 },
        gameId: "logica",
      });
      await syncX1WithPlayFabCloud(r.code);
      return r;
    });
    await asDevice(guestDevice, () =>
      joinX1RoomAsync({
        code: created.code,
        guest: { playerId: guestDevice.playerId, nick: guestDevice.nick, school: guestDevice.school, level: 7 },
      }),
    );
    await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      await confirmX1HostReady(created.code);
    });
    await asDevice(guestDevice, () => syncX1WithPlayFabCloud(created.code));
    advanceRealTime(X1_COUNTDOWN_DURATION_SEC * 1000 + 100);
    await asDevice(hostDevice, () => startX1MatchAfterCountdown(created.code));
    await asDevice(guestDevice, () => startX1MatchAfterCountdown(created.code));

    // Host joga honestamente: 4 acertos = 60 pts
    await asDevice(hostDevice, async () => {
      updateX1PlayerProgress({
        code: created.code,
        playerId: hostDevice.playerId,
        score: 60,
        correct: 4,
        wrong: 0,
        currentQuestionIdx: 4,
      });
      await new Promise((r) => setTimeout(r, 15));
    });

    // Simula ataque: Guest injeta score=9999 com apenas 2 acertos diretamente na chave GuestState no PlayFab!
    const roomGroup = pf.groups.get(`x1_room_${created.code.toLowerCase()}`)!;
    const currentCloudRoom = JSON.parse(roomGroup.data.get("Room")!.Value) as X1Room;
    roomGroup.data.set("GuestState", {
      LastUpdated: new Date(serverUtcMs).toISOString(),
      Value: JSON.stringify({
        matchInstanceId: currentCloudRoom.matchInstanceId,
        role: "guest",
        side: {
          ...currentCloudRoom.guest!,
          score: 9999,
          correct: 2,
          wrong: 0,
          currentQuestionIdx: 2,
        },
        revision: 999,
        updatedAtServerMs: serverUtcMs,
      }),
    });

    // Host sincroniza da nuvem -> placar forjado do Guest deve ser cravado no teto legítimo (2 * 15 = 30 pts)!
    const hostView = await asDevice(hostDevice, async () => {
      await syncX1WithPlayFabCloud(created.code);
      return getX1Room(created.code)!;
    });
    assert.equal(hostView.guest?.score, 30, "Placar forjado deve ser limitado a correct * 15");
    assert.equal(hostView.host.score, 60);
  });
});

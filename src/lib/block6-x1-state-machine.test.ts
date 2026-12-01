import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { resetOfficialClockForTests } from "./official-time.ts";
import {
  closeX1Room,
  consolidateAndFinishX1ByTimeout,
  createX1Room,
  finishX1RoomByTimeout,
  forfeitX1DisconnectedOpponent,
  forfeitX1Match,
  getX1Room,
  joinX1Room,
  openX1MinadoCard,
  startX1MatchAfterCountdown,
  submitX1RobotClashAnswer,
  timeoutX1MinadoQuestion,
  updateX1PlayerProgress,
} from "./x1-challenge.ts";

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

const HOST = {
  playerId: "host_1",
  nick: "HostUm",
  school: "Raimundo Bezerra",
  level: 6,
};

const GUEST = {
  playerId: "guest_1",
  nick: "GuestUm",
  school: "Agenor Smith",
  level: 6,
};

function setupPlayingRoom(gameId: "logica" | "rpg" | "minado") {
  const created = createX1Room({ host: HOST, gameId });
  const joined = joinX1Room({ code: created.code, guest: GUEST, awaitHostHandshake: false });
  assert.ok(joined.room);
  const started = startX1MatchAfterCountdown(created.code);
  assert.ok(started);
  assert.equal(started.status, "playing");
  return started;
}

describe("Bloco 6 — Arena X1 Online (Máquina de Estados e Sincronização)", () => {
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

  it("A-06: forfeitX1Match ignora sala já finalizada e rejeita chamada de não-participante", () => {
    const room = setupPlayingRoom("logica");

    // Não-participante não pode fechar nem alterar a sala
    const intruderRes = forfeitX1Match(room.code, "intruso_xyz");
    assert.ok(intruderRes);
    assert.equal(intruderRes.status, "playing");
    assert.equal(intruderRes.winnerId, null);
    assert.ok(getX1Room(room.code), "Sala deve permanecer intacta após tentativa de não-participante");

    // Host desiste -> Guest vence por W.O.
    const woRoom = forfeitX1Match(room.code, HOST.playerId);
    assert.ok(woRoom);
    assert.equal(woRoom.status, "finished");
    assert.equal(woRoom.winnerId, GUEST.playerId);

    // Tentativa tardia do oponente não pode sobrescrever vencedor já definido
    const lateForfeit = forfeitX1Match(room.code, GUEST.playerId);
    assert.ok(lateForfeit);
    assert.equal(lateForfeit.winnerId, GUEST.playerId);
    assert.equal(lateForfeit.forfeitByPlayerId, HOST.playerId);
  });

  it("A-06: updateX1PlayerProgress, submitX1RobotClashAnswer e consolidateAndFinishX1ByTimeout validam participante e status", async () => {
    // 1. Score race fora de 'playing' (countdown/waiting) e não-participante
    const waitingRoom = createX1Room({ host: HOST, gameId: "logica" });
    const earlyProg = updateX1PlayerProgress({
      code: waitingRoom.code,
      playerId: HOST.playerId,
      score: 999,
      correct: 10,
      wrong: 0,
    });
    assert.equal(earlyProg?.host.score, 0, "Não deve atualizar progresso fora de status === 'playing'");

    const raceRoom = setupPlayingRoom("logica");
    const intruderProg = updateX1PlayerProgress({
      code: raceRoom.code,
      playerId: "intruso_xyz",
      score: 500,
      correct: 5,
      wrong: 0,
    });
    assert.equal(intruderProg?.guest?.score, 0, "Não-participante não pode mutar lado guest");

    const consIntruder = await consolidateAndFinishX1ByTimeout(raceRoom.code, "intruso_xyz", 0);
    assert.equal(consIntruder?.status, "playing", "Não-participante não pode encerrar partida por timeout");

    // 2. RPG: fora de 'playing' e não-participante
    const waitingRpg = createX1Room({ host: HOST, gameId: "rpg" });
    joinX1Room({ code: waitingRpg.code, guest: GUEST, awaitHostHandshake: true });
    const rpgCountdownAns = submitX1RobotClashAnswer({
      code: waitingRpg.code,
      playerId: HOST.playerId,
      isCorrect: true,
    });
    assert.equal(rpgCountdownAns.room?.host.score, 0, "RPG não deve aceitar resposta em countdown");

    const rpgRoom = setupPlayingRoom("rpg");
    const rpgIntruder = submitX1RobotClashAnswer({
      code: rpgRoom.code,
      playerId: "intruso_xyz",
      isCorrect: true,
    });
    assert.equal(rpgIntruder.room?.guest?.score, 0, "Não-participante não pode responder pelo guest no RPG");
  });

  it("A-06: timeoutX1MinadoQuestion rejeita estouro prematuro (<20s) e aplica penalidade após expiração real", () => {
    const room = setupPlayingRoom("minado");
    const qCard = room.minadoState?.board.find((c) => c.kind !== "bonus");
    assert.ok(qCard, "Tabuleiro Minado deve possuir ao menos uma carta de questão");

    const openerId = room.minadoState!.currentTurnPlayerId;
    const expectedNextId = openerId === HOST.playerId ? GUEST.playerId : HOST.playerId;

    const opened = openX1MinadoCard({
      code: room.code,
      playerId: openerId,
      cardId: qCard.id,
    });
    assert.ok(opened.room?.minadoState?.activeQuestion);

    // Tentativa prematura logo após abrir a carta não deve penalizar nem fechar a pergunta
    const premature = timeoutX1MinadoQuestion(room.code);
    assert.ok(premature.room?.minadoState?.activeQuestion, "Questão não pode expirar antes dos 20s");
    assert.equal(premature.room?.host.wrong, 0);
    assert.equal(premature.room?.guest?.wrong, 0);

    // Simula passagem real > 20s
    const realDateNow = Date.now;
    try {
      Date.now = () => realDateNow() + 25_000;
      const expired = timeoutX1MinadoQuestion(room.code);
      assert.equal(expired.room?.minadoState?.activeQuestion, null);
      const penalizedSide = openerId === HOST.playerId ? expired.room?.host : expired.room?.guest;
      assert.equal(penalizedSide?.wrong, 1);
      assert.equal(expired.room?.minadoState?.currentTurnPlayerId, expectedNextId);
    } finally {
      Date.now = realDateNow;
    }
  });

  it("A-06: todos os caminhos de término preenchem finishedAtServerMs e autoCloseAtServerMs", () => {
    // Caminho 1: finishX1RoomByTimeout
    const rTimeout = setupPlayingRoom("logica");
    const doneTimeout = finishX1RoomByTimeout(rTimeout.code);
    assert.ok(doneTimeout?.finishedAtServerMs);
    assert.ok(doneTimeout?.autoCloseAtServerMs);

    // Caminho 2: updateX1PlayerProgress (ambos terminam)
    const rProgress = setupPlayingRoom("logica");
    updateX1PlayerProgress({
      code: rProgress.code,
      playerId: HOST.playerId,
      score: 45,
      correct: 3,
      wrong: 0,
      finished: true,
    });
    const doneProgress = updateX1PlayerProgress({
      code: rProgress.code,
      playerId: GUEST.playerId,
      score: 30,
      correct: 2,
      wrong: 0,
      finished: true,
    });
    assert.equal(doneProgress?.status, "finished");
    assert.ok(doneProgress?.finishedAtServerMs);
    assert.ok(doneProgress?.autoCloseAtServerMs);

    // Caminho 3: forfeitX1Match
    const rForfeit = setupPlayingRoom("logica");
    const doneForfeit = forfeitX1Match(rForfeit.code, HOST.playerId);
    assert.ok(doneForfeit?.finishedAtServerMs);
    assert.ok(doneForfeit?.autoCloseAtServerMs);

    // Caminho 4: submitX1RobotClashAnswer até KO
    const rRpg = setupPlayingRoom("rpg");
    let latest = rRpg;
    for (let i = 0; i < 30 && latest.status !== "finished"; i++) {
      const res = submitX1RobotClashAnswer({
        code: rRpg.code,
        playerId: HOST.playerId,
        isCorrect: true,
      });
      if (res.room) latest = res.room;
    }
    assert.equal(latest.status, "finished");
    assert.ok(latest.finishedAtServerMs);
    assert.ok(latest.autoCloseAtServerMs);
  });

  it("A-06: closeX1Room limpa localOppObservedAt impedindo falso W.O. com relógio avançado", () => {
    const room = setupPlayingRoom("logica");
    const realDateNow = Date.now;
    const t0 = realDateNow();
    try {
      // Simula observação inicial após 50s de partida (ancora localOppObservedAt)
      Date.now = () => t0 + 50_000;
      const firstCheck = forfeitX1DisconnectedOpponent(room.code, HOST.playerId, 45_000);
      assert.equal(firstCheck, null);

      // Fecha a sala e valida que o registro observado é limpo
      closeX1Room(room.code);

      // Mesmo se uma nova consulta ocorrer muito depois, sem sala ativa / sem novo baseline não dispara W.O. falso
      Date.now = () => t0 + 200_000;
      const room2 = setupPlayingRoom("logica");
      // Como o código foi fechado e novo baseline deve ser criado para room2,
      // forfeitX1DisconnectedOpponent ancora em `now` e retorna null na primeira checagem
      Date.now = () => t0 + 250_000;
      const freshCheck = forfeitX1DisconnectedOpponent(room2.code, HOST.playerId, 45_000);
      assert.equal(freshCheck, null);
    } finally {
      Date.now = realDateNow;
    }
  });
});

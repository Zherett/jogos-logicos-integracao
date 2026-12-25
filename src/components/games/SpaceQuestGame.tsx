import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Rocket,
  Flame,
  Target,
  Shield,
  Heart,
  Hourglass,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { useRoundClock, formatTime } from "@/lib/use-countdown";
import { GameTopBar } from "./GameTopBar";
import { ResultPanel } from "./ResultPanel";
import { Countdown } from "./Countdown";
import { updateBest, saveLastMatch, loadLastMatch, type LastMatch } from "@/lib/game-storage";
import {
  generateSpaceQuestQuestion,
  generateDoubleWaveQuestions,
  resolveAnswer,
  resolveFloorCollision,
  selectBestTargetId,
  getStageFallDurationSeconds,
  FLOOR_COLLISION_PENALTY,
  WRONG_ANSWER_PENALTY,
  AURA_CONFIGS,
  STARTING_LIVES,
  RECOVER_LIFE_CHANCE,
  DOUBLE_WAVE_CHANCE,
  SLOW_MOTION_DURATION_MS,
  SLOW_MOTION_COOLDOWN_MS,
  SLOW_MOTION_SPEED_MULT,
  AMPULHETA_COMBO_REQ,
  SHIELD_COMBO_REQ,
  SHIELD_COOLDOWN_MS,
  SPECIAL_AURA_COOLDOWN_QUESTIONS,
  type SpaceQuestQuestion,
  type AuraType,
} from "@/lib/space-quest-content";
import {
  playCorrect,
  playWrong,
  playTone,
  playVictory,
  playLaserShoot,
  playSpaceQuestWrong,
  playBarrierBreach,
  startHourglassTicking,
  stopHourglassTicking,
} from "@/lib/sound";
import { usePlayerAuth } from "@/lib/player-auth";
import type { SpaceQuestMedalId } from "@/lib/playfab";
import { updateActiveGameLevel } from "@/lib/presence";
import type { GameComponentProps } from "@/lib/game-registry";

interface ActiveFallingQuestion {
  instanceId: string;
  data: SpaceQuestQuestion;
  laneXPercent: number;
  yPercent: number;
  speedYPerSec: number;
  hasFallen: boolean;
  isDestroying?: boolean;
  destroyingStartedAt?: number;
}

interface ExplosionParticle {
  id: string;
  dx: number;
  dy: number;
  size: number;
  color: string;
}

interface ExplosionEvent {
  id: string;
  xPercent: number;
  yPercent: number;
  particles: ExplosionParticle[];
}

interface SafeBoundaryProps {
  children: React.ReactNode;
  getFallbackStats: () => {
    score: number;
    correct: number;
    wrong: number;
    level: number;
    isRanked?: boolean;
  };
  onReplay: () => void;
  onExit: () => void;
}

interface SafeBoundaryState {
  hasError: boolean;
}

class SpaceQuestSafeBoundary extends React.Component<SafeBoundaryProps, SafeBoundaryState> {
  constructor(props: SafeBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): SafeBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("SpaceQuestSafeBoundary recuperou transição de tela:", error);
  }

  render() {
    if (this.state.hasError) {
      const stats = this.props.getFallbackStats();
      return (
        <div translate="no" className="notranslate space-y-4">
          <GameTopBar
            title="Space Quest"
            onExit={this.props.onExit}
            rightElement={
              <div className="rounded-xl border border-sky-500/30 bg-slate-900/80 px-3 py-1 flex items-center gap-2 shadow-xs">
                <Rocket className="h-4 w-4 text-sky-400" />
                <span className="text-xs font-black text-sky-200">{`Fase ${stats.level}`}</span>
              </div>
            }
          />
          <ResultPanel
            score={Math.max(0, stats.score)}
            correct={stats.correct}
            wrong={stats.wrong}
            level={stats.level}
            gameId="spacequest"
            mode={stats.isRanked ? "torneio_semanal" : "padrao"}
            onReplay={() => {
              this.setState({ hasError: false });
              this.props.onReplay();
            }}
            onMenu={this.props.onExit}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export function SpaceQuestGame({ onExit, onStatsChange, isRanked }: GameComponentProps) {
  const [phase, setPhase] = useState<"countdown" | "playing" | "gameover">("countdown");
  const [gameOverReason, setGameOverReason] = useState<"timeout" | "no_lives" | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [floorCollisions, setFloorCollisions] = useState(0);
  const [level, setLevel] = useState(1);
  const [fallingItems, setFallingItems] = useState<ActiveFallingQuestion[]>([]);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);

  // Sistema de Vidas (5 vidas iniciais)
  const [lives, setLives] = useState(STARTING_LIVES);

  // Escudo / Blindagem (10 acertos seguidos, 10s cooldown)
  const [shieldProgress, setShieldProgress] = useState(0);
  const [hasShield, setHasShield] = useState(false);
  const [shieldCooldownEndsAt, setShieldCooldownEndsAt] = useState<number | null>(null);
  const [shieldActivationsCount, setShieldActivationsCount] = useState(0);

  // Ampulheta / Dilatação Temporal (5 acertos seguidos, 10s lentidão, 5s cooldown vermelho)
  const [hourglassProgress, setHourglassProgress] = useState(0);
  const [hourglassActiveEndsAt, setHourglassActiveEndsAt] = useState<number | null>(null);
  const [hourglassCooldownEndsAt, setHourglassCooldownEndsAt] = useState<number | null>(null);
  const [hourglassActivationsCount, setHourglassActivationsCount] = useState(0);

  // Efeitos visuais: Laser animado e Explosões procedurais de partículas
  const [laserEffect, setLaserEffect] = useState<{
    targetX: number;
    targetY: number;
    color: string;
    isCorrect: boolean;
  } | null>(null);
  const [explosions, setExplosions] = useState<ExplosionEvent[]>([]);

  // Banners & Notificações
  const [notificationBanner, setNotificationBanner] = useState<string | null>(null);
  const [lastMatch, setLastMatch] = useState<LastMatch | null>(null);

  const auth = usePlayerAuth();
  const authRef = useRef(auth);
  authRef.current = auth;

  useEffect(() => {
    if (phase === "playing") {
      updateActiveGameLevel(level);
    }
  }, [phase, level]);

  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  const gameAreaRef = useRef<HTMLDivElement>(null);
  const lastSpawnTimeRef = useRef<number>(Date.now());
  const requestRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const lastTimestampUpdateRef = useRef<number>(0);

  // Refs sincronizadas para leitura pura e atômica no loop de física e callbacks
  const phaseRef = useRef<"countdown" | "playing" | "gameover">("countdown");
  const finishedRef = useRef<boolean>(false);
  const matchRecordedRef = useRef<boolean>(false);
  const fallingItemsRef = useRef<ActiveFallingQuestion[]>([]);
  const activeTargetIdRef = useRef<string | null>(null);
  const scoreRef = useRef<number>(0);
  const comboRef = useRef<number>(0);
  const correctCountRef = useRef<number>(0);
  const wrongCountRef = useRef<number>(0);
  const levelRef = useRef<number>(1);
  const livesRef = useRef<number>(STARTING_LIVES);
  const hasShieldRef = useRef<boolean>(false);
  const shieldProgressRef = useRef<number>(0);
  const shieldCooldownEndsAtRef = useRef<number | null>(null);
  const shieldActivationsCountRef = useRef<number>(0);
  const hourglassProgressRef = useRef<number>(0);
  const hourglassActiveEndsAtRef = useRef<number | null>(null);
  const hourglassCooldownEndsAtRef = useRef<number | null>(null);
  const hourglassActivationsCountRef = useRef<number>(0);

  // Gerenciamento centralizado de timeouts para evitar disparos fantasmas após restart/unmount
  const timeoutsRef = useRef<number[]>([]);
  const bannerTimeoutRef = useRef<number | null>(null);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      if (finishedRef.current || phaseRef.current !== "playing") return;
      fn();
    }, delayMs);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
    if (bannerTimeoutRef.current !== null) {
      window.clearTimeout(bannerTimeoutRef.current);
      bannerTimeoutRef.current = null;
    }
  }, []);

  const showBanner = useCallback((message: string, durationMs = 2500) => {
    if (finishedRef.current || phaseRef.current !== "playing") return;
    if (bannerTimeoutRef.current !== null) {
      window.clearTimeout(bannerTimeoutRef.current);
    }
    setNotificationBanner(message);
    bannerTimeoutRef.current = window.setTimeout(() => {
      if (finishedRef.current || phaseRef.current !== "playing") return;
      setNotificationBanner(null);
      bannerTimeoutRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimeouts();
      stopHourglassTicking();
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [clearAllTimeouts]);

  // Rastreamento estrito de auras especiais: cooldown de 5 questões e limite de 1 por tipo na partida
  const questionsSinceSpecialAuraRef = useRef<number>(10);
  const spawnedAurasThisMatchRef = useRef<Set<AuraType>>(new Set());

  // Refs de desempenho (60 FPS na GPU via translate3d sem setFallingItems a cada frame) e anti-brute-force
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const itemNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const errorCooldownUntilRef = useRef<number>(0);
  const [errorCooldown, setErrorCooldown] = useState(false);
  const laserSeqRef = useRef<number>(0);

  // Rastreamento de tempo atual para animação suave dos anéis de recarga/ampulheta
  const [nowTimestamp, setNowTimestamp] = useState(Date.now());

  // Load last match stats
  useEffect(() => {
    setLastMatch(loadLastMatch("spacequest"));
  }, []);

  // Encerramento imediato e total da partida quando o contador zera ou vidas chegam a 0:
  // Desativa imediatamente todos os loops, sons, elementos em queda e efeitos antes de exibir o resultado
  const finishGame = useCallback(
    (reason: "timeout" | "no_lives" = "timeout") => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      phaseRef.current = "gameover";

      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
        requestRef.current = null;
      }
      clearAllTimeouts();
      stopHourglassTicking();

      // Limpa todas as referências e estados ativos do jogo para que nada continue ativo no DOM
      fallingItemsRef.current = [];
      activeTargetIdRef.current = null;
      hasShieldRef.current = false;
      shieldProgressRef.current = 0;
      shieldCooldownEndsAtRef.current = null;
      hourglassProgressRef.current = 0;
      hourglassActiveEndsAtRef.current = null;
      hourglassCooldownEndsAtRef.current = null;

      setFallingItems([]);
      setActiveTargetId(null);
      setHasShield(false);
      setShieldProgress(0);
      setShieldCooldownEndsAt(null);
      setHourglassProgress(0);
      setHourglassActiveEndsAt(null);
      setHourglassCooldownEndsAt(null);
      setLaserEffect(null);
      setExplosions([]);
      setNotificationBanner(null);
      setGameOverReason(reason);
      setPhase("gameover");
    },
    [clearAllTimeouts],
  );

  // Contabilização segura dos dados da partida após a transição para "gameover"
  // (padrão utilizado pelos demais jogos para evitar cascata síncrona durante o tick do timer)
  useEffect(() => {
    if (phase !== "gameover" || matchRecordedRef.current) return;
    matchRecordedRef.current = true;

    stopHourglassTicking();
    try {
      playVictory();
    } catch {
      // Ignora falha de áudio se navegador bloquear
    }

    const finalScore = Math.max(0, scoreRef.current);
    const finalLevel = levelRef.current;

    try {
      updateBest("spacequest", finalScore, finalLevel);
      const lastM: LastMatch = {
        score: finalScore,
        correct: correctCountRef.current,
        wrong: wrongCountRef.current,
        level: finalLevel,
        at: Date.now(),
        mode: isRanked ? "torneio_semanal" : "padrao",
      };
      saveLastMatch("spacequest", lastM);
      setLastMatch(lastM);
    } catch (err) {
      console.error("[SpaceQuest] Falha ao salvar estatísticas locais da partida:", err);
    }

    try {
      onStatsChangeRef.current?.();
    } catch (err) {
      console.error("[SpaceQuest] Falha ao notificar atualização de estatísticas:", err);
    }

    // Conquista Platina: "Piloto Purista" (exige participação consistente: >=15 acertos e <=2 erros, sem escudo/ampulheta)
    if (
      gameOverReason !== "no_lives" &&
      livesRef.current > 1 &&
      hourglassActivationsCountRef.current === 0 &&
      shieldActivationsCountRef.current === 0 &&
      correctCountRef.current >= 15 &&
      wrongCountRef.current <= 2 &&
      finalScore > 0
    ) {
      try {
        if (authRef.current.awardSpaceQuestMedal) {
          void Promise.resolve(authRef.current.awardSpaceQuestMedal("sq_purist_pilot")).catch(
            () => {},
          );
        }
      } catch {
        // Ignora erro na concessão assíncrona
      }
    }
  }, [phase, isRanked, gameOverReason]);

  // Clock padronizado: 1 minuto (60s base), +3s por acerto, máx 90s
  // O próprio callback onEnd do useRoundClock dispara finishGame("timeout") exatamente quando o tempo zera,
  // evitando encerramento instantâneo (0.0s) por estado residual no replay.
  const clock = useRoundClock(
    60,
    phase === "playing",
    () => finishGame("timeout"),
    3,
    30,
  );

  // Background stars generation (deterministic static positions)
  const stars = useRef(
    Array.from({ length: 70 }, (_, i) => ({
      id: i,
      x: (i * 17) % 100,
      y: (i * 23) % 100,
      size: (i % 3) + 1.2,
      opacity: ((i % 5) + 4) / 10,
      blinkDelay: (i % 7) * 0.4,
    })),
  ).current;

  // Level progression derived from score
  useEffect(() => {
    if (phase !== "playing" || finishedRef.current) return;
    const nextLevel = Math.min(5, Math.floor(score / 70) + 1);
    if (nextLevel > levelRef.current) {
      levelRef.current = nextLevel;
      setLevel(nextLevel);
      playTone(720, 0.2, "sine", 0.08);
    }
  }, [score, phase]);

  // Start Playing transition from Countdown: Immediately spawn first question
  const handleStartPlaying = useCallback(() => {
    if (phaseRef.current !== "countdown") return;

    finishedRef.current = false;
    matchRecordedRef.current = false;
    phaseRef.current = "playing";
    questionsSinceSpecialAuraRef.current = 10;
    spawnedAurasThisMatchRef.current = new Set();

    const allowSpecial = questionsSinceSpecialAuraRef.current >= SPECIAL_AURA_COOLDOWN_QUESTIONS;
    const qData = generateSpaceQuestQuestion(1, {
      allowSpecial,
      excludedAuras: spawnedAurasThisMatchRef.current,
    });
    if (qData.aura !== "normal") {
      questionsSinceSpecialAuraRef.current = 0;
      spawnedAurasThisMatchRef.current.add(qData.aura);
    } else {
      questionsSinceSpecialAuraRef.current += 1;
    }

    const duration = getStageFallDurationSeconds(1, qData.difficulty);
    const firstItem: ActiveFallingQuestion = {
      instanceId: `item_${Date.now()}_first`,
      data: qData,
      laneXPercent: 50,
      yPercent: 2,
      speedYPerSec: 100 / duration,
      hasFallen: false,
    };

    fallingItemsRef.current = [firstItem];
    activeTargetIdRef.current = firstItem.instanceId;
    setFallingItems([firstItem]);
    setActiveTargetId(firstItem.instanceId);
    lastSpawnTimeRef.current = Date.now();
    lastFrameTimeRef.current = performance.now();
    setPhase("playing");
  }, []);

  // Main game animation & physics loop (Estável: não reinicia ao pontuar ou perder vida)
  useEffect(() => {
    if (phase !== "playing") return;

    lastFrameTimeRef.current = performance.now();

    const loop = (time: number) => {
      if (phaseRef.current !== "playing" || finishedRef.current) return;

      const now = Date.now();

      // Atualiza nowTimestamp e limpa refs/estados expirados para evitar congelamento ou tic-tac infinito
      const hActiveEnd = hourglassActiveEndsAtRef.current;
      const hCoolEnd = hourglassCooldownEndsAtRef.current;
      const sCoolEnd = shieldCooldownEndsAtRef.current;
      let expiredTimer = false;
      if (hActiveEnd !== null && now >= hActiveEnd) {
        hourglassActiveEndsAtRef.current = null;
        setHourglassActiveEndsAt(null);
        expiredTimer = true;
      }
      if (hCoolEnd !== null && now >= hCoolEnd) {
        hourglassCooldownEndsAtRef.current = null;
        setHourglassCooldownEndsAt(null);
        expiredTimer = true;
      }
      if (sCoolEnd !== null && now >= sCoolEnd) {
        shieldCooldownEndsAtRef.current = null;
        setShieldCooldownEndsAt(null);
        expiredTimer = true;
      }
      const hasActiveTimers =
        (hourglassActiveEndsAtRef.current !== null && now < hourglassActiveEndsAtRef.current + 250) ||
        (hourglassCooldownEndsAtRef.current !== null && now < hourglassCooldownEndsAtRef.current + 250) ||
        (shieldCooldownEndsAtRef.current !== null && now < shieldCooldownEndsAtRef.current + 250);

      if (expiredTimer || (hasActiveTimers && now - lastTimestampUpdateRef.current >= 100)) {
        lastTimestampUpdateRef.current = now;
        setNowTimestamp(now);
      }

      // Efeito da ampulheta: se ativa, velocidade cai 50%
      const activeHourglassEnd = hourglassActiveEndsAtRef.current;
      const isSlowMotion = activeHourglassEnd !== null && now < activeHourglassEnd;
      const speedFactor = isSlowMotion ? SLOW_MOTION_SPEED_MULT : 1.0;

      const rawDt = (time - lastFrameTimeRef.current) / 1000;
      const dt = Math.max(0, Math.min(0.08, rawDt)) * speedFactor;
      lastFrameTimeRef.current = time;

      const currentLevel = levelRef.current;
      const maxConcurrent = 2;
      const spawnInterval = Math.max(2200, 4200 - currentLevel * 400);

      // Remove automaticamente itens em destruição que já passaram de 180ms (impede travamento de slots)
      const prevLen = fallingItemsRef.current.length;
      let updated = fallingItemsRef.current.filter(
        (it) => !it.isDestroying || now - (it.destroyingStartedAt ?? now) <= 180,
      );
      let listStructureChanged = updated.length !== prevLen;

      // Conta apenas questões ativas (não explodindo) para liberar o spawn imediatamente após acerto
      const activeNonDestroying = updated.filter((it) => !it.isDestroying);

      // 1. Spawning com chance de 5% de onda dupla quando houver espaço
      if (
        activeNonDestroying.length < maxConcurrent &&
        (activeNonDestroying.length === 0 || now - lastSpawnTimeRef.current > spawnInterval)
      ) {
        lastSpawnTimeRef.current = now;
        listStructureChanged = true;

        const allowSpecial =
          questionsSinceSpecialAuraRef.current >= SPECIAL_AURA_COOLDOWN_QUESTIONS;

        if (activeNonDestroying.length === 0 && Math.random() < DOUBLE_WAVE_CHANCE) {
          // Onda Dupla: 2 questões de dificuldades distintas em pistas opostas (24% e 76%)
          const [q1, q2] = generateDoubleWaveQuestions(currentLevel, {
            allowSpecial,
            excludedAuras: spawnedAurasThisMatchRef.current,
          });
          const specialInWave =
            q1.aura !== "normal" ? q1.aura : q2.aura !== "normal" ? q2.aura : null;
          if (specialInWave) {
            questionsSinceSpecialAuraRef.current = 0;
            spawnedAurasThisMatchRef.current.add(specialInWave);
          } else {
            questionsSinceSpecialAuraRef.current += 2;
          }

          const dur1 = getStageFallDurationSeconds(currentLevel, q1.difficulty);
          const dur2 = getStageFallDurationSeconds(currentLevel, q2.difficulty);

          updated = [
            ...updated,
            {
              instanceId: `item_${now}_w1`,
              data: q1,
              laneXPercent: 24,
              yPercent: 0,
              speedYPerSec: 100 / dur1,
              hasFallen: false,
            },
            {
              instanceId: `item_${now}_w2`,
              data: q2,
              laneXPercent: 76,
              yPercent: 0,
              speedYPerSec: 100 / dur2,
              hasFallen: false,
            },
          ];
        } else {
          // Questão Única: posiciona na pista oposta à questão ativa existente para não sobrepor
          const qData = generateSpaceQuestQuestion(currentLevel, {
            allowSpecial,
            excludedAuras: spawnedAurasThisMatchRef.current,
          });
          if (qData.aura !== "normal") {
            questionsSinceSpecialAuraRef.current = 0;
            spawnedAurasThisMatchRef.current.add(qData.aura);
          } else {
            questionsSinceSpecialAuraRef.current += 1;
          }

          const duration = getStageFallDurationSeconds(currentLevel, qData.difficulty);
          const speedY = 100 / duration;

          let chosenLane = 50;
          if (activeNonDestroying.length === 1) {
            const existingLane = activeNonDestroying[0].laneXPercent;
            chosenLane = existingLane < 50 ? 76 : 24;
          } else {
            const possibleLanes = [24, 50, 76];
            chosenLane = possibleLanes[Math.floor(Math.random() * possibleLanes.length)];
          }

          updated = [
            ...updated,
            {
              instanceId: `item_${now}_${Math.random().toString(36).slice(2, 6)}`,
              data: qData,
              laneXPercent: chosenLane,
              yPercent: 0,
              speedYPerSec: speedY,
              hasFallen: false,
            },
          ];
        }
      }

      // 2. Mover questões para baixo in-place + atualizar GPU via translate3d sem re-render React a 60 FPS
      let floorHits = 0;
      const nextList: ActiveFallingQuestion[] = [];
      const trackHeight = trackAreaRef.current?.clientHeight ?? 0;

      for (const item of updated) {
        if (item.isDestroying) {
          nextList.push(item);
          continue;
        }

        const nextY = item.yPercent + item.speedYPerSec * dt;

        if (nextY >= 88) {
          floorHits++;
          listStructureChanged = true;
        } else {
          item.yPercent = nextY;
          nextList.push(item);
          const node = itemNodesRef.current.get(item.instanceId);
          if (node && trackHeight > 0) {
            const yPx = (nextY / 100) * trackHeight;
            const isCenter = item.laneXPercent >= 40 && item.laneXPercent <= 60;
            node.style.transform = `translate3d(${isCenter ? "-50%" : "0px"}, ${yPx.toFixed(1)}px, 0)`;
          }
        }
      }

      // 3. Processamento atômico de impacto com a Barreira Estelar (fora de updaters de estado)
      if (floorHits > 0) {
        const collision = resolveFloorCollision({
          floorHits,
          currentLives: livesRef.current,
          currentScore: scoreRef.current,
          hasShield: hasShieldRef.current,
        });

        // Colisão na barreira reseta o combo, o progresso da ampulheta e do escudo
        comboRef.current = collision.nextCombo;
        setCombo(collision.nextCombo);
        hourglassProgressRef.current = 0;
        setHourglassProgress(0);
        shieldProgressRef.current = 0;
        setShieldProgress(0);

        if (collision.shieldConsumed) {
          hasShieldRef.current = false;
          setHasShield(false);
          // Cooldown do escudo começa no CONSUMO do escudo (não na ativação)
          const sCooldownEnds = now + SHIELD_COOLDOWN_MS;
          shieldCooldownEndsAtRef.current = sCooldownEnds;
          setShieldCooldownEndsAt(sCooldownEnds);
          setNowTimestamp(now);
          playTone(440, 0.25, "square", 0.08);
          showBanner("🛡️ Escudo de Blindagem absorveu o impacto!", 2500);
        }

        if (collision.livesLost > 0) {
          playBarrierBreach();

          scoreRef.current = collision.nextScore;
          setScore(collision.nextScore);

          wrongCountRef.current += collision.livesLost;
          setWrongCount(wrongCountRef.current);

          setFloorCollisions((f) => f + collision.livesLost);

          livesRef.current = collision.nextLives;
          setLives(collision.nextLives);

          if (collision.isGameOver) {
            finishGame("no_lives");
            return;
          }
        }
      }

      // 4. Sincroniza estado React APENAS quando itens nascem, colidem ou são removidos (elimina 60 re-renders/s!)
      fallingItemsRef.current = nextList;
      if (listStructureChanged) {
        setFallingItems([...nextList]);
      }

      const nextTargetId = selectBestTargetId(nextList, activeTargetIdRef.current);
      if (nextTargetId !== activeTargetIdRef.current) {
        activeTargetIdRef.current = nextTargetId;
        setActiveTargetId(nextTargetId);
      }

      requestRef.current = requestAnimationFrame(loop);
    };

    requestRef.current = requestAnimationFrame(loop);

    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
        requestRef.current = null;
      }
    };
  }, [phase, finishGame, showBanner]);

  // Submit answer handler
  const handleAnswer = useCallback(
    (selectedOption: string) => {
      if (phaseRef.current !== "playing" || finishedRef.current) return;
      const now = Date.now();
      // Cooldown anti-brute-force após resposta errada (impede spam lucrativo de V/F ou 1-4)
      if (now < errorCooldownUntilRef.current) return;

      const currentTargetId = activeTargetIdRef.current;
      if (!currentTargetId) return;

      const targetItem = fallingItemsRef.current.find(
        (it) => it.instanceId === currentTargetId,
      );
      // Blindagem atômica: se encostou na barreira ou já está explodindo, não responde
      if (
        !targetItem ||
        targetItem.yPercent >= 88 ||
        targetItem.hasFallen ||
        targetItem.isDestroying
      ) {
        return;
      }

      const res = resolveAnswer(targetItem.data, selectedOption, comboRef.current);

      if (res.isCorrect) {
        // Disparo do feixe laser animado até o alvo + som blaster laser
        playLaserShoot();
        const auraCfg = AURA_CONFIGS[targetItem.data.aura];
        const laserSeq = ++laserSeqRef.current;
        setLaserEffect({
          targetX: targetItem.laneXPercent,
          targetY: targetItem.yPercent,
          color: auraCfg.glowColor,
          isCorrect: true,
        });

        // Marca a questão como em processo de destruição com timestamp e já troca a mira para a próxima
        const markedList = fallingItemsRef.current.map((it) =>
          it.instanceId === currentTargetId
            ? { ...it, isDestroying: true, destroyingStartedAt: now }
            : it,
        );
        fallingItemsRef.current = markedList;
        setFallingItems(markedList);

        const nextTargetId = selectBestTargetId(markedList, null);
        activeTargetIdRef.current = nextTargetId;
        setActiveTargetId(nextTargetId);

        // Pontuação e tempo bônus (+3s no relógio padrão)
        playCorrect();
        const nextScore = scoreRef.current + res.scoreDelta;
        scoreRef.current = nextScore;
        setScore(nextScore);

        const nextCorrect = correctCountRef.current + 1;
        correctCountRef.current = nextCorrect;
        setCorrectCount(nextCorrect);

        comboRef.current = res.newCombo;
        setCombo(res.newCombo);
        setMaxCombo((m) => Math.max(m, res.newCombo));
        if (!isRanked) clock.addBonus(3);

        // 1. Mecânica de "Sorte Divina": 10% de chance de restaurar vida com 1 coração
        if (livesRef.current === 1 && Math.random() < RECOVER_LIFE_CHANCE) {
          livesRef.current = 2;
          setLives(2);
          playTone(660, 0.3, "sine", 0.15);
          showBanner("❤️ Sorte Divina! Vida Recuperada (+1 Coração)!", 3000);
          if (authRef.current.awardSpaceQuestMedal) {
            void authRef.current.awardSpaceQuestMedal("sq_divine_luck");
          }
        }

        // 2. Mecânica da Ampulheta: 5 acertos seguidos
        const isHourglassActive =
          hourglassActiveEndsAtRef.current !== null && now < hourglassActiveEndsAtRef.current;
        const isHourglassCooldown =
          hourglassCooldownEndsAtRef.current !== null && now < hourglassCooldownEndsAtRef.current;

        if (!isHourglassActive && !isHourglassCooldown) {
          const nextHProg = hourglassProgressRef.current + 1;
          if (nextHProg >= AMPULHETA_COMBO_REQ) {
            const endsAt = now + SLOW_MOTION_DURATION_MS;
            const cooldownEnds = endsAt + SLOW_MOTION_COOLDOWN_MS;
            hourglassActiveEndsAtRef.current = endsAt;
            hourglassCooldownEndsAtRef.current = cooldownEnds;
            hourglassProgressRef.current = 0;
            setNowTimestamp(now);
            setHourglassActiveEndsAt(endsAt);
            setHourglassCooldownEndsAt(cooldownEnds);
            setHourglassProgress(0);

            const nextCnt = hourglassActivationsCountRef.current + 1;
            hourglassActivationsCountRef.current = nextCnt;
            setHourglassActivationsCount(nextCnt);
            if (nextCnt >= 3 && authRef.current.awardSpaceQuestMedal) {
              void authRef.current.awardSpaceQuestMedal("sq_hourglass_3x");
            }

            playTone(520, 0.35, "sine", 0.1);
            showBanner("⏳ Dilatação Temporal Ativada: Questões 50% Mais Lentas!", 2500);
          } else {
            hourglassProgressRef.current = nextHProg;
            setHourglassProgress(nextHProg);
          }
        }

        // 3. Mecânica do Escudo: 10 acertos seguidos
        const isShieldCooldown =
          shieldCooldownEndsAtRef.current !== null && now < shieldCooldownEndsAtRef.current;

        if (!hasShieldRef.current && !isShieldCooldown) {
          const nextSProg = shieldProgressRef.current + 1;
          if (nextSProg >= SHIELD_COMBO_REQ) {
            hasShieldRef.current = true;
            shieldProgressRef.current = 0;
            setNowTimestamp(now);
            setHasShield(true);
            setShieldProgress(0);

            const nextCnt = shieldActivationsCountRef.current + 1;
            shieldActivationsCountRef.current = nextCnt;
            setShieldActivationsCount(nextCnt);
            if (nextCnt >= 2 && authRef.current.awardSpaceQuestMedal) {
              void authRef.current.awardSpaceQuestMedal("sq_shield_2x");
            }

            playTone(780, 0.3, "triangle", 0.12);
            showBanner("🛡️ Blindagem de Vida Ativada! Próximo impacto neutralizado!", 2500);
          } else {
            shieldProgressRef.current = nextSProg;
            setShieldProgress(nextSProg);
          }
        }

        // Concessão de medalhas de aura especiais
        if (res.unlockedMedalId && authRef.current.awardSpaceQuestMedal) {
          void authRef.current.awardSpaceQuestMedal(res.unlockedMedalId as SpaceQuestMedalId);
          showBanner(
            `Medalha Desbloqueada: ${AURA_CONFIGS[targetItem.data.aura].medalTitle}! 🎖️`,
            3000,
          );
        }

        // Impacto do laser e explosão procedural de partículas
        scheduleTimeout(() => {
          if (laserSeqRef.current === laserSeq) {
            setLaserEffect(null);
          }

          const particleCount = 14;
          const particles: ExplosionParticle[] = Array.from({ length: particleCount }).map(
            (_, i) => {
              const angle = (i / particleCount) * 2 * Math.PI + (Math.random() * 0.4 - 0.2);
              const dist = 26 + Math.random() * 32;
              return {
                id: `part_${i}`,
                dx: Math.cos(angle) * dist,
                dy: Math.sin(angle) * dist,
                size: 2.5 + Math.random() * 4,
                color: auraCfg.glowColor,
              };
            },
          );

          const expEvent: ExplosionEvent = {
            id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            xPercent: targetItem.laneXPercent,
            yPercent: targetItem.yPercent,
            particles,
          };

          setExplosions((prev) => [...prev, expEvent]);

          // Remove a questão do jogo exatamente no impacto
          const filtered = fallingItemsRef.current.filter(
            (it) => it.instanceId !== targetItem.instanceId,
          );
          fallingItemsRef.current = filtered;
          setFallingItems(filtered);

          // Limpa a explosão após a animação de dispersão de 350ms
          scheduleTimeout(() => {
            setExplosions((prev) => prev.filter((e) => e.id !== expEvent.id));
          }, 360);
        }, 120);
      } else {
        // Resposta Incorreta: Dispara laser vermelho + cooldown anti-brute-force (750ms) + avanço de queda (+15%)
        playLaserShoot();
        playSpaceQuestWrong();
        errorCooldownUntilRef.current = now + 750;
        setErrorCooldown(true);
        scheduleTimeout(() => setErrorCooldown(false), 750);

        // Avança a questão errada na direção da barreira (impede brute-force sem risco de vida)
        targetItem.yPercent = Math.min(87, targetItem.yPercent + 15);
        const node = itemNodesRef.current.get(targetItem.instanceId);
        const trackHeight = trackAreaRef.current?.clientHeight ?? 0;
        if (node && trackHeight > 0) {
          const yPx = (targetItem.yPercent / 100) * trackHeight;
          const isCenter = targetItem.laneXPercent >= 40 && targetItem.laneXPercent <= 60;
          node.style.transform = `translate3d(${isCenter ? "-50%" : "0px"}, ${yPx.toFixed(1)}px, 0)`;
        }

        const errLaserSeq = ++laserSeqRef.current;
        setLaserEffect({
          targetX: targetItem.laneXPercent,
          targetY: targetItem.yPercent,
          color: "#ef4444",
          isCorrect: false,
        });
        scheduleTimeout(() => {
          if (laserSeqRef.current === errLaserSeq) setLaserEffect(null);
        }, 200);

        const penaltyDelta =
          res.scoreDelta < 0
            ? res.scoreDelta
            : targetItem.data.aura === "ambar"
              ? 0
              : -WRONG_ANSWER_PENALTY;
        const nextScore = Math.max(0, scoreRef.current + penaltyDelta);
        scoreRef.current = nextScore;
        setScore(nextScore);

        const nextWrong = wrongCountRef.current + 1;
        wrongCountRef.current = nextWrong;
        setWrongCount(nextWrong);

        comboRef.current = 0;
        setCombo(0);
        hourglassProgressRef.current = 0;
        setHourglassProgress(0);
        shieldProgressRef.current = 0;
        setShieldProgress(0);
      }
    },
    [clock, scheduleTimeout, showBanner],
  );

  // Reiniciar partida com segurança total
  const handleReplay = useCallback(() => {
    clearAllTimeouts();
    stopHourglassTicking();
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
      requestRef.current = null;
    }

    finishedRef.current = false;
    matchRecordedRef.current = false;
    phaseRef.current = "countdown";
    questionsSinceSpecialAuraRef.current = 10;
    spawnedAurasThisMatchRef.current = new Set();

    scoreRef.current = 0;
    comboRef.current = 0;
    correctCountRef.current = 0;
    wrongCountRef.current = 0;
    levelRef.current = 1;
    livesRef.current = STARTING_LIVES;
    hasShieldRef.current = false;
    shieldProgressRef.current = 0;
    shieldCooldownEndsAtRef.current = null;
    shieldActivationsCountRef.current = 0;
    hourglassProgressRef.current = 0;
    hourglassActiveEndsAtRef.current = null;
    hourglassCooldownEndsAtRef.current = null;
    hourglassActivationsCountRef.current = 0;
    fallingItemsRef.current = [];
    activeTargetIdRef.current = null;

    setGameOverReason(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setWrongCount(0);
    setFloorCollisions(0);
    setLevel(1);
    setLives(STARTING_LIVES);
    setShieldProgress(0);
    setHasShield(false);
    setShieldCooldownEndsAt(null);
    setShieldActivationsCount(0);
    setHourglassProgress(0);
    setHourglassActiveEndsAt(null);
    setHourglassCooldownEndsAt(null);
    setHourglassActivationsCount(0);
    setLaserEffect(null);
    setExplosions([]);
    setNotificationBanner(null);
    setFallingItems([]);
    setActiveTargetId(null);
    setPhase("countdown");
  }, [clearAllTimeouts]);

  // Keyboard controls: 1, 2, 3, 4 for math / V, F for logic
  useEffect(() => {
    if (phase !== "playing") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toUpperCase();
      const currentTargetId = activeTargetIdRef.current;
      if (!currentTargetId) return;
      const currentTarget = fallingItemsRef.current.find(
        (it) => it.instanceId === currentTargetId,
      );
      if (!currentTarget || currentTarget.isDestroying) return;

      if (currentTarget.data.kind === "logic") {
        if (key === "V" || key === "1") handleAnswer("V");
        else if (key === "F" || key === "2") handleAnswer("F");
      } else {
        const opts = currentTarget.data.options;
        if (key === "1" && opts[0]) handleAnswer(opts[0]);
        else if (key === "2" && opts[1]) handleAnswer(opts[1]);
        else if (key === "3" && opts[2]) handleAnswer(opts[2]);
        else if (key === "4" && opts[3]) handleAnswer(opts[3]);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, handleAnswer]);

  // Cálculo dos tempos da ampulheta
  const isHourglassActive = hourglassActiveEndsAt !== null && nowTimestamp < hourglassActiveEndsAt;
  const isHourglassCooldown =
    !isHourglassActive &&
    hourglassCooldownEndsAt !== null &&
    nowTimestamp < hourglassCooldownEndsAt;

  const hourglassRemainingSec = isHourglassActive
    ? Math.max(0, Math.ceil((hourglassActiveEndsAt! - nowTimestamp) / 1000))
    : isHourglassCooldown
      ? Math.max(0, Math.ceil((hourglassCooldownEndsAt! - nowTimestamp) / 1000))
      : 0;

  const hourglassProgressPercent = isHourglassActive
    ? ((hourglassActiveEndsAt! - nowTimestamp) / SLOW_MOTION_DURATION_MS) * 100
    : isHourglassCooldown
      ? ((hourglassCooldownEndsAt! - nowTimestamp) / SLOW_MOTION_COOLDOWN_MS) * 100
      : 0;

  // Cálculo dos tempos do escudo
  const isShieldCooldown = shieldCooldownEndsAt !== null && nowTimestamp < shieldCooldownEndsAt;
  const shieldCooldownSec = isShieldCooldown
    ? Math.max(0, Math.ceil((shieldCooldownEndsAt! - nowTimestamp) / 1000))
    : 0;

  // Efeito sonoro contínuo de Tic-Tac enquanto a Ampulheta (Dilatação Temporal) estiver ativa
  useEffect(() => {
    if (phase === "playing" && isHourglassActive) {
      const stop = startHourglassTicking(450);
      return () => {
        stop();
      };
    } else {
      stopHourglassTicking();
    }
    return () => {
      stopHourglassTicking();
    };
  }, [phase, isHourglassActive]);

  const currentTarget = fallingItems.find(
    (it) => it.instanceId === activeTargetId && !it.isDestroying,
  );

  // Renderização unificada com chaves explícitas ("sq-view-gameover" vs "sq-view-active")
  // e blindagem contra mutação de DOM por extensões/auto-tradutor (translate="no")
  return (
    <SpaceQuestSafeBoundary
      getFallbackStats={() => ({
        score: Math.max(0, score),
        correct: correctCount,
        wrong: wrongCount,
        level,
        isRanked,
      })}
      onReplay={handleReplay}
      onExit={onExit}
    >
      <div translate="no" className="notranslate">
        {phase === "gameover" ? (
          <div key="sq-view-gameover" className="space-y-4">
            <GameTopBar
              title="Space Quest"
              onExit={onExit}
              rightElement={
                <div className="rounded-xl border border-sky-500/30 bg-slate-900/80 px-3 py-1 flex items-center gap-2 shadow-xs">
                  <Rocket className="h-4 w-4 text-sky-400" />
                  <span className="text-xs font-black text-sky-200">{`Fase ${level}`}</span>
                </div>
              }
            />

            {gameOverReason === "no_lives" ? (
              <div className="mx-auto max-w-md rounded-2xl border border-rose-500/40 bg-rose-950/80 px-4 py-3 text-center text-rose-100 shadow-lg flex items-center justify-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold">
                  Suas 5 vidas foram perdidas na Barreira Estelar!
                </span>
              </div>
            ) : (
              <div className="mx-auto max-w-md rounded-2xl border border-sky-500/40 bg-slate-900/85 px-4 py-3 text-center text-sky-100 shadow-lg flex items-center justify-center gap-2.5">
                <Clock className="h-5 w-5 text-sky-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold">
                  Tempo esgotado! Missão espacial finalizada.
                </span>
              </div>
            )}

            <ResultPanel
              score={Math.max(0, score)}
              correct={correctCount}
              wrong={wrongCount}
              level={level}
              gameId="spacequest"
              mode={lastMatch?.mode ?? (isRanked ? "torneio_semanal" : undefined)}
              onReplay={handleReplay}
              onMenu={onExit}
            />
          </div>
        ) : (
          <div key="sq-view-active" className="space-y-3">
            {/* Top Bar Navigation */}
            <GameTopBar
              title="Space Quest"
              onExit={onExit}
              rightElement={
                <div className="rounded-xl border border-sky-500/30 bg-slate-900/80 px-3 py-1 flex items-center gap-2 shadow-xs">
                  <Rocket className="h-4 w-4 text-sky-400 animate-pulse" />
                  <span className="text-xs font-black text-sky-200">{`Fase ${level}`}</span>
                </div>
              }
            />

            {/* Countdown overlay: 3, 2, 1, VAI! - clica para iniciar imediatamente ou aguarda término */}
            {phase === "countdown" && (
              <div
                onClick={handleStartPlaying}
                className="cursor-pointer"
                title="Clique para iniciar imediatamente"
              >
                <Countdown onDone={handleStartPlaying} />
              </div>
            )}

            {/* Main Cosmos Arcade Container */}
            <div
              ref={gameAreaRef}
              style={{
                backgroundColor: "#050714",
              }}
              className="relative w-full min-h-[480px] h-[calc(100dvh-5.5rem)] max-h-[820px] rounded-3xl border-2 border-sky-500/40 shadow-[0_0_40px_rgba(56,189,248,0.25)] flex flex-col justify-between overflow-hidden p-3 sm:p-4 select-none text-white font-sans"
            >
              {/* Lightweight Starfield Background (GPU-friendly em Android simples) */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {stars.slice(0, 36).map((st) => (
                  <div
                    key={st.id}
                    className="absolute rounded-full bg-white"
                    style={{
                      left: `${st.x}%`,
                      top: `${st.y}%`,
                      width: `${st.size}px`,
                      height: `${st.size}px`,
                      opacity: st.opacity,
                    }}
                  />
                ))}

                {/* Deep Space Cosmic Nebula Glows (apenas desktop para preservar GPU mobile) */}
                <div className="hidden sm:block absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-indigo-900/25 blur-3xl pointer-events-none" />
                <div className="hidden sm:block absolute top-1/3 -right-20 w-96 h-96 rounded-full bg-purple-900/25 blur-3xl pointer-events-none" />
                <div className="hidden sm:block absolute bottom-1/4 left-1/3 w-96 h-96 rounded-full bg-sky-900/25 blur-3xl pointer-events-none" />
              </div>

              {/* HUD Superior: Vidas, Pontuação, Ampulheta, Escudo, Tempo */}
              <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl border border-sky-500/30 bg-slate-950/90 sm:backdrop-blur-md shadow-xl">
                {/* Lado Esquerdo: Pontuação e Combo */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                        Pontos
                      </span>
                      <span className="font-display text-xl sm:text-2xl font-black text-white">
                        {score}
                      </span>
                    </div>
                    <div className="h-7 w-px bg-sky-500/30" />
                    <div className="flex flex-col">
                      <span className="text-[10px] font-black uppercase tracking-wider text-rose-400">
                        Erros
                      </span>
                      <span className={`font-display text-xl sm:text-2xl font-black ${wrongCount > 0 ? "text-rose-400" : "text-white"}`}>
                        {wrongCount}
                      </span>
                    </div>
                  </div>

                  {combo > 1 && (
                    <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 animate-bounce">
                      <Flame className="h-4 w-4 fill-amber-400" />
                      <span className="text-xs font-black">{`x${combo}`}</span>
                    </div>
                  )}
                </div>

                {/* Centro: Indicadores da Ampulheta e do Escudo */}
                <div className="flex items-center gap-3">
                  {/* Widget da Ampulheta com Anel Reverso de Carregamento */}
                  <div
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border transition-all ${
                      isHourglassActive
                        ? "border-cyan-400 bg-cyan-950/50 shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                        : isHourglassCooldown
                          ? "border-rose-500 bg-rose-950/40"
                          : "border-sky-500/20 bg-slate-900/50"
                    }`}
                  >
                    {/* Anel Circular SVG */}
                    <div className="relative flex items-center justify-center w-7 h-7">
                      <svg className="w-7 h-7 -rotate-90">
                        <circle
                          cx="14"
                          cy="14"
                          r="11"
                          className="stroke-slate-800"
                          strokeWidth="2.5"
                          fill="none"
                        />
                        {(isHourglassActive || isHourglassCooldown) && (
                          <circle
                            cx="14"
                            cy="14"
                            r="11"
                            className={isHourglassActive ? "stroke-cyan-400" : "stroke-rose-500"}
                            strokeWidth="2.5"
                            fill="none"
                            strokeDasharray={2 * Math.PI * 11}
                            strokeDashoffset={
                              2 * Math.PI * 11 * (1 - hourglassProgressPercent / 100)
                            }
                            strokeLinecap="round"
                          />
                        )}
                      </svg>
                      <Hourglass
                        className={`absolute h-3.5 w-3.5 ${
                          isHourglassActive
                            ? "text-cyan-400 animate-spin"
                            : isHourglassCooldown
                              ? "text-rose-400"
                              : "text-slate-400"
                        }`}
                      />
                    </div>

                    <div className="flex flex-col text-[11px] leading-tight">
                      {isHourglassActive ? (
                        <>
                          <span className="font-black text-cyan-300">LENTO (-50%)</span>
                          <span className="font-mono text-[10px] text-cyan-200">
                            {`${hourglassRemainingSec}s restantes`}
                          </span>
                        </>
                      ) : isHourglassCooldown ? (
                        <>
                          <span className="font-bold text-rose-400">RECARGA</span>
                          <span className="font-mono text-[10px] text-rose-300">
                            {`${hourglassRemainingSec}s`}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-slate-400">Ampulheta</span>
                          <span className="font-mono text-[10px] text-sky-400">
                            {`${hourglassProgress}/5`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Widget do Escudo de Blindagem */}
                  <div
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border transition-all ${
                      hasShield
                        ? "border-sky-400 bg-sky-950/60 shadow-[0_0_15px_rgba(56,189,248,0.5)] animate-pulse"
                        : isShieldCooldown
                          ? "border-amber-500/40 bg-amber-950/30"
                          : "border-sky-500/20 bg-slate-900/50"
                    }`}
                  >
                    <Shield
                      className={`h-4 w-4 ${
                        hasShield
                          ? "text-sky-300 fill-sky-400/40"
                          : isShieldCooldown
                            ? "text-amber-400"
                            : "text-slate-400"
                      }`}
                    />
                    <div className="flex flex-col text-[11px] leading-tight">
                      {hasShield ? (
                        <>
                          <span className="font-black text-sky-300">BLINDADO</span>
                          <span className="text-[10px] text-sky-200">Absorve 1 impacto</span>
                        </>
                      ) : isShieldCooldown ? (
                        <>
                          <span className="font-bold text-amber-400">RECARGA</span>
                          <span className="font-mono text-[10px] text-amber-300">
                            {`${shieldCooldownSec}s`}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-slate-400">Escudo</span>
                          <span className="font-mono text-[10px] text-sky-400">
                            {`${shieldProgress}/10`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Lado Direito: Vidas (5 Corações) e Tempo Padronizado */}
                <div className="flex items-center gap-4">
                  {/* 5 Vidas (Corações) */}
                  <div className="flex items-center gap-1 bg-slate-900/60 px-2.5 py-1 rounded-xl border border-rose-500/30">
                    {Array.from({ length: STARTING_LIVES }).map((_, i) => (
                      <Heart
                        key={i}
                        className={`h-4 w-4 transition-all duration-300 ${
                          i < lives
                            ? "fill-rose-500 text-rose-500 drop-shadow-[0_0_6px_rgba(244,63,94,0.7)]"
                            : "text-slate-700"
                        } ${lives === 1 && i === 0 ? "animate-ping" : ""}`}
                      />
                    ))}
                  </div>

                  {/* Tempo Padronizado (ex: 1:00) */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400 hidden sm:inline">
                      Tempo:
                    </span>
                    <span
                      className={`font-mono text-lg sm:text-xl font-black px-2.5 py-0.5 rounded-lg ${
                        clock.time <= 15
                          ? "bg-red-500/20 text-red-300 border border-red-500/50 animate-pulse"
                          : "bg-sky-500/15 text-sky-300 border border-sky-400/40"
                      }`}
                    >
                      {formatTime(clock.time)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notificações de Alerta */}
              {notificationBanner && (
                <div className="absolute top-18 left-1/2 -translate-x-1/2 z-30 px-6 py-2 rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 text-white font-black text-xs sm:text-sm shadow-2xl border border-sky-300 animate-in zoom-in-95 duration-150">
                  {notificationBanner}
                </div>
              )}

              {/* Área de Trilha Espacial com Questões em Queda */}
              <div ref={trackAreaRef} className="relative flex-1 w-full my-2 min-h-[260px]">
                {fallingItems.map((item) => {
                  const auraCfg = AURA_CONFIGS[item.data.aura];
                  const isTarget = item.instanceId === activeTargetId && !item.isDestroying;

                  const isLeftLane = item.laneXPercent < 40;
                  const isRightLane = item.laneXPercent > 60;
                  const isLongPrompt = item.data.prompt.length > 16;
                  const trackH = trackAreaRef.current?.clientHeight ?? 360;
                  const initialYPx = (item.yPercent / 100) * trackH;
                  const tx = !isLeftLane && !isRightLane ? "-50%" : "0px";
                  const positionStyle: React.CSSProperties = isLeftLane
                    ? {
                        left: "2%",
                        top: 0,
                        transform: `translate3d(0px, ${initialYPx.toFixed(1)}px, 0)`,
                        maxWidth: "47%",
                      }
                    : isRightLane
                      ? {
                          right: "2%",
                          top: 0,
                          transform: `translate3d(0px, ${initialYPx.toFixed(1)}px, 0)`,
                          maxWidth: "47%",
                        }
                      : {
                          left: "50%",
                          top: 0,
                          transform: `translate3d(${tx}, ${initialYPx.toFixed(1)}px, 0)`,
                          maxWidth: "94%",
                        };

                  return (
                    <div
                      key={item.instanceId}
                      ref={(el) => {
                        if (el) itemNodesRef.current.set(item.instanceId, el);
                        else itemNodesRef.current.delete(item.instanceId);
                      }}
                      onClick={() => {
                        if (!item.isDestroying) {
                          activeTargetIdRef.current = item.instanceId;
                          setActiveTargetId(item.instanceId);
                        }
                      }}
                      className={`absolute cursor-pointer select-none will-change-transform ${
                        item.isDestroying
                          ? "pointer-events-none"
                          : isTarget
                            ? "z-20"
                            : "z-10"
                      }`}
                      style={positionStyle}
                    >
                      <div
                        className={`relative flex flex-col items-center rounded-2xl border-2 px-2.5 sm:px-4 py-2 sm:py-2.5 shadow-2xl transition-[transform,opacity] duration-150 ${
                          auraCfg.borderClass
                        } ${
                          item.isDestroying
                            ? "scale-90 opacity-20"
                            : isTarget
                              ? "scale-[1.03] ring-2 ring-sky-300 ring-offset-2 ring-offset-neutral-950"
                              : "opacity-90 hover:opacity-100"
                        }`}
                        style={{
                          backgroundColor: "rgba(15, 23, 42, 0.94)",
                        }}
                      >
                        {/* Aura & Bonus Badge */}
                        {item.data.aura !== "normal" && (
                          <span className="absolute -top-3.5 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-slate-950 border border-white/40 text-amber-300 shadow-md whitespace-nowrap">
                            {auraCfg.badgeLabel}
                          </span>
                        )}

                        {/* Operation Prompt text */}
                        <span
                          className={`font-mono font-black text-white tracking-wide text-center whitespace-normal break-words leading-snug drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${
                            isLongPrompt ? "text-xs sm:text-base" : "text-sm sm:text-xl"
                          }`}
                        >
                          {item.data.prompt}
                        </span>

                        {/* Difficulty indicator & points preview */}
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[10px] font-black text-sky-300">
                            {`+${item.data.pointsOnCorrect} pts`}
                          </span>
                          {item.data.penaltyOnWrong > 0 && (
                            <span className="text-[10px] font-extrabold text-rose-400">
                              {`-${item.data.penaltyOnWrong} erro`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Animação do Feixe Laser com Gradiente de Opacidade Realista */}
                {laserEffect && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none z-30">
                    <defs>
                      <linearGradient
                        id="plasmaLaserGrad"
                        gradientUnits="userSpaceOnUse"
                        x1="50%"
                        y1="82%"
                        x2={`${laserEffect.targetX}%`}
                        y2={`${laserEffect.targetY + 4}%`}
                      >
                        <stop offset="0%" stopColor={laserEffect.color} stopOpacity="0.25" />
                        <stop offset="65%" stopColor={laserEffect.color} stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
                      </linearGradient>
                    </defs>
                    <line
                      x1="50%"
                      y1="82%"
                      x2={`${laserEffect.targetX}%`}
                      y2={`${laserEffect.targetY + 4}%`}
                      stroke="url(#plasmaLaserGrad)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      style={{
                        filter: `drop-shadow(0 0 12px ${laserEffect.color})`,
                      }}
                    />
                  </svg>
                )}

                {/* Explosões Procedurais de Partículas Vetoriais */}
                {explosions.map((exp) => (
                  <div
                    key={exp.id}
                    className="absolute pointer-events-none z-40"
                    style={{
                      left: `${exp.xPercent}%`,
                      top: `${exp.yPercent}%`,
                    }}
                  >
                    {exp.particles.map((p) => (
                      <div
                        key={p.id}
                        className="absolute rounded-full animate-sparkle"
                        style={{
                          width: `${p.size}px`,
                          height: `${p.size}px`,
                          backgroundColor: p.color,
                          boxShadow: `0 0 8px ${p.color}`,
                          // @ts-expect-error CSS custom properties for sparkle burst
                          "--dx": `${p.dx}px`,
                          "--dy": `${p.dy}px`,
                        }}
                      />
                    ))}
                  </div>
                ))}

                {/* Nave Estelar Pairando com Escudo Visual (Acima da Barreira Estelar) */}
                <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none">
                  {/* Cúpula de Plasma Protetora do Escudo */}
                  {hasShield && (
                    <div className="absolute -inset-4 rounded-full border-2 border-sky-300 bg-sky-500/15 shadow-[0_0_25px_rgba(56,189,248,0.85)] animate-pulse" />
                  )}

                  <div className="relative flex flex-col items-center animate-[sway_3s_ease-in-out_infinite]">
                    {/* Canhões de Plasma */}
                    <div className="absolute -top-3 left-2 w-1.5 h-4 bg-sky-400 rounded-t-full shadow-[0_0_8px_#38bdf8]" />
                    <div className="absolute -top-3 right-2 w-1.5 h-4 bg-sky-400 rounded-t-full shadow-[0_0_8px_#38bdf8]" />

                    {/* Geometria Vetorial SVG da Nave */}
                    <svg
                      width="64"
                      height="64"
                      viewBox="0 0 64 64"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      className="drop-shadow-[0_0_14px_rgba(56,189,248,0.6)]"
                    >
                      <path
                        d="M32 4L42 28L46 48L32 54L18 48L22 28L32 4Z"
                        fill="url(#shipGrad)"
                        stroke="#38bdf8"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M32 14L36 26L32 30L28 26L32 14Z"
                        fill="#38bdf8"
                        opacity="0.9"
                        className="animate-pulse"
                      />
                      <path
                        d="M18 48L4 52L14 36L22 34L18 48Z"
                        fill="#0369a1"
                        stroke="#38bdf8"
                        strokeWidth="1.2"
                      />
                      <path
                        d="M46 48L60 52L50 36L42 34L46 48Z"
                        fill="#0369a1"
                        stroke="#38bdf8"
                        strokeWidth="1.2"
                      />
                      <circle cx="32" cy="42" r="3" fill="#67e8f9" />

                      <defs>
                        <linearGradient
                          id="shipGrad"
                          x1="32"
                          y1="4"
                          x2="32"
                          y2="54"
                          gradientUnits="userSpaceOnUse"
                        >
                          <stop stopColor="#0f172a" />
                          <stop offset="0.5" stopColor="#1e293b" />
                          <stop offset="1" stopColor="#0284c7" />
                        </linearGradient>
                      </defs>
                    </svg>

                    {/* Propulsor de Plasma */}
                    <div className="w-4 h-6 -mt-1 bg-gradient-to-b from-sky-400 via-cyan-400 to-transparent rounded-b-full blur-[1px] animate-pulse shadow-[0_4px_14px_#38bdf8]" />
                  </div>
                </div>

                {/* Barreira Estelar Inferior (Linha Vermelha de Impacto na Base da Arena) */}
                <div className="absolute bottom-0 inset-x-0 h-1.5 bg-gradient-to-r from-red-600/30 via-red-500/80 to-red-600/30 border-t border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.5)] flex items-center justify-center z-10">
                  <span className="text-[8px] uppercase tracking-widest text-red-300/80 font-black">
                    Barreira Estelar (-1 Vida • -5 pts em colisão)
                  </span>
                </div>
              </div>

              {/* Cockpit / Dock de Controle com Altura Estritamente Fixa (Elimina Recuo Visual) */}
              <div className="relative z-20 w-full h-[105px] min-h-[105px] max-h-[105px] flex flex-col justify-center items-center rounded-2xl bg-slate-950/90 border border-sky-500/20 px-3 py-1 shadow-2xl">
                {currentTarget ? (
                  <div className="w-full flex flex-col items-center justify-center h-full animate-in fade-in duration-100">
                    <div className="text-[11px] font-bold text-sky-300 flex flex-wrap items-center justify-center gap-1.5 mb-1.5 bg-slate-900/80 px-3 py-1 rounded-2xl border border-sky-400/30 shadow-xs max-w-full text-center">
                      <Target className="h-3.5 w-3.5 shrink-0 text-sky-400 animate-spin" />
                      <span>Alvo na Mira:</span>
                      <b className="text-white font-mono text-xs sm:text-sm break-words">{currentTarget.data.prompt}</b>
                    </div>

                    {/* Botões de Ação: V/F ou Alternativas Numéricas */}
                    <div className="flex items-center justify-center gap-2 sm:gap-3 w-full max-w-md">
                      {currentTarget.data.options.map((opt, idx) => (
                        <button
                          key={`${currentTarget.instanceId}_${opt}_${idx}`}
                          type="button"
                          disabled={errorCooldown}
                          onClick={() => handleAnswer(opt)}
                          className={`flex-1 min-w-[70px] h-12 rounded-xl font-mono text-lg sm:text-xl font-black transition-all cursor-pointer shadow-lg active:scale-95 border-2 flex flex-col items-center justify-center leading-none disabled:opacity-50 disabled:cursor-not-allowed ${
                            currentTarget.data.kind === "logic"
                              ? opt === "V"
                                ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30 border-emerald-400"
                                : "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30 border-rose-400"
                              : "bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sky-600/30 border-sky-400"
                          }`}
                        >
                          <span>{opt}</span>
                          <span className="text-[9px] font-sans font-normal opacity-80 mt-0.5">
                            {`[${
                              currentTarget.data.kind === "logic"
                                ? opt === "V"
                                  ? "V/1"
                                  : "F/2"
                                : idx + 1
                            }]`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full gap-1.5 text-sky-400/80 animate-in fade-in duration-100">
                    <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/70 border border-sky-500/30">
                      <Target className="h-3.5 w-3.5 animate-spin text-sky-400" />
                      <span className="text-xs font-semibold">
                        Rastreando operações estelares no radar...
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      Mire e dispare no teclado (1-4 ou V/F)
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </SpaceQuestSafeBoundary>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Menu } from "@/components/games/Menu";
import { getGameRegistration } from "@/lib/game-registry";
import { loadUnlocked } from "@/lib/game-codes";
import { usePlayerAuth } from "@/lib/player-auth";
import { PlayerMenu } from "@/components/games/PlayerMenu";
import { ChristmasSnowOverlay } from "@/components/games/ChristmasEffects";
import { shouldShowChristmasSnow } from "@/lib/seasonal-effects";

const CodeGate = lazy(() =>
  import("@/components/games/CodeGate").then((m) => ({ default: m.CodeGate })),
);
const MedalUnlockNotification = lazy(() =>
  import("@/components/games/MedalUnlockNotification").then((m) => ({
    default: m.MedalUnlockNotification,
  })),
);

const PlayerAuthDialog = lazy(() =>
  import("@/components/games/PlayerAuthDialog").then((m) => ({ default: m.PlayerAuthDialog })),
);

const X1MatchOverlay = lazy(() =>
  import("@/components/games/X1MatchOverlay").then((m) => ({ default: m.X1MatchOverlay })),
);

const X1ArenaDialog = lazy(() =>
  import("@/components/games/X1ArenaDialog").then((m) => ({ default: m.X1ArenaDialog })),
);
const WeeklyTournamentDialog = lazy(() =>
  import("@/components/games/WeeklyTournamentDialog").then((m) => ({
    default: m.WeeklyTournamentDialog,
  })),
);
const DungeonGame = lazy(() =>
  import("@/components/games/DungeonGame").then((m) => ({ default: m.DungeonGame })),
);
import {
  hasSyncedGameRecordsFromCloud,
  recordGameStageScore,
  seedRecordsFromRegistry,
  syncGameRecordsWithPlayFab,
} from "@/lib/game-records";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, Swords } from "lucide-react";
import {
  getX1LobbySnapshot,
  getX1Room,
  joinX1RoomAsync,
  rejectX1Invite,
  subscribeX1Updates,
  syncX1WithPlayFabCloud,
  type X1Room,
  type X1DirectInvite,
} from "@/lib/x1-challenge";
import { clearLastMatch } from "@/lib/game-storage";
import { playTone } from "@/lib/sound";
import {
  setPlayerCurrentActivity,
  usePresenceTracker,
} from "@/lib/presence";
import {
  getTournamentRank,
  getWeekInfo,
  recordWeeklyTournamentAttempt,
  resolveWeeklyTournamentGame,
} from "@/lib/weekly-tournament";
import {
  detectRankUpTransition,
  dispatchProgressionCelebration,
} from "@/lib/progression-celebrations";
import { awardCareerPoints, RECORD_STAGE_MAX_POINTS } from "@/lib/career-points";
import {
  getActiveAccount,
  getAuthoritativeDateKey,
  getAuthoritativeNow,
  syncActiveProfileChangeToPlayFab,
} from "@/lib/playfab";
import integracaoPreto from "@/assets/integracao-preto-sm.jpg";
import semed from "@/assets/semed-sm.png";
import {
  computeMatchDisplayXp,
  isAdminOrTestAccount,
  isMatchVictory,
  isX1WindowOpen,
  stageForPlayer,
  TOURNAMENT_DAILY_FREE_ENTRIES,
  X1_MIN_LEVEL,
} from "@/lib/player-profile";
import { getActiveEventBonuses } from "@/lib/custom-events";
import {
  DEFAULT_STATS,
  GAME_NAMES,
  loadLastMatch,
  loadStats,
  type AllStats,
  type GameId,
} from "@/lib/game-storage";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { modal?: "ranqueada" } => {
    if (search.modal === "ranqueada") return { modal: "ranqueada" };
    return {};
  },
  head: () => ({
    meta: [
      { title: "Desafios de Lógica — Plataforma Educacional" },
      {
        name: "description",
        content:
          "Jogos educativos de lógica matemática e raciocínio para alunos do 5º ao 9º ano.",
      },
      { property: "og:title", content: "Desafios de Lógica" },
      {
        property: "og:description",
        content: "Jogos educativos gamificados — Projeto INTEGRAÇÃO (SEMED Coari).",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IndexPage,
});

export function IndexPage() {
  return <Index />;
}

function Index() {
  const [view, setView] = useState<"menu" | "masmorra" | GameId>("menu");
  const [stats, setStats] = useState<AllStats>(DEFAULT_STATS);
  const [mounted, setMounted] = useState(false);
  const [unlocked, setUnlocked] = useState<GameId[]>([]);
  const [addingCode, setAddingCode] = useState(false);
  const [x1Open, setX1Open] = useState(false);
  const [tournamentOpen, setTournamentOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [activeX1Room, setActiveX1Room] = useState<X1Room | null>(null);
  const [activeRankedGameId, setActiveRankedGameId] = useState<GameId | null>(null);
  const [pendingDetailGameId, setPendingDetailGameId] = useState<GameId | null>(null);
  const resultBackTargetRef = useRef<
    { target: "home" } | { target: "ranked" } | { target: "game_detail"; gameId: GameId } | null
  >(null);
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [incomingInvite, setIncomingInvite] = useState<X1DirectInvite | null>(null);
  const incomingInviteRef = useRef<X1DirectInvite | null>(null);
  incomingInviteRef.current = incomingInvite;
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const acceptingInviteRef = useRef(false);
  const [rejectNotice, setRejectNotice] = useState<string | null>(null);
  const rejectNoticeTimerRef = useRef<number | null>(null);
  const showRejectNotice = useCallback((msg: string) => {
    setRejectNotice(msg);
    if (rejectNoticeTimerRef.current) {
      window.clearTimeout(rejectNoticeTimerRef.current);
    }
    rejectNoticeTimerRef.current = window.setTimeout(() => {
      rejectNoticeTimerRef.current = null;
      setRejectNotice(null);
    }, 4000);
  }, []);
  useEffect(() => {
    return () => {
      if (rejectNoticeTimerRef.current) {
        window.clearTimeout(rejectNoticeTimerRef.current);
      }
    };
  }, []);
  const auth = usePlayerAuth();

  const { modal: initialModal } = Route.useSearch();
  const navigate = Route.useNavigate();

  useEffect(() => {
    if (initialModal === "ranqueada") {
      setTournamentOpen(true);
      void navigate({ to: "/", search: {}, replace: true });
    }
  }, [initialModal, navigate]);

  const refreshLocal = () => {
    setStats(loadStats());
    setUnlocked(loadUnlocked());
  };

  const activeProfileId = auth.profile?.id ?? null;
  const prevProfileIdRef = useRef<string | null>(activeProfileId);

  useEffect(() => {
    if (prevProfileIdRef.current === activeProfileId) return;
    prevProfileIdRef.current = activeProfileId;
    resultBackTargetRef.current = null;
    setView("menu");
    setActiveRankedGameId(null);
    setActiveX1Room(null);
    setPendingDetailGameId(null);
    setTournamentOpen(false);
    setX1Open(false);
    setIncomingInvite(null);
    setConfirmAbandonOpen(false);
    setAddingCode(false);
    setRejectNotice(null);
    setStats(loadStats());
    setUnlocked(loadUnlocked());
  }, [activeProfileId]);

  const finishingRankedRef = useRef(false);

  async function finishRankedEntry(exitToMenu = true) {
    if (!activeRankedGameId || finishingRankedRef.current) {
      if (exitToMenu) setView("menu");
      return;
    }
    finishingRankedRef.current = true;
    const gId = activeRankedGameId;
    const latestStats = loadStats();
    const last = loadLastMatch(gId);
    const score = last?.score ?? latestStats[gId]?.bestScore ?? 0;
    const level = last?.level ?? latestStats[gId]?.bestLevel ?? 1;
    setActiveRankedGameId(null);

    try {
      if (auth.profile) {
        const correct = last?.correct ?? 0;
        const wrong = last?.wrong ?? 0;
        const safeScore = Math.max(0, score);
        const authoritativeNow = getAuthoritativeNow();
        const pStage = stageForPlayer(
          auth.profile.school,
          null,
          authoritativeNow,
          auth.profile.ageStage,
          auth.profile.grade,
        ).id;
        if (!hasSyncedGameRecordsFromCloud()) {
          await syncGameRecordsWithPlayFab(undefined, true).catch(() => null);
        }
        const prevTournamentPoints = Math.max(0, Math.floor(auth.profile.tournamentPoints ?? 0));
        const prevRankId = getTournamentRank(prevTournamentPoints).currentRank.id;
        const stageRecRes = recordGameStageScore({
          gameId: gId,
          stage: pStage,
          playerId: auth.profile.id,
          nick: auth.profile.nick,
          fullName: auth.profile.full_name,
          school: auth.profile.school,
          score: safeScore,
          achievedAt: authoritativeNow.getTime(),
        });
        const attemptRes = await recordWeeklyTournamentAttempt({
          profile: auth.profile,
          score: safeScore,
          correct,
          wrong,
        });
        const wonRanked = isMatchVictory(safeScore, correct, wrong);
        const xpDisplay = computeMatchDisplayXp({
          score: safeScore,
          correct,
          wrong,
          level,
          gameId: gId,
          mode: "torneio_semanal",
          currentDailyXp: auth.profile.dailyTournamentXp,
          dailyXpDate: auth.profile.dailyXpDate,
        });
        await auth.recordMatch({
          gameId: gId,
          mode: "torneio_semanal",
          won: wonRanked,
          score: safeScore,
          level,
          correct,
          wrong,
          tournamentPoints: attemptRes.newTournamentPoints,
          tournamentRankId: attemptRes.currentRank.id,
        });
        // Dispara celebração 3D de subida de rank se avançou na tabela ranqueada
        const rankUpPayload = detectRankUpTransition({
          previousRankId: prevRankId,
          nextRankId: attemptRes.currentRank.id,
          previousPoints: prevTournamentPoints,
          newPoints: attemptRes.newTournamentPoints,
          earnedRankedPoints: attemptRes.pointsDelta,
          earnedXp: xpDisplay.finalXp,
        });
        if (rankUpPayload) {
          dispatchProgressionCelebration(rankUpPayload);
        }
        // Persiste os +50 pontos de Novo Recorde da Etapa APÓS auth.recordMatch apenas após sync remoto confirmado
        if (stageRecRes.isNewRecord && hasSyncedGameRecordsFromCloud()) {
          dispatchProgressionCelebration({
            kind: "new_record",
            gameId: gId,
            gameName: GAME_NAMES[gId] ?? gId,
            previousScore: stageRecRes.previousScore,
            newScore: safeScore,
            previousHolderNicks: stageRecRes.previousHolders.map((h) => h.nick),
            playerNick: auth.profile.nick,
            bonusCareerPoints: RECORD_STAGE_MAX_POINTS,
          });
          const liveProfile = getActiveAccount()?.profile;
          if (liveProfile) {
            awardCareerPoints(
              liveProfile,
              RECORD_STAGE_MAX_POINTS,
              "Novo Recorde da Escola/Etapa",
              undefined,
              { source: "recorde" },
            );
            await syncActiveProfileChangeToPlayFab(liveProfile).catch(() => null);
          }
        }
      }
      refreshLocal();
      void auth.refresh();
      if (exitToMenu) {
        setView("menu");
        setTournamentOpen(true);
      }
    } finally {
      finishingRankedRef.current = false;
    }
  }

  useEffect(() => {
    setMounted(true);
    seedRecordsFromRegistry();
    void syncGameRecordsWithPlayFab();
  }, []);

  useEffect(() => {
    refreshLocal();
  }, [view]);

  // Instantly re-render when ADM updates enabled/disabled games or lock gates
  const authRefresh = auth.refresh;
  useEffect(() => {
    const handleCfgUpdate = () => {
      refreshLocal();
      void authRefresh();
    };
    window.addEventListener("desafios:admin-config-updated", handleCfgUpdate);
    return () => window.removeEventListener("desafios:admin-config-updated", handleCfgUpdate);
  }, [authRefresh]);

  // Track user presence and activity (Verde < 5min, Cinza 5-10min, Vermelho > 10min)
  usePresenceTracker(
    auth.profile
      ? {
          playerId: auth.profile.id,
          playfabId: auth.profile.playfabId,
          nick: auth.profile.nick,
          nickNormalized: auth.profile.nickNormalized,
        }
      : null,
  );

  // Garantia estrita de que a Masmorra só permaneça acessível enquanto ADM/conta de teste estiver ativo
  useEffect(() => {
    if (view === "masmorra" && !isAdminOrTestAccount(auth.profile, auth.isAdmin)) {
      setView("menu");
    }
  }, [view, auth.profile, auth.isAdmin]);

  // Rastreia e atualiza a atividade atual do aluno para exibição em tempo real ao ADM
  useEffect(() => {
    if (view !== "menu" && view !== "masmorra") {
      const mode = activeRankedGameId
        ? "torneio_semanal"
        : activeX1Room
          ? "duelo_x1"
          : "normal";
      setPlayerCurrentActivity({
        type: "game",
        gameId: view,
        gameName: GAME_NAMES[view] || view,
        mode,
        level: 1,
      });
    } else if (tournamentOpen) {
      setPlayerCurrentActivity({ type: "tournament" });
    } else if (x1Open) {
      setPlayerCurrentActivity({ type: "x1_arena" });
    } else {
      setPlayerCurrentActivity({ type: "menu" });
    }
  }, [view, activeRankedGameId, activeX1Room, tournamentOpen, x1Open]);

  // Verifica convites X1 de forma leve (somente leitura) apenas quando elegível e a Arena X1 está aberta.
  // Evita heartbeat/escrita no LobbySnapshot a partir do Menu Principal (previne HTTP 429/409 com 100+ alunos).
  useEffect(() => {
    if (!auth.profile) return;
    if (activeX1Room?.code) return;
    if (view !== "menu" || x1Open) return;

    const p = auth.profile;
    const isAdminBypass = isAdminOrTestAccount(p, auth.isAdmin);
    const isArenaClosed =
      !isAdminBypass &&
      (auth.adminConfig.x1Enabled === false || Boolean(auth.adminConfig.x1ArenaClosed));
    if (isArenaClosed) return;
    if (!isAdminBypass && (p.level ?? 1) < X1_MIN_LEVEL) return;

    const pollReadOnly = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const openNow =
        isAdminBypass ||
        Boolean(auth.adminConfig.x1ForceOpen) ||
        isX1WindowOpen(
          getAuthoritativeNow(),
          auth.adminConfig.x1OpenHour ?? 7,
          auth.adminConfig.x1CloseHour ?? 19,
        );
      if (!openNow) return;
      void syncX1WithPlayFabCloud(null);
    };
    const jitterMs = Math.floor(Math.random() * 5000);
    const initialTimer = window.setTimeout(pollReadOnly, 2500 + jitterMs);
    const id = window.setInterval(pollReadOnly, 45_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(id);
    };
  }, [
    auth.profile?.id,
    auth.profile?.level,
    auth.isAdmin,
    auth.adminConfig.x1Enabled,
    auth.adminConfig.x1ArenaClosed,
    auth.adminConfig.x1ForceOpen,
    auth.adminConfig.x1OpenHour,
    auth.adminConfig.x1CloseHour,
    activeX1Room?.code,
    view,
    x1Open,
  ]);

  // Persiste e restaura sala X1 ativa em caso de F5 acidental ou retorno do celular
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (activeX1Room?.code && (activeX1Room.status === "countdown" || activeX1Room.status === "playing")) {
      window.sessionStorage.setItem("desafios-active-x1-room-code", activeX1Room.code);
    } else if (!activeX1Room) {
      window.sessionStorage.removeItem("desafios-active-x1-room-code");
    }
  }, [activeX1Room?.code, activeX1Room?.status]);

  useEffect(() => {
    if (typeof window === "undefined" || !auth.profile || activeX1Room) return;
    const savedCode = window.sessionStorage.getItem("desafios-active-x1-room-code");
    if (!savedCode) return;
    const myId = auth.profile.id;
    let cancelled = false;

    const tryRestore = (candidate: X1Room | null): boolean => {
      if (
        candidate &&
        (candidate.status === "countdown" || candidate.status === "playing") &&
        (candidate.host.playerId === myId || candidate.guest?.playerId === myId)
      ) {
        setActiveX1Room(candidate);
        setView(candidate.gameId);
        return true;
      }
      return false;
    };

    const existing = getX1Room(savedCode);
    if (!tryRestore(existing)) {
      void syncX1WithPlayFabCloud(savedCode).then(() => {
        if (cancelled) return;
        const fetched = getX1Room(savedCode);
        if (!tryRestore(fetched)) {
          window.sessionStorage.removeItem("desafios-active-x1-room-code");
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [auth.profile?.id, activeX1Room]);

  // Monitor incoming X1 challenge invites in real-time
  useEffect(() => {
    if (!auth.profile) return;
    const myId = auth.profile.id;
    const myNick = auth.profile.nick;
    const isAdminBypass = isAdminOrTestAccount(auth.profile, auth.isAdmin);
    const isArenaClosed =
      !isAdminBypass &&
      (auth.adminConfig.x1Enabled === false || Boolean(auth.adminConfig.x1ArenaClosed));

    const checkInvites = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const canUseX1Now =
        isAdminBypass ||
        ((auth.profile?.level ?? 1) >= X1_MIN_LEVEL &&
          (Boolean(auth.adminConfig.x1ForceOpen) ||
            isX1WindowOpen(
              getAuthoritativeNow(),
              auth.adminConfig.x1OpenHour ?? 7,
              auth.adminConfig.x1CloseHour ?? 19,
            )));
      if (view !== "menu" || x1Open || isArenaClosed || activeX1Room || !canUseX1Now) {
        if (incomingInviteRef.current) setIncomingInvite(null);
        return;
      }
      const snap = getX1LobbySnapshot(myId, myNick);
      const pending = snap.myInvites.find((i) => !i.status || i.status === "pending");
      if (pending && (!incomingInviteRef.current || incomingInviteRef.current.id !== pending.id)) {
        playTone(880, 0.25, "sine");
        setIncomingInvite(pending);
      } else if (!pending && incomingInviteRef.current) {
        setIncomingInvite(null);
      }
    };

    checkInvites();
    const unsub = subscribeX1Updates(checkInvites);
    const pollId = window.setInterval(checkInvites, 10000);

    const handleReject = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | {
            fromPlayerId?: string;
            fromNick?: string;
            rejectedByNick?: string;
          }
        | undefined;
      if (!detail?.rejectedByNick) return;
      const isFromMe =
        (!detail.fromPlayerId && !detail.fromNick) ||
        detail.fromPlayerId === myId ||
        Boolean(detail.fromNick && detail.fromNick.trim().toLowerCase() === myNick.trim().toLowerCase());
      if (isFromMe) {
        showRejectNotice(`${detail.rejectedByNick} recusou o desafio X1.`);
      }
    };
    window.addEventListener("desafios:x1-invite-rejected", handleReject);

    return () => {
      unsub();
      window.clearInterval(pollId);
      window.removeEventListener("desafios:x1-invite-rejected", handleReject);
    };
  }, [
    auth.profile,
    auth.isAdmin,
    auth.adminConfig.x1Enabled,
    auth.adminConfig.x1ArenaClosed,
    auth.adminConfig.x1ForceOpen,
    auth.adminConfig.x1OpenHour,
    auth.adminConfig.x1CloseHour,
    activeX1Room,
    view,
    x1Open,
    showRejectNotice,
  ]);

  useEffect(() => {
    if (auth.unlocked.length === 0) return;
    setUnlocked((cur) => [...new Set([...cur, ...auth.unlocked])]);
  }, [auth.unlocked]);

  // Merge local stats with logged-in player's PlayFab stats
  const displayStats = useMemo<AllStats>(() => {
    if (!mounted) return DEFAULT_STATS;
    const merged: AllStats = { ...stats };
    for (const row of auth.stats) {
      const cur = merged[row.game_id] ?? { bestScore: 0, bestLevel: 1 };
      merged[row.game_id] = {
        bestScore: Math.max(cur.bestScore, row.best_score),
        bestLevel: Math.max(cur.bestLevel, row.best_level),
      };
    }
    return merged;
  }, [mounted, stats, auth.stats]);

  const cfg = auth.adminConfig;
  const isGameEnabled = (id: GameId) => Boolean(cfg.enabledGames && cfg.enabledGames[id] === true);
  const visibleUnlockedCount = unlocked.filter((id) => isGameEnabled(id)).length;
  const showGate =
    mounted &&
    !auth.loading &&
    (addingCode || (cfg.requireCodeGate && visibleUnlockedCount === 0));

  const authoritativeNow = getAuthoritativeNow();
  const openHour = cfg.x1OpenHour ?? 7;
  const closeHour = cfg.x1CloseHour ?? 19;
  const x1OpenNow =
    Boolean(cfg.x1ForceOpen) || isX1WindowOpen(authoritativeNow, openHour, closeHour);
  const x1HoursLabel = cfg.x1ForceOpen
    ? "Liberado pelo ADM"
    : `${String(openHour).padStart(2, "0")}:00 às ${String(closeHour).padStart(2, "0")}:00`;
  const { weekIndex } = getWeekInfo(authoritativeNow);
  const weeklyGameId = resolveWeeklyTournamentGame(
    weekIndex,
    cfg.tournamentGameOverride,
    cfg.enabledGames,
  );
  const weeklyGameName = GAME_NAMES[weeklyGameId] ?? weeklyGameId;

  const todayKey = getAuthoritativeDateKey(authoritativeNow);
  const isTodayRecord = auth.profile && auth.profile.dailyXpDate === todayKey;
  const dailyTournamentEntries = isTodayRecord
    ? Math.max(0, auth.profile?.dailyTournamentEntries ?? 0)
    : 0;

  useEffect(() => {
    function handleResultBackTarget(e: Event) {
      const custom = e as CustomEvent<
        { target: "home" } | { target: "ranked" } | { target: "game_detail"; gameId: GameId }
      >;
      if (custom.detail) {
        resultBackTargetRef.current = custom.detail;
      }
    }
    window.addEventListener("desafios:result-back-target", handleResultBackTarget);
    return () => window.removeEventListener("desafios:result-back-target", handleResultBackTarget);
  }, []);

  const handleExitGame = () => {
    if (activeRankedGameId) {
      resultBackTargetRef.current = null;
      setConfirmAbandonOpen(true);
      return;
    }
    const backTarget = resultBackTargetRef.current;
    resultBackTargetRef.current = null;
    if (backTarget?.target === "ranked") {
      setPendingDetailGameId(null);
      setView("menu");
      setTournamentOpen(true);
    } else if (backTarget?.target === "game_detail") {
      setPendingDetailGameId(backTarget.gameId);
      setView("menu");
    } else {
      setPendingDetailGameId(null);
      setView("menu");
    }
  };

  const handleConfirmAbandon = () => {
    setActiveRankedGameId(null);
    setConfirmAbandonOpen(false);
    setView("menu");
  };

  const isInMatch = Boolean(activeX1Room) || view !== "menu";
  const showHomeChristmasSnow = shouldShowChristmasSnow(
    auth.adminConfig,
    auth.isAdmin,
    isInMatch,
  );

  return (
    <div className="relative min-h-dvh">
      {/* Neve curta sazonal apenas na página inicial fora dos jogos (aba Jogos e aba Novidades) */}
      {showHomeChristmasSnow && (
        <ChristmasSnowOverlay
          variant="page"
          className="absolute inset-x-0 top-0 z-30"
        />
      )}
      <main
        className={
          isInMatch
            ? "mx-auto max-w-5xl px-3 sm:px-4 py-2 sm:py-3"
            : "relative mx-auto max-w-5xl px-3 sm:px-4 py-4 sm:py-6"
        }
      >
      {/* Cabeçalho Unificado: exibido apenas fora das partidas (menu / código) para liberar espaço na tela */}
      {!isInMatch && (
        <div className="mb-3">
          <PlayerMenu
            leftSlot={
              <>
                <div className="flex flex-col gap-1 shrink-0">
                  <img
                    src={integracaoPreto}
                    alt="Logo do Projeto INTEGRAÇÃO"
                    width={50}
                    height={28}
                    decoding="async"
                    className="h-6 sm:h-7 w-auto object-contain rounded-sm dark:brightness-110"
                  />
                  <img
                    src={semed}
                    alt="Logo da SEMED Coari"
                    width={55}
                    height={28}
                    decoding="async"
                    className="h-6 sm:h-7 w-auto object-contain rounded-sm dark:brightness-110"
                  />
                </div>

                <div className="flex flex-col items-start min-w-0 border-l border-border/60 pl-2 sm:pl-3">
                  <span className="inline-flex items-center gap-1 rounded-full border bg-card px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-primary shadow-2xs">
                    <Sparkles className="h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0" />
                    <span className="truncate">Plataforma Educacional</span>
                  </span>
                  <h1 className="font-display text-sm sm:text-xl md:text-2xl font-extrabold leading-tight tracking-tight text-foreground truncate max-w-full">
                    Desafios de <span className="text-primary">Lógica</span>
                  </h1>
                </div>
              </>
            }
            onConfigChanged={() => {
              refreshLocal();
              void auth.refresh();
            }}
          />
        </div>
      )}

      {view === "menu" && showGate && (
        <Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Carregando...</div>}>
          <CodeGate
            hasGames={visibleUnlockedCount > 0}
            onUnlocked={(game) => {
              const list = loadUnlocked();
              setUnlocked(list);
              void auth.unlockGames(game ? [game] : list);
              setAddingCode(false);
            }}
            onBack={() => setAddingCode(false)}
          />
        </Suspense>
      )}
      {view === "menu" && (!mounted || auth.loading) && (
        <div className="py-24 text-center text-sm font-semibold text-muted-foreground">
          Carregando jogos disponíveis...
        </div>
      )}
      {view === "menu" && mounted && !auth.loading && !showGate && (
        <Menu
          stats={displayStats}
          unlocked={unlocked}
          enabledGames={cfg.enabledGames}
          requireCodeGate={cfg.requireCodeGate}
          showCodeGateCardOnHome={cfg.showCodeGateCardOnHome}
          x1Enabled={cfg.x1Enabled ?? true}
          x1ArenaClosed={cfg.x1ArenaClosed ?? false}
          x1OpenNow={x1OpenNow}
          x1HoursLabel={x1HoursLabel}
          tournamentEnabled={cfg.tournamentEnabled ?? true}
          weeklyGameName={weeklyGameName}
          playerLevel={auth.profile?.level}
          playerProfile={auth.profile}
          playerCloudStats={auth.stats}
          initialDetailGameId={pendingDetailGameId}
          onClearInitialDetailGame={() => setPendingDetailGameId(null)}
          noticeSlides={cfg.noticeSlides}
          enabledDefaultNotices={cfg.enabledDefaultNotices}
          hideAllDefaultNotices={cfg.hideAllDefaultNotices}
          pauseNoticeBoard={cfg.pauseNoticeBoard}
          adminOnlyGames={cfg.adminOnlyGames}
          gameLevelRequirements={cfg.gameLevelRequirements}
          isAdmin={auth.isAdmin}
          onSelect={(id) => {
            setActiveRankedGameId(null);
            setView(id);
          }}
          onAddCode={() => setAddingCode(true)}
          onOpenX1Arena={() => setX1Open(true)}
          onOpenWeeklyTournament={() => setTournamentOpen(true)}
          onOpenAuth={() => setAuthDialogOpen(true)}
          onOpenDungeon={
            isAdminOrTestAccount(auth.profile, auth.isAdmin)
              ? () => {
                  setActiveRankedGameId(null);
                  setView("masmorra");
                }
              : undefined
          }
        />
      )}

      {/* Banner Ao Vivo Informativo do Torneio Semanal Ranqueado */}
      {activeRankedGameId && view === activeRankedGameId && (() => {
        const eventBonuses = getActiveEventBonuses(
          activeRankedGameId,
          1000,
          20,
          undefined,
          authoritativeNow,
          undefined,
          true,
        );
        const rankedMult = eventBonuses.rankedMultiplier ?? 1;
        const isFree = dailyTournamentEntries < TOURNAMENT_DAILY_FREE_ENTRIES;
        return (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-primary bg-primary/10 px-4 py-3 shadow-sm">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-extrabold text-primary">
                  🏆 PARTIDA RANQUEADA EM ANDAMENTO — {GAME_NAMES[activeRankedGameId]}
                </span>
                {rankedMult > 1 && (
                  <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] font-black text-amber-500 animate-pulse">
                    ⚡ {rankedMult}x Pontos
                  </span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {isFree ? (
                  <span>
                    Entrada Gratuita: <b>{dailyTournamentEntries + 1}/{TOURNAMENT_DAILY_FREE_ENTRIES}</b> • Conclua a partida para somar seus pontos ranqueados (10 base - 1 por erro).
                  </span>
                ) : (
                  <span>
                    Entrada Extra Paga (5 pts) • Conclua a partida para somar seus pontos ranqueados (10 base - 1 por erro).
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-primary/30 bg-background/60 px-3 py-1.5 text-right">
              <div className="text-[10px] uppercase font-bold text-muted-foreground">Regra Ranqueada</div>
              <div className="text-xs font-black text-foreground">Conclusão Obrigatória</div>
            </div>
          </div>
        );
      })()}

      {/* Overlay Ao Vivo do Desafio X1 (1v1) */}
      {activeX1Room && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-10 text-center text-sm font-semibold text-muted-foreground">
              Carregando arena X1...
            </div>
          }
        >
          <X1MatchOverlay
            initialRoom={activeX1Room}
            onExitX1={(returnToArena, notice) => {
              setActiveX1Room(null);
              setView("menu");
              refreshLocal();
              if (notice) {
                showRejectNotice(notice);
              }
              if (returnToArena) {
                setX1Open(true);
              }
            }}
          />
        </Suspense>
      )}

      {/* Masmorra (Expedição Lógica) — Exclusivo ADM e perfis de teste */}
      {!activeX1Room && view === "masmorra" && isAdminOrTestAccount(auth.profile, auth.isAdmin) && (
        <Suspense
          fallback={
            <div className="p-10 text-center text-sm font-semibold text-muted-foreground">
              Carregando Masmorra...
            </div>
          }
        >
          <DungeonGame onExit={() => setView("menu")} />
        </Suspense>
      )}

      {/* Execução Dinâmica de Qualquer Jogo Registrado */}
      {!activeX1Room && view !== "menu" && view !== "masmorra" && (() => {
        const reg = getGameRegistration(view);
        if (!reg) return null;
        const GameComponent = reg.component;
        return (
          <Suspense
            fallback={
              <div className="p-10 text-center text-sm font-semibold text-muted-foreground">
                Carregando jogo...
              </div>
            }
          >
            <GameComponent
              onExit={handleExitGame}
              onStatsChange={() => {
                refreshLocal();
                if (activeRankedGameId && view === activeRankedGameId) {
                  void finishRankedEntry(false);
                }
              }}
              isRanked={Boolean(activeRankedGameId && view === activeRankedGameId)}
            />
          </Suspense>
        );
      })()}

      {x1Open && (
        <Suspense fallback={null}>
          <X1ArenaDialog
            open={x1Open}
            onOpenChange={setX1Open}
            onStartX1Match={(room) => {
              setActiveRankedGameId(null);
              setActiveX1Room(room);
              setView(room.gameId);
            }}
            onRequireLogin={() => setAuthDialogOpen(true)}
          />
        </Suspense>
      )}

      {tournamentOpen && (
        <Suspense fallback={null}>
          <WeeklyTournamentDialog
            open={tournamentOpen}
            onOpenChange={setTournamentOpen}
            onStartRankedEntry={(gameId) => {
              clearLastMatch(gameId);
              setActiveX1Room(null);
              setActiveRankedGameId(gameId);
              setView(gameId);
            }}
            onRequireLogin={() => setAuthDialogOpen(true)}
          />
        </Suspense>
      )}

      {authDialogOpen && (
        <Suspense fallback={null}>
          <PlayerAuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <MedalUnlockNotification />
      </Suspense>

      {/* Modal Sobreposto de Desafio Direto X1 Recebido */}
      <Dialog
        open={Boolean(incomingInvite)}
        onOpenChange={(v) => {
          if (!v && incomingInvite && auth.profile) {
            rejectX1Invite(incomingInvite.id, auth.profile.nick);
            setIncomingInvite(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl border-2 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl sm:text-2xl font-extrabold text-foreground">
              <Swords className="h-6 w-6 text-accent animate-bounce" /> Desafio X1 Recebido!
            </DialogTitle>
          </DialogHeader>

          {incomingInvite && (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border-2 border-primary/40 bg-primary/10 p-4 text-center space-y-2">
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-black text-accent-foreground uppercase">
                  {GAME_NAMES[incomingInvite.gameId]}
                </span>
                <p className="font-display text-xl font-black text-foreground">
                  {incomingInvite.fromNick} desafiou você!
                </p>
                <p className="text-xs text-muted-foreground">
                  Escola: <b>{incomingInvite.fromSchool}</b> • Sala: <b>#{incomingInvite.roomCode}</b>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (auth.profile) rejectX1Invite(incomingInvite.id, auth.profile.nick);
                    setIncomingInvite(null);
                  }}
                  className="h-12 rounded-2xl font-bold"
                >
                  Recusar
                </Button>
                <Button
                  type="button"
                  disabled={acceptingInvite}
                  onClick={async () => {
                    if (!auth.profile || acceptingInviteRef.current) return;
                    const inviteSnapshot = incomingInvite;
                    const isX1Bypass = isAdminOrTestAccount(auth.profile, auth.isAdmin);
                    const nowX1Open =
                      Boolean(cfg.x1ForceOpen) ||
                      isX1WindowOpen(getAuthoritativeNow(), openHour, closeHour);
                    if (!isX1Bypass && (auth.profile.level < X1_MIN_LEVEL || !nowX1Open || cfg.x1Enabled === false || cfg.x1ArenaClosed)) {
                      rejectX1Invite(inviteSnapshot.id, auth.profile.nick);
                      setIncomingInvite(null);
                      showRejectNotice(
                        auth.profile.level < X1_MIN_LEVEL
                          ? `A Arena X1 exige Nível ${X1_MIN_LEVEL}+.`
                          : "A Arena X1 está fechada neste horário.",
                      );
                      return;
                    }
                    acceptingInviteRef.current = true;
                    setAcceptingInvite(true);
                    try {
                      const guestStage = stageForPlayer(
                        auth.profile.school,
                        null,
                        getAuthoritativeNow(),
                        auth.profile.ageStage,
                        auth.profile.grade,
                      );
                      const res = await joinX1RoomAsync({
                        code: inviteSnapshot.roomCode,
                        guest: {
                          playerId: auth.profile.id,
                          nick: auth.profile.nick,
                          school: auth.profile.school,
                          level: auth.profile.level,
                          stage: guestStage.id,
                          avatar: auth.profile.avatar,
                        },
                      });
                      if (res.room) {
                        setIncomingInvite(null);
                        setX1Open(false);
                        setActiveRankedGameId(null);
                        setActiveX1Room(res.room);
                        setView(res.room.gameId);
                      } else {
                        setIncomingInvite(null);
                        showRejectNotice(res.error || "Esta sala X1 já foi desfeita ou expirou.");
                      }
                    } finally {
                      acceptingInviteRef.current = false;
                      setAcceptingInvite(false);
                    }
                  }}
                  className="h-12 rounded-2xl font-display font-extrabold text-sm"
                >
                  {acceptingInvite ? "Entrando..." : "Aceitar Desafio"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Alerta de Recusa de Desafio */}
      {rejectNotice && (
        <div className="fixed bottom-4 right-4 z-50 rounded-2xl bg-destructive text-destructive-foreground px-4 py-3 shadow-2xl text-xs font-bold animate-in fade-in slide-in-from-bottom-2 flex items-center gap-2">
          <span>❌ {rejectNotice}</span>
        </div>
      )}

      {/* Confirmação de Abandono de Partida Ranqueada */}
      <AlertDialog open={confirmAbandonOpen} onOpenChange={setConfirmAbandonOpen}>
        <AlertDialogContent className="rounded-3xl border-2">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-xl font-black text-destructive">
              Abandonar Desafio Ranqueado?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-muted-foreground">
              Você está disputando uma partida oficial do <b>Torneio Mensal Ranqueado</b>.
              Se sair agora antes de finalizar a atividade, o seu progresso não será computado no ranking e a tentativa será perdida.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="rounded-xl font-bold">
              Continuar Jogando
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAbandon}
              className="rounded-xl font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Sim, Abandonar Partida
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
    </div>
  );
}

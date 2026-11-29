import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ShieldAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { GAME_NAMES, onMatchSaved, type GameId } from "./game-storage";
import { hasSyncedGameRecordsFromCloud, recordGameStageScore } from "./game-records";
import { RECORD_STAGE_MAX_POINTS } from "./career-points";
import { dispatchProgressionCelebration } from "./progression-celebrations";
import { stageForPlayer } from "./player-profile";
import {
  loadAdminConfig,
  type PlatformAdminConfig,
} from "./game-codes";
import {
  CLOUD_SESSION_EXPIRED_EVENT,
  executeActivitySeasonReset,
  executeRankedSeasonResetAsync,
  executeRankingReset,
  getActiveAccount,
  getAdminPin,
  hasValidCloudSessionTicket,
  isAdminUnlockedSession,
  playfabRecordMatch,
  playfabRecoverByNameAndBirthdate,
  playfabSignIn,
  playfabSignOut,
  playfabSignUp,
  playfabSaveDungeonProfileUpdate,
  playfabUpdatePlayerCards,
  playfabUnlockGames,
  pushAdminConfigToPlayFab,
  setAdminUnlockedSession,
  syncAdminConfigFromPlayFab,
  syncPlayFabServerClock,
  syncSinglePlayerFromPlayFab,
  isPlayFabConfigured,
  grantSpecialRobotMedal,
  grantSpaceQuestAuraMedal,
  type PushAdminConfigOptions,
  type SpaceQuestMedalId,
  type GameStatRow,
  type PlayerProfile,
  type SignUpData,
} from "./playfab";
import { markPlayerDisconnected } from "./presence";
import type { MedalDefinition } from "./medals-catalog";

export const OPEN_REAUTH_LOGIN_EVENT = "desafios:open-reauth-login";

export type { PlayerProfile, GameStatRow, SignUpData };

interface AuthValue {
  loading: boolean;
  profile: PlayerProfile | null;
  unlocked: GameId[];
  stats: GameStatRow[];
  adminConfig: PlatformAdminConfig;
  isAdmin: boolean;
  cloudSessionExpired: boolean;
  openReloginDialog: () => void;
  signUp: (data: SignUpData) => Promise<{
    error: string | null;
    recoveredNick?: string;
  }>;
  signIn: (
    identifier: string,
    password: string,
  ) => Promise<{
    error: string | null;
    recoveredNick?: string;
    needsRecovery?: boolean;
  }>;
  recoverByNameAndBirthdate: (
    fullName: string,
    birthdate: string,
  ) => Promise<{
    error: string | null;
    recoveredNick?: string;
    derivedPassword?: string;
  }>;
  signOut: () => Promise<void>;
  unlockGames: (games: GameId[]) => Promise<void>;
  updatePlayerCards: (args: {
    cards: Record<string, number>;
    unopenedPacks?: Record<string, number>;
    packsOpenedDelta?: number;
    requireServerSync?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateDungeonProfile: (
    updater: (profile: PlayerProfile) => PlayerProfile,
  ) => Promise<PlayerProfile | null>;
  recordMatch: (args: {
    gameId: GameId;
    mode?: string;
    won?: boolean;
    isTeam?: boolean;
    score: number;
    level: number;
    correct: number;
    wrong?: number;
    tournamentPoints?: number;
    tournamentRankId?: string;
    isDraw?: boolean;
    opponentSchool?: string;
  }) => Promise<void>;
  awardSpecialRobotMedal: (
    medalId: "m_rpg_ametista" | "m_rpg_carmesim",
  ) => Promise<{ success: boolean; medal?: MedalDefinition; profile?: PlayerProfile }>;
  awardSpaceQuestMedal: (
    medalId: SpaceQuestMedalId,
  ) => Promise<{ success: boolean; medal?: MedalDefinition; profile?: PlayerProfile }>;
  updateAdminConfig: (next: PlatformAdminConfig, options?: PushAdminConfigOptions) => Promise<void>;
  triggerReset: (options: {
    clearXp: boolean;
    newSeasonName?: string;
    reason?: string;
  }) => Promise<void>;
  triggerActivitySeasonReset: (options: {
    isBetaEnd?: boolean;
    newSeasonName?: string;
    reason?: string;
  }) => Promise<void>;
  triggerRankedSeasonReset: (options?: {
    newSeasonName?: string;
    reason?: string;
  }) => Promise<void>;
  unlockAdminWithPin: (pin: string) => boolean;
  lockAdmin: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function usePlayerAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePlayerAuth must be used inside PlayerAuthProvider");
  return ctx;
}

export function PlayerAuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [unlocked, setUnlocked] = useState<GameId[]>([]);
  const [stats, setStats] = useState<GameStatRow[]>([]);
  const [adminConfig, setAdminConfig] = useState<PlatformAdminConfig>(() => loadAdminConfig());
  const [adminPinUnlocked, setAdminPinUnlocked] = useState(false);
  const [adminPanelLocked, setAdminPanelLocked] = useState(false);
  const [sessionKickedTime, setSessionKickedTime] = useState<string | null>(null);
  const [cloudSessionExpired, setCloudSessionExpired] = useState(false);

  const syncCloudSessionStatus = useCallback((hasProfile: boolean) => {
    setCloudSessionExpired(Boolean(hasProfile && !hasValidCloudSessionTicket()));
  }, []);

  const openReloginDialog = useCallback(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(OPEN_REAUTH_LOGIN_EVENT));
    }
  }, []);

  const loadState = useCallback(async () => {
    const syncedCfg = await syncAdminConfigFromPlayFab();
    setAdminConfig(syncedCfg);
    setAdminPinUnlocked(isAdminUnlockedSession());

    const active = getActiveAccount();
    if (active) {
      setProfile({ ...active.profile });
      setUnlocked([...active.unlocked]);
      setStats([...active.stats]);
      syncCloudSessionStatus(true);
      if (isPlayFabConfigured()) {
        void syncPlayFabServerClock();
        const targetId = active.profile.nickNormalized || active.profile.id;
        void syncSinglePlayerFromPlayFab(targetId).then(() => {
          const synced = getActiveAccount();
          if (synced) {
            setProfile({ ...synced.profile });
            setUnlocked([...synced.unlocked]);
            setStats([...synced.stats]);
            syncCloudSessionStatus(true);
          }
        });
      }
    } else {
      setProfile(null);
      setUnlocked([]);
      setStats([]);
      syncCloudSessionStatus(false);
    }
    setLoading(false);
  }, [syncCloudSessionStatus]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Periodically check if a scheduled ADM reset has become due or if focus changed
  useEffect(() => {
    let lastFocusSync = Date.now();
    const onFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (Date.now() - lastFocusSync < 30_000) return; // no máximo 1 consulta a cada 30s
      lastFocusSync = Date.now();
      void syncAdminConfigFromPlayFab().then((cfg) => setAdminConfig(cfg));
      const active = getActiveAccount();
      if (active && isPlayFabConfigured()) {
        const targetId = active.profile.nickNormalized || active.profile.id;
        void syncSinglePlayerFromPlayFab(targetId).then(() => {
          const synced = getActiveAccount();
          if (synced) {
            setProfile({ ...synced.profile });
            setUnlocked([...synced.unlocked]);
            setStats([...synced.stats]);
          }
        });
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const onAdminCfgEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<PlatformAdminConfig>)?.detail;
      if (detail) {
        setAdminConfig(detail);
      } else {
        setAdminConfig(loadAdminConfig());
      }
    };
    window.addEventListener("desafios:admin-config-updated", onAdminCfgEvent);
    let lastCloudPollAt = Date.now();
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const nowMs = Date.now();
      // Propaga mudanças de rolloutFlags e configuração ADM para alunos ativos em TODAS as rotas a cada 30s
      if (isPlayFabConfigured() && nowMs - lastCloudPollAt >= 30_000) {
        lastCloudPollAt = nowMs;
        void syncAdminConfigFromPlayFab().then((cfg) => setAdminConfig(cfg));
      }
      const cfg = loadAdminConfig();
      if (cfg.scheduledResetAt && nowMs >= new Date(cfg.scheduledResetAt).getTime()) {
        void loadState();
      }
    }, 15_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("desafios:admin-config-updated", onAdminCfgEvent);
      window.clearInterval(id);
    };
  }, [loadState]);

  const signUp = useCallback(async (data: SignUpData) => {
    const res = await playfabSignUp(data);
    if (res.error || !res.account) {
      return { error: res.error ?? "Não foi possível criar o perfil." };
    }
    setAdminPanelLocked(false);
    setProfile({ ...res.account.profile });
    setUnlocked([...res.account.unlocked]);
    setStats([...res.account.stats]);
    syncCloudSessionStatus(true);
    return { error: null, recoveredNick: res.recoveredNick };
  }, [syncCloudSessionStatus]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    const res = await playfabSignIn(identifier, password);
    if (res.error || !res.account) {
      return {
        error: res.error ?? "Apelido/nome ou senha incorretos.",
        needsRecovery: res.needsRecovery,
      };
    }
    setAdminPanelLocked(false);
    setProfile({ ...res.account.profile });
    setUnlocked([...res.account.unlocked]);
    setStats([...res.account.stats]);
    syncCloudSessionStatus(true);
    return { error: null, recoveredNick: res.recoveredNick };
  }, [syncCloudSessionStatus]);

  const recoverByNameAndBirthdate = useCallback(
    async (fullName: string, birthdate: string) => {
      const res = await playfabRecoverByNameAndBirthdate(fullName, birthdate);
      if (res.error || !res.account) {
        return { error: res.error ?? "Conta não encontrada." };
      }
      setProfile({ ...res.account.profile });
      setUnlocked([...res.account.unlocked]);
      setStats([...res.account.stats]);
      syncCloudSessionStatus(true);
      return {
        error: null,
        recoveredNick: res.recoveredNick,
        derivedPassword: res.derivedPassword,
      };
    },
    [syncCloudSessionStatus],
  );

  const signOut = useCallback(async () => {
    const active = getActiveAccount();
    if (active?.profile) {
      markPlayerDisconnected({
        playerId: active.profile.id,
        playfabId: active.profile.playfabId,
        nick: active.profile.nick,
        nickNormalized: active.profile.nickNormalized,
      });
    }
    playfabSignOut();
    setProfile(null);
    setUnlocked([]);
    setStats([]);
    setAdminPinUnlocked(false);
    setAdminPanelLocked(false);
    setCloudSessionExpired(false);
  }, []);

  // Monitora expiração do SessionTicket do PlayFab (24h) e atualizações em outras abas (anti-duplicidade)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onExpired = () => {
      syncCloudSessionStatus(Boolean(getActiveAccount()));
    };
    const onStorage = (evt: StorageEvent) => {
      syncCloudSessionStatus(Boolean(getActiveAccount()));
      if (!evt.key || evt.key === "desafios-playfab-registry-v1" || evt.key === "desafios-playfab-session-v1") {
        const latest = getActiveAccount();
        if (latest) {
          setProfile({ ...latest.profile });
          setUnlocked([...latest.unlocked]);
          setStats([...latest.stats]);
        } else {
          setProfile(null);
          setUnlocked([]);
          setStats([]);
        }
      }
    };
    window.addEventListener(CLOUD_SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CLOUD_SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener("storage", onStorage);
    };
  }, [syncCloudSessionStatus]);

  // Sessão Única Modelo A: Ouvinte para desconexão automática caso a conta seja conectada em outro aparelho
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onSessionTerminated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const d = detail?.timestamp ? new Date(detail.timestamp) : new Date();
      const timeStr = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      void signOut();
      setSessionKickedTime(timeStr);
    };

    window.addEventListener("desafios:session-terminated", onSessionTerminated);
    return () => {
      window.removeEventListener("desafios:session-terminated", onSessionTerminated);
    };
  }, [signOut]);

  const unlockGames = useCallback(async (games: GameId[]) => {
    if (games.length === 0) return;
    const next = await playfabUnlockGames(games);
    if (next.length > 0) setUnlocked(next);
  }, []);

  const recordMatch = useCallback(
    async (args: {
      gameId: GameId;
      mode?: string;
      won?: boolean;
      isTeam?: boolean;
      score: number;
      level: number;
      correct: number;
      wrong?: number;
      tournamentPoints?: number;
      tournamentRankId?: string;
      isDraw?: boolean;
      opponentSchool?: string;
      brokeStageRecord?: boolean;
    }) => {
      const updated = await playfabRecordMatch(args);
      if (updated) {
        setProfile({ ...updated.profile });
        setStats([...updated.stats]);
        setUnlocked([...updated.unlocked]);
      }
    },
    [],
  );

  useEffect(() => {
    if (!profile) {
      onMatchSaved(null);
      return;
    }
    onMatchSaved((id, match) => {
      // Partidas do Torneio Semanal Ranqueado e da Arena X1 Online são processadas exclusivamente
      // por seus controladores dedicados (finishRankedEntry e X1MatchOverlay) para preservar isDraw,
      // evitar duplicidade de XP/vitórias/pontos de carreira e não poluir recordes de etapa.
      if (match.mode === "torneio_semanal" || match.mode === "x1_online") {
        return;
      }
      let brokeStageRecord = false;
      if (match.score > 0) {
        const stage = stageForPlayer(profile.school, profile.birthdate, new Date(), profile.ageStage).id;
        const stageRecRes = recordGameStageScore({
          gameId: id,
          stage,
          playerId: profile.id,
          nick: profile.nick,
          fullName: profile.full_name,
          school: profile.school,
          score: match.score,
          achievedAt: match.at ?? Date.now(),
        });
        brokeStageRecord = Boolean(stageRecRes?.isNewRecord && hasSyncedGameRecordsFromCloud());
        if (brokeStageRecord && stageRecRes) {
          dispatchProgressionCelebration({
            kind: "new_record",
            gameId: id,
            gameName: GAME_NAMES[id] ?? id,
            previousScore: stageRecRes.previousScore,
            newScore: match.score,
            previousHolderNicks: stageRecRes.previousHolders.map((h) => h.nick),
            playerNick: profile.nick,
            bonusCareerPoints: RECORD_STAGE_MAX_POINTS,
          });
        }
      }
      void recordMatch({
        gameId: id,
        mode: match.isTeam ? "equipes" : (match.mode ?? "padrao"),
        isTeam: match.isTeam,
        won: match.won,
        score: match.score,
        level: match.level,
        correct: match.correct,
        wrong: match.wrong,
        brokeStageRecord,
      });
    });
    return () => onMatchSaved(null);
  }, [profile, recordMatch]);

    const awardSpecialRobotMedal = useCallback(
      async (medalId: "m_rpg_ametista" | "m_rpg_carmesim") => {
        const res = await grantSpecialRobotMedal(medalId);
        if (res.success && res.profile) {
          setProfile({ ...res.profile });
        }
        return res;
      },
      [],
    );

    const awardSpaceQuestMedal = useCallback(
      async (medalId: SpaceQuestMedalId) => {
        const res = await grantSpaceQuestAuraMedal(medalId);
        if (res.success && res.profile) {
          setProfile({ ...res.profile });
        }
        return res;
      },
      [],
    );

    const updateAdminConfig = useCallback(
      async (next: PlatformAdminConfig, options?: PushAdminConfigOptions) => {
        const saved = await pushAdminConfigToPlayFab(next, options);
        setAdminConfig(saved);
      },
      [],
    );

  const triggerReset = useCallback(
    async (options: { clearXp: boolean; newSeasonName?: string; reason?: string }) => {
      const nextCfg = executeRankingReset(options);
      const syncedCfg = await pushAdminConfigToPlayFab(nextCfg, {
        domain: "season",
        allowSeasonChange: true,
      });
      setAdminConfig(syncedCfg);
      const active = getActiveAccount();
      if (active) {
        setProfile({ ...active.profile });
        setStats([...active.stats]);
      }
    },
    [],
  );

  const triggerActivitySeasonReset = useCallback(
    async (options: { isBetaEnd?: boolean; newSeasonName?: string; reason?: string }) => {
      const nextCfg = executeActivitySeasonReset(options);
      const syncedCfg = await pushAdminConfigToPlayFab(nextCfg, {
        domain: "season",
        allowSeasonChange: true,
      });
      setAdminConfig(syncedCfg);
      const active = getActiveAccount();
      if (active) {
        setProfile({ ...active.profile });
        setStats([...active.stats]);
      }
    },
    [],
  );

  const triggerRankedSeasonReset = useCallback(
    async (options?: { newSeasonName?: string; reason?: string }) => {
      const syncedCfg = await executeRankedSeasonResetAsync(options);
      setAdminConfig(syncedCfg);
      const active = getActiveAccount();
      if (active) {
        setProfile({ ...active.profile });
        setStats([...active.stats]);
      }
    },
    [],
  );

  const unlockAdminWithPin = useCallback((pin: string) => {
    const clean = pin.trim().toUpperCase();
    const expected = getAdminPin().toUpperCase();
    // Desacoplado do masterCode (código de professores para liberar jogos NÃO destrava o Painel ADM!)
    if (clean.length >= 4 && clean === expected) {
      setAdminUnlockedSession(true);
      setAdminPinUnlocked(true);
      setAdminPanelLocked(false);
      return true;
    }
    return false;
  }, []);

  const lockAdmin = useCallback(() => {
    setAdminUnlockedSession(false);
    setAdminPinUnlocked(false);
    setAdminPanelLocked(true);
  }, []);

  const isAdmin = !adminPanelLocked && Boolean(profile?.isAdmin || adminPinUnlocked);

  const updatePlayerCards = useCallback(
    async (args: {
      cards: Record<string, number>;
      unopenedPacks?: Record<string, number>;
      packsOpenedDelta?: number;
      requireServerSync?: boolean;
    }) => {
      try {
        const updated = await playfabUpdatePlayerCards(args);
        if (updated) {
          setProfile({ ...updated });
          return { ok: true };
        }
        return { ok: false, error: "Sessão de jogador não encontrada." };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error && err.message
              ? err.message
              : "Sem conexão com o servidor. Tente novamente.",
        };
      }
    },
    [],
  );

  const updateDungeonProfile = useCallback(
    async (updater: (profile: PlayerProfile) => PlayerProfile) => {
      const updated = await playfabSaveDungeonProfileUpdate(updater);
      if (updated) {
        setProfile({ ...updated });
      }
      return updated;
    },
    [],
  );

  const value = useMemo<AuthValue>(
    () => ({
      loading,
      profile,
      unlocked,
      stats,
      adminConfig,
      isAdmin,
      cloudSessionExpired,
      openReloginDialog,
      signUp,
      signIn,
      recoverByNameAndBirthdate,
      signOut,
      unlockGames,
      updatePlayerCards,
      updateDungeonProfile,
      recordMatch,
      awardSpecialRobotMedal,
      awardSpaceQuestMedal,
      updateAdminConfig,
      triggerReset,
      triggerActivitySeasonReset,
      triggerRankedSeasonReset,
      unlockAdminWithPin,
      lockAdmin,
      refresh: loadState,
    }),
    [
      loading,
      profile,
      unlocked,
      stats,
      adminConfig,
      isAdmin,
      cloudSessionExpired,
      openReloginDialog,
      signUp,
      signIn,
      recoverByNameAndBirthdate,
      signOut,
      unlockGames,
      updatePlayerCards,
      updateDungeonProfile,
      recordMatch,
      awardSpecialRobotMedal,
      awardSpaceQuestMedal,
      updateAdminConfig,
      triggerReset,
      triggerActivitySeasonReset,
      triggerRankedSeasonReset,
      unlockAdminWithPin,
      lockAdmin,
      loadState,
    ],
  );

  return (
    <Ctx.Provider value={value}>
      {children}

      {/* Alerta de Segurança: Desconexão por Acesso em Outro Aparelho (Modelo A) */}
      <Dialog open={Boolean(sessionKickedTime)} onOpenChange={(open) => !open && setSessionKickedTime(null)}>
        <DialogContent className="w-[92vw] max-w-md rounded-3xl border border-destructive/40 bg-card p-6 shadow-2xl">
          <DialogHeader className="flex flex-col items-center text-center space-y-2">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-destructive/15 text-destructive border border-destructive/30">
              <ShieldAlert className="h-9 w-9 animate-pulse" />
            </div>
            <DialogTitle className="font-display text-xl font-extrabold text-foreground">
              Sessão Conectada em Outro Aparelho
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Sua conta foi conectada em outro dispositivo às <b>{sessionKickedTime}</b>.
              Por medidas de segurança, um perfil só pode permanecer ativo em <b>um único aparelho por vez</b>, e este aparelho foi desconectado automaticamente.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-left text-xs text-amber-700 dark:text-amber-300">
            ⚠️ <b>Atenção:</b> Se não foi você quem conectou em outro aparelho, comunique seu professor ou a coordenação escolar imediatamente.
          </div>

          <Button
            type="button"
            onClick={() => setSessionKickedTime(null)}
            className="w-full h-11 rounded-xl text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Entendi
          </Button>
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

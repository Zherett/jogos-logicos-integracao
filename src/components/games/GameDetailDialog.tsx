import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Trophy,
  Star,
  Play,
  User,
  Sparkles,
  Gamepad2,
  CheckCircle2,
  CheckCircle,
  HelpCircle,
  Lightbulb,
  KeyRound,
  Target,
  ChevronDown,
  Lock,
  Award,
} from "lucide-react";
import type { GameRegistration } from "@/lib/game-registry";
import type { GameId } from "@/lib/game-storage";
import type { StageGameRecord, RecordHolder } from "@/lib/game-records";
import { getGameInstructions } from "@/lib/game-instructions";
import {
  calculateMedalProgress,
  getGameMedalsProgress,
  getMedalProgressStyle,
  getMedalRarityInfo,
  type MedalDefinition,
  type PlayerUnlockedMedal,
} from "@/lib/medals-catalog";
import { MEDAL_POINTS_REWARDS } from "@/lib/career-points";
import { loadAdminConfig } from "@/lib/game-codes";
import { loadSpecialEvents, loadRecurringEvents } from "@/lib/custom-events";
import { loadRegistryReadOnly, type GameStatRow, type PlayerProfile } from "@/lib/playfab";
import { getCachedMedalPioneers } from "@/lib/medal-pioneers";
import { MedalIcon } from "./MedalIcon";
import { MedalDetailModal } from "./MedalDetailModal";

interface GameDetailDialogProps {
  game: GameRegistration | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPlay: (gameId: GameId) => void;
  personalStats: { bestScore: number; bestLevel: number; plays?: number };
  unlockedMedals?: Array<string | PlayerUnlockedMedal>;
  playerProfile?: PlayerProfile | null;
  playerStats?: GameStatRow[];
  stageRecord?: StageGameRecord | null;
  stageName?: string;
  isUnlocked?: boolean;
  onOpenCodeGate?: () => void;
  isLevelLocked?: boolean;
  requiredLevel?: number;
  isGuest?: boolean;
}

export function GameDetailDialog({
  game,
  open,
  onOpenChange,
  onPlay,
  personalStats,
  unlockedMedals = [],
  playerProfile = null,
  playerStats = [],
  stageRecord,
  stageName,
  isUnlocked = true,
  onOpenCodeGate,
  isLevelLocked = false,
  requiredLevel = 1,
  isGuest = false,
}: GameDetailDialogProps) {
  const [expandedDetails, setExpandedDetails] = useState(false);
  const [medalsModalOpen, setMedalsModalOpen] = useState(false);
  const [selectedMedal, setSelectedMedal] = useState<MedalDefinition | null>(null);

  useEffect(() => {
    if (open) {
      setExpandedDetails(false);
      setMedalsModalOpen(false);
      setSelectedMedal(null);
    }
  }, [open, game?.id]);

  const cfg = loadAdminConfig();
  const events = useMemo(() => [...loadSpecialEvents(), ...loadRecurringEvents()], [open, game?.id]);

  const gameMedalsProgress = useMemo(() => {
    if (!game) {
      return { total: 0, earned: 0, remaining: 0, medals: [] as MedalDefinition[] };
    }
    return getGameMedalsProgress(game.id, unlockedMedals, cfg.customMedals, events);
  }, [game, unlockedMedals, cfg.customMedals, events]);

  const unlockedMap = useMemo(() => {
    const map = new Map<string, PlayerUnlockedMedal>();
    for (const entry of unlockedMedals) {
      if (typeof entry === "string") {
        if (entry) map.set(entry, { medalId: entry, unlockedAt: "" });
      } else if (entry?.medalId) {
        map.set(entry.medalId, entry);
      }
    }
    return map;
  }, [unlockedMedals]);

  const pioneers = useMemo(() => {
    if (!medalsModalOpen) return {};
    try {
      const reg = loadRegistryReadOnly();
      const players = Object.values(reg)
        .map((a) => a?.profile)
        .filter((p): p is PlayerProfile => Boolean(p));
      const persisted = loadAdminConfig().persistedMedalPioneers;
      return getCachedMedalPioneers(players, persisted) ?? {};
    } catch {
      return getCachedMedalPioneers(undefined, loadAdminConfig().persistedMedalPioneers) ?? {};
    }
  }, [medalsModalOpen, playerProfile?.id, unlockedMedals]);

  const sortedGameMedals = useMemo(() => {
    if (!medalsModalOpen || !game) return [];
    return gameMedalsProgress.medals
      .map((medal) => ({
        medal,
        unlocked: unlockedMap.get(medal.id) ?? null,
        progress: calculateMedalProgress(medal, playerProfile, playerStats),
      }))
      .sort((a, b) => {
        const aUnlocked = Boolean(a.unlocked);
        const bUnlocked = Boolean(b.unlocked);
        if (aUnlocked && !bUnlocked) return -1;
        if (!aUnlocked && bUnlocked) return 1;
        if (!aUnlocked && !bUnlocked && b.progress.percent !== a.progress.percent) {
          return b.progress.percent - a.progress.percent;
        }
        return a.medal.title.localeCompare(b.medal.title, "pt-BR");
      });
  }, [medalsModalOpen, game, gameMedalsProgress.medals, unlockedMap, playerProfile, playerStats]);

  const selectedMedalEntry = useMemo(
    () => (selectedMedal ? sortedGameMedals.find((e) => e.medal.id === selectedMedal.id) ?? null : null),
    [selectedMedal, sortedGameMedals],
  );

  if (!game) return null;

  const instructions = getGameInstructions(game.id);
  const { total: totalGameMedals, earned: earnedGameMedals } = gameMedalsProgress;
  const medalStyle = getMedalProgressStyle(earnedGameMedals, totalGameMedals);
  const playsCount = personalStats.plays ?? 0;

  function handleStartPlay() {
    onOpenChange(false);
    onPlay(game!.id);
  }

  function handleUnlock() {
    onOpenChange(false);
    onOpenCodeGate?.();
  }

  const medalsBadgeButton = (
    <button
      type="button"
      onClick={() => setMedalsModalOpen(true)}
      aria-label={`Ver medalhas de ${game.title}: ${earnedGameMedals} de ${totalGameMedals}`}
      title="Clique para ver todas as medalhas deste jogo e seu progresso"
      className={`shrink-0 inline-flex flex-col items-center justify-center rounded-2xl border px-3 py-2 min-w-[68px] transition-all cursor-pointer hover:scale-[1.04] active:scale-95 ${medalStyle.cardClass}`}
    >
      <Award className={`h-4 w-4 ${medalStyle.textClass}`} />
      <div className={`mt-0.5 flex items-baseline justify-center gap-0.5 leading-none ${medalStyle.textClass}`}>
        <span className="font-display text-base sm:text-lg font-black">
          {earnedGameMedals}
        </span>
        <span className="text-[11px] sm:text-xs font-extrabold opacity-80">
          /{totalGameMedals}
        </span>
      </div>
    </button>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6 rounded-3xl border-2 border-primary/30 shadow-2xl">
          <DialogHeader className="space-y-3 text-left">
            {/* Mobile (< sm): Ícone maior à esquerda + Medalhas encaixadas abaixo do X à direita; Título + Descrição completa embaixo */}
            <div className="flex flex-col gap-3 sm:hidden">
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${game.gradient} text-white shadow-lg ring-4 ring-primary/10`}
                >
                  {React.isValidElement(game.icon)
                    ? React.cloneElement(game.icon as React.ReactElement<{ className?: string }>, {
                        className: "h-11 w-11",
                      })
                    : game.icon}
                </div>

                <div className="pt-6">
                  {medalsBadgeButton}
                </div>
              </div>

              <div className="min-w-0 space-y-1">
                {(!isUnlocked || isLevelLocked) && (
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    {!isUnlocked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        <KeyRound className="h-3 w-3" /> Bloqueado por Código
                      </span>
                    )}
                    {isLevelLocked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                        <Lock className="h-3 w-3" /> Requer Nível {requiredLevel}
                      </span>
                    )}
                  </div>
                )}
                <DialogTitle className="font-display text-2xl font-black text-foreground tracking-tight leading-tight">
                  {game.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground font-medium leading-relaxed">
                  {game.subtitle}
                </DialogDescription>
              </div>
            </div>

            {/* Desktop (sm+): Layout horizontal limpo com Ícone + Título/Descrição + Medalhas compactas */}
            <div className="hidden sm:flex items-center justify-between gap-4 pr-7">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <div
                  className={`grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${game.gradient} text-white shadow-lg ring-4 ring-primary/10`}
                >
                  {React.isValidElement(game.icon)
                    ? React.cloneElement(game.icon as React.ReactElement<{ className?: string }>, {
                        className: "h-11 w-11",
                      })
                    : game.icon}
                </div>

                <div className="min-w-0 flex-1">
                  {(!isUnlocked || isLevelLocked) && (
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {!isUnlocked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          <KeyRound className="h-3 w-3" /> Bloqueado por Código
                        </span>
                      )}
                      {isLevelLocked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                          <Lock className="h-3 w-3" /> Requer Nível {requiredLevel}
                        </span>
                      )}
                    </div>
                  )}
                  <DialogTitle className="font-display text-3xl font-black text-foreground tracking-tight leading-tight">
                    {game.title}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground font-medium leading-relaxed mt-0.5">
                    {game.subtitle}
                  </DialogDescription>
                </div>
              </div>

              {medalsBadgeButton}
            </div>
          </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* 1. Estatísticas: Recorde Pessoal (2 subcontainers) x Recorde da Plataforma */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Seu Desempenho + Partidas Jogadas */}
            <div className="rounded-2xl border bg-card p-3 shadow-2xs grid grid-cols-2 divide-x divide-border gap-2">
              <div className="space-y-0.5 pr-1">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  <User className="h-3.5 w-3.5 text-primary" /> Seu Desempenho
                </div>
                <div className="font-display text-lg font-black text-foreground flex items-center gap-1.5">
                  <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0" />
                  <span>{personalStats.bestScore.toLocaleString("pt-BR")} pts</span>
                </div>
                <div className="text-[11px] font-bold text-primary">
                  Nível {personalStats.bestLevel}
                </div>
              </div>

              <div className="space-y-0.5 pl-3 flex flex-col justify-center">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  <Gamepad2 className="h-3.5 w-3.5 text-primary" /> Partidas
                </div>
                <div className="font-display text-lg font-black text-foreground">
                  {playsCount}
                </div>
                <div className="text-[11px] font-medium text-muted-foreground">
                  {playsCount === 1 ? "partida jogada" : "partidas jogadas"}
                </div>
              </div>
            </div>

            {/* Maior Ranking / Recorde Atual da Plataforma */}
            <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-500/10 via-card to-amber-500/5 p-3 shadow-2xs flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" /> Recorde da Plataforma
                </div>
                <div className="font-display text-lg font-black text-amber-600 dark:text-amber-400">
                  {stageRecord && stageRecord.score > 0
                    ? `${stageRecord.score.toLocaleString("pt-BR")} pts`
                    : "Sem recorde"}
                </div>
                <p className="text-[10px] text-muted-foreground truncate font-medium">
                  {stageRecord && stageRecord.holders.length > 0
                    ? `Detentor: ${stageRecord.holders.map((h: RecordHolder) => h.nick).join(", ")}`
                    : "Seja o primeiro a marcar!"}
                </p>
              </div>
              {stageName && (
                <div className="shrink-0 text-right">
                  <span className="inline-flex items-center rounded-lg bg-amber-500/15 px-2 py-0.5 text-[9px] font-extrabold text-amber-700 dark:text-amber-300">
                    {stageName}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 2. Objetivo do Jogo & Detalhes Expansíveis */}
          <div className="rounded-2xl border bg-secondary/30 p-3.5 sm:p-4 space-y-3">
            <div>
              <div className="flex items-center gap-1.5 font-display text-xs sm:text-sm font-extrabold text-foreground uppercase tracking-wide">
                <Target className="h-4 w-4 text-primary" /> Objetivo do Jogo
              </div>
              <p className="text-xs sm:text-sm text-foreground/90 font-medium leading-relaxed mt-1">
                {instructions.objective}
              </p>
            </div>

            {/* Gatilho Expansível para Detalhes */}
            <button
              type="button"
              onClick={() => setExpandedDetails((prev) => !prev)}
              className="w-full flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5" />
                {expandedDetails
                  ? "Recolher detalhes de como jogar"
                  : "Ver detalhes de como jogar, comandos e dicas"}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${
                  expandedDetails ? "rotate-180" : ""
                }`}
              />
            </button>

            {/* Conteúdo Expansível (Passo a passo, Comandos e Dicas) */}
            {expandedDetails && (
              <div className="space-y-3 pt-1 border-t border-border/60 animate-in fade-in duration-200">
                <div>
                  <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-foreground uppercase tracking-wide mb-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Passo a Passo de Como Jogar
                  </div>
                  <ul className="space-y-1.5">
                    {instructions.howToPlay.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-muted-foreground">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                        <span className="leading-snug">{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="rounded-xl border bg-card p-2.5 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-primary">
                      <Gamepad2 className="h-3 w-3" /> Comandos & Controles
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed font-medium">
                      {instructions.controls}
                    </p>
                  </div>

                  <div className="rounded-xl border bg-card p-2.5 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-amber-500">
                      <Lightbulb className="h-3 w-3" /> Dica & Pontuação
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed font-medium">
                      {instructions.tips}{" "}
                      <span className="block mt-1 font-bold text-foreground">
                        {instructions.scoring}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Informação Progressiva: Lógica Matemática */}
          {game.id === "logica" && (
            <div className="rounded-2xl border border-primary/20 bg-card p-3.5 space-y-1">
              <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Operações Progressivas
              </span>
              <p className="text-xs text-muted-foreground">
                Todas as operações (+, −, ×, ÷) são liberadas e aumentam de dificuldade automaticamente conforme você avança de nível.
              </p>
            </div>
          )}

          {/* 4. Informação Progressiva: Plano Cartesiano */}
          {game.id === "cartesiano" && (
            <div className="rounded-2xl border border-primary/20 bg-card p-3.5 space-y-1">
              <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Target className="h-3.5 w-3.5" /> Grade Progressiva
              </span>
              <p className="text-xs text-muted-foreground">
                O tamanho do plano escala automaticamente conforme você avança de nível: <b>8×8</b> (Nível 1) → <b>10×10</b> (Nível 2) → <b>15×15</b> (Nível 3).
              </p>
            </div>
          )}

          {/* Mensagem Informativa para Alunos em Modo Visitante */}
          {isGuest && (
            <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 p-3 text-center text-xs text-sky-800 dark:text-sky-300 font-medium">
              💡 <b>Modo Visitante:</b> Você pode jogar à vontade para praticar! Para salvar pontuações, subir de nível e conquistar medalhas, entre com sua conta de aluno.
            </div>
          )}

          {/* 5. Ação Principal / Botão Jogar */}
          <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-xl border px-4 py-2.5 font-display text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
            >
              Fechar
            </button>

            <div className="flex-1 flex justify-center">
              {isLevelLocked ? (
                <button
                  type="button"
                  disabled
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-muted border border-border px-8 py-3.5 sm:py-4 font-display text-sm sm:text-base font-black text-muted-foreground cursor-not-allowed opacity-80"
                >
                  <Lock className="h-5 w-5" />
                  Bloqueado (Alcance o Nível {requiredLevel})
                </button>
              ) : isUnlocked ? (
                <button
                  type="button"
                  onClick={handleStartPlay}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-3 rounded-2xl bg-primary px-10 py-3.5 sm:py-4 font-display text-lg sm:text-xl font-black text-primary-foreground shadow-xl shadow-primary/30 hover:bg-primary/90 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  <Play className="h-6 w-6 fill-current" />
                  JOGAR
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleUnlock}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-6 py-3.5 font-display text-sm font-black text-white shadow-lg shadow-amber-500/25 hover:bg-amber-600 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  <KeyRound className="h-5 w-5" />
                  Inserir Código para Liberar Jogo
                </button>
              )}
            </div>

            {/* Elemento fantasma para manter simetria do botão central no desktop */}
            <div className="hidden sm:block w-[72px]" />
          </div>
        </div>
      </DialogContent>
    </Dialog>

    {/* Submodal: Lista de Medalhas deste Jogo */}
    <Dialog open={medalsModalOpen} onOpenChange={setMedalsModalOpen}>
      <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col overflow-hidden p-4 sm:p-6 rounded-3xl border-2 border-primary/30 shadow-2xl">
        <DialogHeader className="shrink-0 space-y-1.5 text-left pr-6">
          <div className="flex items-center gap-2.5">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${medalStyle.cardClass}`}>
              <Award className={`h-5 w-5 ${medalStyle.textClass}`} />
            </div>
            <div className="min-w-0">
              <DialogTitle className="font-display text-lg sm:text-xl font-black text-foreground truncate">
                Medalhas — {game.title}
              </DialogTitle>
              <DialogDescription className="text-xs font-semibold text-muted-foreground">
                {earnedGameMedals} de {totalGameMedals} conquistadas • Clique em uma medalha para ver os detalhes
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isGuest && (
          <div className="shrink-0 rounded-2xl border border-sky-400/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-300 font-medium">
            💡 Entre na sua conta de aluno para acompanhar seu progresso e desbloquear estas medalhas.
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 pt-1">
          {sortedGameMedals.length === 0 ? (
            <div className="rounded-2xl border bg-secondary/20 p-6 text-center text-xs text-muted-foreground">
              Nenhuma medalha cadastrada para este jogo ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sortedGameMedals.map(({ medal: m, unlocked, progress }) => {
                const isMedalUnlocked = Boolean(unlocked);
                const isSecretLocked = Boolean(m.isSecret && !isMedalUnlocked);
                const isSecretRevealed = Boolean(m.isSecret && isMedalUnlocked);
                const rarity = getMedalRarityInfo(m.rarity);
                const stackCount = unlocked?.count ?? 1;
                const showStackBadge = isMedalUnlocked && (m.isStackable || stackCount > 1);

                return (
                  <div
                    key={m.id}
                    onClick={() => setSelectedMedal(m)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedMedal(m);
                      }
                    }}
                    className={`group relative flex flex-col justify-between rounded-2xl border-2 p-3 transition-all cursor-pointer hover:scale-[1.01] active:scale-95 ${
                      isSecretRevealed
                        ? "bg-card border-emerald-400 ring-2 ring-emerald-400/80 shadow-[0_0_20px_rgba(34,197,94,0.8)] animate-pulse"
                        : isMedalUnlocked
                          ? `bg-card ${rarity.neonBorderClass}`
                          : isSecretLocked
                            ? "border-dashed border-amber-500/30 bg-secondary/15 hover:border-amber-500/60"
                            : "border-border/50 bg-secondary/20 hover:border-border hover:bg-secondary/40"
                    }`}
                    style={
                      isSecretRevealed
                        ? { boxShadow: "0 0 20px rgba(34, 197, 94, 0.8), inset 0 0 10px rgba(34, 197, 94, 0.25)" }
                        : undefined
                    }
                    role="button"
                    tabIndex={0}
                  >
                    {showStackBadge && (
                      <span
                        className="absolute -top-2.5 -right-2.5 flex h-6 min-w-6 px-1.5 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-zinc-950 font-mono text-[11px] font-black border-2 border-background shadow-md z-10"
                        title={`${stackCount}x medalha(s) conquistada(s)`}
                      >
                        {stackCount}
                      </span>
                    )}

                    <div className="flex items-start gap-2.5">
                      <div
                        className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${
                          isSecretRevealed
                            ? "border-emerald-400 bg-emerald-950/40 text-emerald-400 shadow-[0_0_12px_rgba(34,197,94,0.6)] animate-pulse"
                            : isMedalUnlocked
                              ? rarity.badgeBgClass
                              : isSecretLocked
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-500"
                                : "bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {isMedalUnlocked ? (
                          <div className={isSecretRevealed ? "text-emerald-400" : rarity.textColor}>
                            <MedalIcon name={m.iconName} className="h-5 w-5" />
                          </div>
                        ) : isSecretLocked ? (
                          <HelpCircle className="h-5 w-5 text-amber-500 animate-pulse" />
                        ) : (
                          <MedalIcon name={m.iconName} className="h-5 w-5 opacity-40" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider ${
                                isMedalUnlocked
                                  ? rarity.textColor
                                  : isSecretLocked
                                    ? "text-amber-500"
                                    : "text-muted-foreground"
                              }`}
                            >
                              {isSecretLocked ? "Secreta" : rarity.label}
                            </span>
                            <span className="text-[9px] font-extrabold text-amber-500">
                              {isSecretLocked ? "+?? pts" : `+${MEDAL_POINTS_REWARDS[m.rarity] ?? 20} pts`}
                            </span>
                          </div>
                          {isMedalUnlocked ? (
                            <span className="flex items-center gap-1 text-[9px] font-extrabold text-emerald-500">
                              <CheckCircle className="h-3 w-3" />
                              {showStackBadge ? `${stackCount}x Obtida` : "Obtida"}
                            </span>
                          ) : isSecretLocked ? (
                            <span className="text-[10px] font-black text-amber-500">?</span>
                          ) : (
                            <span className="text-[9px] font-bold text-muted-foreground">
                              {progress.percent}%
                            </span>
                          )}
                        </div>
                        <h5 className="truncate font-display text-xs font-black text-foreground">
                          {isSecretLocked ? "Medalha Secreta" : m.title}
                        </h5>
                        <p className="line-clamp-2 text-[10px] text-muted-foreground leading-tight mt-0.5">
                          {isSecretLocked
                            ? "Medalha secreta. Jogue e descubra como conquistá-la!"
                            : m.description}
                        </p>
                      </div>
                    </div>

                    {!isMedalUnlocked && !isSecretLocked && (progress.percent > 0 || progress.progressText) && (
                      <div className="mt-2 space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                        {progress.progressText && (
                          <p className="truncate text-[9px] font-medium text-muted-foreground">
                            {progress.progressText}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>

    <MedalDetailModal
      open={Boolean(selectedMedal)}
      onOpenChange={(v) => {
        if (!v) setSelectedMedal(null);
      }}
      medal={selectedMedal}
      unlockedInfo={selectedMedalEntry?.unlocked}
      pioneer={selectedMedal ? (pioneers[selectedMedal.id] ?? null) : null}
      progressText={selectedMedalEntry?.progress.progressText}
      percentComplete={selectedMedalEntry?.progress.percent ?? 0}
    />
    </>
  );
}

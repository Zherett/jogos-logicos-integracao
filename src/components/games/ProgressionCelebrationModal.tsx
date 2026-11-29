import { useEffect, useRef, useState } from "react";
import { ArrowRight, Crown, Sparkles, Star, Trophy, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { usePlayerAuth } from "@/lib/player-auth";
import { levelProgress, levelTitle } from "@/lib/player-profile";
import {
  CELEBRATION_EVENT_NAME,
  detectLevelUpTransition,
  sortCelebrationsByPriority,
  type LevelUpCelebrationPayload,
  type NewRecordCelebrationPayload,
  type ProgressionCelebrationPayload,
  type RankUpCelebrationPayload,
} from "@/lib/progression-celebrations";
import { playLevelUpSound, playNewRecordSound, playRankUpSound } from "@/lib/sound";
import { TournamentRankBadge } from "./TournamentRankBadge";

/**
 * Modal global e em fila para celebrações de progressão:
 * 1) Novo Recorde do Jogo (som épico + comparativo anterior x atual)
 * 2) Subida de Rank na Ranqueada (giro 3D do emblema + pontos/XP)
 * 3) Subida de Nível (barra de XP enchendo + reiniciando + giro 3D do nível)
 */
export function ProgressionCelebrationModal() {
  const auth = usePlayerAuth();
  const [queue, setQueue] = useState<ProgressionCelebrationPayload[]>([]);
  const [current, setCurrent] = useState<ProgressionCelebrationPayload | null>(null);

  // Rastreia transições de nível automaticamente para o jogador logado
  const prevProfileRef = useRef<{ id: string; level: number; xp: number } | null>(null);

  useEffect(() => {
    const profile = auth.profile;
    if (!profile) {
      prevProfileRef.current = null;
      return;
    }

    const prog = levelProgress({
      xp: profile.xp ?? 0,
      matchesPlayed: profile.matchesPlayed ?? profile.totalMatches ?? 0,
      wins: profile.wins ?? 0,
      distinctGames: profile.distinctGamesPlayed ?? 0,
      currentLevel: profile.level,
      stageProgress: profile.levelStageProgress ?? null,
    });
    const currentLevel = Math.max(1, prog.level || profile.level || 1);
    const currentXp = Math.max(0, Math.floor(profile.xp ?? 0));

    const prev = prevProfileRef.current;
    prevProfileRef.current = { id: profile.id, level: currentLevel, xp: currentXp };

    if (!prev) return;

    const transition = detectLevelUpTransition({
      previousPlayerId: prev.id,
      nextPlayerId: profile.id,
      previousLevel: prev.level,
      nextLevel: currentLevel,
      previousXp: prev.xp,
      nextXp: currentXp,
      newLevelPercent: prog.percent,
    });

    if (transition) {
      setQueue((old) => sortCelebrationsByPriority([...old, transition]));
    }
  }, [
    auth.profile?.id,
    auth.profile?.xp,
    auth.profile?.level,
    auth.profile?.matchesPlayed,
    auth.profile?.wins,
    auth.profile?.distinctGamesPlayed,
    auth.profile?.levelStageProgress,
  ]);

  // Escuta eventos explícitos de Novo Recorde, Rank-Up ou Level-Up
  useEffect(() => {
    function handleEvent(e: Event) {
      const custom = e as CustomEvent<ProgressionCelebrationPayload>;
      if (!custom.detail || !custom.detail.kind) return;
      setQueue((prev) => sortCelebrationsByPriority([...prev, custom.detail]));
    }
    window.addEventListener(CELEBRATION_EVENT_NAME, handleEvent);
    return () => window.removeEventListener(CELEBRATION_EVENT_NAME, handleEvent);
  }, []);

  // Avança a fila automaticamente
  useEffect(() => {
    if (!current && queue.length > 0) {
      const [next, ...rest] = queue;
      setCurrent(next);
      setQueue(rest);
    }
  }, [current, queue]);

  if (!current) return null;

  const handleClose = () => setCurrent(null);

  return (
    <Dialog open={Boolean(current)} onOpenChange={(isOpen) => { if (!isOpen) handleClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl border-2 sm:max-w-md p-6 text-center shadow-2xl animate-in zoom-in-95 duration-200">
        {current.kind === "level_up" && (
          <LevelUpBody payload={current} onClose={handleClose} />
        )}
        {current.kind === "rank_up" && (
          <RankUpBody payload={current} onClose={handleClose} />
        )}
        {current.kind === "new_record" && (
          <NewRecordBody payload={current} onClose={handleClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LevelUpBody({
  payload,
  onClose,
}: {
  payload: LevelUpCelebrationPayload;
  onClose: () => void;
}) {
  const [barPercent, setBarPercent] = useState(65);
  const [barInstantReset, setBarInstantReset] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setBarPercent(65);
    setBarInstantReset(false);
    setSpinning(false);
    setRevealed(false);

    const tFill = window.setTimeout(() => {
      setBarPercent(100);
    }, 120);

    const tSpin = window.setTimeout(() => {
      setSpinning(true);
    }, 680);

    const tReveal = window.setTimeout(() => {
      setRevealed(true);
      playLevelUpSound();
      setBarInstantReset(true);
      setBarPercent(0);
    }, 930);

    const tRestartBar = window.setTimeout(() => {
      setBarInstantReset(false);
      setBarPercent(Math.max(8, payload.newLevelPercent));
    }, 1020);

    return () => {
      window.clearTimeout(tFill);
      window.clearTimeout(tSpin);
      window.clearTimeout(tReveal);
      window.clearTimeout(tRestartBar);
    };
  }, [payload]);

  const shownLevel = revealed ? payload.toLevel : payload.fromLevel;
  const shownTitle = levelTitle(shownLevel);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center justify-center gap-2 font-display text-xl font-black text-primary">
          <Sparkles className="h-5 w-5 text-amber-500 animate-pulse" />
          {revealed ? "SUBIU DE NÍVEL!" : "EVOLUINDO..."}
        </DialogTitle>
      </DialogHeader>

      <div className="my-5 flex flex-col items-center">
        {/* Emblema Central com Giro 3D */}
        <div style={{ perspective: "900px" }} className="my-2">
          <div
            className={`relative grid h-28 w-28 place-items-center rounded-3xl border-2 shadow-xl transition-transform duration-700 ease-in-out ${
              revealed
                ? "border-amber-400 bg-gradient-to-br from-amber-400/25 via-primary/20 to-amber-500/20 shadow-amber-500/25"
                : "border-primary/40 bg-gradient-to-br from-primary/15 to-secondary"
            }`}
            style={{
              transform: spinning ? "rotateY(360deg) scale(1.06)" : "rotateY(0deg) scale(1)",
              transformStyle: "preserve-3d",
            }}
          >
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              Nível
            </span>
            <span className="font-display text-5xl font-black leading-none text-foreground">
              {shownLevel}
            </span>
            <span className="text-xs font-bold text-primary">
              {shownTitle.emoji} {shownTitle.title}
            </span>
          </div>
        </div>

        {/* Barra de XP animada: enche até 100%, reinicia e avança no novo nível */}
        <div className="mt-5 w-full max-w-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-muted-foreground">
              {revealed ? `Nível ${payload.toLevel}` : `Nível ${payload.fromLevel}`}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <Zap className="h-3.5 w-3.5" />
              {payload.earnedXp > 0 ? `+${payload.earnedXp} XP` : `${payload.newXp} XP`}
            </span>
          </div>
          <div className="h-3.5 w-full overflow-hidden rounded-full border border-primary/25 bg-secondary p-0.5">
            <div
              className={`h-full rounded-full bg-gradient-to-r from-amber-400 via-primary to-emerald-400 ${
                barInstantReset ? "transition-none" : "transition-all duration-500 ease-out"
              }`}
              style={{ width: `${barPercent}%` }}
            />
          </div>
          <p className="text-[11px] font-semibold text-muted-foreground">
            {revealed
              ? `Você avançou do Nível ${payload.fromLevel} para o Nível ${payload.toLevel}!`
              : "Completando barra de experiência..."}
          </p>
        </div>
      </div>

      <Button size="lg" className="w-full h-12 rounded-2xl font-display text-base font-extrabold" onClick={onClose}>
        OK
      </Button>
    </>
  );
}

function RankUpBody({
  payload,
  onClose,
}: {
  payload: RankUpCelebrationPayload;
  onClose: () => void;
}) {
  const [spinning, setSpinning] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setSpinning(false);
    setRevealed(false);

    const tSpin = window.setTimeout(() => {
      setSpinning(true);
    }, 420);

    const tReveal = window.setTimeout(() => {
      setRevealed(true);
      playRankUpSound();
    }, 740);

    return () => {
      window.clearTimeout(tSpin);
      window.clearTimeout(tReveal);
    };
  }, [payload]);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center justify-center gap-2 font-display text-xl font-black text-amber-500">
          <Trophy className="h-5 w-5 animate-bounce" />
          {revealed ? "NOVO RANK ALCANÇADO!" : "PROMOÇÃO NA RANQUEADA..."}
        </DialogTitle>
      </DialogHeader>

      <div className="my-5 flex flex-col items-center">
        {/* Giro 3D do Emblema de Rank */}
        <div style={{ perspective: "1000px" }} className="my-2">
          <div
            className={`rounded-3xl border-2 px-6 py-4 transition-all duration-700 ease-in-out ${
              revealed
                ? "border-amber-400/70 bg-gradient-to-b from-amber-500/20 via-primary/10 to-card shadow-[0_0_30px_-5px_rgba(245,158,11,0.45)]"
                : "border-border bg-secondary/40"
            }`}
            style={{
              transform: spinning ? "rotateY(360deg) scale(1.05)" : "rotateY(0deg) scale(1)",
              transformStyle: "preserve-3d",
            }}
          >
            <TournamentRankBadge
              points={revealed ? payload.newPoints : payload.previousPoints}
              size="lg"
              layout="vertical"
              showLabel
              showPoints
            />
          </div>
        </div>

        {/* Resumo de Pontos Ranqueados e XP ganhos */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-extrabold text-primary">
            <Trophy className="h-3.5 w-3.5" />
            +{payload.earnedRankedPoints} {payload.earnedRankedPoints === 1 ? "pt" : "pts"} ranqueados
          </span>
          {payload.earnedXp > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-600 dark:text-amber-300">
              <Zap className="h-3.5 w-3.5" />
              +{payload.earnedXp} XP
            </span>
          )}
        </div>

        <p className="mt-3 text-xs font-medium text-muted-foreground">
          {revealed
            ? "Parabéns! Seu novo rank já está ativo no seu perfil e na Trilha Ranqueada."
            : "Atualizando classificação ranqueada..."}
        </p>
      </div>

      <Button size="lg" className="w-full h-12 rounded-2xl font-display text-base font-extrabold" onClick={onClose}>
        OK
      </Button>
    </>
  );
}

function NewRecordBody({
  payload,
  onClose,
}: {
  payload: NewRecordCelebrationPayload;
  onClose: () => void;
}) {
  useEffect(() => {
    playNewRecordSound();
  }, [payload]);

  const hadPrevious = payload.previousScore > 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center justify-center gap-2 font-display text-xl font-black text-amber-500">
          <Crown className="h-6 w-6 text-amber-500 animate-bounce" />
          NOVO RECORDE DO JOGO!
        </DialogTitle>
      </DialogHeader>

      <div className="my-5 flex flex-col items-center space-y-4">
        <div className="relative grid h-24 w-24 place-items-center rounded-3xl border-2 border-amber-400 bg-gradient-to-br from-amber-300/30 via-yellow-500/20 to-orange-500/25 shadow-[0_0_32px_-4px_rgba(245,158,11,0.55)]">
          <Trophy className="h-12 w-12 text-amber-500 drop-shadow-md" />
          <Sparkles className="absolute -top-2 -right-2 h-6 w-6 text-amber-400 animate-pulse" />
        </div>

        <div>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <Star className="h-3 w-3 fill-current" /> {payload.gameName}
          </span>
        </div>

        {/* Comparativo: Recorde Anterior -> Novo Recorde Atual */}
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border-2 border-amber-500/35 bg-gradient-to-r from-secondary/50 via-amber-500/10 to-amber-500/20 p-3.5">
          <div className="text-center min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
              Recorde Anterior
            </div>
            <div className="mt-0.5 font-display text-lg font-black text-muted-foreground line-through decoration-rose-500/70">
              {hadPrevious ? `${payload.previousScore.toLocaleString("pt-BR")} pts` : "Nenhum"}
            </div>
            {hadPrevious && payload.previousHolderNicks.length > 0 && (
              <div className="truncate text-[10px] font-semibold text-muted-foreground">
                {payload.previousHolderNicks.join(", ")}
              </div>
            )}
          </div>

          <ArrowRight className="h-5 w-5 text-amber-500 shrink-0" />

          <div className="text-center min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Novo Recorde
            </div>
            <div className="mt-0.5 font-display text-2xl font-black text-amber-600 dark:text-amber-400">
              {payload.newScore.toLocaleString("pt-BR")} pts
            </div>
            <div className="truncate text-[10px] font-extrabold text-foreground">
              {payload.playerNick}
            </div>
          </div>
        </div>

        <p className="text-xs font-medium text-muted-foreground leading-relaxed">
          Seu nome (<b>{payload.playerNick}</b>) foi gravado como novo detentor do recorde em{" "}
          <b>{payload.gameName}</b>!
        </p>

        {payload.bonusCareerPoints && payload.bonusCareerPoints > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" /> +{payload.bonusCareerPoints} pontos de bônus de recorde!
          </div>
        )}
      </div>

      <Button size="lg" className="w-full h-12 rounded-2xl font-display text-base font-extrabold" onClick={onClose}>
        OK
      </Button>
    </>
  );
}

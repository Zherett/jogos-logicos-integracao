import { useEffect, useRef } from "react";
import { Users } from "lucide-react";
import type { TeamSession } from "@/lib/use-team-session";
import { teamColor, TEAM_COLOR_CLASSES } from "@/lib/teams";

interface Props {
  session: TeamSession;
  /** Current total score of the run; deltas are credited to the active team.
   *  Omit it when the game credits the session manually. */
  score?: number;
  /** When true (default during an active scored round), locks manual team switching to prevent rival sabotage. */
  lockSwitch?: boolean;
}

export function TeamScoreBar({ session, score, lockSwitch }: Props) {
  const prev = useRef(score ?? 0);
  const latestScoreRef = useRef(score);
  latestScoreRef.current = score;
  const creditRef = useRef(session.credit);
  creditRef.current = session.credit;

  useEffect(() => {
    if (score === undefined) return;
    const delta = score - prev.current;
    prev.current = score;
    if (delta) creditRef.current(delta);
  }, [score]);

  // Flush final delta caso o componente seja desmontado no mesmo frame do último ponto
  useEffect(() => {
    return () => {
      const finalScore = latestScoreRef.current;
      if (finalScore === undefined) return;
      const delta = finalScore - prev.current;
      prev.current = finalScore;
      if (delta) creditRef.current(delta);
    };
  }, []);

  if (!session.activeSession) return null;
  const isSwitchLocked = lockSwitch ?? score !== undefined;

  return (
    <div className="rounded-2xl border bg-card px-3 py-2 shadow-sm">
      <div className="flex items-center gap-2 overflow-x-auto">
        <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Users className="h-3.5 w-3.5" /> Equipe
        </span>
        {session.order.map((t, i) => {
          const c = TEAM_COLOR_CLASSES[teamColor(t)];
          const isCurrent = i === session.current;
          return (
            <button
              key={t + i}
              type="button"
              disabled={isSwitchLocked && !isCurrent}
              onClick={() => {
                if (isSwitchLocked) return;
                session.setCurrent(i);
              }}
              className={`shrink-0 rounded-xl border-2 px-2.5 py-1 text-left transition-all ${
                isCurrent
                  ? `${c.chip} border-transparent shadow-md scale-[1.03]`
                  : isSwitchLocked
                    ? "border-border/60 bg-background/60 opacity-70 cursor-default"
                    : "border-border bg-background hover:bg-secondary"
              }`}
            >
              <div className="font-display text-xs font-bold leading-tight">
                {i + 1}º • {t}
              </div>
              <div className={`text-[10px] leading-tight ${i === session.current ? "opacity-90" : "text-muted-foreground"}`}>
                {session.scores[i] ?? 0} pts
              </div>
            </button>
          );
        })}

      </div>
    </div>

  );
}

export function TeamResults({ session }: { session: TeamSession }) {
  if (!session.activeSession) return null;
  const ranked = session.order
    .map((name, i) => ({ name, score: session.scores[i] ?? 0 }))
    .sort((a, b) => b.score - a.score);
  return (
    <div className="mx-auto max-w-2xl rounded-3xl border bg-card p-5 shadow-md">
      <div className="mb-3 text-center font-display text-xl font-bold">Placar das equipes</div>
      <div className="space-y-2">
        {ranked.map((t, i) => (
          <div
            key={t.name + i}
            className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
              i === 0 ? "border-accent bg-accent/10" : "bg-background/60"
            }`}
          >
            <span className="font-display font-bold">
              {i + 1}º • {t.name}
            </span>
            <span className="font-display text-lg font-extrabold">{t.score} pts</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        O placar acumula entre as rodadas até você tocar em "Finalizar jogo".
      </p>
    </div>
  );
}

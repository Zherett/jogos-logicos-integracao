import { useEffect } from "react";
import { Trophy, Star, Clock, Flame, XCircle } from "lucide-react";
import { formatTime } from "@/lib/use-countdown";
import { updateActiveGameLevel } from "@/lib/presence";

interface Props {
  time: number;
  score: number;
  level: number;
  streak?: number;
  wrong?: number;
}

export function GameHud({ time, score, level, streak, wrong }: Props) {
  useEffect(() => {
    updateActiveGameLevel(level);
  }, [level]);

  if (wrong !== undefined) {
    return (
      <div className="grid grid-cols-6 sm:grid-cols-5 gap-1.5 sm:gap-2.5 select-none">
        <Stat
          icon={<Clock className="h-3.5 w-3.5 sm:h-5 sm:w-5" />}
          label="Tempo"
          value={formatTime(time)}
          tone="primary"
          className="col-span-2 sm:col-span-1"
        />
        <Stat
          icon={<Trophy className="h-3.5 w-3.5 sm:h-5 sm:w-5" />}
          label="Pontos"
          value={score.toString()}
          tone="accent"
          className="col-span-2 sm:col-span-1"
        />
        <Stat
          icon={<XCircle className="h-3.5 w-3.5 sm:h-5 sm:w-5" />}
          label="Erros"
          value={wrong.toString()}
          tone={wrong > 0 ? "destructive" : "muted"}
          className="col-span-2 sm:col-span-1"
        />
        <Stat
          icon={<Star className="h-3.5 w-3.5 sm:h-5 sm:w-5" />}
          label="Nível"
          value={level.toString()}
          tone="primary"
          className="col-span-3 sm:col-span-1"
        />
        <Stat
          icon={<Flame className="h-3.5 w-3.5 sm:h-5 sm:w-5" />}
          label="Sequência"
          value={(streak ?? 0).toString()}
          tone="accent"
          className="col-span-3 sm:col-span-1"
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-3 select-none">
      <Stat icon={<Clock className="h-3.5 w-3.5 sm:h-5 sm:w-5" />} label="Tempo" value={formatTime(time)} tone="primary" />
      <Stat icon={<Trophy className="h-3.5 w-3.5 sm:h-5 sm:w-5" />} label="Pontos" value={score.toString()} tone="accent" />
      <Stat icon={<Star className="h-3.5 w-3.5 sm:h-5 sm:w-5" />} label="Nível" value={level.toString()} tone="primary" />
      <Stat icon={<Flame className="h-3.5 w-3.5 sm:h-5 sm:w-5" />} label="Sequência" value={(streak ?? 0).toString()} tone="accent" />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
  className = "",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: "primary" | "accent" | "destructive" | "muted";
  className?: string;
}) {
  const bg =
    tone === "primary"
      ? "bg-primary/10 text-primary"
      : tone === "accent"
        ? "bg-accent/15 text-accent"
        : tone === "destructive"
          ? "bg-destructive/15 text-destructive"
          : "bg-secondary text-muted-foreground";
  const valueColor = tone === "destructive" ? "text-destructive" : "text-foreground";
  return (
    <div className={`flex items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border bg-card px-2 py-1.5 sm:p-2.5 shadow-2xs min-w-0 ${className}`}>
      <div className={`grid h-7 w-7 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-lg sm:rounded-xl ${bg}`}>{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] sm:text-[11px] uppercase tracking-wide text-muted-foreground truncate font-semibold leading-tight">{label}</div>
        <div className={`truncate text-xs sm:text-base font-black font-display leading-tight ${valueColor}`}>{value}</div>
      </div>
    </div>
  );
}

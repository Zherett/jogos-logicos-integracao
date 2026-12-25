import { useCallback, useEffect, useRef, useState } from "react";

/** Extra seconds granted per correct answer. */
export const BONUS_PER_CORRECT = 3;
/** Hard cap of extra seconds per round (2:00 -> 2:30). */
export const MAX_BONUS = 30;

const getPerfNowMs = () =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();

/**
 * Calcula o tempo decorrido combinando relógio monotônico (`performance.now()`)
 * com relógio de parede (`Date.now()`) para impedir congelamento do cronômetro
 * quando o aluno bloqueia a tela ou suspende a aba no celular.
 */
export function computeElapsedWithSuspendProtection(
  startPerfMs: number,
  startWallMs: number,
  nowPerfMs: number = getPerfNowMs(),
  nowWallMs: number = Date.now(),
): number {
  const perfElapsed = Math.max(0, (nowPerfMs - startPerfMs) / 1000);
  const wallElapsed = Math.max(0, (nowWallMs - startWallMs) / 1000);
  return Math.max(perfElapsed, wallElapsed);
}

export function useCountdown(seconds: number, running: boolean, onEnd: () => void) {
  const [remaining, setRemaining] = useState(seconds);
  const endedRef = useRef(false);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    if (!running) return;
    setRemaining(seconds);
    endedRef.current = false;
    const startPerf = getPerfNowMs();
    const startWall = Date.now();
    let lastShownSec = Math.ceil(seconds);

    const tick = () => {
      if (endedRef.current) return;
      const elapsed = computeElapsedWithSuspendProtection(startPerf, startWall);
      const left = Math.max(0, seconds - elapsed);
      const shownSec = Math.ceil(left);
      if (shownSec !== lastShownSec) {
        lastShownSec = shownSec;
        setRemaining(shownSec);
      }
      if (left <= 0 && !endedRef.current) {
        endedRef.current = true;
        setRemaining(0);
        window.clearInterval(id);
        onEndRef.current();
      }
    };

    const id = window.setInterval(tick, 100);
    const onVis = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        tick();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVis);
    }
    return () => {
      window.clearInterval(id);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVis);
      }
    };
  }, [running, seconds]);

  return remaining;
}

export interface RoundClock {
  time: number;
  bonus: number;
  /** Adds bonus seconds (capped) and returns how many seconds were actually added. */
  addBonus: (amount?: number) => number;
}

/** Countdown that can be extended with bonus seconds on correct answers. */
export function useRoundClock(
  seconds: number,
  running: boolean,
  onEnd: () => void,
  step: number = BONUS_PER_CORRECT,
  max: number = MAX_BONUS,
): RoundClock {
  const [remaining, setRemaining] = useState(seconds);
  const [bonus, setBonus] = useState(0);
  const bonusRef = useRef(0);
  const endedRef = useRef(false);
  const runningRef = useRef(running);
  runningRef.current = running;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    if (!running) {
      bonusRef.current = 0;
      endedRef.current = false;
      setBonus(0);
      setRemaining(seconds);
      return;
    }
    bonusRef.current = 0;
    setBonus(0);
    setRemaining(seconds);
    endedRef.current = false;
    const startPerf = getPerfNowMs();
    const startWall = Date.now();
    let lastShownSec = Math.ceil(seconds);

    const tick = () => {
      if (endedRef.current) return;
      const elapsed = computeElapsedWithSuspendProtection(startPerf, startWall);
      const left = Math.max(0, seconds + bonusRef.current - elapsed);
      const shownSec = Math.ceil(left);
      if (shownSec !== lastShownSec) {
        lastShownSec = shownSec;
        setRemaining(shownSec);
      }
      if (left <= 0 && !endedRef.current) {
        endedRef.current = true;
        setRemaining(0);
        window.clearInterval(id);
        onEndRef.current();
      }
    };

    const id = window.setInterval(tick, 100);
    const onVis = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        tick();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVis);
    }
    return () => {
      window.clearInterval(id);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVis);
      }
    };
  }, [running, seconds]);

  const addBonus = useCallback(
    (amount?: number): number => {
      if (!runningRef.current || endedRef.current) return 0;
      const next = Math.min(max, bonusRef.current + (amount ?? step));
      if (next === bonusRef.current) return 0;
      const gained = next - bonusRef.current;
      bonusRef.current = next;
      setBonus(next);
      setRemaining((r) => Math.ceil(r) + gained);
      return gained;
    },
    [step, max],
  );

  return { time: remaining, bonus, addBonus };
}

export function formatTime(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

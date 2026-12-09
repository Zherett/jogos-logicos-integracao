import { memo, type CSSProperties } from "react";
import {
  getSnowFlakesForVariant,
  type SnowOverlayVariant,
} from "@/lib/seasonal-effects";

interface ChristmasSnowOverlayProps {
  variant: SnowOverlayVariant;
  className?: string;
}

/**
 * Camada ultra-leve de neve curta 100% CSS (transform3d + opacity, sem box-shadow/will-change).
 * Cada floco possui altura própria de dissipação (--snow-fall-y), desaparecendo
 * gradualmente em pontos variados sem nunca descer até o fundo da tela/bloco.
 */
export const ChristmasSnowOverlay = memo(function ChristmasSnowOverlay({
  variant,
  className = "",
}: ChristmasSnowOverlayProps) {
  const flakes = getSnowFlakesForVariant(variant);
  const heightClass =
    variant === "page"
      ? "h-52"
      : variant === "card"
        ? "h-32 rounded-t-[inherit]"
        : "h-full rounded-[inherit]";

  return (
    <div
      aria-hidden="true"
      className={`christmas-snow-container pointer-events-none select-none overflow-hidden ${heightClass} ${className}`}
    >
      {flakes.map((flake, idx) => {
        const style: CSSProperties = {
          left: `${flake.leftPercent}%`,
          top: variant === "avatar" ? "-4px" : "-8px",
          width: `${flake.sizePx}px`,
          height: `${flake.sizePx}px`,
          ["--snow-fall-y" as string]: flake.fallDistance,
          ["--snow-drift-x" as string]: `${flake.driftPx}px`,
          ["--snow-opacity" as string]: String(flake.opacity),
          animationDuration: `${flake.durationSec}s`,
          animationDelay: `${flake.delaySec}s`,
        };
        // Em telas mobile, reduz densidade na página mantendo cobertura uniforme
        const hideOnMobile = variant === "page" && idx % 3 === 2;
        return (
          <span
            key={flake.id}
            style={style}
            className={`christmas-snow-flake ${
              flake.crystal ? "christmas-snow-crystal" : "christmas-snow-dot"
            } ${hideOnMobile ? "hidden sm:block" : ""}`}
          />
        );
      })}
    </div>
  );
});

type BulbShape = "diamond" | "triangle" | "hex" | "star";

interface GeometricLightNode {
  x: number;
  y: number;
  color: string;
  shape: BulbShape;
  phase: 1 | 2 | 3;
}

function renderBadgeBulbShape(node: GeometricLightNode, r: number, key: string) {
  const { x, y, color } = node;
  if (node.shape === "triangle") {
    const pts = `${x},${y - r} ${x + r * 0.95},${y + r * 0.85} ${x - r * 0.95},${y + r * 0.85}`;
    return <polygon key={key} points={pts} fill={color} stroke="#ffffff" strokeOpacity="0.65" strokeWidth="0.6" />;
  }
  if (node.shape === "hex") {
    const dx = r * 0.88;
    const dy = r * 0.5;
    const pts = `${x},${y - r} ${x + dx},${y - dy} ${x + dx},${y + dy} ${x},${y + r} ${x - dx},${y + dy} ${x - dx},${y - dy}`;
    return <polygon key={key} points={pts} fill={color} stroke="#ffffff" strokeOpacity="0.6" strokeWidth="0.6" />;
  }
  if (node.shape === "star") {
    const ri = r * 0.42;
    const pts = `${x},${y - r * 1.15} ${x + ri},${y - ri} ${x + r * 1.15},${y} ${x + ri},${y + ri} ${x},${y + r * 1.15} ${x - ri},${y + ri} ${x - r * 1.15},${y} ${x - ri},${y - ri}`;
    return <polygon key={key} points={pts} fill={color} />;
  }
  const pts = `${x},${y - r * 1.05} ${x + r * 0.85},${y} ${x},${y + r * 1.05} ${x - r * 0.85},${y}`;
  return <polygon key={key} points={pts} fill={color} stroke="#ffffff" strokeOpacity="0.65" strokeWidth="0.6" />;
}

const BADGE_LIGHTS_COMPACT: readonly GeometricLightNode[] = [
  { x: 18, y: 7, color: "#ef4444", shape: "diamond", phase: 1 },
  { x: 50, y: 6, color: "#facc15", shape: "star", phase: 2 },
  { x: 82, y: 7, color: "#22c55e", shape: "diamond", phase: 3 },
  { x: 93, y: 50, color: "#38bdf8", shape: "triangle", phase: 1 },
  { x: 82, y: 93, color: "#ef4444", shape: "diamond", phase: 2 },
  { x: 50, y: 94, color: "#f8fafc", shape: "star", phase: 3 },
  { x: 18, y: 93, color: "#22c55e", shape: "diamond", phase: 1 },
  { x: 7, y: 50, color: "#facc15", shape: "triangle", phase: 2 },
];

const BADGE_LIGHTS_FULL: readonly GeometricLightNode[] = [
  { x: 20, y: 6.5, color: "#ef4444", shape: "diamond", phase: 1 },
  { x: 50, y: 5.5, color: "#facc15", shape: "star", phase: 2 },
  { x: 80, y: 6.5, color: "#22c55e", shape: "hex", phase: 3 },
  { x: 93.5, y: 26, color: "#38bdf8", shape: "triangle", phase: 1 },
  { x: 94.5, y: 52, color: "#ef4444", shape: "diamond", phase: 2 },
  { x: 93.5, y: 76, color: "#facc15", shape: "hex", phase: 3 },
  { x: 80, y: 93.5, color: "#22c55e", shape: "diamond", phase: 1 },
  { x: 50, y: 94.5, color: "#38bdf8", shape: "star", phase: 2 },
  { x: 20, y: 93.5, color: "#ef4444", shape: "hex", phase: 3 },
  { x: 6.5, y: 76, color: "#22c55e", shape: "triangle", phase: 1 },
  { x: 5.5, y: 52, color: "#facc15", shape: "diamond", phase: 2 },
  { x: 6.5, y: 26, color: "#38bdf8", shape: "hex", phase: 3 },
];

interface CardEdgeBulb {
  id: string;
  style: CSSProperties;
  color: string;
  shape: BulbShape;
  phase: 1 | 2 | 3;
}

/**
 * Luzes geométricas distribuídas nas 4 bordas do cartão do perfil em HTML/CSS leve
 * (0 SVGs individuais, apenas animação de opacity). Deixa o centro do topo livre para "NVL X".
 */
const CARD_EDGE_BULBS: readonly CardEdgeBulb[] = [
  // Topo esquerdo
  { id: "t1", style: { top: "7px", left: "7%" }, color: "#ef4444", shape: "diamond", phase: 1 },
  { id: "t2", style: { top: "7px", left: "16%" }, color: "#22c55e", shape: "triangle", phase: 2 },
  { id: "t3", style: { top: "7px", left: "25%" }, color: "#38bdf8", shape: "hex", phase: 3 },
  { id: "t4", style: { top: "7px", left: "34%" }, color: "#facc15", shape: "diamond", phase: 1 },
  // Topo direito
  { id: "t5", style: { top: "7px", right: "34%" }, color: "#22c55e", shape: "diamond", phase: 2 },
  { id: "t6", style: { top: "7px", right: "25%" }, color: "#ef4444", shape: "hex", phase: 3 },
  { id: "t7", style: { top: "7px", right: "16%" }, color: "#facc15", shape: "triangle", phase: 1 },
  { id: "t8", style: { top: "7px", right: "7%" }, color: "#38bdf8", shape: "diamond", phase: 2 },
  // Laterais
  { id: "l1", style: { left: "7px", top: "30%" }, color: "#facc15", shape: "diamond", phase: 3 },
  { id: "l2", style: { left: "7px", top: "68%" }, color: "#22c55e", shape: "hex", phase: 1 },
  { id: "r1", style: { right: "7px", top: "30%" }, color: "#ef4444", shape: "hex", phase: 2 },
  { id: "r2", style: { right: "7px", top: "68%" }, color: "#38bdf8", shape: "diamond", phase: 3 },
  // Base
  { id: "b1", style: { bottom: "7px", left: "10%" }, color: "#38bdf8", shape: "triangle", phase: 2 },
  { id: "b2", style: { bottom: "7px", left: "28%" }, color: "#ef4444", shape: "diamond", phase: 3 },
  { id: "b3", style: { bottom: "7px", left: "50%" }, color: "#facc15", shape: "diamond", phase: 1 },
  { id: "b4", style: { bottom: "7px", right: "28%" }, color: "#22c55e", shape: "hex", phase: 2 },
  { id: "b5", style: { bottom: "7px", right: "10%" }, color: "#ef4444", shape: "triangle", phase: 3 },
];

interface ChristmasAuraLightsProps {
  variant: "badge" | "card";
  compact?: boolean;
}

/**
 * Decoração geométrica de pisca-pisca natalinos lentos + filete de neve/geada
 * para a Aura Especial de Natal (`kind === "christmas"`).
 */
export const ChristmasAuraLights = memo(function ChristmasAuraLights({
  variant,
  compact = false,
}: ChristmasAuraLightsProps) {
  if (variant === "badge") {
    const nodes = compact ? BADGE_LIGHTS_COMPACT : BADGE_LIGHTS_FULL;
    const radius = compact ? 4.4 : 3.7;
    const p1 = nodes.filter((n) => n.phase === 1);
    const p2 = nodes.filter((n) => n.phase === 2);
    const p3 = nodes.filter((n) => n.phase === 3);

    return (
      <svg
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      >
        <rect
          x="3"
          y="3"
          width="94"
          height="94"
          rx="20"
          stroke="#e0f2fe"
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeDasharray="9 5"
        />
        <g className="animate-xmas-light-1">
          {p1.map((node, i) => renderBadgeBulbShape(node, radius, `p1-${i}`))}
        </g>
        <g className="animate-xmas-light-2">
          {p2.map((node, i) => renderBadgeBulbShape(node, radius, `p2-${i}`))}
        </g>
        <g className="animate-xmas-light-3">
          {p3.map((node, i) => renderBadgeBulbShape(node, radius, `p3-${i}`))}
        </g>
      </svg>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]"
    >
      {/* Brilho nevado interno branco-azulado suave junto à borda */}
      <div
        className="absolute inset-0 rounded-[inherit]"
        style={{
          boxShadow:
            "inset 0 0 0 1.5px rgba(240, 249, 255, 0.45), inset 0 0 14px rgba(125, 211, 252, 0.2)",
        }}
      />

      {/* Pisca-pisca geométricos lentos em spans HTML puros (zero SVG por lâmpada, só opacity) */}
      {CARD_EDGE_BULBS.map((bulb) => {
        const phaseClass =
          bulb.phase === 1
            ? "animate-xmas-light-1"
            : bulb.phase === 2
              ? "animate-xmas-light-2"
              : "animate-xmas-light-3";
        const isTriangle = bulb.shape === "triangle";
        const isHex = bulb.shape === "hex";
        const baseTransform =
          bulb.style.left === "50%"
            ? isTriangle || isHex
              ? "translateX(-50%)"
              : "translateX(-50%) rotate(45deg)"
            : isTriangle || isHex
              ? undefined
              : "rotate(45deg)";
        return (
          <span
            key={bulb.id}
            className={`absolute block ${phaseClass}`}
            style={{
              ...bulb.style,
              width: isTriangle ? "8px" : "7px",
              height: isTriangle ? "8px" : "7px",
              backgroundColor: bulb.color,
              borderRadius: isHex ? "2px" : isTriangle ? "0px" : "1px",
              clipPath: isTriangle
                ? "polygon(50% 0%, 100% 100%, 0% 100%)"
                : isHex
                  ? "polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)"
                  : undefined,
              boxShadow: `0 0 6px ${bulb.color}`,
              transform: baseTransform,
            }}
          />
        );
      })}
    </div>
  );
});

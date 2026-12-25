import { COLOR_HEX, type ColorName, type Shape, type SizeIdx, SIZE_PX } from "@/lib/shapes-content";

interface Props {
  shape: Shape;
  color?: ColorName;
  size: SizeIdx;
  outline?: boolean;
  className?: string;
  /** Visual scale factor (used to fit many pieces on screen). */
  scale?: number;
}

export function ShapeSvg({ shape, color = "azul", size, outline = false, className, scale = 1 }: Props) {
  const px = Math.round(SIZE_PX[size] * scale);
  const fill = outline ? "transparent" : COLOR_HEX[color];
  const stroke = outline ? "#94a3b8" : "rgba(0,0,0,0.25)";
  const strokeWidth = outline ? 3 : 2;
  const strokeDasharray = outline ? "6 5" : undefined;
  const commonProps = {
    fill,
    stroke,
    strokeWidth,
    strokeDasharray,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 100 100"
      className={className}
      aria-hidden
    >
      {shape === "square" && <rect x="8" y="8" width="84" height="84" rx="10" {...commonProps} />}
      {shape === "circle" && <circle cx="50" cy="50" r="42" {...commonProps} />}
      {shape === "oval" && <ellipse cx="50" cy="50" rx="45" ry="30" {...commonProps} />}
      {shape === "triangle" && <polygon points="50,8 92,88 8,88" {...commonProps} />}
      {shape === "rectH" && <rect x="4" y="28" width="92" height="44" rx="8" {...commonProps} />}
      {shape === "rectV" && <rect x="28" y="4" width="44" height="92" rx="8" {...commonProps} />}
      {shape === "pentagon" && <polygon points="50,6 94,38 77,90 23,90 6,38" {...commonProps} />}
      {shape === "diamond" && <polygon points="50,4 92,50 50,96 8,50" {...commonProps} />}
      {shape === "hexagon" && <polygon points="28,10 72,10 94,50 72,90 28,90 6,50" {...commonProps} />}
      {shape === "trapezoid" && <polygon points="26,18 74,18 94,84 6,84" {...commonProps} />}
      {shape === "triIsosceles" && (
        <g>
          <polygon points="50,5 74,94 26,94" {...commonProps} />
          {/* 2 traços de congruência nos lados laterais */}
          <line x1="33" y1="50" x2="43" y2="52" stroke={outline ? "#64748b" : "#ffffff"} strokeWidth="3" strokeLinecap="round" />
          <line x1="67" y1="50" x2="57" y2="52" stroke={outline ? "#64748b" : "#ffffff"} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      {shape === "triScalene" && <polygon points="18,14 94,62 6,90" {...commonProps} />}
      {shape === "triEquilateral" && (
        <g>
          <polygon points="50,14 92,87 8,87" {...commonProps} />
          {/* 3 traços de congruência nos 3 lados iguais */}
          <line x1="25" y1="48" x2="34" y2="53" stroke={outline ? "#64748b" : "#ffffff"} strokeWidth="3" strokeLinecap="round" />
          <line x1="75" y1="48" x2="66" y2="53" stroke={outline ? "#64748b" : "#ffffff"} strokeWidth="3" strokeLinecap="round" />
          <line x1="50" y1="81" x2="50" y2="93" stroke={outline ? "#64748b" : "#ffffff"} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

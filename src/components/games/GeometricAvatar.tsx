import { memo, useId } from "react";
import {
  DEFAULT_GEOMETRIC_PALETTE_ID,
  GEOMETRIC_AVATAR_PALETTES,
  GEOMETRIC_AVATARS,
  getGeometricAvatarMeta,
  resolveGeometricPalette,
  type GeometricAvatarId,
  type GeometricAvatarMeta,
  type GeometricAvatarPalette,
  type GeometricPaletteId,
} from "@/lib/geometric-avatars";

export { GEOMETRIC_AVATARS, GEOMETRIC_AVATAR_PALETTES };
export type {
  GeometricAvatarId,
  GeometricAvatarMeta,
  GeometricAvatarPalette,
  GeometricPaletteId,
};

export interface GeometricAvatarProps {
  avatarId: GeometricAvatarId | string;
  paletteId?: GeometricPaletteId | string;
  size?: number | string;
  className?: string;
  title?: string;
}

/**
 * Estrela cintilante de 4 pontas usada nos 2 emblemas especiais (Dourado e Arco-Íris).
 */
function SparkleStar({
  cx,
  cy,
  r,
  fill,
  className,
}: {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  className: string;
}) {
  const inner = r * 0.28;
  const d = [
    `M ${cx} ${cy - r}`,
    `Q ${cx} ${cy - inner} ${cx + r} ${cy}`,
    `Q ${cx} ${cy + inner} ${cx} ${cy + r}`,
    `Q ${cx} ${cy + inner} ${cx - r} ${cy}`,
    `Q ${cx} ${cy - inner} ${cx} ${cy - r} Z`,
  ].join(" ");
  return <path d={d} fill={fill} className={className} />;
}

function renderGeometry(
  id: GeometricAvatarId,
  primary: string,
  secondary: string,
  uid: string,
) {
  switch (id) {
    /* =========================================================================
       NÍVEL 1 — 10 Emblemas Básicos / Estéticos (adaptáveis à cor do usuário)
       ========================================================================= */
    case "prisma":
      return (
        <g>
          <polygon
            points="50,18 81,74 19,74"
            fill={primary}
            fillOpacity="0.16"
            stroke={primary}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points="50,66 34,39 66,39"
            fill={secondary}
            fillOpacity="0.18"
            stroke={secondary}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <line
            x1="50"
            y1="18"
            x2="50"
            y2="39"
            stroke={secondary}
            strokeWidth="2"
            strokeDasharray="3 3"
          />
          <circle cx="50" cy="51" r="4.5" fill={primary} />
          <circle cx="50" cy="51" r="2" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "cristal":
      return (
        <g>
          <polygon
            points="50,15 76,50 50,85 24,50"
            fill={primary}
            fillOpacity="0.16"
            stroke={primary}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points="50,27 65,50 50,73 35,50"
            fill={secondary}
            fillOpacity="0.2"
            stroke={secondary}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <line
            x1="24"
            y1="50"
            x2="76"
            y2="50"
            stroke={primary}
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeOpacity="0.8"
          />
          <circle cx="50" cy="50" r="4.2" fill={secondary} />
          <circle cx="50" cy="50" r="1.8" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "hexagono_solar":
      return (
        <g>
          <polygon
            points="50,17 78,33.5 78,66.5 50,83 22,66.5 22,33.5"
            fill={primary}
            fillOpacity="0.15"
            stroke={primary}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle
            cx="50"
            cy="50"
            r="20"
            stroke={secondary}
            strokeWidth="2.2"
            strokeDasharray="5 4"
          />
          <circle
            cx="50"
            cy="50"
            r="10"
            fill={secondary}
            fillOpacity="0.22"
            stroke={primary}
            strokeWidth="2.4"
          />
          <circle cx="50" cy="50" r="4" fill={primary} />
        </g>
      );

    case "monolito":
      return (
        <g>
          <polygon
            points="50,15 68,28 65,83 35,83 32,28"
            fill={primary}
            fillOpacity="0.16"
            stroke={primary}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points="50,25 60,33 58,74 42,74 40,33"
            fill={secondary}
            fillOpacity="0.16"
            stroke={secondary}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line
            x1="36"
            y1="48"
            x2="64"
            y2="48"
            stroke={secondary}
            strokeWidth="2.2"
            strokeDasharray="4 3"
          />
          <line
            x1="38"
            y1="61"
            x2="62"
            y2="61"
            stroke={primary}
            strokeWidth="2"
            strokeOpacity="0.8"
          />
          <circle cx="50" cy="35" r="3.8" fill={primary} />
        </g>
      );

    case "orbe_orbital":
      return (
        <g>
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="14"
            transform="rotate(-28 50 50)"
            stroke={secondary}
            strokeWidth="2.4"
            strokeDasharray="6 4"
          />
          <circle
            cx="50"
            cy="50"
            r="18"
            fill={primary}
            fillOpacity="0.18"
            stroke={primary}
            strokeWidth="3"
          />
          <circle
            cx="50"
            cy="50"
            r="7"
            fill={secondary}
            fillOpacity="0.24"
            stroke={secondary}
            strokeWidth="2"
          />
          <circle cx="77" cy="36" r="4.5" fill={secondary} />
          <circle cx="50" cy="50" r="2.6" fill="#FFFFFF" fillOpacity="0.85" />
        </g>
      );

    case "piramide_dupla":
      return (
        <g>
          <polygon
            points="23,22 77,22 50,50"
            fill={primary}
            fillOpacity="0.18"
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <polygon
            points="50,50 77,78 23,78"
            fill={secondary}
            fillOpacity="0.18"
            stroke={secondary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <line
            x1="20"
            y1="50"
            x2="80"
            y2="50"
            stroke={primary}
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeOpacity="0.75"
          />
          <circle cx="50" cy="50" r="5" fill={primary} />
          <circle cx="50" cy="50" r="2" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "bussola_estelar":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="30"
            stroke={secondary}
            strokeWidth="2.2"
            strokeDasharray="5 5"
          />
          <polygon
            points="50,15 58,42 85,50 58,58 50,85 42,58 15,50 42,42"
            fill={primary}
            fillOpacity="0.18"
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <circle
            cx="50"
            cy="50"
            r="7"
            fill={secondary}
            fillOpacity="0.24"
            stroke={secondary}
            strokeWidth="2.2"
          />
          <circle cx="50" cy="50" r="2.8" fill={primary} />
        </g>
      );

    case "chevron_arcano":
      return (
        <g>
          <polygon
            points="50,19 77,42 70,51 50,34 30,51 23,42"
            fill={primary}
            fillOpacity="0.2"
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M25 60 L50 39 L75 60"
            stroke={secondary}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M31 74 L50 58 L69 74"
            stroke={primary}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 4"
          />
          <polygon
            points="50,69 57,76 50,83 43,76"
            fill={secondary}
            fillOpacity="0.24"
            stroke={secondary}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </g>
      );

    case "triade_lunar":
      return (
        <g>
          <circle
            cx="50"
            cy="37"
            r="17"
            fill={primary}
            fillOpacity="0.14"
            stroke={primary}
            strokeWidth="2.6"
          />
          <circle
            cx="37"
            cy="60"
            r="17"
            fill={secondary}
            fillOpacity="0.14"
            stroke={secondary}
            strokeWidth="2.6"
          />
          <circle
            cx="63"
            cy="60"
            r="17"
            fill={primary}
            fillOpacity="0.14"
            stroke={primary}
            strokeWidth="2.6"
          />
          <circle cx="50" cy="52" r="4.5" fill={secondary} />
          <circle cx="50" cy="52" r="2" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "portal_vetorial":
      return (
        <g>
          <rect
            x="23"
            y="23"
            width="54"
            height="54"
            rx="6"
            fill={primary}
            fillOpacity="0.13"
            stroke={primary}
            strokeWidth="2.8"
          />
          <rect
            x="28"
            y="28"
            width="44"
            height="44"
            rx="5"
            transform="rotate(22.5 50 50)"
            stroke={secondary}
            strokeWidth="2.2"
            strokeDasharray="5 4"
          />
          <rect
            x="34"
            y="34"
            width="32"
            height="32"
            rx="4"
            transform="rotate(45 50 50)"
            fill={secondary}
            fillOpacity="0.2"
            stroke={primary}
            strokeWidth="2.4"
          />
          <circle cx="50" cy="50" r="4.5" fill={primary} />
        </g>
      );

    /* =========================================================================
       NÍVEL 2 — 6 Emblemas Intermediários / Medianos (adaptáveis à cor do usuário)
       ========================================================================= */
    case "escudo_orbital":
      return (
        <g>
          <ellipse
            cx="50"
            cy="52"
            rx="36"
            ry="15"
            transform="rotate(-20 50 52)"
            stroke={secondary}
            strokeWidth="2.2"
            strokeDasharray="6 4"
          />
          <path
            d="M50 16 L76 26 V50 C76 67 65 78 50 85 C35 78 24 67 24 50 V26 Z"
            fill={primary}
            fillOpacity="0.18"
            stroke={primary}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M50 26 L66 32 V49 C66 60 59 68 50 73 C41 68 34 60 34 49 V32 Z"
            fill={secondary}
            fillOpacity="0.18"
            stroke={secondary}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M41 47 L50 56 L59 47"
            stroke={primary}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="39" r="3.5" fill={primary} />
          <circle cx="17" cy="63" r="3.2" fill={secondary} />
          <circle cx="83" cy="41" r="3.2" fill={secondary} />
        </g>
      );

    case "octagrama":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="35"
            stroke={secondary}
            strokeWidth="2"
            strokeDasharray="4 5"
          />
          <rect
            x="25"
            y="25"
            width="50"
            height="50"
            rx="3"
            fill={primary}
            fillOpacity="0.14"
            stroke={primary}
            strokeWidth="2.8"
          />
          <rect
            x="25"
            y="25"
            width="50"
            height="50"
            rx="3"
            transform="rotate(45 50 50)"
            fill={secondary}
            fillOpacity="0.16"
            stroke={secondary}
            strokeWidth="2.6"
          />
          <polygon
            points="50,34 61,39 66,50 61,61 50,66 39,61 34,50 39,39"
            fill={primary}
            fillOpacity="0.22"
            stroke={primary}
            strokeWidth="2.2"
          />
          <circle cx="50" cy="50" r="5" fill={primary} />
          <circle cx="50" cy="50" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "lotus_geometrica":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="33"
            stroke={primary}
            strokeWidth="2"
            strokeDasharray="3 5"
            strokeOpacity="0.7"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="12"
            ry="30"
            transform="rotate(-48 50 50)"
            fill={secondary}
            fillOpacity="0.15"
            stroke={secondary}
            strokeWidth="2.4"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="12"
            ry="30"
            transform="rotate(48 50 50)"
            fill={secondary}
            fillOpacity="0.15"
            stroke={secondary}
            strokeWidth="2.4"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="12"
            ry="32"
            fill={primary}
            fillOpacity="0.2"
            stroke={primary}
            strokeWidth="2.8"
          />
          <polygon
            points="50,35 61,50 50,65 39,50"
            fill={primary}
            fillOpacity="0.22"
            stroke={primary}
            strokeWidth="2.2"
          />
          <circle cx="50" cy="50" r="4" fill={secondary} />
          <circle cx="50" cy="21" r="2.6" fill={primary} />
          <circle cx="50" cy="79" r="2.6" fill={primary} />
        </g>
      );

    case "espiral_aurea":
      return (
        <g>
          <rect
            x="19"
            y="25"
            width="62"
            height="50"
            rx="8"
            fill={primary}
            fillOpacity="0.12"
            stroke={secondary}
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          <line x1="57" y1="25" x2="57" y2="75" stroke={secondary} strokeWidth="2" strokeOpacity="0.45" />
          <line x1="57" y1="53" x2="81" y2="53" stroke={secondary} strokeWidth="2" strokeOpacity="0.45" />
          <path
            d="M21 73 A36 36 0 0 1 57 27 A24 24 0 0 1 79 53 A15 15 0 0 1 63 68 A9 9 0 0 1 54 58 A5.5 5.5 0 0 1 61 52"
            stroke={primary}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="57" cy="27" r="3.4" fill={secondary} />
          <circle cx="79" cy="53" r="3.4" fill={secondary} />
          <circle cx="61" cy="52" r="4.5" fill={primary} />
          <circle cx="61" cy="52" r="1.9" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "labirinto":
      return (
        <g>
          <polygon
            points="35,17 65,17 83,35 83,65 65,83 35,83 17,65 17,35"
            fill={primary}
            fillOpacity="0.14"
            stroke={primary}
            strokeWidth="2.8"
            strokeDasharray="24 7"
            strokeLinejoin="round"
          />
          <polygon
            points="39,27 61,27 73,39 73,61 61,73 39,73 27,61 27,39"
            fill={secondary}
            fillOpacity="0.14"
            stroke={secondary}
            strokeWidth="2.6"
            strokeDasharray="18 6"
            strokeLinejoin="round"
          />
          <polygon
            points="43,37 57,37 63,43 63,57 57,63 43,63 37,57 37,43"
            fill={primary}
            fillOpacity="0.2"
            stroke={primary}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <line x1="50" y1="17" x2="50" y2="27" stroke={primary} strokeWidth="2.4" />
          <line x1="73" y1="50" x2="83" y2="50" stroke={secondary} strokeWidth="2.4" />
          <line x1="50" y1="73" x2="50" y2="83" stroke={primary} strokeWidth="2.4" />
          <line x1="17" y1="50" x2="27" y2="50" stroke={secondary} strokeWidth="2.4" />
          <circle cx="50" cy="50" r="4.8" fill={secondary} />
          <circle cx="50" cy="50" r="2" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );

    case "constelacao":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="34"
            fill={primary}
            fillOpacity="0.12"
            stroke={primary}
            strokeWidth="2.2"
            strokeDasharray="7 5"
          />
          <polygon
            points="27,34 52,23 74,38 66,69 34,72"
            fill={secondary}
            fillOpacity="0.14"
            stroke={secondary}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <polyline
            points="27,34 50,50 74,38"
            stroke={primary}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points="52,23 50,50 66,69"
            stroke={primary}
            strokeWidth="2"
            strokeDasharray="3 3"
          />
          <line x1="50" y1="50" x2="34" y2="72" stroke={primary} strokeWidth="2.2" />
          <circle cx="27" cy="34" r="3.6" fill={primary} />
          <circle cx="52" cy="23" r="4" fill={secondary} />
          <circle cx="74" cy="38" r="3.6" fill={primary} />
          <circle cx="66" cy="69" r="3.8" fill={secondary} />
          <circle cx="34" cy="72" r="3.4" fill={primary} />
          <circle cx="50" cy="50" r="5.5" fill={primary} />
          <circle cx="50" cy="50" r="2.4" fill="#FFFFFF" />
        </g>
      );

    /* =========================================================================
       NÍVEL 3 — 2 Emblemas Avançados (adaptáveis à cor do usuário)
       ========================================================================= */
    case "nucleo_quantico":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="36"
            stroke={secondary}
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeOpacity="0.85"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="13"
            fill={primary}
            fillOpacity="0.12"
            stroke={primary}
            strokeWidth="2.4"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="13"
            transform="rotate(60 50 50)"
            fill={secondary}
            fillOpacity="0.12"
            stroke={secondary}
            strokeWidth="2.4"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="13"
            transform="rotate(120 50 50)"
            fill={primary}
            fillOpacity="0.12"
            stroke={primary}
            strokeWidth="2.4"
          />
          <polygon
            points="50,33 65,41.5 65,58.5 50,67 35,58.5 35,41.5"
            fill={secondary}
            fillOpacity="0.22"
            stroke={primary}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="50" r="7.5" fill={primary} fillOpacity="0.24" stroke={secondary} strokeWidth="2.2" />
          <circle cx="50" cy="50" r="4" fill={primary} />
          <circle cx="50" cy="50" r="1.8" fill="#FFFFFF" />
          <circle cx="84" cy="50" r="3.4" fill={secondary} />
          <circle cx="33" cy="21" r="3.4" fill={primary} />
          <circle cx="33" cy="79" r="3.4" fill={secondary} />
        </g>
      );

    case "astrolabio_celeste":
      return (
        <g>
          <circle
            cx="50"
            cy="50"
            r="36"
            fill={primary}
            fillOpacity="0.12"
            stroke={primary}
            strokeWidth="2.8"
          />
          <circle
            cx="50"
            cy="50"
            r="29"
            stroke={secondary}
            strokeWidth="2"
            strokeDasharray="3 4"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="29"
            ry="12"
            transform="rotate(-35 50 50)"
            stroke={primary}
            strokeWidth="2.2"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="29"
            ry="12"
            transform="rotate(35 50 50)"
            stroke={secondary}
            strokeWidth="2.2"
          />
          <polygon
            points="50,18 55,44 82,50 55,56 50,82 45,56 18,50 45,44"
            fill={secondary}
            fillOpacity="0.22"
            stroke={primary}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <polygon
            points="50,36 64,50 50,64 36,50"
            fill={primary}
            fillOpacity="0.24"
            stroke={secondary}
            strokeWidth="2.2"
          />
          <circle cx="50" cy="14" r="3" fill={primary} />
          <circle cx="86" cy="50" r="3" fill={secondary} />
          <circle cx="50" cy="86" r="3" fill={primary} />
          <circle cx="14" cy="50" r="3" fill={secondary} />
          <circle cx="50" cy="50" r="4.5" fill={primary} />
          <circle cx="50" cy="50" r="2" fill="#FFFFFF" />
        </g>
      );

    /* =========================================================================
       NÍVEL 4 — 2 Emblemas Especiais Cintilantes (Padrão Próprio: Dourado & Arco-Íris)
       ========================================================================= */
    case "soberano_solar": {
      const goldGrad = `url(#${uid}-gold-main)`;
      const goldLight = `url(#${uid}-gold-light)`;
      const goldCore = `url(#${uid}-gold-core)`;
      return (
        <g>
          {/* Halo solar radiante pulsante */}
          <circle
            cx="50"
            cy="50"
            r="35"
            fill={goldCore}
            fillOpacity="0.22"
            className="animate-emblem-gold-pulse"
          />
          <circle
            cx="50"
            cy="50"
            r="35"
            stroke={goldGrad}
            strokeWidth="2.4"
            strokeDasharray="6 4"
          />
          {/* Octagrama imperial dourado */}
          <polygon
            points="50,14 58,36 80,20 64,42 86,50 64,58 80,80 58,64 50,86 42,64 20,80 36,58 14,50 36,42 20,20 42,36"
            fill={goldGrad}
            fillOpacity="0.22"
            stroke={goldGrad}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Escudo losango central */}
          <polygon
            points="50,26 70,50 50,74 30,50"
            fill={goldLight}
            fillOpacity="0.24"
            stroke={goldLight}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Coroa/Núcleo prismático */}
          <polygon
            points="50,36 60,50 50,64 40,50"
            fill="#FEF08A"
            fillOpacity="0.24"
            stroke="#FEF9C3"
            strokeWidth="2.2"
          />
          <circle cx="50" cy="50" r="5.5" fill="#FACC15" />
          <circle cx="50" cy="50" r="2.6" fill="#FFFFFF" />

          {/* Centelhas douradas cintilantes */}
          <SparkleStar cx={22} cy={22} r={5.5} fill="#FEF08A" className="animate-emblem-twinkle-a" />
          <SparkleStar cx={79} cy={24} r={4.8} fill="#FDE047" className="animate-emblem-twinkle-b" />
          <SparkleStar cx={77} cy={78} r={5.2} fill="#FEF9C3" className="animate-emblem-twinkle-c" />
          <SparkleStar cx={23} cy={76} r={4.4} fill="#FACC15" className="animate-emblem-twinkle-b" />
        </g>
      );
    }

    case "prisma_aurora": {
      const rbMain = `url(#${uid}-rb-main)`;
      const rbAlt = `url(#${uid}-rb-alt)`;
      const rbCore = `url(#${uid}-rb-core)`;
      return (
        <g>
          {/* Halo prismático de fundo */}
          <circle
            cx="50"
            cy="50"
            r="35"
            fill={rbCore}
            fillOpacity="0.22"
            className="animate-emblem-rainbow-pulse"
          />
          {/* Anel espectral giratório suave */}
          <circle
            cx="50"
            cy="50"
            r="36"
            stroke={rbMain}
            strokeWidth="2.5"
            strokeDasharray="8 4"
            className="animate-emblem-orbit-slow"
          />
          {/* Duplo hexágono multidimensional */}
          <polygon
            points="50,18 78,34 78,66 50,82 22,66 22,34"
            fill={rbMain}
            fillOpacity="0.16"
            stroke={rbMain}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <polygon
            points="50,18 78,34 78,66 50,82 22,66 22,34"
            transform="rotate(30 50 50)"
            fill={rbAlt}
            fillOpacity="0.14"
            stroke={rbAlt}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Elipses espectrais cruzadas */}
          <ellipse
            cx="50"
            cy="50"
            rx="28"
            ry="11"
            transform="rotate(-45 50 50)"
            stroke={rbMain}
            strokeWidth="2.2"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="28"
            ry="11"
            transform="rotate(45 50 50)"
            stroke={rbAlt}
            strokeWidth="2.2"
          />
          {/* Núcleo diamante iridescente */}
          <polygon
            points="50,34 63,50 50,66 37,50"
            fill={rbMain}
            fillOpacity="0.24"
            stroke="#FFFFFF"
            strokeOpacity="0.88"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="50" r="4.6" fill="#FFFFFF" />

          {/* Centelhas espectrais cintilantes */}
          <SparkleStar cx={21} cy={23} r={5.4} fill="#38BDF8" className="animate-emblem-twinkle-a" />
          <SparkleStar cx={79} cy={22} r={5.2} fill="#F472B6" className="animate-emblem-twinkle-c" />
          <SparkleStar cx={79} cy={78} r={5.4} fill="#34D399" className="animate-emblem-twinkle-b" />
          <SparkleStar cx={21} cy={77} r={4.8} fill="#FACC15" className="animate-emblem-twinkle-a" />
        </g>
      );
    }
  }
}

export const GeometricAvatar = memo(function GeometricAvatar({
  avatarId,
  paletteId = DEFAULT_GEOMETRIC_PALETTE_ID,
  size = 64,
  className = "",
  title,
}: GeometricAvatarProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, "");

  const meta = getGeometricAvatarMeta(avatarId) ?? GEOMETRIC_AVATARS[0];
  const palette = resolveGeometricPalette(paletteId);

  const isGold = meta.colorMode === "gold";
  const isRainbow = meta.colorMode === "rainbow";
  const isSpecial = isGold || isRainbow;

  const surfaceColor = isGold ? "#1D1405" : isRainbow ? "#0E1022" : palette.surface;
  const outerStroke = isGold
    ? `url(#${uid}-gold-main)`
    : isRainbow
      ? `url(#${uid}-rb-main)`
      : palette.primary;
  const innerStroke = isGold
    ? "#FDE047"
    : isRainbow
      ? `url(#${uid}-rb-alt)`
      : palette.secondary;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
    >
      {isSpecial && (
        <defs>
          <clipPath id={`${uid}-clip`}>
            <rect x="2" y="2" width="96" height="96" rx="22" />
          </clipPath>

          {isGold && (
            <>
              <linearGradient id={`${uid}-gold-main`} x1="10" y1="8" x2="90" y2="92" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="35%" stopColor="#FACC15" />
                <stop offset="70%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
              <linearGradient id={`${uid}-gold-light`} x1="20" y1="15" x2="80" y2="85" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="50%" stopColor="#FDE047" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
              <radialGradient id={`${uid}-gold-core`} cx="50" cy="50" r="36" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FEF9C3" stopOpacity="0" />
                <stop offset="50%" stopColor="#FEF9C3" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#FEF9C3" stopOpacity="0" />
              </linearGradient>
            </>
          )}

          {isRainbow && (
            <>
              <linearGradient id={`${uid}-rb-main`} x1="8" y1="8" x2="92" y2="92" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F43F5E" />
                <stop offset="22%" stopColor="#F59E0B" />
                <stop offset="44%" stopColor="#10B981" />
                <stop offset="66%" stopColor="#38BDF8" />
                <stop offset="84%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#EC4899" />
              </linearGradient>
              <linearGradient id={`${uid}-rb-alt`} x1="92" y1="12" x2="10" y2="88" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="28%" stopColor="#A855F7" />
                <stop offset="56%" stopColor="#EC4899" />
                <stop offset="80%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#34D399" />
              </linearGradient>
              <radialGradient id={`${uid}-rb-core`} cx="50" cy="50" r="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.7" />
                <stop offset="45%" stopColor="#A855F7" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
            </>
          )}
        </defs>
      )}

      {/* Fundo padrão squircle */}
      <rect
        x="2"
        y="2"
        width="96"
        height="96"
        rx="22"
        fill={surfaceColor}
        stroke={outerStroke}
        strokeOpacity={isSpecial ? 0.85 : 0.45}
        strokeWidth="2.5"
      />

      {/* Moldura interna sutil */}
      <rect
        x="7"
        y="7"
        width="86"
        height="86"
        rx="17"
        stroke={innerStroke}
        strokeOpacity={isSpecial ? 0.34 : 0.18}
        strokeWidth="1"
      />

      {/* Geometria do emblema */}
      {renderGeometry(meta.id, palette.primary, palette.secondary, uid)}

      {/* Reflexo diagonal cintilante nos 2 emblemas especiais */}
      {isSpecial && (
        <g clipPath={`url(#${uid}-clip)`} pointerEvents="none">
          <rect
            x="-45"
            y="-10"
            width="38"
            height="120"
            fill={`url(#${uid}-sheen)`}
            className="animate-emblem-sheen"
          />
        </g>
      )}
    </svg>
  );
});

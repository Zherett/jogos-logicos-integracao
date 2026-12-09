// Catálogo browser-safe dos 20 Emblemas Geométricos ("Dark Sci-Fi / RPG Emblem")
// e das 8 Paletas Unificadas de Avatar.

export type GeometricPaletteId =
  | "ciano_arcano"
  | "esmeralda"
  | "ouro_solar"
  | "violeta_etereo"
  | "rosa_plasma"
  | "aco_estelar"
  | "rubi_carmesim"
  | "safira_astral";

export interface GeometricAvatarPalette {
  id: GeometricPaletteId;
  name: string;
  primary: string;
  secondary: string;
  surface: string;
  /** Cor hexadecimal legada (6 cores antigas) que mapeia automaticamente para esta paleta */
  legacyHex?: string;
}

export const GEOMETRIC_AVATAR_PALETTES: readonly GeometricAvatarPalette[] = [
  {
    id: "ciano_arcano",
    name: "Ciano Arcano",
    primary: "#38BDF8",
    secondary: "#818CF8",
    surface: "#0C1A2A",
    legacyHex: "#3b82f6",
  },
  {
    id: "esmeralda",
    name: "Esmeralda",
    primary: "#10B981",
    secondary: "#38BDF8",
    surface: "#0B221C",
    legacyHex: "#10b981",
  },
  {
    id: "ouro_solar",
    name: "Ouro Solar",
    primary: "#F59E0B",
    secondary: "#FB7185",
    surface: "#24180B",
    legacyHex: "#f59e0b",
  },
  {
    id: "violeta_etereo",
    name: "Violeta Etéreo",
    primary: "#A855F7",
    secondary: "#F472B6",
    surface: "#1A102B",
    legacyHex: "#8b5cf6",
  },
  {
    id: "rosa_plasma",
    name: "Rosa Plasma",
    primary: "#EC4899",
    secondary: "#C084FC",
    surface: "#260E1F",
    legacyHex: "#ec4899",
  },
  {
    id: "aco_estelar",
    name: "Aço Estelar",
    primary: "#94A3B8",
    secondary: "#38BDF8",
    surface: "#111827",
    legacyHex: "#64748b",
  },
  {
    id: "rubi_carmesim",
    name: "Rubi Carmesim",
    primary: "#F43F5E",
    secondary: "#FB923C",
    surface: "#260D14",
  },
  {
    id: "safira_astral",
    name: "Safira Astral",
    primary: "#6366F1",
    secondary: "#22D3EE",
    surface: "#11142D",
  },
] as const;

export const DEFAULT_GEOMETRIC_PALETTE_ID: GeometricPaletteId = "ciano_arcano";

export type GeometricAvatarId =
  // Nível 1 — 10 Emblemas Básicos/Estéticos (adaptáveis)
  | "prisma"
  | "cristal"
  | "hexagono_solar"
  | "monolito"
  | "orbe_orbital"
  | "piramide_dupla"
  | "bussola_estelar"
  | "chevron_arcano"
  | "triade_lunar"
  | "portal_vetorial"
  // Nível 2 — 6 Emblemas Intermediários/Medianos (adaptáveis)
  | "escudo_orbital"
  | "octagrama"
  | "lotus_geometrica"
  | "espiral_aurea"
  | "labirinto"
  | "constelacao"
  // Nível 3 — 2 Emblemas Avançados (adaptáveis)
  | "nucleo_quantico"
  | "astrolabio_celeste"
  // Nível 4 — 2 Emblemas Especiais Cintilantes (paleta própria fixa)
  | "soberano_solar"
  | "prisma_aurora";

export type GeometricAvatarTier = "basic" | "medium" | "advanced" | "special";
export type GeometricAvatarColorMode = "adaptive" | "gold" | "rainbow";

export interface GeometricAvatarMeta {
  /** ID do desenho geométrico passado para <GeometricAvatar avatarId={...} /> */
  id: GeometricAvatarId;
  /** ID completo do item no catálogo da loja (AvatarDefinition.id) */
  catalogId: string;
  name: string;
  description: string;
  tier: GeometricAvatarTier;
  tierLabel: string;
  colorMode: GeometricAvatarColorMode;
  priceCoins: number;
  featured?: boolean;
}

export const GEOMETRIC_AVATAR_TIER_META: readonly {
  id: GeometricAvatarTier;
  label: string;
  shortLabel: string;
}[] = [
  { id: "basic", label: "Nível 1 • Essenciais", shortLabel: "Essenciais" },
  { id: "medium", label: "Nível 2 • Refinados", shortLabel: "Refinados" },
  { id: "advanced", label: "Nível 3 • Avançados", shortLabel: "Avançados" },
  { id: "special", label: "Nível 4 • Cintilantes", shortLabel: "Cintilantes" },
] as const;

export const GEOMETRIC_AVATARS: readonly GeometricAvatarMeta[] = [
  // Nível 1 — 10 Emblemas Básicos/Estéticos (150–300 moedas, adaptáveis)
  {
    id: "prisma",
    catalogId: "avatar_geo_prisma",
    name: "Prisma",
    description: "Triângulo arcano facetado com núcleo luminoso.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 150,
  },
  {
    id: "cristal",
    catalogId: "avatar_geo_cristal",
    name: "Cristal",
    description: "Gema geométrica lapidada com eixo de simetria.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 160,
  },
  {
    id: "hexagono_solar",
    catalogId: "avatar_geo_hexagono_solar",
    name: "Hexágono Solar",
    description: "Célula hexagonal com anel tracejado e centro radiante.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 175,
  },
  {
    id: "monolito",
    catalogId: "avatar_geo_monolito",
    name: "Monólito",
    description: "Obelisco futurista com linhas de energia horizontais.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 190,
  },
  {
    id: "orbe_orbital",
    catalogId: "avatar_geo_orbe_orbital",
    name: "Orbe Orbital",
    description: "Esfera central cercada por órbita elíptica e satélite.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 200,
  },
  {
    id: "piramide_dupla",
    catalogId: "avatar_geo_piramide_dupla",
    name: "Pirâmide Dupla",
    description: "Pirâmides espelhadas em equilíbrio geométrico.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 220,
  },
  {
    id: "bussola_estelar",
    catalogId: "avatar_geo_bussola_estelar",
    name: "Bússola Estelar",
    description: "Estrela cardinal de 4 pontas sobre anel de navegação.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 240,
  },
  {
    id: "chevron_arcano",
    catalogId: "avatar_geo_chevron_arcano",
    name: "Chevron Arcano",
    description: "Insígnia vetorial em camadas com vértice iluminado.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 260,
  },
  {
    id: "triade_lunar",
    catalogId: "avatar_geo_triade_lunar",
    name: "Tríade Lunar",
    description: "Três círculos harmônicos convergindo ao núcleo.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 280,
  },
  {
    id: "portal_vetorial",
    catalogId: "avatar_geo_portal_vetorial",
    name: "Portal Vetorial",
    description: "Quadrados rotacionados em perspectiva de portal.",
    tier: "basic",
    tierLabel: "Essencial",
    colorMode: "adaptive",
    priceCoins: 300,
  },

  // Nível 2 — 6 Emblemas Intermediários/Medianos (200–400 moedas, adaptáveis)
  {
    id: "escudo_orbital",
    catalogId: "avatar_geo_escudo_orbital",
    name: "Escudo Orbital",
    description: "Brasão sci-fi blindado envolto por órbita defensiva.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 260,
  },
  {
    id: "octagrama",
    catalogId: "avatar_geo_octagrama",
    name: "Octagrama",
    description: "Estrela de oito pontas com octógono rúnico interno.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 290,
  },
  {
    id: "lotus_geometrica",
    catalogId: "avatar_geo_lotus_geometrica",
    name: "Lótus Geométrica",
    description: "Pétalas elípticas simétricas com gema central brilhante.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 320,
  },
  {
    id: "espiral_aurea",
    catalogId: "avatar_geo_espiral_aurea",
    name: "Espiral Áurea",
    description: "Curvas harmônicas e guias matemáticas de proporção.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 350,
  },
  {
    id: "labirinto",
    catalogId: "avatar_geo_labirinto",
    name: "Labirinto",
    description: "Trilhas octogonais concêntricas protegendo o núcleo.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 380,
  },
  {
    id: "constelacao",
    catalogId: "avatar_geo_constelacao",
    name: "Constelação",
    description: "Mapa estelar conectado por rotas geométricas e astrolábio.",
    tier: "medium",
    tierLabel: "Refinado",
    colorMode: "adaptive",
    priceCoins: 400,
  },

  // Nível 3 — 2 Emblemas Avançados (350–500 moedas, adaptáveis)
  {
    id: "nucleo_quantico",
    catalogId: "avatar_geo_nucleo_quantico",
    name: "Núcleo Quântico",
    description: "Reator atômico de três órbitas com câmara hexagonal.",
    tier: "advanced",
    tierLabel: "Avançado",
    colorMode: "adaptive",
    priceCoins: 450,
  },
  {
    id: "astrolabio_celeste",
    catalogId: "avatar_geo_astrolabio_celeste",
    name: "Astrolábio Celeste",
    description: "Esfera armilar estelar com meridianos cruzados e rosa dos ventos.",
    tier: "advanced",
    tierLabel: "Avançado",
    colorMode: "adaptive",
    priceCoins: 500,
    featured: true,
  },

  // Nível 4 — 2 Emblemas Especiais Cintilantes (600 moedas, cor própria fixa, featured)
  {
    id: "soberano_solar",
    catalogId: "avatar_geo_soberano_solar",
    name: "Soberano Solar",
    description: "Emblema imperial em ouro líquido com brilho dourado cintilante.",
    tier: "special",
    tierLabel: "Cintilante",
    colorMode: "gold",
    priceCoins: 600,
    featured: true,
  },
  {
    id: "prisma_aurora",
    catalogId: "avatar_geo_prisma_aurora",
    name: "Prisma Aurora",
    description: "Relíquia prismática multidimensional com espectro arco-íris cintilante.",
    tier: "special",
    tierLabel: "Cintilante",
    colorMode: "rainbow",
    priceCoins: 600,
    featured: true,
  },
] as const;

const PALETTE_BY_ID = new Map<string, GeometricAvatarPalette>(
  GEOMETRIC_AVATAR_PALETTES.map((p) => [p.id, p]),
);

const PALETTE_BY_HEX = new Map<string, GeometricAvatarPalette>();
for (const palette of GEOMETRIC_AVATAR_PALETTES) {
  PALETTE_BY_HEX.set(palette.primary.toLowerCase(), palette);
  if (palette.legacyHex) {
    PALETTE_BY_HEX.set(palette.legacyHex.toLowerCase(), palette);
  }
}

const GEOMETRIC_AVATAR_BY_ID = new Map<string, GeometricAvatarMeta>(
  GEOMETRIC_AVATARS.map((item) => [item.id, item]),
);

const GEOMETRIC_AVATAR_BY_CATALOG_ID = new Map<string, GeometricAvatarMeta>(
  GEOMETRIC_AVATARS.map((item) => [item.catalogId, item]),
);

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

/**
 * Resolve uma paleta geométrica a partir de:
 * 1) `paletteId` exato (ex.: "ciano_arcano", "violeta_etereo");
 * 2) cor hexadecimal atual ou legada (ex.: "#38BDF8" ou "#3b82f6");
 * 3) distância RGB mais próxima para qualquer hex válido;
 * 4) fallback seguro para `ciano_arcano`.
 */
export function resolveGeometricPalette(
  paletteIdOrHex?: string | null,
): GeometricAvatarPalette {
  const fallback = GEOMETRIC_AVATAR_PALETTES[0];
  if (!paletteIdOrHex || typeof paletteIdOrHex !== "string") return fallback;
  const trimmed = paletteIdOrHex.trim();
  if (!trimmed) return fallback;

  const byId = PALETTE_BY_ID.get(trimmed.toLowerCase());
  if (byId) return byId;

  const byHex = PALETTE_BY_HEX.get(trimmed.toLowerCase());
  if (byHex) return byHex;

  const rgb = parseHexRgb(trimmed);
  if (rgb) {
    let best = fallback;
    let bestDist = Infinity;
    for (const candidate of GEOMETRIC_AVATAR_PALETTES) {
      const cRgb = parseHexRgb(candidate.primary);
      if (!cRgb) continue;
      const dr = rgb[0] - cRgb[0];
      const dg = rgb[1] - cRgb[1];
      const db = rgb[2] - cRgb[2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
    return best;
  }

  return fallback;
}

export function getGeometricAvatarMeta(
  avatarIdOrCatalogId?: string | null,
): GeometricAvatarMeta | null {
  if (!avatarIdOrCatalogId || typeof avatarIdOrCatalogId !== "string") return null;
  const clean = avatarIdOrCatalogId.trim();
  if (!clean) return null;
  return GEOMETRIC_AVATAR_BY_ID.get(clean) ?? GEOMETRIC_AVATAR_BY_CATALOG_ID.get(clean) ?? null;
}

export function isFixedPaletteGeometricAvatar(
  avatarIdOrCatalogId?: string | null,
): boolean {
  const meta = getGeometricAvatarMeta(avatarIdOrCatalogId);
  return Boolean(meta && meta.colorMode !== "adaptive");
}

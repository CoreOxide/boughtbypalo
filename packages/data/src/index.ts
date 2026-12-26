import { ACQUISITIONS } from "./acquisitions.js";
import type { Acquisition, AcquisitionTag } from "./schema.js";

export type { Acquisition, AcquisitionTag };
export { ACQUISITIONS };
export { AcquisitionSchema, AcquisitionsListSchema, AcquisitionTagSchema } from "./schema.js";
export {
  GAME_COMPANIES,
  BOSS_COMPANIES,
  formatMarketCap,
  type MarketCompany,
} from "./game-companies.js";

export function getAcquisitionBySlug(slug: string): Acquisition | undefined {
  return ACQUISITIONS.find((deal) => deal.slug === slug);
}

export interface SiteStats {
  totalDeals: number;
  headlineSpendBillions: number;
  israelCount: number;
  israelPct: number;
  deals2026: number;
  dealsDec2026: number;
  megaDeals: number;
  doubleRebranded: number;
  daysSinceLast: number;
  hoursSinceLast: number;
  previousStreakDays: number;
  latestDeal: Acquisition;
}

export function computeStats(now: Date = new Date()): SiteStats {
  const latestDeal = ACQUISITIONS[0];
  if (!latestDeal) {
    throw new Error("ACQUISITIONS dataset is unexpectedly empty.");
  }
  const secondDeal = ACQUISITIONS[1];

  const totalMillions = ACQUISITIONS.reduce((sum, d) => sum + (d.priceMillions ?? 0), 0);
  const israelCount = ACQUISITIONS.filter((d) => d.isIsrael).length;
  const deals2026 = ACQUISITIONS.filter((d) => d.tags.includes("2026")).length;
  const dealsDec2026 = ACQUISITIONS.filter((d) => d.tags.includes("dec2026")).length;
  const megaDeals = ACQUISITIONS.filter((d) => d.tags.includes("mega")).length;
  const doubleRebranded = ACQUISITIONS.filter((d) => d.tags.includes("double")).length;

  const latestMs = Date.parse(latestDeal.announcedTimestampUtc);
  const diffMs = Math.max(0, now.getTime() - latestMs);
  const daysSinceLast = Math.floor(diffMs / 86_400_000);
  const hoursSinceLast = Math.floor(diffMs / 3_600_000);

  const previousStreakDays = secondDeal
    ? Math.max(
        0,
        Math.round((latestMs - Date.parse(secondDeal.announcedTimestampUtc)) / 86_400_000),
      )
    : 0;

  return {
    totalDeals: ACQUISITIONS.length,
    headlineSpendBillions: Number((totalMillions / 1000).toFixed(1)),
    israelCount,
    israelPct: Math.round((israelCount / ACQUISITIONS.length) * 100),
    deals2026,
    dealsDec2026,
    megaDeals,
    doubleRebranded,
    daysSinceLast,
    hoursSinceLast,
    previousStreakDays,
    latestDeal,
  };
}

export interface TriageFactor {
  id: string;
  label: string;
  weight: number;
  defaultChecked: boolean;
}

export const TRIAGE_FACTORS: readonly TriageFactor[] = [
  {
    id: "tel-aviv",
    label: "HQ or R&D lab is located in Tel Aviv / Herzliya",
    weight: 6.5,
    defaultChecked: true,
  },
  {
    id: "agentic",
    label: 'Pitch deck says "Agentic AI" more than 14 times',
    weight: 4.2,
    defaultChecked: true,
  },
  {
    id: "already-bought",
    label: "Solves a category PANW already bought twice",
    weight: 4.1,
    defaultChecked: false,
  },
  {
    id: "repeat-founders",
    label: "Founders previously sold a startup to PANW in 2019–2023",
    weight: 3.8,
    defaultChecked: false,
  },
  {
    id: "oss-darling",
    label: "Has a beloved MIT-licensed open-source repo developers rely on",
    weight: 2.9,
    defaultChecked: false,
  },
];

export const BASELINE_PROBABILITY = 78.4;

export function calculateTriageProbability(selectedIds: readonly string[]): {
  probability: number;
  verdictLabel: string;
} {
  const selected = new Set(selectedIds);
  let prob = BASELINE_PROBABILITY;
  for (const factor of TRIAGE_FACTORS) {
    if (selected.has(factor.id)) {
      prob += factor.weight;
    }
  }
  const clamped = Number(Math.min(99.9, prob).toFixed(1));
  const verdictLabel =
    clamped >= 95
      ? "NIKESH IS OUTSIDE YOUR OFFICE"
      : clamped >= 88
        ? "TERM SHEET IN TRANSIT"
        : clamped >= 82
          ? "CORP DEV WATCHLIST"
          : "MONITORING CLOSELY";

  return { probability: clamped, verdictLabel };
}

export interface ParodyPressRelease {
  startupName: string;
  probability: number;
  verdictLabel: string;
  estimatedPrice: string;
  initialBrand: string;
  cortexRenameMonths: number;
  headline: string;
  body: string;
  quote: string;
}

export function generateParodyPressRelease(
  rawName: string,
  selectedIds: readonly string[],
): ParodyPressRelease {
  const cleanedName = rawName
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const startupName = Array.from(cleanedName).slice(0, 48).join("") || "YourStartup";
  const { probability, verdictLabel } = calculateTriageProbability(selectedIds);
  const checkedCount = TRIAGE_FACTORS.filter((f) => selectedIds.includes(f.id)).length;

  const priceMillions = 220 + checkedCount * 165 + startupName.length * 9;
  const estimatedPrice =
    priceMillions >= 1000 ? `$${(priceMillions / 1000).toFixed(2)}B` : `~$${priceMillions}M`;

  const prefix =
    checkedCount >= 4 ? "Cortex X" : checkedCount >= 2 ? "Prisma AIRS™ " : "Idira™ ";
  const firstWord = startupName.split(/\s+/)[0] ?? startupName;
  const initialBrand = `${prefix}${firstWord}`;
  const cortexRenameMonths = Math.max(4, 18 - checkedCount * 2);

  return {
    startupName,
    probability,
    verdictLabel,
    estimatedPrice,
    initialBrand,
    cortexRenameMonths,
    headline: `Palo Alto Networks Announces Intent to Acquire ${startupName} for ${estimatedPrice} to Eliminate Point-Solution Fatigue`,
    body: `Following close, ${startupName} will be unified into ${initialBrand} AgentiX Edition and billed exclusively via Software NGFW credits. Customers can expect a shared orange top navigation bar within 48 hours and full SSO consolidation by Q3 FY28.`,
    quote:
      "Platformization is the only viable strategy for real-time defense—especially against startups we haven't renamed to Cortex yet.",
  };
}

export interface SimulatedBreaker {
  title: string;
  price: string;
  brand: string;
  note: string;
}

export const SIMULATED_BREAKERS: readonly SimulatedBreaker[] = [
  {
    title: "Wall-O-Alto",
    price: "$650M",
    brand: "Cortex XBrick",
    note: "Rival firewall startup accidentally named too similarly. Legal said buying was cheaper than suing.",
  },
  {
    title: "StatusPageWatch AI",
    price: "$190M",
    brand: "Prisma AIRS Uptime",
    note: "Acquired exclusively to hide how many login portals currently exist.",
  },
  {
    title: "CoffeeOps Israel",
    price: "$310M",
    brand: "Unit 42 Espresso",
    note: "Founders raised Series A on Monday, exited to Santa Clara by Thursday.",
  },
  {
    title: "YAML-Guard MCP",
    price: "$480M",
    brand: "Idira Agentic YAML",
    note: "Metered at 4.2 Software NGFW credits per indentation error.",
  },
];

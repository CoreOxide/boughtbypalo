import { computeStats } from "@boughtbypalo/data";
import { BASE_SECURITY_HEADERS } from "../lib/security.js";

export function handleStatus(isHead = false, now: Date = new Date()) {
  const stats = computeStats(now);
  const payload = {
    daysSince: stats.daysSinceLast,
    hoursSince: stats.hoursSinceLast,
    previousStreakDays: stats.previousStreakDays,
    totalDeals: stats.totalDeals,
    deals2026: stats.deals2026,
    dealsDec2026: stats.dealsDec2026,
    israelCount: stats.israelCount,
    israelPct: stats.israelPct,
    headlineSpendBillions: stats.headlineSpendBillions,
    latestDeal: {
      slug: stats.latestDeal.slug,
      name: stats.latestDeal.name,
      announcedDate: stats.latestDeal.announcedDate,
      priceDisplay: stats.latestDeal.priceDisplay,
      hqCity: stats.latestDeal.hqCity,
      destinationBrand: stats.latestDeal.rebrandChain.at(-1) ?? stats.latestDeal.name,
      sourceUrl: stats.latestDeal.sourceUrl,
    },
    disclaimer: "Unofficial parody tracker — not affiliated with Palo Alto Networks.",
    generatedAt: now.toISOString(),
  };

  return {
    statusCode: 200,
    headers: {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Cache-Control": "public, max-age=60, s-maxage=300",
      "Access-Control-Allow-Origin": "*",
    },
    body: isHead ? "" : JSON.stringify(payload, null, 2),
  };
}

import type { APIRoute } from "astro";
import { computeStats } from "@boughtbypalo/data";
import { renderOgPng } from "../../lib/og-card";

export const GET: APIRoute = async () => {
  const stats = computeStats();
  const png = await renderOgPng({
    kicker: "BOUGHTBYPALO.COM • WORKPLACE NOTICE",
    badge: `${stats.daysSinceLast} DAYS`,
    headline: "Days Since Palo Alto Networks Acquired a Startup",
    subline: `Latest: ${stats.latestDeal.name} (${stats.latestDeal.announcedDate}, ${stats.latestDeal.priceDisplay}). ${stats.deals2026} deals in 2026.`,
    statLabel: "Verified Deals (2014–2026)",
    statValue: `${stats.totalDeals} deals • ~$${stats.headlineSpendBillions}B+`,
  });

  return new Response(new Uint8Array(png).buffer, {
    headers: { "Content-Type": "image/png" },
  });
};

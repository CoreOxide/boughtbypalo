import type { APIRoute } from "astro";
import { renderOgPng } from "../../lib/og-card";

export const GET: APIRoute = async () => {
  const png = await renderOgPng({
    kicker: "BOUGHTBYPALO.COM • M&A ARCADE",
    badge: "PAC-CLASH",
    headline: "Palo Alto M&A Pac-Clash: Eat Smaller Startups, Grow Your Market Cap",
    subline:
      "Steer Palo Alto from $60M to $3.56T+ across 90 real cybersecurity startups, unicorns, and hyperscaler bosses.",
    statLabel: "Playable Roster",
    statValue: "90 Real Companies • $15M to $3.56T",
  });

  return new Response(new Uint8Array(png).buffer, {
    headers: { "Content-Type": "image/png" },
  });
};

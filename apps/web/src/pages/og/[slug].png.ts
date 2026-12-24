import type { APIRoute, GetStaticPaths } from "astro";
import { ACQUISITIONS, getAcquisitionBySlug } from "@boughtbypalo/data";
import { renderOgPng } from "../../lib/og-card";

export const getStaticPaths: GetStaticPaths = () =>
  ACQUISITIONS.map((deal) => ({ params: { slug: deal.slug } }));

export const GET: APIRoute = async ({ params }) => {
  const deal = getAcquisitionBySlug(params.slug ?? "");
  if (!deal) {
    return new Response("Not found", { status: 404 });
  }

  const png = await renderOgPng({
    kicker: "BOUGHTBYPALO.COM • INCIDENT RECORD",
    badge: deal.isIsrael ? "TEL AVIV PIPELINE" : deal.originCountry.toUpperCase(),
    headline: deal.name,
    subline: `${deal.rebrandChain.join(" -> ")} • ${deal.category}`,
    statLabel: `Announced ${deal.announcedDate}`,
    statValue: deal.priceDisplay,
  });

  return new Response(new Uint8Array(png).buffer, {
    headers: { "Content-Type": "image/png" },
  });
};

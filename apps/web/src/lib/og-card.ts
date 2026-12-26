import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { render } from "takumi-js";

const require = createRequire(import.meta.url);

let cachedFonts: Array<{ name: string; data: Buffer; weight: number; style: "normal" }> | null =
  null;

function getFonts() {
  if (cachedFonts) return cachedFonts;
  const interRegular = readFileSync(
    require.resolve("@fontsource/inter/files/inter-latin-400-normal.woff2"),
  );
  const interBold = readFileSync(
    require.resolve("@fontsource/inter/files/inter-latin-700-normal.woff2"),
  );
  const monoBold = readFileSync(
    require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2"),
  );
  cachedFonts = [
    { name: "Inter", data: interRegular, weight: 400, style: "normal" },
    { name: "Inter", data: interBold, weight: 700, style: "normal" },
    { name: "JetBrains Mono", data: monoBold, weight: 700, style: "normal" },
  ];
  return cachedFonts;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export interface OgCardInput {
  kicker: string;
  headline: string;
  subline: string;
  statLabel: string;
  statValue: string;
  badge?: string;
}

export async function renderOgPng(input: OgCardInput): Promise<Uint8Array> {
  const kicker = input.kicker.slice(0, 64);
  const badge = input.badge ? input.badge.slice(0, 64) : undefined;
  const headline = input.headline.slice(0, 160);
  const subline = input.subline.slice(0, 160);
  const statLabel = input.statLabel.slice(0, 64);
  const statValue = input.statValue.slice(0, 64);

  const html = `
<div style="width:1200px;height:630px;display:flex;flex-direction:column;justify-content:space-between;background:#111115;color:#f4f4f5;padding:56px 64px;border-top:16px solid #FA582D;font-family:'Inter',sans-serif;">
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <div style="font-family:'JetBrains Mono',monospace;font-size:22px;font-weight:700;color:#FA582D;letter-spacing:0.08em;">${escapeHtml(kicker)}</div>
    ${
      badge
        ? `<div style="background:#FA582D;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:700;padding:8px 18px;border-radius:6px;">${escapeHtml(badge)}</div>`
        : ""
    }
  </div>
  <div style="display:flex;flex-direction:column;gap:20px;">
    <div style="font-size:66px;font-weight:700;line-height:1.08;color:#ffffff;">${escapeHtml(headline)}</div>
    <div style="font-size:28px;color:#a1a1aa;line-height:1.35;">${escapeHtml(subline)}</div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:2px solid #2e2e36;padding-top:28px;">
    <div style="display:flex;flex-direction:column;gap:4px;">
      <div style="font-family:'JetBrains Mono',monospace;font-size:16px;color:#a1a1aa;text-transform:uppercase;">${escapeHtml(statLabel)}</div>
      <div style="font-family:'JetBrains Mono',monospace;font-size:40px;font-weight:700;color:#FA582D;">${escapeHtml(statValue)}</div>
    </div>
    <div style="font-family:'JetBrains Mono',monospace;font-size:20px;color:#71717a;">boughtbypalo.com • unofficial parody tracker</div>
  </div>
</div>`.trim();

  const bytes = await render(html, {
    width: 1200,
    height: 630,
    fonts: getFonts(),
    emoji: false,
  });
  return bytes;
}

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "takumi-js";
import { BASE_SECURITY_HEADERS, escapeXml as escapeHtml } from "../lib/security.js";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let cachedWasm: Promise<Buffer> | null = null;
let cachedFonts: Promise<Array<{ name: string; data: Buffer; weight: number; style: "normal" }>> | null =
  null;

function clampCodePoints(value: string, maxLen: number): string {
  return Array.from(value).slice(0, maxLen).join("");
}

export function sanitizeParam(raw: unknown, fallback: string, maxLen: number): string {
  const safeFallback = clampCodePoints(fallback, maxLen);
  if (typeof raw !== "string") {
    return safeFallback;
  }
  const cleaned = clampCodePoints(
    raw
      .slice(0, maxLen * 4)
      .normalize("NFC")
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
      .replace(/\p{M}+/gu, "")
      .replace(/[^\p{L}\p{N}\s.,&'"+$€£~™\-–—/()]/gu, "")
      .replace(/\s+/g, " ")
      .trim(),
    maxLen,
  );
  return cleaned || safeFallback;
}

async function loadWasmModule(): Promise<Buffer> {
  if (!cachedWasm) {
    cachedWasm = (async () => {
      const bundledPath = join(here, "takumi_wasm_bg.wasm");
      if (existsSync(bundledPath)) {
        return readFile(bundledPath);
      }
      const wasmSpec = "takumi-js/wasm-url";
      const mod = await import(wasmSpec);
      const rawUrl = mod.default;
      const resolvedPath =
        rawUrl instanceof URL
          ? fileURLToPath(rawUrl)
          : String(rawUrl).startsWith("file:")
            ? fileURLToPath(String(rawUrl))
            : String(rawUrl);
      return readFile(resolvedPath);
    })().catch((err) => {
      cachedWasm = null;
      throw err;
    });
  }
  return cachedWasm;
}

async function loadFonts() {
  if (!cachedFonts) {
    cachedFonts = (async () => {
      const findFont = (bundledFile: string, pkgSpec: string) => {
        const bundled = join(here, bundledFile);
        return existsSync(bundled) ? bundled : require.resolve(pkgSpec);
      };
      const [interReg, interBold, monoBold] = await Promise.all([
        readFile(findFont("inter-latin-400-normal.woff2", "@fontsource/inter/files/inter-latin-400-normal.woff2")),
        readFile(findFont("inter-latin-700-normal.woff2", "@fontsource/inter/files/inter-latin-700-normal.woff2")),
        readFile(findFont("jetbrains-mono-latin-700-normal.woff2", "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2")),
      ]);
      return [
        { name: "Inter", data: interReg, weight: 400, style: "normal" as const },
        { name: "Inter", data: interBold, weight: 700, style: "normal" as const },
        { name: "JetBrains Mono", data: monoBold, weight: 700, style: "normal" as const },
      ];
    })().catch((err) => {
      cachedFonts = null;
      throw err;
    });
  }
  return cachedFonts;
}

export async function handleOg(
  query: Record<string, string | undefined>,
  isHead = false,
) {
  const startup = sanitizeParam(query.startup, "YourStartup AI", 48);
  const brand = sanitizeParam(query.brand, `Prisma AIRS ${startup}`, 48);
  const rawPrice = typeof query.price === "string" ? query.price.trim().slice(0, 16) : "";
  const price = /^~?\$?\d{1,4}(?:\.\d{1,2})?[MBT]?$/i.test(rawPrice) ? rawPrice : "~$525M";
  const rawProb = typeof query.prob === "string" ? query.prob.trim().slice(0, 16) : "";
  const parsedProb = /^\d{1,3}(?:\.\d{1,2})?$/.test(rawProb) ? Number(rawProb) : Number.NaN;
  const prob = Number.isFinite(parsedProb)
    ? Math.min(99.9, Math.max(78.4, parsedProb)).toFixed(1)
    : "89.1";

  const headers = {
    ...BASE_SECURITY_HEADERS,
    "Content-Type": "image/png",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Cache-Control": "public, max-age=86400, s-maxage=604800",
  };

  if (isHead) {
    return { statusCode: 200, headers, body: "" };
  }

  const html = `
<div style="width:1200px;height:630px;display:flex;flex-direction:column;justify-content:space-between;background:#111115;color:#f4f4f5;padding:56px 64px;border-top:16px solid #FA582D;font-family:'Inter',sans-serif;">
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <div style="font-family:'JetBrains Mono',monospace;font-size:22px;font-weight:700;color:#FA582D;letter-spacing:0.08em;">PARODY ACQUISITION ALERT • DRAFT</div>
    <div style="background:#FA582D;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:20px;font-weight:700;padding:8px 18px;border-radius:6px;">${escapeHtml(prob)}% LIKELY</div>
  </div>
  <div style="display:flex;flex-direction:column;gap:20px;">
    <div style="font-size:62px;font-weight:700;line-height:1.08;color:#ffffff;">Palo Alto Acquires ${escapeHtml(startup)}</div>
    <div style="font-size:30px;color:#a1a1aa;line-height:1.35;">Rebranded as ${escapeHtml(brand)} to eliminate point-solution fatigue.</div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:2px solid #2e2e36;padding-top:28px;">
    <div style="display:flex;flex-direction:column;gap:4px;">
      <div style="font-family:'JetBrains Mono',monospace;font-size:16px;color:#a1a1aa;text-transform:uppercase;">Estimated Parody Price</div>
      <div style="font-family:'JetBrains Mono',monospace;font-size:44px;font-weight:700;color:#FA582D;">${escapeHtml(price)}</div>
    </div>
    <div style="font-family:'JetBrains Mono',monospace;font-size:20px;color:#71717a;">boughtbypalo.com • parody mockup</div>
  </div>
</div>`.trim();

  const [moduleBytes, fonts] = await Promise.all([loadWasmModule(), loadFonts()]);
  const pngBytes = await render(html, {
    width: 1200,
    height: 630,
    module: moduleBytes,
    fonts,
    emoji: false,
  });

  return {
    statusCode: 200,
    isBase64Encoded: true,
    headers,
    body: Buffer.from(pngBytes).toString("base64"),
  };
}

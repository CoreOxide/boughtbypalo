import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const outputDir = process.argv[2];
if (!outputDir) {
  throw new Error("Usage: node copy-api-assets.mjs <outputDir>");
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const apiRequire = createRequire(join(repoRoot, "apps/api/package.json"));

mkdirSync(outputDir, { recursive: true });

const fonts = [
  ["@fontsource/inter/files/inter-latin-400-normal.woff2", "inter-latin-400-normal.woff2"],
  ["@fontsource/inter/files/inter-latin-700-normal.woff2", "inter-latin-700-normal.woff2"],
  [
    "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2",
    "jetbrains-mono-latin-700-normal.woff2",
  ],
];

for (const [spec, destName] of fonts) {
  const src = apiRequire.resolve(spec);
  copyFileSync(src, join(outputDir, destName));
}

async function resolveTakumiWasm() {
  const resolvedEntry = apiRequire.resolve("takumi-js/wasm-url");
  const mod = await import(pathToFileURL(resolvedEntry).href);
  const value = mod.default;
  if (value instanceof URL) {
    return fileURLToPath(value);
  }
  if (typeof value === "string") {
    return value.startsWith("file:") ? fileURLToPath(value) : value;
  }
  throw new Error(`Unexpected takumi-js/wasm-url export: ${typeof value}`);
}

const wasmPath = await resolveTakumiWasm();
if (!existsSync(wasmPath)) {
  throw new Error(`Resolved takumi WASM file does not exist: ${wasmPath}`);
}
copyFileSync(wasmPath, join(outputDir, "takumi_wasm_bg.wasm"));
console.log(`Copied 3 fonts + takumi_wasm_bg.wasm -> ${outputDir}`);

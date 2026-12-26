import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const outputDir = process.argv[2];
if (!outputDir) {
  throw new Error("Usage: node copy-api-assets.mjs <outputDir>");
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const allowedRoots = [realpathSync(join(repoRoot, "node_modules")), realpathSync(repoRoot)];
const apiRequire = createRequire(join(repoRoot, "apps/api/package.json"));

function assertConfinedAndMagic(filePath, expectedMagicHex, label, requiredSuffix) {
  const real = realpathSync(filePath);
  const insideAllowed = allowedRoots.some((root) => real.startsWith(root + sep));
  if (!insideAllowed) {
    throw new Error(`Refusing to copy ${label} outside repository/node_modules: ${real}`);
  }
  if (requiredSuffix && !real.endsWith(requiredSuffix)) {
    throw new Error(`Refusing to copy ${label} without ${requiredSuffix} extension: ${real}`);
  }
  const buf = Buffer.alloc(4);
  const fd = openSync(real, "r");
  try {
    readSync(fd, buf, 0, 4, 0);
  } finally {
    closeSync(fd);
  }
  if (buf.toString("hex") !== expectedMagicHex) {
    throw new Error(
      `Invalid magic bytes for ${label}: expected ${expectedMagicHex}, got ${buf.toString("hex")}`,
    );
  }
  return real;
}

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
  const src = assertConfinedAndMagic(apiRequire.resolve(spec), "774f4632", spec, ".woff2");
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
const verifiedWasm = assertConfinedAndMagic(wasmPath, "0061736d", "takumi_wasm_bg.wasm", ".wasm");
copyFileSync(verifiedWasm, join(outputDir, "takumi_wasm_bg.wasm"));
console.log(`Copied 3 fonts + takumi_wasm_bg.wasm -> ${outputDir}`);

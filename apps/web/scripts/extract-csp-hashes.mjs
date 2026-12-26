import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const distDir = fileURLToPath(new URL("../dist", import.meta.url));
const outPath = join(distDir, "csp-hashes.json");

function walkHtmlFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkHtmlFiles(full));
    } else if (entry.endsWith(".html")) {
      results.push(full);
    }
  }
  return results;
}

const htmlFiles = walkHtmlFiles(distDir);
if (htmlFiles.length === 0) {
  throw new Error(`No HTML files found under ${distDir}`);
}

const hashes = new Set();
const scriptTagRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  let match;
  while ((match = scriptTagRegex.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (/\btype\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attrs)) continue;
    if (!body.trim()) continue;
    const digest = createHash("sha256").update(body, "utf8").digest("base64");
    hashes.add(`'sha256-${digest}'`);
  }
}

const scriptHashes = [...hashes].sort();
if (scriptHashes.length > 4) {
  throw new Error(
    `Unexpected inline script count (${scriptHashes.length} unique hashes > 4). Move custom scripts to external files instead of using is:inline.`,
  );
}

writeFileSync(outPath, `${JSON.stringify({ scriptHashes }, null, 2)}\n`, "utf8");
console.log(
  `Extracted ${scriptHashes.length} unique inline script CSP hash(es) from ${htmlFiles.length} HTML file(s) -> dist/csp-hashes.json`,
);

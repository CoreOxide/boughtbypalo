import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

function loadUrlRewriteHandler() {
  const code = readFileSync(join(root, "infra/lib/cf-functions/url-rewrite.js"), "utf8");
  const context = {};
  vm.createContext(context);
  vm.runInContext(code, context);
  return context.handler;
}

function parseAcquisitionsYaml(raw) {
  const blocks = raw.split(/\n(?=- slug:)/).slice(1);
  return blocks.map((block) => {
    const lines = block.split("\n");
    const entry = { rebrandChain: [], tags: [] };
    let listKey = null;
    for (const line of lines) {
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const listMatch = line.match(/^\s+-\s+(.*)$/);
      if (listMatch && listKey) {
        entry[listKey].push(listMatch[1].trim().replace(/^["']|["']$/g, ""));
        continue;
      }
      const kv = line.match(/^\s*(?:-\s+)?([a-zA-Z0-9]+):\s*(.*)$/);
      if (!kv) continue;
      const [, key, rawVal] = kv;
      const val = rawVal.trim();
      if (val === "") {
        listKey = key;
        if (!Array.isArray(entry[key])) entry[key] = [];
        continue;
      }
      if (val === "[]") {
        listKey = null;
        entry[key] = [];
        continue;
      }
      listKey = null;
      if (val === "true") entry[key] = true;
      else if (val === "false") entry[key] = false;
      else if (val === "null") entry[key] = null;
      else if (/^-?\d+(\.\d+)?$/.test(val)) entry[key] = Number(val);
      else entry[key] = val.replace(/^["']|["']$/g, "");
    }
    return entry;
  });
}

describe("CloudFront url-rewrite function (JS_2_0)", () => {
  const handler = loadUrlRewriteHandler();
  const run = (host, uri) => handler({ request: { headers: { host: { value: host } }, uri } });

  it("redirects www.boughtbypalo.com to apex with 301", () => {
    const res = run("www.boughtbypalo.com", "/acquisitions/terra-security");
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location.value, "https://boughtbypalo.com/acquisitions/terra-security");
  });

  it("rewrites root / to /index.html", () => {
    assert.equal(run("boughtbypalo.com", "/").uri, "/index.html");
  });

  it("rewrites extensionless route to /index.html", () => {
    assert.equal(
      run("boughtbypalo.com", "/acquisitions/terra-security").uri,
      "/acquisitions/terra-security/index.html",
    );
  });

  it("rewrites trailing-slash route to index.html", () => {
    assert.equal(
      run("boughtbypalo.com", "/acquisitions/terra-security/").uri,
      "/acquisitions/terra-security/index.html",
    );
  });

  it("leaves /api/og untouched", () => {
    assert.equal(run("boughtbypalo.com", "/api/og").uri, "/api/og");
  });

  it("leaves /api/badge.svg untouched", () => {
    assert.equal(run("boughtbypalo.com", "/api/badge.svg").uri, "/api/badge.svg");
  });

  it("leaves /og/default.png untouched", () => {
    assert.equal(run("boughtbypalo.com", "/og/default.png").uri, "/og/default.png");
  });
});

describe("packages/data/acquisitions.yaml integrity", () => {
  const raw = readFileSync(join(root, "packages/data/acquisitions.yaml"), "utf8");
  const deals = parseAcquisitionsYaml(raw);

  it("contains exactly 33 deals with unique kebab-case slugs", () => {
    assert.equal(deals.length, 33);
    const seen = new Set();
    for (const d of deals) {
      assert.match(d.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `Invalid slug: ${d.slug}`);
      assert.ok(!seen.has(d.slug), `Duplicate slug: ${d.slug}`);
      seen.add(d.slug);
    }
  });

  it("is reverse-chronological starting with Terra Security (2026-12-23)", () => {
    assert.equal(deals[0].slug, "terra-security");
    assert.equal(deals[0].announcedDate, "2026-12-23");
    assert.equal(deals.at(-1).slug, "morta-security");
    for (let i = 1; i < deals.length; i++) {
      assert.ok(
        Date.parse(deals[i - 1].announcedTimestampUtc) >= Date.parse(deals[i].announcedTimestampUtc),
        `Out of order: ${deals[i - 1].slug} vs ${deals[i].slug}`,
      );
    }
  });

  it("matches verified counts, spend, rebrand chains, and https sourceUrls", () => {
    const israelCount = deals.filter((d) => d.isIsrael === true).length;
    const deals2026 = deals.filter((d) => d.tags.includes("2026")).length;
    const dealsDec2026 = deals.filter((d) => d.tags.includes("dec2026")).length;
    const megaDeals = deals.filter((d) => d.tags.includes("mega")).length;
    const totalMillions = deals.reduce((sum, d) => sum + (typeof d.priceMillions === "number" ? d.priceMillions : 0), 0);

    assert.equal(israelCount, 17);
    assert.equal(Math.round((israelCount / deals.length) * 100), 52);
    assert.equal(deals2026, 10);
    assert.equal(dealsDec2026, 5);
    assert.equal(megaDeals, 3);
    assert.ok(totalMillions > 40000, `Expected >40000M spend, got ${totalMillions}`);

    for (const d of deals) {
      assert.ok(d.rebrandChain.length >= 2, `Short rebrandChain for ${d.slug}`);
      assert.ok(d.sourceUrl.startsWith("https://"), `Non-HTTPS sourceUrl for ${d.slug}`);
    }
  });
});

describe("JSON manifests parse cleanly", () => {
  const files = [
    "package.json",
    "tsconfig.base.json",
    "packages/data/package.json",
    "packages/data/tsconfig.json",
    "apps/web/package.json",
    "apps/web/tsconfig.json",
    "apps/api/package.json",
    "apps/api/tsconfig.json",
    "infra/package.json",
    "infra/tsconfig.json",
    "infra/cdk.json",
  ];

  for (const rel of files) {
    it(`parses ${rel}`, () => {
      assert.doesNotThrow(() => JSON.parse(readFileSync(join(root, rel), "utf8")));
    });
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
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

  it("rewrites /play to /play/index.html", () => {
    assert.equal(run("boughtbypalo.com", "/play").uri, "/play/index.html");
  });

  it("rewrites /play/ to /play/index.html", () => {
    assert.equal(run("boughtbypalo.com", "/play/").uri, "/play/index.html");
  });

  it("leaves /og/play.png untouched", () => {
    assert.equal(run("boughtbypalo.com", "/og/play.png").uri, "/og/play.png");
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

function toDataModuleUrl(jsSource) {
  return `data:text/javascript;base64,${Buffer.from(jsSource, "utf8").toString("base64")}`;
}

async function loadPaloClashModules() {
  const yamlRaw = readFileSync(join(root, "packages/data/acquisitions.yaml"), "utf8");
  const deals = parseAcquisitionsYaml(yamlRaw);

  const acqUrl = toDataModuleUrl(`export const ACQUISITIONS = ${JSON.stringify(deals)};`);

  const gameCompaniesTs = readFileSync(join(root, "packages/data/src/game-companies.ts"), "utf8");
  const gameCompaniesJs = stripTypeScriptTypes(gameCompaniesTs)
    .replace('"./acquisitions.js"', JSON.stringify(acqUrl))
    .replace(/import\s+type\s+\{[^}]*\}\s+from\s+["'][^"']+["'];?/g, "");
  const dataUrl = toDataModuleUrl(gameCompaniesJs);

  const mathTs = readFileSync(join(root, "apps/web/src/lib/palo-clash/math.ts"), "utf8");
  const mathUrl = toDataModuleUrl(stripTypeScriptTypes(mathTs));

  const engineTs = readFileSync(join(root, "apps/web/src/lib/palo-clash/engine.ts"), "utf8");
  const engineJs = stripTypeScriptTypes(engineTs)
    .replace('"@boughtbypalo/data"', JSON.stringify(dataUrl))
    .replace('"./math"', JSON.stringify(mathUrl))
    .replace(/import\s+type\s+\{[^}]*\}\s+from\s+["'][^"']+["'];?/g, "");
  const engineUrl = toDataModuleUrl(engineJs);

  const [dataMod, mathMod, engineMod] = await Promise.all([
    import(dataUrl),
    import(mathUrl),
    import(engineUrl),
  ]);
  return { deals, dataMod, mathMod, engineMod };
}

describe("GAME_COMPANIES real valuation roster (via stripTypeScriptTypes)", async () => {
  const { deals, dataMod } = await loadPaloClashModules();
  const { GAME_COMPANIES, BOSS_COMPANIES, formatMarketCap } = dataMod;

  it("contains 90 unique real companies sorted ascending by valuation with zero tickers/shortLabels", () => {
    assert.equal(GAME_COMPANIES.length, 90);
    const ids = new Set();
    const names = new Set();
    for (let i = 0; i < GAME_COMPANIES.length; i++) {
      const c = GAME_COMPANIES[i];
      assert.ok(!ids.has(c.id), `Duplicate id: ${c.id}`);
      assert.ok(!names.has(c.name), `Duplicate name: ${c.name}`);
      ids.add(c.id);
      names.add(c.name);
      assert.ok(c.valuationMillions > 0);
      assert.equal("shortLabel" in c, false, `Unexpected shortLabel on ${c.id}`);
      assert.ok(!/NASDAQ:|NYSE:|\bPANW\b/.test(c.name), `Ticker in name: ${c.name}`);
      assert.ok(!/NASDAQ:|NYSE:|\bPANW\b/.test(c.valuationBasis), `Ticker in basis: ${c.valuationBasis}`);
      if (i > 0) {
        assert.ok(c.valuationMillions >= GAME_COMPANIES[i - 1].valuationMillions);
      }
    }
  });

  it("includes all 33 verified Palo Alto Networks acquisition slugs with dealYear", () => {
    const panwEntries = GAME_COMPANIES.filter((c) => c.isRealPanwDeal && c.panwSlug);
    assert.equal(panwEntries.length, 33);
    const slugs = new Set(panwEntries.map((c) => c.panwSlug));
    for (const d of deals) {
      assert.ok(slugs.has(d.slug), `Missing real Palo Alto slug: ${d.slug}`);
    }
    for (const c of panwEntries) {
      assert.ok(c.dealYear >= 2014 && c.dealYear <= 2026, `Invalid dealYear for ${c.id}: ${c.dealYear}`);
    }
  });

  it("includes all 6 mega-cap bosses (>= $100B)", () => {
    assert.equal(BOSS_COMPANIES.length, 6);
    for (const boss of BOSS_COMPANIES) {
      assert.ok(boss.valuationMillions >= 100_000);
      assert.equal(boss.isBoss, true);
    }
  });

  it("formats market caps cleanly across M, B, and T tiers", () => {
    assert.equal(formatMarketCap(47), "$47M");
    assert.equal(formatMarketCap(1000), "$1B");
    assert.equal(formatMarketCap(3350), "$3.35B");
    assert.equal(formatMarketCap(267600), "$267.6B");
    assert.equal(formatMarketCap(3_560_000), "$3.56T");
  });
});

describe("Palo Alto M&A Pac-Clash simulation engine", async () => {
  const { dataMod, mathMod, engineMod } = await loadPaloClashModules();
  const { GAME_COMPANIES, BOSS_COMPANIES } = dataMod;
  const { computeWorldRadius, computeTargetZoom, computeFleeAngle } = mathMod;
  const { createInitialGameState, stepGame, buildHudSnapshot } = engineMod;

  const neutralInput = () => ({
    targetAngle: null,
    boostRequested: false,
    joystickActive: false,
    joyOriginX: 0,
    joyOriginY: 0,
    joyCurrentX: 0,
    joyCurrentY: 0,
  });

  it("spawns initial timed arena with $60M Palo Alto, multiple real Palo Alto acquisitions, 3 strikes, 20 AI entities, 95 pellets, and 4 power-ups", () => {
    const state = createInitialGameState("timed", "playing");
    assert.equal(state.player.marketCapMillions, 60);
    assert.equal(state.player.strikesRemaining, 3);
    assert.equal(state.timeRemaining, 120);
    assert.equal(state.aiEntities.length, 20);
    assert.equal(state.pellets.length, 95);
    assert.equal(state.powerUps.length, 4);
    const realInArena = state.aiEntities.filter((a) => a.company.isRealPanwDeal);
    assert.ok(realInArena.length >= 10, `Expected >=10 real Palo Alto deals in initial arena, got ${realInArena.length}`);
    assert.ok(computeWorldRadius(60) < computeWorldRadius(411_300));
    assert.ok(computeTargetZoom(60, 800) > computeTargetZoom(411_300, 800));
  });

  it("triggers fleeing escape AI when Palo Alto approaches a smaller-cap company", () => {
    const state = createInitialGameState("timed", "playing");
    const smallCompany = GAME_COMPANIES.find((c) => c.valuationMillions <= 45);
    const ai = {
      uid: "test-prey",
      company: smallCompany,
      x: state.player.x + 200,
      y: state.player.y,
      heading: Math.PI, // initially heading toward Palo Alto
      speed: 120,
      currentCapMillions: 40,
      aiMode: "wander",
      mouthPhase: 0,
      wanderTurnTimer: 5,
      alertTimer: 0,
      eatCooldown: 5,
    };
    state.aiEntities = [ai];
    state.pellets = [];
    state.powerUps = [];

    const fleeAngle = computeFleeAngle(ai.x, ai.y, state.player.x, state.player.y);
    assert.ok(Math.abs(fleeAngle) < 0.05);

    for (let i = 0; i < 10; i++) {
      stepGame(state, neutralInput(), 0.04, 800);
    }
    assert.equal(ai.aiMode, "flee");
    assert.ok(Math.cos(ai.heading) > 0, "expected fleeing company to steer away to +X");
  });

  it("acquires overlapping real Palo Alto company, grows cap and world radius, tracks realPanwDealsClosed, and appends logo token", () => {
    const state = createInitialGameState("timed", "playing");
    const realCompany = GAME_COMPANIES.find((c) => c.isRealPanwDeal && c.valuationMillions <= 47);
    state.aiEntities = [
      {
        uid: "test-meal",
        company: realCompany,
        x: state.player.x + 12,
        y: state.player.y,
        heading: 0,
        speed: 0,
        currentCapMillions: realCompany.valuationMillions,
        aiMode: "wander",
        mouthPhase: 0,
        wanderTurnTimer: 5,
        alertTimer: 0,
        eatCooldown: 5,
      },
    ];
    state.pellets = [];
    state.powerUps = [];

    const rBefore = computeWorldRadius(state.player.marketCapMillions);
    const events = stepGame(state, neutralInput(), 0.016, 800);
    const hud = buildHudSnapshot(state);
    assert.ok(events.acquiredDeal !== null);
    assert.ok(state.player.marketCapMillions > 60);
    assert.equal(state.player.totalDealsClosed, 1);
    assert.equal(hud.realPanwDealsClosed, 1);
    assert.equal(state.player.acquiredTokens.length, 1);
    assert.equal(state.player.acquiredTokens[0].category, realCompany.category);
    assert.equal(state.player.acquiredTokens[0].dealYear, realCompany.dealYear);
    assert.ok(computeWorldRadius(state.player.marketCapMillions) > rBefore);
  });

  it("blocks higher-cap collision when Antitrust Shield is active, then applies divestiture and strike penalty when unshielded", () => {
    const state = createInitialGameState("timed", "playing");
    const boss = BOSS_COMPANIES.find((b) => b.id === "crowdstrike");
    state.pellets = [];
    state.powerUps = [];
    state.aiEntities = [
      {
        uid: "test-boss",
        company: boss,
        x: state.player.x + 30,
        y: state.player.y,
        heading: Math.PI,
        speed: 0,
        currentCapMillions: boss.valuationMillions,
        aiMode: "hunt",
        mouthPhase: 0,
        wanderTurnTimer: 5,
        alertTimer: 0,
        eatCooldown: 5,
      },
    ];

    // 1. Shielded impact
    state.player.shieldTimer = 5;
    state.player.invulnerableTimer = 0;
    const shieldEv = stepGame(state, neutralInput(), 0.016, 800);
    assert.equal(shieldEv.shieldBlocked, true);
    assert.equal(state.player.strikesRemaining, 3);
    assert.equal(state.player.shieldTimer, 0);

    // 2. Unshielded impact
    state.player.invulnerableTimer = 0;
    state.player.x = state.aiEntities[0].x - 30;
    state.player.y = state.aiEntities[0].y;
    const capBefore = state.player.marketCapMillions;
    const hitEv = stepGame(state, neutralInput(), 0.016, 800);
    assert.equal(hitEv.bouncePenalty, true);
    assert.equal(state.player.strikesRemaining, 2);
    assert.ok(state.player.marketCapMillions < capBefore);
  });
});

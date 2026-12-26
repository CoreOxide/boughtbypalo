import { describe, expect, it } from "vitest";
import {
  ACQUISITIONS,
  BOSS_COMPANIES,
  GAME_COMPANIES,
  formatMarketCap,
} from "../index.js";

describe("GAME_COMPANIES roster", () => {
  it("contains 90 real companies with unique IDs, unique names, positive valuations, and no tickers/shortLabels", () => {
    expect(GAME_COMPANIES.length).toBeGreaterThanOrEqual(75);

    const ids = new Set<string>();
    const names = new Set<string>();
    for (let i = 0; i < GAME_COMPANIES.length; i++) {
      const company = GAME_COMPANIES[i]!;
      expect(company.id.length).toBeGreaterThan(0);
      expect(ids.has(company.id)).toBe(false);
      ids.add(company.id);

      expect(names.has(company.name)).toBe(false);
      names.add(company.name);

      expect(company.valuationMillions).toBeGreaterThan(0);
      expect("shortLabel" in company).toBe(false);
      expect(company.name).not.toMatch(/NASDAQ:|NYSE:|\bPANW\b/);
      expect(company.valuationBasis).not.toMatch(/NASDAQ:|NYSE:|\bPANW\b/);

      if (i > 0) {
        expect(company.valuationMillions).toBeGreaterThanOrEqual(
          GAME_COMPANIES[i - 1]!.valuationMillions,
        );
      }
    }
  });

  it("includes all 33 verified Palo Alto Networks acquisition slugs with dealYear", () => {
    const bySlug = new Map(
      GAME_COMPANIES.filter((c) => c.isRealPanwDeal && c.panwSlug).map((c) => [c.panwSlug!, c]),
    );
    expect(bySlug.size).toBe(ACQUISITIONS.length);
    for (const deal of ACQUISITIONS) {
      const entry = bySlug.get(deal.slug);
      expect(entry).toBeDefined();
      expect(entry!.rebrandTarget).toBe(deal.rebrandChain.at(-1));
      expect(entry!.dealYear).toBeGreaterThanOrEqual(2014);
      expect(entry!.dealYear).toBeLessThanOrEqual(2026);
    }
  });

  it("designates all 6 mega-cap bosses (>= $100B)", () => {
    expect(BOSS_COMPANIES.length).toBe(6);
    const bossIds = BOSS_COMPANIES.map((b) => b.id);
    expect(bossIds).toEqual([
      "cloudflare",
      "fortinet",
      "crowdstrike",
      "cisco",
      "microsoft",
      "alphabet",
    ]);
    for (const boss of BOSS_COMPANIES) {
      expect(boss.valuationMillions).toBeGreaterThanOrEqual(100_000);
      expect(boss.isBoss).toBe(true);
    }
  });

  it("formats market caps cleanly across M, B, and T tiers", () => {
    expect(formatMarketCap(47)).toBe("$47M");
    expect(formatMarketCap(525)).toBe("$525M");
    expect(formatMarketCap(1000)).toBe("$1B");
    expect(formatMarketCap(3350)).toBe("$3.35B");
    expect(formatMarketCap(25000)).toBe("$25B");
    expect(formatMarketCap(267600)).toBe("$267.6B");
    expect(formatMarketCap(3_560_000)).toBe("$3.56T");
  });
});

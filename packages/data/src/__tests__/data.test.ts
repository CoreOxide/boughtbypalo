import { describe, expect, it } from "vitest";
import {
  ACQUISITIONS,
  AcquisitionsListSchema,
  AcquisitionSchema,
  BASELINE_PROBABILITY,
  calculateTriageProbability,
  computeStats,
  generateParodyPressRelease,
  getAcquisitionBySlug,
} from "../index.js";

describe("@boughtbypalo/data", () => {
  it("contains all 33 verified acquisitions with unique slugs", () => {
    expect(ACQUISITIONS.length).toBe(33);
    const slugs = new Set(ACQUISITIONS.map((a) => a.slug));
    expect(slugs.size).toBe(33);
  });

  it("is sorted reverse-chronologically starting with Terra Security", () => {
    expect(ACQUISITIONS[0]?.slug).toBe("terra-security");
    expect(ACQUISITIONS.at(-1)?.slug).toBe("morta-security");
    for (let i = 1; i < ACQUISITIONS.length; i++) {
      expect(Date.parse(ACQUISITIONS[i - 1]!.announcedTimestampUtc)).toBeGreaterThanOrEqual(
        Date.parse(ACQUISITIONS[i]!.announcedTimestampUtc),
      );
    }
  });

  it("computes accurate totals and Israel pipeline stats", () => {
    const stats = computeStats(new Date("2026-12-23T18:00:00Z"));
    expect(stats.totalDeals).toBe(33);
    expect(stats.deals2026).toBe(10);
    expect(stats.dealsDec2026).toBe(5);
    expect(stats.israelCount).toBe(17);
    expect(stats.israelPct).toBe(52);
    expect(stats.megaDeals).toBe(3);
    expect(stats.daysSinceLast).toBe(0);
    expect(stats.hoursSinceLast).toBe(4);
    expect(stats.previousStreakDays).toBe(6);
    expect(stats.headlineSpendBillions).toBeGreaterThan(40);
  });

  it("looks up deals by slug", () => {
    expect(getAcquisitionBySlug("cyberark")?.isIsrael).toBe(true);
    expect(getAcquisitionBySlug("nonexistent-startup")).toBeUndefined();
  });

  it("rigs triage probability between 78.4% and 99.9%", () => {
    expect(calculateTriageProbability([]).probability).toBe(BASELINE_PROBABILITY);
    expect(calculateTriageProbability(["tel-aviv", "agentic", "already-bought", "repeat-founders", "oss-darling"]).probability).toBe(99.9);
  });

  it("generates deterministic parody press releases and strips control/BiDi chars", () => {
    const pr = generateParodyPressRelease("AgentShield\u202E AI\n", ["tel-aviv", "agentic"]);
    expect(pr.startupName).toBe("AgentShield AI");
    expect(pr.headline).toContain("AgentShield AI");
    expect(pr.initialBrand).toBe("Prisma AIRS™ AgentShield");
    expect(pr.cortexRenameMonths).toBe(14);
  });

  it("rejects unsafe URLs, extra properties, invalid calendar dates, and out-of-order entries", () => {
    const sample = { ...ACQUISITIONS[0]! };
    for (const badUrl of [
      "https://www.paloaltonetworks.com@evil.example/press",
      "http://www.paloaltonetworks.com/press",
      "javascript:alert(1)",
      "https://127.0.0.1/internal",
      "https://localhost/internal",
      "https://example.com/\nfoo",
    ]) {
      expect(AcquisitionSchema.safeParse({ ...sample, sourceUrl: badUrl }).success).toBe(false);
    }
    expect(AcquisitionSchema.safeParse({ ...sample, extraField: "nope" }).success).toBe(false);
    expect(AcquisitionSchema.safeParse({ ...sample, announcedDate: "2026-99-99" }).success).toBe(false);
    expect(
      AcquisitionsListSchema.safeParse([ACQUISITIONS[1]!, ACQUISITIONS[0]!]).success,
    ).toBe(false);
  });
});

import { z } from "zod";

export const AcquisitionTagSchema = z.enum([
  "dec2026",
  "2026",
  "mega",
  "israel",
  "double",
]);

export type AcquisitionTag = z.infer<typeof AcquisitionTagSchema>;

const SafeHttpsUrlSchema = z
  .string()
  .max(2048)
  .refine(
    (val) => !/[\s\u0000-\u001f\u007f]/.test(val),
    "URL must not contain whitespace or control characters",
  )
  .refine((val) => {
    try {
      const u = new URL(val);
      if (u.protocol !== "https:") return false;
      if (u.username || u.password) return false;
      const h = u.hostname.toLowerCase();
      if (
        !h.includes(".") ||
        h === "localhost" ||
        /^(127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/.test(h) ||
        /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }, "Must be a public https:// URL without embedded credentials");

export const AcquisitionSchema = z
  .object({
    slug: z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case"),
    name: z.string().min(1).max(120),
    announcedDate: z.iso.date("ISO date YYYY-MM-DD required"),
    announcedTimestampUtc: z.iso.datetime({ offset: true }),
    closedDate: z.iso.date("ISO date YYYY-MM-DD required").nullable(),
    priceDisplay: z.string().min(1).max(32),
    priceMillions: z.number().nonnegative().nullable(),
    originCountry: z.string().min(1).max(64),
    hqCity: z.string().min(1).max(80),
    isIsrael: z.boolean(),
    category: z.string().min(1).max(80),
    rebrandChain: z.array(z.string().min(1).max(80)).min(2).max(10),
    tags: z.array(AcquisitionTagSchema).max(10),
    verdict: z.string().min(1).max(500),
    sourceUrl: SafeHttpsUrlSchema,
  })
  .strict();

export type Acquisition = z.infer<typeof AcquisitionSchema>;

export const AcquisitionsListSchema = z
  .array(AcquisitionSchema)
  .min(1)
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, idx) => {
      if (seen.has(item.slug)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate acquisition slug: ${item.slug}`,
          path: [idx, "slug"],
        });
      }
      seen.add(item.slug);

      if (
        idx > 0 &&
        Date.parse(item.announcedTimestampUtc) > Date.parse(items[idx - 1]!.announcedTimestampUtc)
      ) {
        ctx.addIssue({
          code: "custom",
          message: `Acquisitions must be sorted reverse-chronologically (index ${idx}: ${item.slug})`,
          path: [idx, "announcedTimestampUtc"],
        });
      }
    });
  });

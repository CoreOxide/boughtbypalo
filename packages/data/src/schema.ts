import { z } from "zod";

export const AcquisitionTagSchema = z.enum([
  "dec2026",
  "2026",
  "mega",
  "israel",
  "double",
]);

export type AcquisitionTag = z.infer<typeof AcquisitionTagSchema>;

export const AcquisitionSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case"),
  name: z.string().min(1),
  announcedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "ISO date YYYY-MM-DD required"),
  announcedTimestampUtc: z.string().datetime({ offset: true }),
  closedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  priceDisplay: z.string().min(1),
  priceMillions: z.number().nonnegative().nullable(),
  originCountry: z.string().min(1),
  hqCity: z.string().min(1),
  isIsrael: z.boolean(),
  category: z.string().min(1),
  rebrandChain: z.array(z.string().min(1)).min(2),
  tags: z.array(AcquisitionTagSchema),
  verdict: z.string().min(1),
  sourceUrl: z.string().url().startsWith("https://"),
});

export type Acquisition = z.infer<typeof AcquisitionSchema>;

export const AcquisitionsListSchema = z
  .array(AcquisitionSchema)
  .min(1)
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, idx) => {
      if (seen.has(item.slug)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate acquisition slug: ${item.slug}`,
          path: [idx, "slug"],
        });
      }
      seen.add(item.slug);
    });
  });

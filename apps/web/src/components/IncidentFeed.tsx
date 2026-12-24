import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowRight, ExternalLink, Search } from "lucide-react";
import type { Acquisition, AcquisitionTag } from "@boughtbypalo/data";

interface Props {
  acquisitions: readonly Acquisition[];
}

type FilterKey = "all" | AcquisitionTag;

export function IncidentFeed({ acquisitions }: Props) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(
    () => ({
      all: acquisitions.length,
      dec2026: acquisitions.filter((d) => d.tags.includes("dec2026")).length,
      "2026": acquisitions.filter((d) => d.tags.includes("2026")).length,
      mega: acquisitions.filter((d) => d.tags.includes("mega")).length,
      israel: acquisitions.filter((d) => d.tags.includes("israel")).length,
      double: acquisitions.filter((d) => d.tags.includes("double")).length,
    }),
    [acquisitions],
  );

  const pills: Array<{ key: FilterKey; label: string }> = [
    { key: "all", label: `All (${counts.all})` },
    { key: "dec2026", label: `Dec 2026 Frenzy (${counts.dec2026})` },
    { key: "2026", label: `2026 (${counts["2026"]})` },
    { key: "mega", label: `$1B+ Megadeals (${counts.mega})` },
    { key: "israel", label: `Tel Aviv Pipeline (${counts.israel})` },
    { key: "double", label: `Re-Rebranded (${counts.double})` },
  ];

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return acquisitions.filter((item) => {
      const tagOk = filter === "all" || item.tags.includes(filter);
      const searchOk =
        !q ||
        [item.name, item.hqCity, item.originCountry, item.category, item.verdict, ...item.rebrandChain]
          .join(" ")
          .toLowerCase()
          .includes(q);
      return tagOk && searchOk;
    });
  }, [acquisitions, filter, query]);

  return (
    <section id="incidents" className="space-y-4 scroll-mt-6">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            Platformization Incident Log
          </h2>
          <p className="text-sm text-[var(--muted)]">
            All {acquisitions.length} verified Palo Alto Networks acquisitions (2014–Dec 2026). Click any deal for the full autopsy.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter vendor, brand, or city..."
            aria-label="Filter acquisitions"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[#FA582D]"
          />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto whitespace-nowrap pb-1">
        {pills.map((pill) => {
          const active = filter === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilter(pill.key)}
              className={`cursor-pointer rounded-md border px-3 py-1.5 font-mono-tabular text-xs transition ${
                active
                  ? "border-[#FA582D] bg-[#FA582D] font-bold text-white"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--fg)]"
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        <AnimatePresence mode="popLayout">
          {rows.map((item) => (
            <motion.article
              layout
              key={item.slug}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:border-[#FA582D]/60 sm:p-5"
            >
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/acquisitions/${item.slug}`}
                      className="text-base font-bold tracking-tight hover:text-[#FA582D] sm:text-lg"
                    >
                      {item.name}
                    </a>
                    {item.tags.includes("dec2026") && (
                      <span className="rounded bg-[#FA582D] px-1.5 py-0.5 font-mono-tabular text-xs font-bold text-white">
                        DEC 2026
                      </span>
                    )}
                    {item.tags.includes("mega") && (
                      <span className="rounded border border-[var(--warn)]/50 bg-[var(--warn)]/10 px-1.5 py-0.5 font-mono-tabular text-xs font-bold text-[var(--warn)]">
                        $1B+ MEGADEAL
                      </span>
                    )}
                    {item.tags.includes("double") && (
                      <span className="rounded border border-[var(--border)] bg-[var(--content)] px-1.5 py-0.5 font-mono-tabular text-xs text-[var(--muted)]">
                        Re-Rebranded
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular text-xs text-[var(--muted)]">
                    {item.announcedDate} • {item.hqCity} ({item.originCountry}) • {item.category}
                  </div>
                </div>
                <div className="shrink-0 font-mono-tabular text-sm font-bold text-[var(--fg)]">
                  {item.priceDisplay}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono-tabular text-xs">
                {item.rebrandChain.map((step, idx) => (
                  <span key={`${item.slug}-${step}-${idx}`} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <ArrowRight className="h-3.5 w-3.5 text-[#FA582D]" />}
                    <span
                      className={
                        idx === item.rebrandChain.length - 1
                          ? "rounded border border-[#FA582D]/35 bg-[#FA582D]/10 px-2 py-1 font-bold text-[var(--fg)]"
                          : "rounded border border-[var(--border)] bg-[var(--content)] px-2 py-1 text-[var(--muted)]"
                      }
                    >
                      {step}
                    </span>
                  </span>
                ))}
              </div>

              <p className="mt-2.5 text-sm text-[var(--muted)]">{item.verdict}</p>

              <div className="mt-3 flex flex-wrap items-center gap-4 font-mono-tabular text-xs">
                <a
                  href={`/acquisitions/${item.slug}`}
                  className="font-bold text-[#FA582D] hover:underline"
                >
                  Open Incident File →
                </a>
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--fg)]"
                >
                  Source <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>

      {rows.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">
          No incidents match your filter. Wait six days and PANW will probably buy one that does.
        </div>
      )}
    </section>
  );
}

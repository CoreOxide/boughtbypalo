import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface Props {
  daysSinceLast: number;
}

export function BadgeEmbedDrawer({ daysSinceLast }: Props) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const badgeUrl = "https://boughtbypalo.com/api/badge.svg";
  const jsonUrl = "https://boughtbypalo.com/api/status.json";
  const snippets = [
    {
      key: "md",
      label: "GitHub README (Markdown)",
      code: `[![Days Since PANW Acquisition](${badgeUrl})](https://boughtbypalo.com)`,
    },
    {
      key: "html",
      label: "HTML Embed",
      code: `<a href="https://boughtbypalo.com"><img src="${badgeUrl}" alt="Days since PANW acquisition" /></a>`,
    },
    {
      key: "curl",
      label: "JSON Status Endpoint",
      code: `curl -s ${jsonUrl}`,
    },
  ];

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <section
      id="badges"
      className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 scroll-mt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono-tabular text-xs font-bold uppercase tracking-wider text-[#FA582D]">
            Live API &amp; README Badge
          </div>
          <h2 className="text-xl font-bold tracking-tight">
            Track the Streak in Your Slack or Repo
          </h2>
        </div>
        {/* Inline preview matching apps/api/src/routes/badge.ts */}
        <svg xmlns="http://www.w3.org/2000/svg" width="268" height="22" role="img" aria-label={`days since PANW acquisition: ${daysSinceLast} days`}>
          <rect width="198" height="22" rx="3" fill="#27272a" />
          <rect x="198" width="70" height="22" rx="3" fill={daysSinceLast === 0 ? "#FA582D" : daysSinceLast < 7 ? "#D97706" : "#16A34A"} />
          <rect x="195" width="6" height="22" fill={daysSinceLast === 0 ? "#FA582D" : daysSinceLast < 7 ? "#D97706" : "#16A34A"} />
          <text x="99" y="15" textAnchor="middle" fill="#ffffff" fontFamily="monospace" fontSize="11" fontWeight="700">
            days since PANW deal
          </text>
          <text x="233" y="15" textAnchor="middle" fill="#ffffff" fontFamily="monospace" fontSize="11" fontWeight="700">
            {daysSinceLast} {daysSinceLast === 1 ? "day" : "days"}
          </text>
        </svg>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {snippets.map((item) => (
          <div
            key={item.key}
            className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-xs font-bold text-[var(--muted)]">
                {item.label}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(item.key, item.code)}
                className="cursor-pointer inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)] hover:border-[#FA582D]"
              >
                {copiedKey === item.key ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === item.key ? "Copied" : "Copy"}
              </button>
            </div>
            <code className="block overflow-x-auto rounded bg-[var(--content)] p-2 font-mono-tabular text-xs text-[var(--fg)]">
              {item.code}
            </code>
          </div>
        ))}
      </div>
    </section>
  );
}

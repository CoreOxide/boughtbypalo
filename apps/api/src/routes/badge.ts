import { computeStats } from "@boughtbypalo/data";

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function handleBadge(isHead = false, now: Date = new Date()) {
  const { daysSinceLast } = computeStats(now);
  const label = "days since PANW acquisition";
  const value = `${daysSinceLast} ${daysSinceLast === 1 ? "day" : "days"}`;
  const color = daysSinceLast === 0 ? "#FA582D" : daysSinceLast < 7 ? "#D97706" : "#16A34A";

  const labelWidth = 196;
  const valueWidth = Math.max(66, value.length * 8 + 20);
  const totalWidth = labelWidth + valueWidth;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="22" role="img" aria-label="${escapeXml(`${label}: ${value}`)}">
  <title>${escapeXml(`${label}: ${value}`)}</title>
  <rect width="${totalWidth}" height="22" rx="3" fill="#27272a"/>
  <rect x="${labelWidth}" width="${valueWidth}" height="22" rx="3" fill="${color}"/>
  <rect x="${labelWidth}" width="6" height="22" fill="${color}"/>
  <g fill="#ffffff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="700">
    <text x="${labelWidth / 2}" y="15">${escapeXml(label)}</text>
    <text x="${labelWidth + valueWidth / 2}" y="15">${escapeXml(value)}</text>
  </g>
</svg>`;

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300",
    },
    body: isHead ? "" : svg,
  };
}

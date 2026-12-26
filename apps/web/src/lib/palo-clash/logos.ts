import type { PowerUpType } from "./types";

function drawMedallion(
  ctx: CanvasRenderingContext2D,
  r: number,
  fill: string,
  stroke: string,
  lineWidth = 1.6,
): void {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  rotation = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * Math.PI * 2) / sides;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  points: number,
  outerR: number,
  innerR: number,
  rotation = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outerR : innerR;
    const a = rotation + (i * Math.PI) / points;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rad: number,
): void {
  const cr = Math.min(rad, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function hashId(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Palo Alto Networks inspired animated emblem: 3 angled diagonal flame bars
 * with a live sequential pulse and rotating subtle outer arc.
 */
export function drawPaloAltoLogo(
  ctx: CanvasRenderingContext2D,
  r: number,
  time: number,
): void {
  ctx.save();
  drawMedallion(ctx, r, "rgba(18, 18, 22, 0.92)", "rgba(255, 255, 255, 0.85)", Math.max(1.2, r * 0.1));

  // Rotating cyber arc ring inside medallion
  ctx.save();
  ctx.rotate(time * 2.1);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 0.65);
  ctx.strokeStyle = "rgba(250, 88, 45, 0.7)";
  ctx.lineWidth = Math.max(1.2, r * 0.08);
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  // Three angled diagonal bars pulsing sequentially
  const barW = r * 0.24;
  const barGap = r * 0.14;
  ctx.rotate(-0.68);
  const heights = [r * 0.74, r * 1.12, r * 0.74];
  const offsets = [-(barW + barGap), 0, barW + barGap];
  for (let i = 0; i < 3; i++) {
    const wave = 0.82 + Math.sin(time * 6.5 - i * 0.95) * 0.22;
    const h = heights[i]! * wave;
    const x = offsets[i]! - barW / 2;
    const y = -h / 2 + (i === 1 ? 0 : i === 0 ? r * 0.06 : -r * 0.06);
    drawRoundedBar(ctx, x, y, barW, h, barW * 0.35);
    ctx.fillStyle = i === 1 ? "#FFFFFF" : "#FA582D";
    ctx.fill();
  }
  ctx.restore();
}

function drawCloudShape(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(-r * 0.32, r * 0.1, r * 0.28, Math.PI * 0.5, Math.PI * 1.55);
  ctx.arc(0, -r * 0.12, r * 0.34, Math.PI * 1.05, Math.PI * 1.9);
  ctx.arc(r * 0.34, r * 0.12, r * 0.26, Math.PI * 1.45, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
}

function drawRadarLogo(ctx: CanvasRenderingContext2D, r: number, time: number, accent: string): void {
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.2, r * 0.1);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `${accent}66`;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating radar sweep wedge
  const sweep = time * 2.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r * 0.62, sweep - 0.55, sweep);
  ctx.closePath();
  ctx.fillStyle = `${accent}66`;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(sweep) * r * 0.62, Math.sin(sweep) * r * 0.62);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.stroke();

  // Blinking blip dot
  const blipAlpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 4));
  ctx.globalAlpha = blipAlpha;
  ctx.fillStyle = "#22C55E";
  ctx.beginPath();
  ctx.arc(r * 0.34, -r * 0.22, Math.max(1.8, r * 0.12), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawLockLogo(ctx: CanvasRenderingContext2D, r: number, time: number, accent: string): void {
  const pulse = 0.92 + Math.sin(time * 5) * 0.08;
  ctx.save();
  ctx.scale(pulse, pulse);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(1.4, r * 0.14);
  ctx.beginPath();
  ctx.arc(0, -r * 0.14, r * 0.28, Math.PI, 0);
  ctx.stroke();

  drawRoundedBar(ctx, -r * 0.42, -r * 0.12, r * 0.84, r * 0.68, r * 0.16);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = "#18181B";
  ctx.beginPath();
  ctx.arc(0, r * 0.16, Math.max(1.8, r * 0.12), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-r * 0.055, r * 0.16, r * 0.11, r * 0.2);
  ctx.restore();
}

function drawNeuralLogo(ctx: CanvasRenderingContext2D, r: number, time: number, accent: string): void {
  const nodes = [
    { x: 0, y: 0 },
    { x: -r * 0.48, y: -r * 0.28 },
    { x: r * 0.48, y: -r * 0.28 },
    { x: -r * 0.42, y: r * 0.38 },
    { x: r * 0.42, y: r * 0.38 },
  ];
  ctx.strokeStyle = `${accent}AA`;
  ctx.lineWidth = Math.max(1, r * 0.08);
  for (let i = 1; i < nodes.length; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(nodes[i]!.x, nodes[i]!.y);
    ctx.stroke();
  }
  nodes.forEach((n, idx) => {
    const p = 0.78 + 0.3 * Math.sin(time * 6 - idx * 1.1);
    ctx.fillStyle = idx === 0 ? "#FFFFFF" : accent;
    ctx.beginPath();
    ctx.arc(n.x, n.y, Math.max(1.8, (idx === 0 ? r * 0.18 : r * 0.12) * p), 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawShieldLogo(ctx: CanvasRenderingContext2D, r: number, time: number, accent: string): void {
  ctx.save();
  ctx.rotate(Math.sin(time * 2.5) * 0.1);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.62);
  ctx.lineTo(r * 0.52, -r * 0.36);
  ctx.lineTo(r * 0.42, r * 0.24);
  ctx.lineTo(0, r * 0.62);
  ctx.lineTo(-r * 0.42, r * 0.24);
  ctx.lineTo(-r * 0.52, -r * 0.36);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(1.1, r * 0.09);
  ctx.stroke();

  const core = 0.75 + 0.25 * Math.sin(time * 6);
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(0, -r * 0.04, Math.max(1.6, r * 0.18 * core), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws an upright, animated vector company logo medallion (zero text tickers or abbreviations).
 */
export function drawCompanyLogo(
  ctx: CanvasRenderingContext2D,
  companyId: string,
  category: string,
  accentColor: string,
  r: number,
  time: number,
  isDark: boolean,
): void {
  if (r < 5) return;
  ctx.save();
  const bg = isDark ? "rgba(15, 15, 20, 0.88)" : "rgba(255, 255, 255, 0.94)";
  const rim = isDark ? "rgba(255, 255, 255, 0.28)" : "rgba(20, 20, 22, 0.22)";
  drawMedallion(ctx, r, bg, rim, Math.max(1, r * 0.09));

  switch (companyId) {
    case "alphabet": {
      // 4-color animated Google-inspired G arc
      const segs: Array<[number, number, string]> = [
        [-0.35, 0.95, "#4285F4"],
        [0.95, 2.25, "#34A853"],
        [2.25, 3.65, "#FBBC05"],
        [3.65, 5.45, "#EA4335"],
      ];
      ctx.save();
      const rot = Math.sin(time * 2.2) * 0.08;
      ctx.rotate(rot);
      ctx.lineWidth = Math.max(2.2, r * 0.26);
      ctx.lineCap = "butt";
      for (const [start, end, col] of segs) {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, start, end);
        ctx.strokeStyle = col;
        ctx.stroke();
      }
      ctx.fillStyle = "#4285F4";
      ctx.fillRect(0, -r * 0.13, r * 0.64, r * 0.25);
      ctx.restore();
      break;
    }

    case "microsoft": {
      const gap = r * 0.08;
      const pane = r * 0.42;
      const pulse = 0.92 + Math.sin(time * 4.5) * 0.08;
      const panes: Array<[number, number, string]> = [
        [-pane - gap / 2, -pane - gap / 2, "#F25022"],
        [gap / 2, -pane - gap / 2, "#7FBA00"],
        [-pane - gap / 2, gap / 2, "#00A4EF"],
        [gap / 2, gap / 2, "#FFB900"],
      ];
      panes.forEach(([x, y, col], idx) => {
        const s = 0.9 + 0.1 * Math.sin(time * 5 + idx * 0.8);
        ctx.save();
        ctx.translate(x + pane / 2, y + pane / 2);
        ctx.scale(s * pulse, s * pulse);
        ctx.fillStyle = col;
        ctx.fillRect(-pane / 2, -pane / 2, pane, pane);
        ctx.restore();
      });
      break;
    }

    case "cisco": {
      // Animated Golden Gate bridge signal bars
      const count = 7;
      const barW = Math.max(1.4, r * 0.11);
      const spacing = r * 0.19;
      const baseH = [0.35, 0.6, 0.45, 0.88, 0.45, 0.6, 0.35];
      ctx.fillStyle = "#38BDF8";
      for (let i = 0; i < count; i++) {
        const wave = 0.78 + Math.sin(time * 6.5 + i * 0.7) * 0.24;
        const h = r * baseH[i]! * wave;
        drawRoundedBar(ctx, (i - 3) * spacing - barW / 2, -h / 2, barW, h, barW * 0.5);
        ctx.fill();
      }
      break;
    }

    case "crowdstrike": {
      // Sweeping Falcon wing banking smoothly
      ctx.save();
      ctx.rotate(Math.sin(time * 4.5) * 0.14);
      ctx.fillStyle = "#EF4444";
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, -r * 0.28);
      ctx.quadraticCurveTo(0, -r * 0.18, r * 0.66, -r * 0.5);
      ctx.quadraticCurveTo(r * 0.22, r * 0.08, r * 0.52, r * 0.42);
      ctx.quadraticCurveTo(0, r * 0.22, -r * 0.58, r * 0.48);
      ctx.quadraticCurveTo(-r * 0.18, r * 0.04, -r * 0.68, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(r * 0.08, -r * 0.08, Math.max(1.4, r * 0.09), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case "fortinet": {
      // 3x3 fortress O-ring blocks pulsing sequentially
      const cells: Array<[number, number]> = [
        [-1, -1], [0, -1], [1, -1],
        [-1, 0],           [1, 0],
        [-1, 1],  [0, 1],  [1, 1],
      ];
      const sz = r * 0.28;
      const step = r * 0.36;
      cells.forEach(([gx, gy], idx) => {
        const bright = 0.7 + 0.3 * Math.sin(time * 6 - idx * 0.75);
        ctx.fillStyle = "#EF4444";
        ctx.globalAlpha = bright;
        drawRoundedBar(ctx, gx * step - sz / 2, gy * step - sz / 2, sz, sz, sz * 0.22);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      break;
    }

    case "cloudflare": {
      // Sun rays pulsing behind cloud silhouette
      const sunPulse = 0.85 + 0.2 * Math.sin(time * 5);
      ctx.fillStyle = "#F59E0B";
      ctx.beginPath();
      ctx.arc(r * 0.34, -r * 0.24, r * 0.22 * sunPulse, 0, Math.PI * 2);
      ctx.fill();
      drawCloudShape(ctx, r * 0.9, "#F97316");
      break;
    }

    case "wiz": {
      const pulse = 0.88 + 0.16 * Math.sin(time * 5.2);
      ctx.fillStyle = "#38BDF8";
      drawStar(ctx, 4, r * 0.62 * pulse, r * 0.2 * pulse, Math.sin(time * 1.4) * 0.15);
      ctx.fill();
      // Orbiting sparkles
      for (let i = 0; i < 2; i++) {
        const a = time * 2.8 + i * Math.PI;
        ctx.fillStyle = i === 0 ? "#FDE047" : "#FFFFFF";
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.42, Math.max(1.5, r * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "cyberark": {
      drawPolygon(ctx, 6, r * 0.66, -Math.PI / 2);
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = Math.max(1.4, r * 0.12);
      ctx.stroke();

      ctx.save();
      ctx.rotate(time * 1.8);
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = Math.max(1.4, r * 0.12);
      ctx.setLineDash([r * 0.3, r * 0.18]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      ctx.fillStyle = "#FA582D";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "datadog": {
      // Geometric terrier silhouette bobbing playfully
      ctx.save();
      ctx.translate(0, Math.sin(time * 5.5) * r * 0.06);
      ctx.fillStyle = "#F59E0B";
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.18);
      ctx.lineTo(-r * 0.48, -r * 0.58);
      ctx.lineTo(-r * 0.14, -r * 0.36);
      ctx.lineTo(r * 0.14, -r * 0.36);
      ctx.lineTo(r * 0.48, -r * 0.58);
      ctx.lineTo(r * 0.42, -r * 0.18);
      ctx.lineTo(r * 0.3, r * 0.44);
      ctx.lineTo(0, r * 0.56);
      ctx.lineTo(-r * 0.3, r * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#18181B";
      ctx.beginPath();
      ctx.arc(-r * 0.16, -r * 0.04, Math.max(1.5, r * 0.09), 0, Math.PI * 2);
      ctx.arc(r * 0.16, -r * 0.04, Math.max(1.5, r * 0.09), 0, Math.PI * 2);
      ctx.arc(0, r * 0.2, Math.max(1.8, r * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case "splunk": {
      // Glowing green prompt chevron + blinking cursor
      ctx.strokeStyle = "#22C55E";
      ctx.lineWidth = Math.max(2, r * 0.2);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.34);
      ctx.lineTo(0, 0);
      ctx.lineTo(-r * 0.42, r * 0.34);
      ctx.stroke();

      if (Math.sin(time * 7) > -0.25) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(r * 0.1, r * 0.18, r * 0.38, Math.max(1.8, r * 0.15));
      }
      break;
    }

    case "okta": {
      const ringPulse = 0.9 + Math.sin(time * 4.5) * 0.12;
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = Math.max(2.2, r * 0.28);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42 * ringPulse, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case "zscaler": {
      ctx.strokeStyle = "#0EA5E9";
      ctx.lineWidth = Math.max(1.6, r * 0.15);
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.5, -Math.PI * 0.85, -Math.PI * 0.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 0.5, Math.PI * 0.15, Math.PI * 0.95);
      ctx.stroke();
      const a = time * 3.8;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "sentinelone": {
      ctx.save();
      ctx.rotate(time * 1.1);
      ctx.fillStyle = "#38BDF8";
      drawStar(ctx, 4, r * 0.66, r * 0.18, 0);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case "rubrik": {
      ctx.save();
      ctx.rotate(time * 1.2);
      drawPolygon(ctx, 6, r * 0.58, -Math.PI / 2);
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = Math.max(1.4, r * 0.12);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case "check-point":
    case "terra-security":
    case "cato-networks":
    case "cloudgenix": {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.2, r * 0.1);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      const squash = Math.abs(Math.cos(time * 1.8));
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(r * 0.14, r * 0.58 * squash), r * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, 0);
      ctx.lineTo(r * 0.58, 0);
      ctx.stroke();
      const nx = Math.cos(time * 3.2) * r * 0.58;
      const ny = Math.sin(time * 3.2) * r * 0.25;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(1.6, r * 0.11), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "elastic": {
      const spread = 0.92 + Math.sin(time * 4) * 0.1;
      const bars: Array<[number, number, string]> = [
        [-r * 0.26 * spread, r * 0.62, "#F59E0B"],
        [0, r * 0.72, "#06B6D4"],
        [r * 0.26 * spread, r * 0.62, "#EC4899"],
      ];
      ctx.save();
      ctx.rotate(-0.42);
      for (const [y, w, col] of bars) {
        drawRoundedBar(ctx, -w / 2, y - r * 0.1, w, r * 0.2, r * 0.1);
        ctx.fillStyle = col;
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case "tenable": {
      ctx.save();
      ctx.rotate(time * 1.4);
      drawPolygon(ctx, 8, r * 0.62);
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = Math.max(1.4, r * 0.13);
      ctx.stroke();
      drawPolygon(ctx, 4, r * 0.34, Math.PI / 4);
      ctx.fillStyle = "#F59E0B";
      ctx.fill();
      ctx.restore();
      break;
    }

    case "snyk": {
      ctx.save();
      ctx.translate(0, Math.sin(time * 4.5) * r * 0.05);
      ctx.fillStyle = "#3B82F6";
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.56);
      ctx.lineTo(r * 0.44, -r * 0.22);
      ctx.lineTo(r * 0.36, r * 0.32);
      ctx.lineTo(0, r * 0.58);
      ctx.lineTo(-r * 0.36, r * 0.32);
      ctx.lineTo(-r * 0.44, -r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, -r * 0.14);
      ctx.lineTo(0, -r * 0.42);
      ctx.lineTo(r * 0.24, -r * 0.14);
      ctx.lineTo(0, r * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case "island": {
      // Island dome + rippling wave + swaying palm leaf
      ctx.strokeStyle = "#22D3EE";
      ctx.lineWidth = Math.max(1.4, r * 0.11);
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, r * 0.28);
      ctx.quadraticCurveTo(0, r * 0.12 + Math.sin(time * 5) * r * 0.1, r * 0.58, r * 0.28);
      ctx.stroke();

      ctx.fillStyle = "#F59E0B";
      ctx.beginPath();
      ctx.arc(0, r * 0.2, r * 0.42, Math.PI, 0);
      ctx.fill();

      ctx.save();
      ctx.rotate(Math.sin(time * 3.5) * 0.12);
      ctx.strokeStyle = "#22C55E";
      ctx.lineWidth = Math.max(1.6, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.18);
      ctx.lineTo(0, -r * 0.52);
      ctx.moveTo(-r * 0.34, -r * 0.36);
      ctx.quadraticCurveTo(0, -r * 0.58, r * 0.34, -r * 0.36);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "pinecone": {
      for (let row = 0; row < 3; row++) {
        const y = r * 0.3 - row * r * 0.28;
        const p = 0.9 + 0.12 * Math.sin(time * 5 - row * 0.9);
        ctx.fillStyle = row === 1 ? "#FFFFFF" : "#22C55E";
        ctx.beginPath();
        ctx.moveTo(0, y - r * 0.2 * p);
        ctx.lineTo(r * (0.48 - row * 0.08) * p, y);
        ctx.lineTo(0, y + r * 0.2 * p);
        ctx.lineTo(-r * (0.48 - row * 0.08) * p, y);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case "chainguard": {
      ctx.save();
      ctx.rotate(Math.sin(time * 3) * 0.15);
      ctx.strokeStyle = "#34D399";
      ctx.lineWidth = Math.max(1.8, r * 0.15);
      ctx.beginPath();
      ctx.ellipse(-r * 0.18, 0, r * 0.34, r * 0.2, -0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.ellipse(r * 0.18, 0, r * 0.34, r * 0.2, -0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "koi-security": {
      // Swimming Koi fish wagging tail
      const wag = Math.sin(time * 7) * r * 0.16;
      ctx.fillStyle = "#F97316";
      ctx.beginPath();
      ctx.moveTo(r * 0.52, 0);
      ctx.quadraticCurveTo(r * 0.1, -r * 0.42, -r * 0.24, 0);
      ctx.quadraticCurveTo(r * 0.1, r * 0.42, r * 0.52, 0);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, 0);
      ctx.lineTo(-r * 0.62, -r * 0.28 + wag);
      ctx.lineTo(-r * 0.62, r * 0.28 + wag);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case "twistlock":
    case "bridgecrew":
    case "cider-security":
    case "lacework": {
      ctx.save();
      ctx.rotate(time * 1.1);
      drawPolygon(ctx, 6, r * 0.62);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.2);
      ctx.lineTo(-r * 0.34, 0);
      ctx.lineTo(-r * 0.14, r * 0.2);
      ctx.moveTo(r * 0.14, -r * 0.2);
      ctx.lineTo(r * 0.34, 0);
      ctx.lineTo(r * 0.14, r * 0.2);
      ctx.stroke();
      break;
    }

    case "chronosphere":
    case "embrace": {
      // Orbiting gyroscope rings + clock sweep hand
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.2, r * 0.1);
      ctx.save();
      ctx.rotate(time * 1.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r * 0.26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(-time * 1.2 + Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r * 0.26, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#FA582D";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r * 0.15), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "talon-cyber-security":
    case "seraphic-security": {
      // Three animated claw-slash arcs
      ctx.lineCap = "round";
      for (let i = -1; i <= 1; i++) {
        const pulse = 0.72 + 0.3 * Math.sin(time * 6 - i * 0.8);
        ctx.strokeStyle = i === 0 ? "#FFFFFF" : accentColor;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = Math.max(1.6, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(i * r * 0.26 - r * 0.12, -r * 0.44);
        ctx.quadraticCurveTo(i * r * 0.26 + r * 0.14, 0, i * r * 0.26 - r * 0.18, r * 0.46);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case "beacon-security":
    case "expanse":
    case "ibm-qradar-saas":
    case "recorded-future": {
      drawRadarLogo(ctx, r, time, accentColor);
      break;
    }

    case "botanica-software-labs": {
      // Swaying twin leaf sprout
      ctx.save();
      ctx.rotate(Math.sin(time * 3.8) * 0.14);
      ctx.strokeStyle = "#22C55E";
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.48);
      ctx.lineTo(0, -r * 0.1);
      ctx.stroke();
      ctx.fillStyle = "#34D399";
      ctx.beginPath();
      ctx.ellipse(-r * 0.24, -r * 0.12, r * 0.32, r * 0.17, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#22C55E";
      ctx.beginPath();
      ctx.ellipse(r * 0.24, -r * 0.22, r * 0.3, r * 0.16, 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case "demisto":
    case "torq":
    case "console": {
      // Rotating automation gear
      ctx.save();
      ctx.rotate(time * 2.0);
      ctx.fillStyle = accentColor;
      drawStar(ctx, 8, r * 0.62, r * 0.42);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case "portkey":
    case "clutch-security":
    case "redlock":
    case "puresec":
    case "cyvera":
    case "secdo": {
      drawLockLogo(ctx, r, time, accentColor);
      break;
    }

    case "orca-security":
    case "upwind-security": {
      // Rising animated wind/wave ribbons
      for (let i = 0; i < 3; i++) {
        const y = -r * 0.28 + i * r * 0.28;
        const shift = Math.sin(time * 5 - i * 0.9) * r * 0.12;
        ctx.strokeStyle = i === 1 ? "#FFFFFF" : accentColor;
        ctx.lineWidth = Math.max(1.5, r * 0.13);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-r * 0.48 + shift, y);
        ctx.quadraticCurveTo(shift, y - r * 0.22, r * 0.48 + shift, y);
        ctx.stroke();
      }
      break;
    }

    default: {
      const cat = category.toLowerCase();
      if (cat.includes("identity") || cat.includes("access") || cat.includes("auth")) {
        drawLockLogo(ctx, r, time, accentColor);
      } else if (cat.includes("ai") || cat.includes("agent") || cat.includes("llm") || cat.includes("vector")) {
        drawNeuralLogo(ctx, r, time, accentColor);
      } else if (cat.includes("cloud") || cat.includes("data") || cat.includes("observ")) {
        const bob = Math.sin(time * 4 + (hashId(companyId) % 7)) * r * 0.08;
        ctx.save();
        ctx.translate(0, bob);
        drawCloudShape(ctx, r * 0.85, accentColor);
        ctx.restore();
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(Math.cos(time * 3) * r * 0.3, r * 0.28, Math.max(1.5, r * 0.1), 0, Math.PI * 2);
        ctx.fill();
      } else if (cat.includes("threat") || cat.includes("detect") || cat.includes("radar") || cat.includes("forens")) {
        drawRadarLogo(ctx, r, time, accentColor);
      } else {
        drawShieldLogo(ctx, r, time, accentColor);
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Clean vector icons for arena power-ups (zero abbreviations like MAG / 2X / SHD).
 */
export function drawPowerUpIcon(
  ctx: CanvasRenderingContext2D,
  type: PowerUpType,
  r: number,
  time: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (type === "magnet") {
    ctx.rotate(Math.sin(time * 4) * 0.16);
    ctx.lineWidth = Math.max(2.6, r * 0.24);
    ctx.beginPath();
    ctx.arc(0, r * 0.05, r * 0.42, Math.PI, 0, true);
    ctx.moveTo(-r * 0.42, r * 0.05);
    ctx.lineTo(-r * 0.42, -r * 0.35);
    ctx.moveTo(r * 0.42, r * 0.05);
    ctx.lineTo(r * 0.42, -r * 0.35);
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-r * 0.54, -r * 0.46, r * 0.24, r * 0.16);
    ctx.fillRect(r * 0.3, -r * 0.46, r * 0.24, r * 0.16);
  } else if (type === "surge") {
    const s = 0.94 + Math.sin(time * 8) * 0.08;
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.62);
    ctx.lineTo(-r * 0.38, r * 0.06);
    ctx.lineTo(0, r * 0.06);
    ctx.lineTo(-r * 0.14, r * 0.62);
    ctx.lineTo(r * 0.4, -r * 0.08);
    ctx.lineTo(r * 0.02, -r * 0.08);
    ctx.closePath();
    ctx.fill();
  } else {
    drawShieldLogo(ctx, r * 0.95, time, color);
  }
  ctx.restore();
}

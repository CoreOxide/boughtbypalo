import { formatMarketCap } from "@boughtbypalo/data";
import { drawCompanyLogo, drawPaloAltoLogo, drawPowerUpIcon } from "./logos";
import {
  ARENA_SIZE,
  ARENA_WALL_MARGIN,
  MAX_VISIBLE_TAIL_TOKENS,
  computeComboMultiplier,
  computeWorldRadius,
} from "./math";
import type { AiEntity, GameState, InputState, Point2D } from "./types";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function samplePointAlongHistory(history: readonly Point2D[], targetDist: number): Point2D {
  if (history.length === 0) return { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2 };
  if (targetDist <= 0 || history.length === 1) return history[0]!;

  let traveled = 0;
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1]!;
    const curr = history[i]!;
    const seg = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (traveled + seg >= targetDist && seg > 0.001) {
      const t = (targetDist - traveled) / seg;
      return {
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      };
    }
    traveled += seg;
  }
  return history[history.length - 1]!;
}

function drawArenaBackground(
  ctx: CanvasRenderingContext2D,
  isDark: boolean,
  zoom: number,
): void {
  // Base arena floor
  ctx.fillStyle = isDark ? "#131318" : "#eaeae4";
  ctx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);

  // Subtle concentric radar rings from center (avoiding cliché grid-line backgrounds)
  const cx = ARENA_SIZE / 2;
  const cy = ARENA_SIZE / 2;
  ctx.save();
  ctx.strokeStyle = isDark ? "rgba(250, 88, 45, 0.085)" : "rgba(20, 20, 22, 0.075)";
  ctx.lineWidth = Math.max(1.5, 2 / zoom);
  for (let r = 450; r <= 2600; r += 450) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle sector crosshairs at arena origin
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(20, 20, 22, 0.06)";
  ctx.setLineDash([28, 28]);
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, ARENA_SIZE);
  ctx.moveTo(0, cy);
  ctx.lineTo(ARENA_SIZE, cy);
  ctx.stroke();
  ctx.restore();

  // Floor watermark text
  ctx.save();
  ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.025)" : "rgba(20, 20, 22, 0.035)";
  ctx.font = '900 180px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PLATFORMIZATION", cx, cy - 110);
  ctx.font = '700 84px "JetBrains Mono", monospace';
  ctx.fillText("M&A ARENA • SANTA CLARA ↔ TEL AVIV", cx, cy + 50);
  ctx.restore();

  // Bold caution-stripe arena perimeter border
  const band = ARENA_WALL_MARGIN;
  ctx.save();
  ctx.strokeStyle = "#18181b";
  ctx.lineWidth = band;
  ctx.strokeRect(band / 2, band / 2, ARENA_SIZE - band, ARENA_SIZE - band);

  ctx.strokeStyle = "#FA582D";
  ctx.lineWidth = band * 0.42;
  ctx.setLineDash([64, 64]);
  ctx.strokeRect(band / 2, band / 2, ARENA_SIZE - band, ARENA_SIZE - band);
  ctx.restore();

  // Inner sharp rim line
  ctx.strokeStyle = "rgba(250, 88, 45, 0.7)";
  ctx.lineWidth = Math.max(2, 3 / zoom);
  ctx.strokeRect(band, band, ARENA_SIZE - band * 2, ARENA_SIZE - band * 2);
}

function drawCrown(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = "#18181b";
  ctx.lineWidth = Math.max(1.5, size * 0.12);
  ctx.beginPath();
  ctx.moveTo(x - size, y + size * 0.4);
  ctx.lineTo(x - size * 0.9, y - size * 0.55);
  ctx.lineTo(x - size * 0.35, y - size * 0.05);
  ctx.lineTo(x, y - size * 0.85);
  ctx.lineTo(x + size * 0.35, y - size * 0.05);
  ctx.lineTo(x + size * 0.9, y - size * 0.55);
  ctx.lineTo(x + size, y + size * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawAiEntity(
  ctx: CanvasRenderingContext2D,
  ai: AiEntity,
  playerCap: number,
  isDark: boolean,
  time: number,
  worldToScreen: (wx: number, wy: number) => { x: number; y: number },
  zoom: number,
): void {
  const worldR = computeWorldRadius(ai.currentCapMillions);
  const screenR = worldR * zoom;
  const pos = worldToScreen(ai.x, ai.y);

  const edible = ai.currentCapMillions < playerCap;
  const nearPeer = !edible && ai.currentCapMillions <= playerCap * 1.5;

  // Threat ring color
  const ringColor = edible ? "#22C55E" : nearPeer ? "#F59E0B" : "#EF4444";

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Subtle shadow
  ctx.fillStyle = isDark ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.16)";
  ctx.beginPath();
  ctx.ellipse(0, screenR * 0.85, screenR * 0.9, screenR * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing threat / edible halo ring
  const pulse = 1 + Math.sin(time * (edible ? 5 : 3.2) + ai.mouthPhase) * 0.06;
  ctx.beginPath();
  ctx.arc(0, 0, (screenR + 5) * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = ai.company.isBoss ? 3.5 : edible ? 2.5 : 2;
  if (nearPeer) {
    ctx.setLineDash([6, 4]);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  if (ai.company.isBoss) {
    ctx.beginPath();
    ctx.arc(0, 0, screenR + 10, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(239, 68, 68, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Body: expressive chomping Pac-Man head for EVERY company (nimble prey & fierce giants/bosses!)
  ctx.save();
  ctx.rotate(ai.heading);

  const chomp = edible
    ? 0.08 + Math.abs(Math.sin(ai.mouthPhase * 1.35)) * 0.28
    : 0.14 + Math.abs(Math.sin(ai.mouthPhase)) * 0.42;

  // Outer contrast rim
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, screenR + 2, chomp, Math.PI * 2 - chomp);
  ctx.closePath();
  ctx.fillStyle = ai.company.isRealPanwDeal ? "#FA582D" : isDark ? "#09090b" : "#18181b";
  ctx.fill();

  // Dimensional shaded Pac-Man head body
  const bodyGrad = ctx.createRadialGradient(
    -screenR * 0.22,
    -screenR * 0.28,
    screenR * 0.1,
    0,
    0,
    screenR,
  );
  bodyGrad.addColorStop(0, "#ffffff55");
  bodyGrad.addColorStop(0.28, ai.company.accentColor);
  bodyGrad.addColorStop(1, ai.company.accentColor);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, screenR, chomp, Math.PI * 2 - chomp);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Jaw teeth serrations on fierce bosses and larger rivals
  if (!edible && (ai.company.isBoss || screenR >= 30)) {
    const toothSize = Math.max(4, screenR * 0.13);
    ctx.fillStyle = "#ffffff";
    [chomp, -chomp].forEach((ang, idx) => {
      const tx = Math.cos(ang) * screenR * 0.65;
      const ty = Math.sin(ang) * screenR * 0.65;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(
        tx + Math.cos(ang + (idx === 0 ? -1.4 : 1.4)) * toothSize,
        ty + Math.sin(ang + (idx === 0 ? -1.4 : 1.4)) * toothSize,
      );
      ctx.lineTo(
        Math.cos(ang) * screenR * 0.42,
        Math.sin(ang) * screenR * 0.42,
      );
      ctx.closePath();
      ctx.fill();
    });
  }

  // Expressive eye flipped cleanly to dorsal side so it never appears upside down
  const facingLeft = Math.cos(ai.heading) < 0;
  const eyeX = screenR * 0.26;
  const eyeY = facingLeft ? screenR * 0.46 : -screenR * 0.46;
  const eyeR = Math.max(3, screenR * (edible ? 0.19 : 0.17));
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111115";
  ctx.beginPath();
  ctx.arc(
    eyeX + (edible && ai.aiMode === "flee" ? -eyeR * 0.22 : eyeR * 0.28),
    eyeY,
    eyeR * 0.54,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  if (!edible) {
    // Angled fierce brow for rivals and bosses
    ctx.strokeStyle = "#111115";
    ctx.lineWidth = Math.max(1.8, screenR * 0.08);
    ctx.beginPath();
    ctx.moveTo(eyeX - eyeR, eyeY + (facingLeft ? eyeR * 0.7 : -eyeR * 0.7));
    ctx.lineTo(eyeX + eyeR, eyeY + (facingLeft ? eyeR * 0.15 : -eyeR * 0.15));
    ctx.stroke();
  }
  ctx.restore();

  // Upright animated company logo medallion nestled back from the jaw
  if (screenR >= 14) {
    const logoOffsetX = -Math.cos(ai.heading) * screenR * 0.24;
    const logoOffsetY = -Math.sin(ai.heading) * screenR * 0.24;
    ctx.save();
    ctx.translate(logoOffsetX, logoOffsetY);
    drawCompanyLogo(
      ctx,
      ai.company.id,
      ai.company.category,
      ai.company.accentColor,
      Math.max(8, screenR * 0.52),
      time,
      isDark,
    );
    ctx.restore();
  }

  // Boss crown above Market Cap badge
  const capText = formatMarketCap(ai.currentCapMillions);
  ctx.font = '700 12px "JetBrains Mono", monospace';
  const pillW = Math.max(46, ctx.measureText(capText).width + 14);
  const pillH = 20;
  const badgeY = -screenR - 29;

  if (ai.company.isBoss) {
    drawCrown(ctx, 0, badgeY - 8, 9, "#F59E0B");
  } else if (ai.aiMode === "flee" && ai.alertTimer > 0) {
    // Escaping alert badge (!)
    const bounce = Math.abs(Math.sin(time * 16)) * 4;
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.arc(pillW / 2 + 10, badgeY + 10 - bounce, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#18181b";
    ctx.font = '900 11px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", pillW / 2 + 10, badgeY + 10.5 - bounce);
  }

  // Market cap power pill on top of entity
  drawRoundedRect(ctx, -pillW / 2, badgeY, pillW, pillH, 6);
  ctx.fillStyle = isDark ? "rgba(15, 15, 18, 0.9)" : "rgba(255, 255, 255, 0.94)";
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = ringColor;
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(capText, 0, badgeY + pillH / 2 + 0.5);

  // Full company name cleanly below entity + real Palo Alto acquisition badge
  if (screenR >= 10 || ai.company.isBoss) {
    ctx.font = ai.company.isBoss ? '700 12px "Inter", sans-serif' : '600 11px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = isDark ? "rgba(244,244,245,0.94)" : "rgba(20,20,22,0.94)";
    ctx.fillText(ai.company.name, 0, screenR + 8);

    if (ai.company.isRealPanwDeal && ai.company.dealYear) {
      const realTag = `★ Bought by Palo (${ai.company.dealYear})`;
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(realTag).width + 10;
      const ty = screenR + 24;
      drawRoundedRect(ctx, -tw / 2, ty, tw, 15, 4);
      ctx.fillStyle = "#FA582D";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(realTag, 0, ty + 8);
    }
  }

  ctx.restore();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  cssW: number,
  cssH: number,
  isDark: boolean,
): void {
  const size = cssW < 520 ? 86 : 118;
  const pad = 14;
  const mx = pad;
  const my = cssH - size - pad;
  const scale = size / ARENA_SIZE;

  ctx.save();
  drawRoundedRect(ctx, mx, my, size, size, 10);
  ctx.fillStyle = isDark ? "rgba(15, 15, 18, 0.82)" : "rgba(255, 255, 255, 0.86)";
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(20, 20, 22, 0.2)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Power-ups
  for (const pwr of state.powerUps) {
    ctx.fillStyle = pwr.type === "magnet" ? "#06B6D4" : pwr.type === "surge" ? "#F59E0B" : "#22C55E";
    ctx.fillRect(mx + pwr.x * scale - 1.5, my + pwr.y * scale - 1.5, 3, 3);
  }

  // AI dots
  const playerCap = state.player.marketCapMillions;
  for (const ai of state.aiEntities) {
    const edible = ai.currentCapMillions < playerCap;
    ctx.fillStyle = edible ? "#22C55E" : ai.company.isBoss ? "#EF4444" : "#F59E0B";
    const r = ai.company.isBoss ? 4 : edible ? 2.4 : 3;
    ctx.beginPath();
    ctx.arc(mx + ai.x * scale, my + ai.y * scale, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player dot
  const px = mx + state.player.x * scale;
  const py = my + state.player.y * scale;
  ctx.fillStyle = "#FA582D";
  ctx.beginPath();
  ctx.arc(px, py, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  input: InputState,
  cssW: number,
  cssH: number,
): void {
  const isDark =
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : true;
  const zoom = state.cameraZoom;

  // Screen shake offset
  let shakeX = 0;
  let shakeY = 0;
  if (state.screenShakeTimer > 0) {
    const intensity = state.screenShakeIntensity * (state.screenShakeTimer / 0.35);
    shakeX = (Math.random() - 0.5) * intensity * 2;
    shakeY = (Math.random() - 0.5) * intensity * 2;
  }

  const camX = state.cameraX + shakeX;
  const camY = state.cameraY + shakeY;

  const worldToScreen = (wx: number, wy: number) => ({
    x: (wx - camX) * zoom + cssW / 2,
    y: (wy - camY) * zoom + cssH / 2,
  });

  // Outer canvas backdrop
  ctx.fillStyle = isDark ? "#0b0b0e" : "#dcdcd6";
  ctx.fillRect(0, 0, cssW, cssH);

  // Draw world-space arena floor and perimeter walls
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  drawArenaBackground(ctx, isDark, zoom);
  ctx.restore();

  // Pellets (screen-space cull for speed)
  const pelletBaseScreenR = Math.max(4, 6.2 * Math.pow(zoom, 0.45));
  for (const pellet of state.pellets) {
    const pos = worldToScreen(pellet.x, pellet.y);
    if (pos.x < -30 || pos.x > cssW + 30 || pos.y < -30 || pos.y > cssH + 30) continue;
    const pulse = 1 + Math.sin(pellet.pulsePhase) * 0.16;
    const r = (pellet.isSpinoff ? pelletBaseScreenR * 1.45 : pelletBaseScreenR) * pulse;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fillStyle = pellet.color;
    ctx.fill();
    if (pellet.isSpinoff) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Power-ups (animated vector icons + full names, zero abbreviations)
  for (const pwr of state.powerUps) {
    const pos = worldToScreen(pwr.x, pwr.y);
    if (pos.x < -50 || pos.x > cssW + 50 || pos.y < -50 || pos.y > cssH + 50) continue;
    const pulse = 1 + Math.sin(pwr.pulsePhase) * 0.12;
    const r = 19 * pulse;
    const color =
      pwr.type === "magnet" ? "#06B6D4" : pwr.type === "surge" ? "#F59E0B" : "#22C55E";
    const label = pwr.type === "magnet" ? "Magnet" : pwr.type === "surge" ? "Speed Surge" : "Shield";

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = `${color}28`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "#17171b" : "#ffffff";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    drawPowerUpIcon(ctx, pwr.type, r * 0.78, state.elapsedTime, color);

    ctx.font = '700 10px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = isDark ? "rgba(244,244,245,0.88)" : "rgba(20,20,22,0.88)";
    ctx.fillText(label, 0, r + 6);
    ctx.restore();
  }

  // Sort AI entities by size so huge bosses render cleanly relative to peers
  const sortedAi = [...state.aiEntities].sort((a, b) => a.currentCapMillions - b.currentCapMillions);
  for (const ai of sortedAi) {
    const pos = worldToScreen(ai.x, ai.y);
    const maxR = computeWorldRadius(ai.currentCapMillions) * zoom + 70;
    if (pos.x < -maxR || pos.x > cssW + maxR || pos.y < -maxR || pos.y > cssH + maxR) continue;
    drawAiEntity(
      ctx,
      ai,
      state.player.marketCapMillions,
      isDark,
      state.elapsedTime,
      worldToScreen,
      zoom,
    );
  }

  // Draw Palo Alto's trailing chain of acquired startup tokens (Snake Clash! style)
  const player = state.player;
  const playerWorldR = computeWorldRadius(player.marketCapMillions);
  const playerScreenR = playerWorldR * zoom;
  const playerScreen = worldToScreen(player.x, player.y);

  const tokens = player.acquiredTokens;
  const visibleCount = Math.min(MAX_VISIBLE_TAIL_TOKENS, tokens.length);
  if (visibleCount > 0) {
    const spacingWorld = Math.max(26, playerWorldR * 0.92);
    const positions: Point2D[] = [];
    for (let i = 0; i < visibleCount; i++) {
      // Most recently acquired token rides closest to Palo Alto's head
      const distBack = playerWorldR * 0.95 + (i + 1) * spacingWorld;
      const wp = samplePointAlongHistory(player.pathHistory, distBack);
      positions.push(worldToScreen(wp.x, wp.y));
    }

    // Connecting tether line
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(playerScreen.x, playerScreen.y);
    for (const sp of positions) {
      ctx.lineTo(sp.x, sp.y);
    }
    ctx.strokeStyle = "rgba(250, 88, 45, 0.45)";
    ctx.lineWidth = Math.max(4, playerScreenR * 0.28);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();

    // Draw tokens back-to-front so newest tokens overlap cleanly
    for (let i = visibleCount - 1; i >= 0; i--) {
      const tok = tokens[tokens.length - 1 - i]!;
      const sp = positions[i]!;
      const taper = 1 - Math.min(0.26, i * 0.011);
      const tokR = Math.max(13, playerScreenR * 0.6 * taper);

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.beginPath();
      ctx.arc(0, 0, tokR + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = tok.isRealPanwDeal ? "#FA582D" : tok.accentColor;
      ctx.fill();

      if (i === visibleCount - 1 && tokens.length > MAX_VISIBLE_TAIL_TOKENS) {
        ctx.beginPath();
        ctx.arc(0, 0, tokR - 1, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#18181b" : "#ffffff";
        ctx.fill();
        ctx.fillStyle = tok.accentColor;
        ctx.font = `700 ${Math.max(8, Math.round(tokR * 0.6))}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`+${tokens.length - MAX_VISIBLE_TAIL_TOKENS}`, 0, 0.5);
      } else {
        drawCompanyLogo(
          ctx,
          tok.companyId,
          tok.category,
          tok.accentColor,
          tokR - 1,
          state.elapsedTime + i * 0.3,
          isDark,
        );
      }
      ctx.restore();
    }
  }

  // Draw particles
  for (const pt of state.particles) {
    const pos = worldToScreen(pt.x, pt.y);
    const alpha = Math.max(0, pt.ttl / pt.maxTtl);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(1.5, pt.radius * zoom * 1.35), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Draw upgraded Palo Alto Networks Pac-Man entity!
  ctx.save();
  ctx.translate(playerScreen.x, playerScreen.y);

  // Invulnerability blink after hostile bid hit
  const blinkAlpha =
    player.invulnerableTimer > 0 && Math.floor(player.invulnerableTimer * 14) % 2 === 0 ? 0.55 : 1;
  ctx.globalAlpha = blinkAlpha;

  // Ground shadow
  ctx.fillStyle = isDark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(0, playerScreenR * 0.9, playerScreenR * 0.95, playerScreenR * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting cyber halo ring around Palo Alto
  ctx.save();
  ctx.rotate(state.elapsedTime * 1.4);
  ctx.beginPath();
  ctx.arc(0, 0, playerScreenR + 7, 0, Math.PI * 2);
  ctx.strokeStyle = player.surgeTimer > 0 ? "rgba(245, 158, 11, 0.72)" : "rgba(250, 88, 45, 0.55)";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Active magnet range ring
  if (player.magnetTimer > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, playerScreenR * 4.8, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(6, 182, 212, 0.35)";
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active Antitrust shield aura
  if (player.shieldTimer > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, playerScreenR + 12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(34, 197, 94, 0.14)";
    ctx.fill();
    ctx.strokeStyle = "#22C55E";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Rotate to movement heading for classic chomping Pac-Man look
  ctx.save();
  ctx.rotate(player.heading);

  const flashWide = player.chompFlashTimer > 0 ? 0.24 : 0;
  const mouthAngle = Math.min(0.88, 0.09 + Math.abs(Math.sin(player.mouthPhase)) * 0.5 + flashWide);

  // Subtle contrast outer halo
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, playerScreenR + 3, mouthAngle, Math.PI * 2 - mouthAngle);
  ctx.closePath();
  ctx.fillStyle = isDark ? "#ffffff" : "#18181b";
  ctx.fill();

  // Dimensional shaded #FA582D Palo Alto body
  const paloGrad = ctx.createRadialGradient(
    -playerScreenR * 0.22,
    -playerScreenR * 0.28,
    playerScreenR * 0.12,
    0,
    0,
    playerScreenR,
  );
  if (player.surgeTimer > 0) {
    paloGrad.addColorStop(0, "#FDE68A");
    paloGrad.addColorStop(0.45, "#F59E0B");
    paloGrad.addColorStop(1, "#B45309");
  } else {
    paloGrad.addColorStop(0, "#FF8A65");
    paloGrad.addColorStop(0.38, "#FA582D");
    paloGrad.addColorStop(1, "#C83712");
  }
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, playerScreenR, mouthAngle, Math.PI * 2 - mouthAngle);
  ctx.closePath();
  ctx.fillStyle = paloGrad;
  ctx.fill();

  // Glowing inner jaw bevels
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, playerScreenR * 0.9, mouthAngle + 0.02, mouthAngle + 0.2);
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Cyber-visor eye on dorsal side (never upside down)
  const facingLeft = Math.cos(player.heading) < 0;
  const eyeX = playerScreenR * 0.24;
  const eyeY = facingLeft ? playerScreenR * 0.44 : -playerScreenR * 0.44;
  const eyeR = Math.max(4, playerScreenR * 0.16);
  ctx.fillStyle = "#18181b";
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, eyeR * 1.15, eyeR * 0.85, facingLeft ? -0.25 : 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#38BDF8";
  ctx.beginPath();
  ctx.arc(eyeX + eyeR * 0.35, eyeY, eyeR * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(eyeX + eyeR * 0.48, eyeY - eyeR * 0.18, Math.max(1.2, eyeR * 0.18), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Upright animated Palo Alto Networks emblem nestled on cheek
  const pLogoX = -Math.cos(player.heading) * playerScreenR * 0.26;
  const pLogoY = -Math.sin(player.heading) * playerScreenR * 0.26;
  ctx.save();
  ctx.translate(pLogoX, pLogoY);
  drawPaloAltoLogo(ctx, Math.max(10, playerScreenR * 0.46), state.elapsedTime);
  ctx.restore();

  // Prominent Market Cap Power Badge directly on top of Palo Alto!
  ctx.globalAlpha = 1;
  const capLabel = formatMarketCap(player.marketCapMillions);
  const titleLabel = "PALO ALTO NETWORKS";
  ctx.font = '900 9px "JetBrains Mono", monospace';
  const titleW = ctx.measureText(titleLabel).width;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  const capW = ctx.measureText(capLabel).width;
  const badgeW = Math.max(118, Math.max(titleW, capW) + 22);
  const badgeH = 39;
  const badgeY = -playerScreenR - badgeH - 12;

  drawRoundedRect(ctx, -badgeW / 2, badgeY, badgeW, badgeH, 8);
  ctx.fillStyle = isDark ? "rgba(15, 15, 18, 0.94)" : "rgba(255, 255, 255, 0.96)";
  ctx.fill();
  ctx.strokeStyle = "#FA582D";
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.fillStyle = "#FA582D";
  ctx.font = '900 9px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(titleLabel, 0, badgeY + 11);

  ctx.fillStyle = isDark ? "#ffffff" : "#141416";
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText(capLabel, 0, badgeY + 27);

  // Combo streak chip above Palo Alto badge
  if (player.comboCount >= 2) {
    const multText = `${computeComboMultiplier(player.comboCount).toFixed(2).replace(/\.00$/, "")}× SPREE`;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    const cw = ctx.measureText(multText).width + 12;
    drawRoundedRect(ctx, -cw / 2, badgeY - 21, cw, 17, 5);
    ctx.fillStyle = "#F59E0B";
    ctx.fill();
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(multText, 0, badgeY - 12);
  }

  ctx.restore();

  // Floating popups
  for (const ft of state.floatingTexts) {
    const pos = worldToScreen(ft.x, ft.y);
    const alpha = Math.min(1, (ft.ttl / ft.maxTtl) * 1.4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '900 15px "JetBrains Mono", monospace';
    ctx.strokeStyle = isDark ? "rgba(0,0,0,0.8)" : "rgba(255,255,255,0.9)";
    ctx.lineWidth = 4;
    ctx.strokeText(ft.text, pos.x, pos.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, pos.x, pos.y);

    if (ft.subtext) {
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.strokeText(ft.subtext, pos.x, pos.y + 16);
      ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b";
      ctx.fillText(ft.subtext, pos.x, pos.y + 16);
    }
    ctx.restore();
  }

  // Minimap radar (bottom-left)
  if (state.status !== "menu") {
    drawMinimap(ctx, state, cssW, cssH, isDark);
  }

  // Floating touch joystick ring
  if (input.joystickActive) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(input.joyOriginX, input.joyOriginY, 44, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(250, 88, 45, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(250, 88, 45, 0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const dx = input.joyCurrentX - input.joyOriginX;
    const dy = input.joyCurrentY - input.joyOriginY;
    const dist = Math.min(34, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.arc(
      input.joyOriginX + Math.cos(angle) * dist,
      input.joyOriginY + Math.sin(angle) * dist,
      18,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = "rgba(250, 88, 45, 0.8)";
    ctx.fill();
    ctx.restore();
  }
}

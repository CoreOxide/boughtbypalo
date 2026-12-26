export const ARENA_SIZE = 5400;
export const ARENA_WALL_MARGIN = 48;
export const START_CAP_MILLIONS = 60;
export const TIMED_ROUND_SECONDS = 120;
export const MAX_VISIBLE_TAIL_TOKENS = 36;
export const MAX_STRIKES = 3;
export const DEALS_PER_STRIKE_HEAL = 8;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function stepAngle(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) {
    return target;
  }
  return current + Math.sign(diff) * maxDelta;
}

export function distanceBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Logarithmic-like sub-linear world radius so companies from $15M to $3.56T
 * visibly differ in size without overflowing the canvas.
 */
export function computeWorldRadius(capMillions: number): number {
  return 18 * Math.pow(Math.max(10, capMillions) / 15, 0.22);
}

/**
 * Smooth camera zoom-out tuned so Palo Alto's on-screen radius grows steadily
 * (~26px -> ~62px) while revealing huge mega-cap rivals across the arena.
 */
export function computeTargetZoom(playerCapMillions: number, viewportMinDim: number): number {
  const viewportScale = clamp(viewportMinDim / 760, 0.72, 1.15);
  const capScale = clamp(1.12 * Math.pow(60 / Math.max(60, playerCapMillions), 0.155), 0.21, 1.18);
  return capScale * viewportScale;
}

export function computeBaseSpeed(worldRadius: number): number {
  return 235 * Math.pow(Math.max(18, worldRadius) / 24, 0.42);
}

export function computeComboMultiplier(comboCount: number): number {
  return 1 + Math.min(0.6, Math.max(0, comboCount - 1) * 0.15);
}

export function computeAcquisitionGain(targetCapMillions: number, comboCount: number): number {
  return targetCapMillions * 0.68 * computeComboMultiplier(comboCount);
}

export function computePelletValue(playerCapMillions: number): number {
  return Math.max(2.5, playerCapMillions * 0.028);
}

/**
 * Computes an escape heading away from a predator, blended with soft wall
 * repulsion near arena boundaries so fleeing startups curve instead of getting pinned.
 */
export function computeFleeAngle(
  entityX: number,
  entityY: number,
  threatX: number,
  threatY: number,
  arenaSize: number = ARENA_SIZE,
): number {
  let dx = entityX - threatX;
  let dy = entityY - threatY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.001) {
    dx = 1;
    dy = 0;
  } else {
    dx /= dist;
    dy /= dist;
  }

  const margin = 420;
  let pushX = 0;
  let pushY = 0;
  if (entityX < margin) {
    pushX += (margin - entityX) / margin;
  } else if (entityX > arenaSize - margin) {
    pushX -= (entityX - (arenaSize - margin)) / margin;
  }
  if (entityY < margin) {
    pushY += (margin - entityY) / margin;
  } else if (entityY > arenaSize - margin) {
    pushY -= (entityY - (arenaSize - margin)) / margin;
  }

  // Blend in slight tangential slide if cornered directly against a wall
  const combinedX = dx + pushX * 1.9;
  const combinedY = dy + pushY * 1.9;
  return Math.atan2(combinedY, combinedX);
}

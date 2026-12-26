import {
  BOSS_COMPANIES,
  GAME_COMPANIES,
  formatMarketCap,
  type MarketCompany,
} from "@boughtbypalo/data";
import {
  ARENA_SIZE,
  ARENA_WALL_MARGIN,
  DEALS_PER_STRIKE_HEAL,
  MAX_STRIKES,
  MAX_VISIBLE_TAIL_TOKENS,
  START_CAP_MILLIONS,
  TIMED_ROUND_SECONDS,
  clamp,
  computeAcquisitionGain,
  computeBaseSpeed,
  computeComboMultiplier,
  computeFleeAngle,
  computePelletValue,
  computeTargetZoom,
  computeWorldRadius,
  distanceBetween,
  lerp,
  stepAngle,
} from "./math";
import type {
  AiEntity,
  GameMode,
  GameState,
  HudSnapshot,
  InputState,
  LeaderboardEntry,
  PowerUpItem,
  PowerUpType,
  RevenuePellet,
  StepEvents,
  TailToken,
} from "./types";

const TARGET_AI_COUNT = 20;
const TARGET_PELLET_COUNT = 95;
const TARGET_POWERUP_COUNT = 4;
const MILESTONES_MILLIONS = [1_000, 25_000, 100_000, 411_300, 1_000_000];
const PELLET_COLORS = ["#22C55E", "#F59E0B", "#38BDF8", "#FA582D", "#84CC16"];

function nextId(state: GameState, prefix: string): string {
  state.nextUid += 1;
  return `${prefix}-${state.nextUid}`;
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function pushTicker(
  state: GameState,
  kind: "deal" | "alert" | "penalty" | "powerup" | "milestone",
  text: string,
  accent?: string,
): void {
  state.nextUid += 1;
  state.latestTicker = {
    id: state.nextUid,
    kind,
    text,
    accent,
  };
}

function pickCompanyForSlot(
  playerCap: number,
  bucket: "prey" | "peer" | "giant",
  excludeIds: Set<string>,
): MarketCompany {
  let pool: MarketCompany[] = [];
  if (bucket === "prey") {
    pool = GAME_COMPANIES.filter(
      (c) => c.valuationMillions < playerCap * 0.92 && c.valuationMillions >= playerCap * 0.12,
    );
    if (pool.length === 0) {
      pool = GAME_COMPANIES.filter((c) => c.valuationMillions < playerCap * 0.98);
    }
    if (pool.length === 0) {
      pool = GAME_COMPANIES.slice(0, 8);
    }
  } else if (bucket === "peer") {
    pool = GAME_COMPANIES.filter(
      (c) => c.valuationMillions >= playerCap * 1.05 && c.valuationMillions <= playerCap * 3.1,
    );
    if (pool.length === 0) {
      pool = GAME_COMPANIES.filter((c) => c.valuationMillions >= playerCap);
    }
    if (pool.length === 0) {
      pool = GAME_COMPANIES.slice(-6);
    }
  } else {
    pool = GAME_COMPANIES.filter((c) => c.valuationMillions > playerCap * 3.1);
    if (pool.length === 0) {
      pool = [...BOSS_COMPANIES];
    }
  }

  const fresh = pool.filter((c) => !excludeIds.has(c.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const realPanwCandidates = candidates.filter((c) => c.isRealPanwDeal);
  if (realPanwCandidates.length > 0 && Math.random() < 0.72) {
    return pickRandom(realPanwCandidates);
  }
  return pickRandom(candidates);
}

function createScaledStartCompany(
  playerCap: number,
  bucket: "prey" | "peer" | "giant",
  excludeIds: Set<string>,
): { company: MarketCompany; capMillions: number } {
  const company = pickCompanyForSlot(playerCap, bucket, excludeIds);
  // Early game has real Palo Alto deals down to $15M-$50M; keep real company valuation accurate.
  return { company, capMillions: company.valuationMillions };
}

function spawnPositionAwayFrom(
  px: number,
  py: number,
  minDist: number,
  maxDist: number,
  entityRadius: number,
): { x: number; y: number } {
  const pad = ARENA_WALL_MARGIN + entityRadius + 40;
  for (let attempt = 0; attempt < 24; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = randomRange(minDist, maxDist);
    const x = clamp(px + Math.cos(angle) * dist, pad, ARENA_SIZE - pad);
    const y = clamp(py + Math.sin(angle) * dist, pad, ARENA_SIZE - pad);
    if (distanceBetween(px, py, x, y) >= minDist * 0.8) {
      return { x, y };
    }
  }
  return {
    x: randomRange(pad, ARENA_SIZE - pad),
    y: randomRange(pad, ARENA_SIZE - pad),
  };
}

function spawnAiEntity(
  state: GameState,
  bucket: "prey" | "peer" | "giant",
  minDist?: number,
  maxDist?: number,
  forcedCompany?: MarketCompany,
  explicitPos?: { x: number; y: number },
): AiEntity {
  const playerCap = state.player.marketCapMillions;
  const activeIds = new Set(state.aiEntities.map((a) => a.company.id));
  const picked = forcedCompany
    ? { company: forcedCompany, capMillions: forcedCompany.valuationMillions }
    : createScaledStartCompany(playerCap, bucket, activeIds);

  const entityRadius = computeWorldRadius(picked.capMillions);
  const playerRadius = computeWorldRadius(playerCap);
  const effectiveMin = minDist ?? Math.max(420, (playerRadius + entityRadius) * 2.2);
  const effectiveMax = maxDist ?? Math.min(ARENA_SIZE * 0.45, effectiveMin + 1350);

  const pos =
    explicitPos ??
    spawnPositionAwayFrom(
      state.player.x,
      state.player.y,
      effectiveMin,
      Math.max(effectiveMin + 120, effectiveMax),
      entityRadius,
    );

  return {
    uid: nextId(state, "ai"),
    company: picked.company,
    x: pos.x,
    y: pos.y,
    heading: Math.random() * Math.PI * 2,
    speed: computeBaseSpeed(entityRadius) * 0.55,
    currentCapMillions: picked.capMillions,
    aiMode: "wander",
    mouthPhase: Math.random() * Math.PI * 2,
    wanderTurnTimer: randomRange(1.2, 3.2),
    alertTimer: 0,
    eatCooldown: randomRange(1.5, 4.0),
  };
}

function spawnPellet(
  state: GameState,
  x?: number,
  y?: number,
  valueMillions?: number,
  isSpinoff = false,
): RevenuePellet {
  const pad = ARENA_WALL_MARGIN + 60;
  return {
    id: nextId(state, "plt"),
    x: x ?? randomRange(pad, ARENA_SIZE - pad),
    y: y ?? randomRange(pad, ARENA_SIZE - pad),
    valueMillions: valueMillions ?? computePelletValue(state.player.marketCapMillions),
    color: isSpinoff ? "#FA582D" : pickRandom(PELLET_COLORS),
    pulsePhase: Math.random() * Math.PI * 2,
    isSpinoff,
  };
}

function spawnPowerUp(state: GameState, forcedType?: PowerUpType): PowerUpItem {
  const types: PowerUpType[] = ["magnet", "surge", "shield"];
  const type = forcedType ?? pickRandom(types);
  const pad = ARENA_WALL_MARGIN + 180;
  const pos = spawnPositionAwayFrom(state.player.x, state.player.y, 260, 1500, 32);
  return {
    id: nextId(state, "pwr"),
    type,
    x: clamp(pos.x, pad, ARENA_SIZE - pad),
    y: clamp(pos.y, pad, ARENA_SIZE - pad),
    pulsePhase: Math.random() * Math.PI * 2,
  };
}

function emitBurst(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
  speedScale = 1,
): void {
  const cap = 160;
  for (let i = 0; i < count; i++) {
    if (state.particles.length >= cap) {
      state.particles.shift();
    }
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
    const speed = randomRange(75, 290) * speedScale;
    const maxTtl = randomRange(0.32, 0.72);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: randomRange(3, 8.5),
      color,
      ttl: maxTtl,
      maxTtl,
    });
  }
}

function addFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  subtext?: string,
  maxTtl = 1.35,
): void {
  if (state.floatingTexts.length > 24) {
    state.floatingTexts.shift();
  }
  state.floatingTexts.push({
    id: nextId(state, "txt"),
    x,
    y,
    text,
    subtext,
    color,
    ttl: maxTtl,
    maxTtl,
  });
}

function chooseSpawnBucket(aiEntities: readonly AiEntity[], playerCap: number): "prey" | "peer" | "giant" {
  let preyCount = 0;
  let peerCount = 0;
  let giantCount = 0;
  for (const ai of aiEntities) {
    if (ai.currentCapMillions < playerCap) {
      preyCount += 1;
    } else if (ai.currentCapMillions <= playerCap * 3.1) {
      peerCount += 1;
    } else {
      giantCount += 1;
    }
  }
  const preyTarget = Math.round(TARGET_AI_COUNT * 0.6);
  const peerTarget = Math.round(TARGET_AI_COUNT * 0.25);
  const giantTarget = TARGET_AI_COUNT - preyTarget - peerTarget;

  if (preyCount < preyTarget) return "prey";
  if (peerCount < peerTarget) return "peer";
  if (giantCount < giantTarget) return "giant";
  return Math.random() < 0.6 ? "prey" : Math.random() < 0.7 ? "peer" : "giant";
}

export function createInitialGameState(
  mode: GameMode,
  status: GameState["status"] = "menu",
): GameState {
  const center = ARENA_SIZE / 2;
  const state: GameState = {
    mode,
    status,
    elapsedTime: 0,
    timeRemaining: mode === "timed" ? TIMED_ROUND_SECONDS : Infinity,
    bossWaveTriggered: false,
    hitMilestones: [],
    acquiredBossIds: [],
    uniquePanwSlugsAcquired: [],
    player: {
      x: center,
      y: center,
      vx: 0,
      vy: 0,
      heading: 0,
      marketCapMillions: START_CAP_MILLIONS,
      peakMarketCapMillions: START_CAP_MILLIONS,
      mouthPhase: 0,
      chompFlashTimer: 0,
      stamina: 100,
      isBoosting: false,
      strikesRemaining: MAX_STRIKES,
      dealsSinceStrikeHeal: 0,
      invulnerableTimer: 0,
      magnetTimer: 0,
      surgeTimer: 0,
      shieldTimer: 0,
      comboCount: 0,
      peakCombo: 0,
      comboTimer: 0,
      pathHistory: Array.from({ length: 12 }, (_, idx) => ({
        x: center - idx * 6,
        y: center,
      })),
      acquiredTokens: [],
      totalDealsClosed: 0,
      realPanwDealsClosed: 0,
      biggestDeal: null,
    },
    aiEntities: [],
    pellets: [],
    powerUps: [],
    powerUpRespawnTimer: 5,
    floatingTexts: [],
    particles: [],
    cameraX: center,
    cameraY: center,
    cameraZoom: 1.05,
    screenShakeTimer: 0,
    screenShakeIntensity: 0,
    latestTicker: {
      id: 1,
      kind: "alert",
      text: "Opening bell! All 33 real Palo Alto Networks acquisitions are roaming the arena marked ★ Bought by Palo.",
    },
    endReason: null,
    nextUid: 10,
  };

  const findById = (id: string) => GAME_COMPANIES.find((c) => c.id === id);

  // Seed 4 iconic real Palo Alto acquisitions right around center (with PureSec directly ahead!)
  const starterPrey: Array<{ id: string; x: number; y: number }> = [
    { id: "puresec", x: center + 185, y: center },
    { id: "morta-security", x: center - 205, y: center - 115 },
    { id: "cirrosecure", x: center - 165, y: center + 155 },
    { id: "beacon-security", x: center + 145, y: center - 185 },
  ];
  for (const item of starterPrey) {
    const c = findById(item.id);
    state.aiEntities.push(spawnAiEntity(state, "prey", 165, 310, c, { x: item.x, y: item.y }));
  }

  // Seed more real Palo Alto deals and peers across the arena
  const midRealIds = ["botanica-software-labs", "tamnoon", "zingbox", "bridgecrew", "twistlock", "demisto"];
  for (const id of midRealIds) {
    const c = findById(id);
    const bucket = c && c.valuationMillions < START_CAP_MILLIONS ? "prey" : "peer";
    state.aiEntities.push(spawnAiEntity(state, bucket, 400, 1280, c));
  }
  for (let i = 0; i < 6; i++) {
    state.aiEntities.push(spawnAiEntity(state, "prey", 420, 1450));
  }
  state.aiEntities.push(spawnAiEntity(state, "peer", 520, 1550));

  // Include CyberArk ($25B, real Palo Alto megadeal!) alongside 2 Mega-Cap Bosses
  const cyberArk = findById("cyberark");
  state.aiEntities.push(spawnAiEntity(state, "giant", 760, 1750, cyberArk));
  for (let i = 0; i < 2; i++) {
    const boss = BOSS_COMPANIES[i % BOSS_COMPANIES.length];
    state.aiEntities.push(spawnAiEntity(state, "giant", 820, 1950, boss));
  }

  for (let i = 0; i < TARGET_PELLET_COUNT; i++) {
    // Cluster ~20 pellets near center for instant early momentum
    if (i < 20) {
      const pos = spawnPositionAwayFrom(center, center, 95, 480, 10);
      state.pellets.push(spawnPellet(state, pos.x, pos.y));
    } else {
      state.pellets.push(spawnPellet(state));
    }
  }

  const starterTypes: PowerUpType[] = ["magnet", "surge", "shield", "magnet"];
  for (let i = 0; i < TARGET_POWERUP_COUNT; i++) {
    state.powerUps.push(spawnPowerUp(state, starterTypes[i]));
  }

  return state;
}

export function stepMenuPreview(state: GameState, rawDt: number, viewportMinDim: number): void {
  const dt = Math.min(rawDt, 0.05);
  state.elapsedTime += dt;
  const player = state.player;
  player.mouthPhase += dt * 7.2;
  player.heading = state.elapsedTime * 0.32;

  for (const ai of state.aiEntities) {
    ai.mouthPhase += dt * 4;
    ai.wanderTurnTimer -= dt;
    if (ai.wanderTurnTimer <= 0) {
      ai.wanderTurnTimer = randomRange(1.4, 3.6);
      ai.heading += randomRange(-1.1, 1.1);
    }
    const r = computeWorldRadius(ai.currentCapMillions);
    ai.x = clamp(ai.x + Math.cos(ai.heading) * ai.speed * 0.4 * dt, ARENA_WALL_MARGIN + r, ARENA_SIZE - ARENA_WALL_MARGIN - r);
    ai.y = clamp(ai.y + Math.sin(ai.heading) * ai.speed * 0.4 * dt, ARENA_WALL_MARGIN + r, ARENA_SIZE - ARENA_WALL_MARGIN - r);
    if (ai.x <= ARENA_WALL_MARGIN + r + 20 || ai.x >= ARENA_SIZE - ARENA_WALL_MARGIN - r - 20) {
      ai.heading = Math.PI - ai.heading;
    }
    if (ai.y <= ARENA_WALL_MARGIN + r + 20 || ai.y >= ARENA_SIZE - ARENA_WALL_MARGIN - r - 20) {
      ai.heading = -ai.heading;
    }
  }

  for (const pellet of state.pellets) {
    pellet.pulsePhase += dt * 3;
  }
  for (const pwr of state.powerUps) {
    pwr.pulsePhase += dt * 3.5;
  }

  state.cameraX = ARENA_SIZE / 2 + Math.cos(state.elapsedTime * 0.25) * 90;
  state.cameraY = ARENA_SIZE / 2 + Math.sin(state.elapsedTime * 0.2) * 60;
  state.cameraZoom = lerp(
    state.cameraZoom,
    computeTargetZoom(player.marketCapMillions, viewportMinDim),
    clamp(dt * 4, 0, 1),
  );
}

export function stepGame(
  state: GameState,
  input: InputState,
  rawDt: number,
  viewportMinDim: number,
): StepEvents {
  const events: StepEvents = {
    acquiredDeal: null,
    bouncePenalty: false,
    shieldBlocked: false,
    powerUpCollected: null,
    bossAlert: false,
    gameEnded: null,
  };

  if (state.status !== "playing") {
    return events;
  }

  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.elapsedTime += dt;
  const player = state.player;

  // Countdown timers
  if (state.mode === "timed") {
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
    if (!state.bossWaveTriggered && state.timeRemaining <= 30) {
      state.bossWaveTriggered = true;
      events.bossAlert = true;
      pushTicker(
        state,
        "alert",
        "FINAL 30s! Mega-Cap Boss wave entering the arena — close big deals now!",
        "#EF4444",
      );
      // Ensure a high-value rival near player's range and a titan boss are present
      const boss = BOSS_COMPANIES.find((b) => b.id === "crowdstrike") ?? BOSS_COMPANIES[0]!;
      state.aiEntities.push(spawnAiEntity(state, "giant", 620, 1200, boss));
      state.aiEntities.push(spawnAiEntity(state, "peer", 380, 760));
      state.screenShakeTimer = 0.28;
      state.screenShakeIntensity = 7;
    }
    if (state.timeRemaining <= 0) {
      state.status = "victory";
      state.endReason = "Fiscal Quarter Complete — Trading Closed!";
      events.gameEnded = "victory";
      return events;
    }
  }

  if (player.invulnerableTimer > 0) player.invulnerableTimer = Math.max(0, player.invulnerableTimer - dt);
  if (player.chompFlashTimer > 0) player.chompFlashTimer = Math.max(0, player.chompFlashTimer - dt);
  if (player.magnetTimer > 0) player.magnetTimer = Math.max(0, player.magnetTimer - dt);
  if (player.surgeTimer > 0) player.surgeTimer = Math.max(0, player.surgeTimer - dt);
  if (player.shieldTimer > 0) player.shieldTimer = Math.max(0, player.shieldTimer - dt);
  if (player.comboTimer > 0) {
    player.comboTimer = Math.max(0, player.comboTimer - dt);
    if (player.comboTimer === 0) {
      player.comboCount = 0;
    }
  }
  if (state.screenShakeTimer > 0) {
    state.screenShakeTimer = Math.max(0, state.screenShakeTimer - dt);
  }

  // Player movement & sprint boost
  const playerRadius = computeWorldRadius(player.marketCapMillions);
  const baseSpeed = computeBaseSpeed(playerRadius);
  const surgeActive = player.surgeTimer > 0;
  const wantsBoost = (input.boostRequested && player.stamina > 4) || surgeActive;
  player.isBoosting = wantsBoost;

  if (surgeActive) {
    player.stamina = Math.min(100, player.stamina + 25 * dt);
  } else if (wantsBoost) {
    player.stamina = Math.max(0, player.stamina - 34 * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + 20 * dt);
  }

  if (input.targetAngle !== null) {
    player.heading = stepAngle(player.heading, input.targetAngle, 7.6 * dt);
  }

  const moveSpeed = wantsBoost ? baseSpeed * 1.55 : baseSpeed;
  const desiredVx = Math.cos(player.heading) * moveSpeed;
  const desiredVy = Math.sin(player.heading) * moveSpeed;
  const velBlend = clamp(dt * 11, 0, 1);
  player.vx = lerp(player.vx, desiredVx, velBlend);
  player.vy = lerp(player.vy, desiredVy, velBlend);

  const playerPad = ARENA_WALL_MARGIN + playerRadius;
  player.x = clamp(player.x + player.vx * dt, playerPad, ARENA_SIZE - playerPad);
  player.y = clamp(player.y + player.vy * dt, playerPad, ARENA_SIZE - playerPad);

  // Chomp animation speed rises when boosting or right after eating
  player.mouthPhase += dt * (wantsBoost ? 14 : 9.2);

  // Boost exhaust trail
  if (wantsBoost && Math.random() < 0.72) {
    const tailX = player.x - Math.cos(player.heading) * playerRadius * 0.85;
    const tailY = player.y - Math.sin(player.heading) * playerRadius * 0.85;
    if (state.particles.length < 160) {
      state.particles.push({
        x: tailX + randomRange(-playerRadius * 0.25, playerRadius * 0.25),
        y: tailY + randomRange(-playerRadius * 0.25, playerRadius * 0.25),
        vx: -Math.cos(player.heading) * randomRange(60, 130),
        vy: -Math.sin(player.heading) * randomRange(60, 130),
        radius: randomRange(3.5, Math.max(5, playerRadius * 0.22)),
        color: surgeActive ? "#38BDF8" : "#F59E0B",
        ttl: 0.26,
        maxTtl: 0.26,
      });
    }
  }

  // Record breadcrumb trail for trailing acquired company tokens
  const lastHist = player.pathHistory[0];
  if (!lastHist || distanceBetween(lastHist.x, lastHist.y, player.x, player.y) >= Math.max(5, playerRadius * 0.16)) {
    player.pathHistory.unshift({ x: player.x, y: player.y });
    const maxLen = (MAX_VISIBLE_TAIL_TOKENS + 6) * 28;
    if (player.pathHistory.length > maxLen) {
      player.pathHistory.length = maxLen;
    }
  }

  // Pellets update + magnet pull + pickup
  const magnetRange = playerRadius * 4.8;
  let pelletsChanged = false;
  for (let i = state.pellets.length - 1; i >= 0; i--) {
    const pellet = state.pellets[i]!;
    pellet.pulsePhase += dt * 3.8;
    const dist = distanceBetween(player.x, player.y, pellet.x, pellet.y);

    if (player.magnetTimer > 0 && dist < magnetRange && dist > 1) {
      const pull = (moveSpeed * 1.45) * dt;
      pellet.x += ((player.x - pellet.x) / dist) * pull;
      pellet.y += ((player.y - pellet.y) / dist) * pull;
    }

    if (dist < playerRadius + (pellet.isSpinoff ? 11 : 8)) {
      const val = Math.max(pellet.valueMillions, computePelletValue(player.marketCapMillions) * 0.75);
      player.marketCapMillions += val;
      if (player.marketCapMillions > player.peakMarketCapMillions) {
        player.peakMarketCapMillions = player.marketCapMillions;
      }
      state.pellets.splice(i, 1);
      pelletsChanged = true;
    }
  }
  if (pelletsChanged) {
    while (state.pellets.length < TARGET_PELLET_COUNT) {
      state.pellets.push(spawnPellet(state));
    }
  }

  // Power-ups pickup & respawn
  for (let i = state.powerUps.length - 1; i >= 0; i--) {
    const pwr = state.powerUps[i]!;
    pwr.pulsePhase += dt * 4;
    if (distanceBetween(player.x, player.y, pwr.x, pwr.y) < playerRadius + 22) {
      if (pwr.type === "magnet") {
        player.magnetTimer = 8;
        pushTicker(state, "powerup", "POWER-UP: Due Diligence Magnet active (8s)!", "#06B6D4");
        addFloatingText(state, pwr.x, pwr.y - 16, "MAGNET 8s", "#06B6D4");
      } else if (pwr.type === "surge") {
        player.surgeTimer = 6;
        pushTicker(state, "powerup", "POWER-UP: Stock-Split Surge speed boost (6s)!", "#F59E0B");
        addFloatingText(state, pwr.x, pwr.y - 16, "SURGE 6s", "#F59E0B");
      } else {
        player.shieldTimer = 10;
        pushTicker(state, "powerup", "POWER-UP: Antitrust Immunity Shield active (10s)!", "#22C55E");
        addFloatingText(state, pwr.x, pwr.y - 16, "SHIELD 10s", "#22C55E");
      }
      emitBurst(state, pwr.x, pwr.y, pwr.type === "magnet" ? "#06B6D4" : pwr.type === "surge" ? "#F59E0B" : "#22C55E", 14, 0.9);
      events.powerUpCollected = pwr.type;
      state.powerUps.splice(i, 1);
    }
  }
  if (state.powerUps.length < TARGET_POWERUP_COUNT) {
    state.powerUpRespawnTimer -= dt;
    if (state.powerUpRespawnTimer <= 0) {
      state.powerUps.push(spawnPowerUp(state));
      state.powerUpRespawnTimer = 6.5;
    }
  }

  // AI entity steering & behavior
  const detectionBase = 270 + playerRadius * 2.0;
  for (const ai of state.aiEntities) {
    ai.mouthPhase += dt * 5.2;
    if (ai.alertTimer > 0) ai.alertTimer = Math.max(0, ai.alertTimer - dt);
    if (ai.eatCooldown > 0) ai.eatCooldown = Math.max(0, ai.eatCooldown - dt);

    const aiRadius = computeWorldRadius(ai.currentCapMillions);
    const distToPlayer = distanceBetween(ai.x, ai.y, player.x, player.y);

    let desiredHeading = ai.heading;
    let speedFactor = 0.48;

    if (ai.currentCapMillions < player.marketCapMillions && distToPlayer < detectionBase) {
      // Smaller cap company actively flees Palo Alto, fast enough to squirm yet catchable!
      ai.aiMode = "flee";
      ai.alertTimer = 0.45;
      desiredHeading = computeFleeAngle(ai.x, ai.y, player.x, player.y, ARENA_SIZE);
      speedFactor = 0.62;
    } else if (
      ai.currentCapMillions > player.marketCapMillions * 1.05 &&
      distToPlayer < detectionBase * 0.78
    ) {
      // Larger rival / boss hunts Palo Alto at a fair dodgeable speed
      ai.aiMode = "hunt";
      desiredHeading = Math.atan2(player.y - ai.y, player.x - ai.x);
      speedFactor = ai.company.isBoss ? 0.54 : 0.6;
    } else {
      // Check for nearby smaller AI prey for rival M&A
      let nearestPrey: AiEntity | null = null;
      let nearestPreyDist = 360;
      if (ai.eatCooldown <= 0) {
        for (const other of state.aiEntities) {
          if (other.uid === ai.uid || other.currentCapMillions >= ai.currentCapMillions * 0.88) {
            continue;
          }
          const d = distanceBetween(ai.x, ai.y, other.x, other.y);
          if (d < nearestPreyDist) {
            nearestPreyDist = d;
            nearestPrey = other;
          }
        }
      }

      if (nearestPrey) {
        ai.aiMode = "hunt";
        desiredHeading = Math.atan2(nearestPrey.y - ai.y, nearestPrey.x - ai.x);
        speedFactor = 0.68;
      } else {
        ai.aiMode = "wander";
        ai.wanderTurnTimer -= dt;
        if (ai.wanderTurnTimer <= 0) {
          ai.wanderTurnTimer = randomRange(1.3, 3.2);
          desiredHeading = ai.heading + randomRange(-1.35, 1.35);
          ai.heading = desiredHeading;
        }
        // Soft arena wall steer
        const wallMargin = 320;
        if (
          ai.x < wallMargin ||
          ai.x > ARENA_SIZE - wallMargin ||
          ai.y < wallMargin ||
          ai.y > ARENA_SIZE - wallMargin
        ) {
          desiredHeading = Math.atan2(ARENA_SIZE / 2 - ai.y, ARENA_SIZE / 2 - ai.x);
        }
        speedFactor = 0.52;
      }
    }

    ai.heading = stepAngle(ai.heading, desiredHeading, (ai.aiMode === "flee" ? 6.4 : 4.2) * dt);
    const aiTargetSpeed = baseSpeed * speedFactor;
    ai.speed = lerp(ai.speed, aiTargetSpeed, clamp(dt * 4, 0, 1));

    const aiPad = ARENA_WALL_MARGIN + aiRadius;
    ai.x = clamp(ai.x + Math.cos(ai.heading) * ai.speed * dt, aiPad, ARENA_SIZE - aiPad);
    ai.y = clamp(ai.y + Math.sin(ai.heading) * ai.speed * dt, aiPad, ARENA_SIZE - aiPad);
  }

  // AI-vs-AI M&A (keeps arena dynamic without wiping out prey too quickly)
  const eatenAiIndices = new Set<number>();
  for (let i = 0; i < state.aiEntities.length; i++) {
    if (eatenAiIndices.has(i)) continue;
    const predator = state.aiEntities[i]!;
    if (predator.eatCooldown > 0) continue;
    const predR = computeWorldRadius(predator.currentCapMillions);
    for (let j = 0; j < state.aiEntities.length; j++) {
      if (i === j || eatenAiIndices.has(j)) continue;
      const prey = state.aiEntities[j]!;
      if (predator.currentCapMillions <= prey.currentCapMillions * 1.2) continue;
      // Don't let giants swallow startups right under the player's nose off-spawn
      const dist = distanceBetween(predator.x, predator.y, prey.x, prey.y);
      if (dist < predR * 0.9) {
        predator.currentCapMillions += prey.currentCapMillions * 0.35;
        predator.eatCooldown = 5.5;
        eatenAiIndices.add(j);
        break;
      }
    }
  }
  if (eatenAiIndices.size > 0) {
    state.aiEntities = state.aiEntities.filter((_, idx) => !eatenAiIndices.has(idx));
  }

  // Player-vs-AI Collisions
  const toRemovePlayerEat: number[] = [];
  for (let i = 0; i < state.aiEntities.length; i++) {
    const ai = state.aiEntities[i]!;
    const aiRadius = computeWorldRadius(ai.currentCapMillions);
    const dist = distanceBetween(player.x, player.y, ai.x, ai.y);
    const overlapThreshold = playerRadius + aiRadius * 0.78;

    if (dist >= overlapThreshold) {
      continue;
    }

    if (player.marketCapMillions > ai.currentCapMillions) {
      // ACQUIRED!
      const nextCombo = player.comboTimer > 0 ? player.comboCount + 1 : 1;
      player.comboCount = nextCombo;
      player.peakCombo = Math.max(player.peakCombo, nextCombo);
      player.comboTimer = 4.2;
      player.chompFlashTimer = 0.28;

      const gain = computeAcquisitionGain(ai.currentCapMillions, nextCombo);
      player.marketCapMillions += gain;
      if (player.marketCapMillions > player.peakMarketCapMillions) {
        player.peakMarketCapMillions = player.marketCapMillions;
      }

      const token: TailToken = {
        id: nextId(state, "tok"),
        companyId: ai.company.id,
        name: ai.company.name,
        category: ai.company.category,
        accentColor: ai.company.accentColor,
        valuationMillions: ai.currentCapMillions,
        isRealPanwDeal: ai.company.isRealPanwDeal,
        panwSlug: ai.company.panwSlug,
        dealYear: ai.company.dealYear,
        rebrandTarget: ai.company.rebrandTarget,
      };
      player.acquiredTokens.push(token);
      if (player.acquiredTokens.length > 200) {
        player.acquiredTokens.shift();
      }
      player.totalDealsClosed += 1;
      if (ai.company.isRealPanwDeal && ai.company.panwSlug) {
        if (!state.uniquePanwSlugsAcquired.includes(ai.company.panwSlug)) {
          state.uniquePanwSlugsAcquired.push(ai.company.panwSlug);
        }
        player.realPanwDealsClosed = state.uniquePanwSlugsAcquired.length;
      }
      if (!player.biggestDeal || token.valuationMillions > player.biggestDeal.valuationMillions) {
        player.biggestDeal = token;
      }

      if (ai.company.isBoss && !state.acquiredBossIds.includes(ai.company.id)) {
        state.acquiredBossIds.push(ai.company.id);
      }

      player.dealsSinceStrikeHeal += 1;
      if (player.dealsSinceStrikeHeal >= DEALS_PER_STRIKE_HEAL && player.strikesRemaining < MAX_STRIKES) {
        player.strikesRemaining += 1;
        player.dealsSinceStrikeHeal = 0;
        addFloatingText(
          state,
          player.x,
          player.y - playerRadius - 48,
          "+1 BOARD SHIELD RESTORED",
          "#22C55E",
          undefined,
          1.6,
        );
      }

      const isMega = ai.currentCapMillions >= 1_000 || ai.company.isBoss;
      const mult = computeComboMultiplier(nextCombo);
      const comboSuffix = nextCombo >= 2 ? ` (${mult.toFixed(2).replace(/\.00$/, "")}×)` : "";
      addFloatingText(
        state,
        ai.x,
        ai.y - aiRadius - 10,
        `+${formatMarketCap(gain)}${comboSuffix}`,
        isMega ? "#F59E0B" : "#22C55E",
        `${ai.company.name} → ${ai.company.rebrandTarget}`,
        isMega ? 1.85 : 1.35,
      );
      emitBurst(state, ai.x, ai.y, ai.company.accentColor, isMega ? 26 : 16, isMega ? 1.25 : 0.95);
      state.screenShakeTimer = isMega ? 0.24 : 0.1;
      state.screenShakeIntensity = isMega ? 6 : 2.5;

      const tickerText = ai.company.isRealPanwDeal
        ? `REAL PALO ALTO DEAL (${ai.company.dealYear}): Acquired ${ai.company.name} (${formatMarketCap(ai.currentCapMillions)}) → Rebranded to ${ai.company.rebrandTarget}`
        : `ACQUIRED: ${ai.company.name} (${formatMarketCap(ai.currentCapMillions)}) → Rebranded to ${ai.company.rebrandTarget}`;
      pushTicker(state, "deal", tickerText, ai.company.accentColor);

      events.acquiredDeal = {
        companyName: ai.company.name,
        isMega,
        isBoss: ai.company.isBoss,
      };
      toRemovePlayerEat.push(i);

      // Check market cap milestones
      for (const milestone of MILESTONES_MILLIONS) {
        if (player.marketCapMillions >= milestone && !state.hitMilestones.includes(milestone)) {
          state.hitMilestones.push(milestone);
          const label =
            milestone === 411_300
              ? "ECLIPSED REAL PALO ALTO NETWORKS ($411.3B)!"
              : `${formatMarketCap(milestone)} MARKET CAP MILESTONE!`;
          pushTicker(state, "milestone", label, "#FA582D");
          addFloatingText(state, player.x, player.y - playerRadius - 72, label, "#FA582D", undefined, 2.0);
        }
      }

      // Check Endless Platformization win condition (acquired both Alphabet and Microsoft)
      if (
        state.mode === "endless" &&
        state.acquiredBossIds.includes("alphabet") &&
        state.acquiredBossIds.includes("microsoft")
      ) {
        state.status = "victory";
        state.endReason = "TOTAL GLOBAL PLATFORMIZATION ACHIEVED — Even Big Tech was rebranded to Cortex!";
        events.gameEnded = "victory";
      }
    } else if (player.invulnerableTimer <= 0) {
      // LARGER RIVAL / BOSS COLLISION!
      const dx = player.x - ai.x;
      const dy = player.y - ai.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      // Push player away clearly
      const pushMag = Math.max(460, baseSpeed * 2.1);
      player.vx = nx * pushMag;
      player.vy = ny * pushMag;
      player.x = clamp(
        player.x + nx * (overlapThreshold - dist + 28),
        playerPad,
        ARENA_SIZE - playerPad,
      );
      player.y = clamp(
        player.y + ny * (overlapThreshold - dist + 28),
        playerPad,
        ARENA_SIZE - playerPad,
      );

      if (player.shieldTimer > 0) {
        player.shieldTimer = 0;
        player.invulnerableTimer = 1.25;
        state.screenShakeTimer = 0.2;
        state.screenShakeIntensity = 5;
        emitBurst(state, player.x, player.y, "#22C55E", 16, 1.0);
        addFloatingText(
          state,
          player.x,
          player.y - playerRadius - 22,
          "ANTITRUST SHIELD BLOCKED!",
          "#22C55E",
        );
        pushTicker(
          state,
          "powerup",
          `Shield blocked hostile bid from ${ai.company.name}!`,
          "#22C55E",
        );
        events.shieldBlocked = true;
      } else {
        player.invulnerableTimer = 1.35;
        player.comboCount = 0;
        player.comboTimer = 0;
        state.screenShakeTimer = 0.34;
        state.screenShakeIntensity = 9;

        const loss = Math.min(player.marketCapMillions - 25, player.marketCapMillions * 0.18);
        const actualLoss = Math.max(0, loss);
        player.marketCapMillions = Math.max(25, player.marketCapMillions - actualLoss);
        player.strikesRemaining = Math.max(0, player.strikesRemaining - 1);

        // Shed up to 2 recent tail tokens as collectible spin-off orbs
        const shedCount = Math.min(2, player.acquiredTokens.length);
        for (let s = 0; s < shedCount; s++) {
          const popped = player.acquiredTokens.pop();
          if (popped && state.pellets.length < 200) {
            const spAngle = Math.random() * Math.PI * 2;
            const spDist = playerRadius + randomRange(40, 110);
            state.pellets.push(
              spawnPellet(
                state,
                clamp(player.x + Math.cos(spAngle) * spDist, 80, ARENA_SIZE - 80),
                clamp(player.y + Math.sin(spAngle) * spDist, 80, ARENA_SIZE - 80),
                Math.max(4, actualLoss * 0.28),
                true,
              ),
            );
          }
        }

        emitBurst(state, player.x, player.y, "#EF4444", 22, 1.15);
        addFloatingText(
          state,
          player.x,
          player.y - playerRadius - 24,
          `HOSTILE BID -${formatMarketCap(actualLoss)}`,
          "#EF4444",
          `Blocked by ${ai.company.name}`,
          1.6,
        );
        pushTicker(
          state,
          "penalty",
          `ANTITRUST HIT: ${ai.company.name} (${formatMarketCap(ai.currentCapMillions)}) bounced your bid (-${formatMarketCap(actualLoss)})!`,
          "#EF4444",
        );
        events.bouncePenalty = true;

        if (player.strikesRemaining <= 0) {
          state.status = "gameover";
          state.endReason = `Hostile Takeover by ${ai.company.name} — Board Ousted You!`;
          events.gameEnded = "gameover";
          break;
        }
      }
    }
  }

  if (toRemovePlayerEat.length > 0) {
    const removeSet = new Set(toRemovePlayerEat);
    state.aiEntities = state.aiEntities.filter((_, idx) => !removeSet.has(idx));
  }

  // Keep arena populated around the player's current tier window
  while (state.aiEntities.length < TARGET_AI_COUNT) {
    const bucket = chooseSpawnBucket(state.aiEntities, player.marketCapMillions);
    state.aiEntities.push(spawnAiEntity(state, bucket));
  }

  // Cull any AI entities that drifted wildly below 0.04× of player cap once player scales large
  if (state.aiEntities.length > TARGET_AI_COUNT + 2) {
    state.aiEntities = state.aiEntities.slice(0, TARGET_AI_COUNT + 2);
  }

  // Update floating popups & particles
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i]!;
    ft.ttl -= dt;
    ft.y -= 36 * dt / Math.max(0.25, state.cameraZoom);
    if (ft.ttl <= 0) {
      state.floatingTexts.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i]!;
    pt.ttl -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.94;
    pt.vy *= 0.94;
    if (pt.ttl <= 0) {
      state.particles.splice(i, 1);
    }
  }

  // Smooth camera tracking + logarithmic zoom-out
  const lookAheadX = player.x + Math.cos(player.heading) * (playerRadius * 0.55);
  const lookAheadY = player.y + Math.sin(player.heading) * (playerRadius * 0.55);
  const camBlend = clamp(dt * 6.5, 0, 1);
  state.cameraX = lerp(state.cameraX, lookAheadX, camBlend);
  state.cameraY = lerp(state.cameraY, lookAheadY, camBlend);

  const desiredZoom = computeTargetZoom(player.marketCapMillions, viewportMinDim);
  state.cameraZoom = lerp(state.cameraZoom, desiredZoom, clamp(dt * 3.8, 0, 1));

  return events;
}

export function buildHudSnapshot(state: GameState): HudSnapshot {
  const player = state.player;
  const entries: LeaderboardEntry[] = [
    {
      id: "player",
      name: "Palo Alto Networks",
      capMillions: player.marketCapMillions,
      isPlayer: true,
      isBoss: false,
      isRealPanwDeal: false,
      rank: 1,
    },
    ...state.aiEntities.map((ai) => ({
      id: ai.uid,
      name: ai.company.name,
      capMillions: ai.currentCapMillions,
      isPlayer: false,
      isBoss: ai.company.isBoss,
      isRealPanwDeal: ai.company.isRealPanwDeal,
      rank: 0,
    })),
  ];

  entries.sort((a, b) => b.capMillions - a.capMillions);
  entries.forEach((e, idx) => {
    e.rank = idx + 1;
  });

  const playerEntry = entries.find((e) => e.isPlayer);
  const nextBoss =
    BOSS_COMPANIES.find(
      (b) => b.valuationMillions > player.marketCapMillions && !state.acquiredBossIds.includes(b.id),
    ) ?? null;

  return {
    mode: state.mode,
    status: state.status,
    marketCapMillions: player.marketCapMillions,
    peakMarketCapMillions: player.peakMarketCapMillions,
    dealsClosed: player.totalDealsClosed,
    realPanwDealsClosed: state.uniquePanwSlugsAcquired.length,
    strikesRemaining: player.strikesRemaining,
    dealsSinceStrikeHeal: player.dealsSinceStrikeHeal,
    timeRemaining: state.timeRemaining,
    stamina: player.stamina,
    isBoosting: player.isBoosting,
    comboCount: player.comboCount,
    peakCombo: player.peakCombo,
    magnetTimer: player.magnetTimer,
    surgeTimer: player.surgeTimer,
    shieldTimer: player.shieldTimer,
    leaderboard: entries.slice(0, 5),
    playerRank: playerEntry?.rank ?? 1,
    nextBossName: nextBoss?.name ?? null,
    nextBossCapMillions: nextBoss?.valuationMillions ?? null,
    latestTicker: state.latestTicker,
    endReason: state.endReason,
    acquiredTokens: [...player.acquiredTokens],
    biggestDeal: player.biggestDeal,
  };
}

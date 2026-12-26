import type { MarketCompany } from "@boughtbypalo/data";

export type GameMode = "timed" | "endless";
export type GameStatus = "menu" | "playing" | "paused" | "gameover" | "victory";
export type PowerUpType = "magnet" | "surge" | "shield";

export interface TailToken {
  id: string;
  companyId: string;
  name: string;
  category: string;
  accentColor: string;
  valuationMillions: number;
  isRealPanwDeal: boolean;
  panwSlug?: string;
  dealYear?: number;
  rebrandTarget: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  marketCapMillions: number;
  peakMarketCapMillions: number;
  mouthPhase: number;
  chompFlashTimer: number;
  stamina: number;
  isBoosting: boolean;
  strikesRemaining: number;
  dealsSinceStrikeHeal: number;
  invulnerableTimer: number;
  magnetTimer: number;
  surgeTimer: number;
  shieldTimer: number;
  comboCount: number;
  peakCombo: number;
  comboTimer: number;
  pathHistory: Point2D[];
  acquiredTokens: TailToken[];
  totalDealsClosed: number;
  realPanwDealsClosed: number;
  biggestDeal: TailToken | null;
}

export type AiMode = "wander" | "flee" | "hunt";

export interface AiEntity {
  uid: string;
  company: MarketCompany;
  x: number;
  y: number;
  heading: number;
  speed: number;
  currentCapMillions: number;
  aiMode: AiMode;
  mouthPhase: number;
  wanderTurnTimer: number;
  alertTimer: number;
  eatCooldown: number;
}

export interface RevenuePellet {
  id: string;
  x: number;
  y: number;
  valueMillions: number;
  color: string;
  pulsePhase: number;
  isSpinoff?: boolean;
}

export interface PowerUpItem {
  id: string;
  type: PowerUpType;
  x: number;
  y: number;
  pulsePhase: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface InputState {
  targetAngle: number | null;
  boostRequested: boolean;
  joystickActive: boolean;
  joyOriginX: number;
  joyOriginY: number;
  joyCurrentX: number;
  joyCurrentY: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  capMillions: number;
  isPlayer: boolean;
  isBoss: boolean;
  isRealPanwDeal: boolean;
  rank: number;
}

export interface TickerMessage {
  id: number;
  kind: "deal" | "alert" | "penalty" | "powerup" | "milestone";
  text: string;
  accent?: string;
}

export interface GameState {
  mode: GameMode;
  status: GameStatus;
  elapsedTime: number;
  timeRemaining: number;
  bossWaveTriggered: boolean;
  hitMilestones: number[];
  acquiredBossIds: string[];
  uniquePanwSlugsAcquired: string[];
  player: PlayerState;
  aiEntities: AiEntity[];
  pellets: RevenuePellet[];
  powerUps: PowerUpItem[];
  powerUpRespawnTimer: number;
  floatingTexts: FloatingText[];
  particles: Particle[];
  cameraX: number;
  cameraY: number;
  cameraZoom: number;
  screenShakeTimer: number;
  screenShakeIntensity: number;
  latestTicker: TickerMessage | null;
  endReason: string | null;
  nextUid: number;
}

export interface HudSnapshot {
  mode: GameMode;
  status: GameStatus;
  marketCapMillions: number;
  peakMarketCapMillions: number;
  dealsClosed: number;
  realPanwDealsClosed: number;
  strikesRemaining: number;
  dealsSinceStrikeHeal: number;
  timeRemaining: number;
  stamina: number;
  isBoosting: boolean;
  comboCount: number;
  peakCombo: number;
  magnetTimer: number;
  surgeTimer: number;
  shieldTimer: number;
  leaderboard: LeaderboardEntry[];
  playerRank: number;
  nextBossName: string | null;
  nextBossCapMillions: number | null;
  latestTicker: TickerMessage | null;
  endReason: string | null;
  acquiredTokens: TailToken[];
  biggestDeal: TailToken | null;
}

export interface StepEvents {
  acquiredDeal: { companyName: string; isMega: boolean; isBoss: boolean } | null;
  bouncePenalty: boolean;
  shieldBlocked: boolean;
  powerUpCollected: PowerUpType | null;
  bossAlert: boolean;
  gameEnded: "gameover" | "victory" | null;
}

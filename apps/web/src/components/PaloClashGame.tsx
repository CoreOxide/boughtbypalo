import { useCallback, useEffect, useRef, useState } from "react";
import NumberFlow from "@number-flow/react";
import confetti from "canvas-confetti";
import {
  Check,
  Copy,
  ExternalLink,
  Flame,
  Magnet,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { formatMarketCap } from "@boughtbypalo/data";
import { gameAudio } from "../lib/palo-clash/audio";
import {
  buildHudSnapshot,
  createInitialGameState,
  stepGame,
  stepMenuPreview,
} from "../lib/palo-clash/engine";
import {
  DEALS_PER_STRIKE_HEAL,
  MAX_STRIKES,
  TIMED_ROUND_SECONDS,
  computeComboMultiplier,
} from "../lib/palo-clash/math";
import { renderGame } from "../lib/palo-clash/renderer";
import type { GameMode, GameState, HudSnapshot, InputState } from "../lib/palo-clash/types";

const BEST_CAP_STORAGE_KEY = "palo-clash-best-cap-m";

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds)) return "ENDLESS";
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function splitCapForFlow(millions: number): { value: number; suffix: string; decimals: number } {
  if (millions >= 1_000_000) {
    return { value: Number((millions / 1_000_000).toFixed(2)), suffix: "T", decimals: 2 };
  }
  if (millions >= 1_000) {
    const decimals = millions >= 100_000 ? 1 : 2;
    return { value: Number((millions / 1_000).toFixed(decimals)), suffix: "B", decimals };
  }
  return { value: Math.round(millions), suffix: "M", decimals: 0 };
}

function readStoredBestCap(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(BEST_CAP_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 1e12 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveStoredBestCap(millions: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BEST_CAP_STORAGE_KEY, String(Math.round(millions)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function fireCelebrationConfetti(): void {
  try {
    void confetti({
      particleCount: 85,
      spread: 85,
      origin: { x: 0.5, y: 0.42 },
      colors: ["#FA582D", "#F59E0B", "#22C55E", "#FFFFFF"],
    });
  } catch {
    // Ignore in constrained headless contexts
  }
}

export function PaloClashGame() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<GameState>(createInitialGameState("timed", "menu"));
  const inputRef = useRef<InputState>({
    targetAngle: null,
    boostRequested: false,
    joystickActive: false,
    joyOriginX: 0,
    joyOriginY: 0,
    joyCurrentX: 0,
    joyCurrentY: 0,
  });
  const keysRef = useRef<Set<string>>(new Set());
  const mouseActiveRef = useRef(false);
  const mousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchBoostRef = useRef(false);
  const mouseBoostRef = useRef(false);
  const joyPointerIdRef = useRef<number | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 960, h: 580 });
  const hudSyncAccumRef = useRef(0);

  const [selectedMode, setSelectedMode] = useState<GameMode>("timed");
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bestCapMillions, setBestCapMillions] = useState(0);
  const [newRecord, setNewRecord] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(stateRef.current));

  useEffect(() => {
    setBestCapMillions(readStoredBestCap());
  }, []);

  const syncHudNow = useCallback(() => {
    setHud(buildHudSnapshot(stateRef.current));
  }, []);

  const startGame = useCallback(
    (mode: GameMode) => {
      gameAudio.unlock();
      setSelectedMode(mode);
      setNewRecord(false);
      setCopiedReport(false);
      keysRef.current.clear();
      mouseBoostRef.current = false;
      touchBoostRef.current = false;
      inputRef.current = {
        targetAngle: null,
        boostRequested: false,
        joystickActive: false,
        joyOriginX: 0,
        joyOriginY: 0,
        joyCurrentX: 0,
        joyCurrentY: 0,
      };
      stateRef.current = createInitialGameState(mode, "playing");
      syncHudNow();
      canvasRef.current?.focus();
    },
    [syncHudNow],
  );

  const selectModeOnMenu = useCallback(
    (mode: GameMode) => {
      setSelectedMode(mode);
      if (stateRef.current.status === "menu") {
        stateRef.current = createInitialGameState(mode, "menu");
        syncHudNow();
      }
    },
    [syncHudNow],
  );

  const togglePause = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status === "playing") {
      cur.status = "paused";
      syncHudNow();
    } else if (cur.status === "paused") {
      cur.status = "playing";
      syncHudNow();
    }
  }, [syncHudNow]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      gameAudio.setMuted(next);
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el || typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be unsupported in embedded frames
    }
  }, []);

  const handleContinueEndless = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status === "victory" && cur.mode === "endless") {
      // Remove alphabet+microsoft win retrigger by clearing boss flag requirement once continued
      cur.acquiredBossIds = cur.acquiredBossIds.filter(
        (id) => id !== "alphabet" && id !== "microsoft",
      );
      cur.status = "playing";
      cur.endReason = null;
      syncHudNow();
    }
  }, [syncHudNow]);

  const handleCopyReport = useCallback(async () => {
    const snap = buildHudSnapshot(stateRef.current);
    const topDeals = [...snap.acquiredTokens]
      .sort((a, b) => b.valuationMillions - a.valuationMillions)
      .slice(0, 4)
      .map((d) => `${d.name} (${formatMarketCap(d.valuationMillions)})`)
      .join(", ");
    const report = [
      `Palo Alto M&A Pac-Clash — boughtbypalo.com/play`,
      `Mode: ${snap.mode === "timed" ? "Fiscal Quarter Blitz (2:00)" : "Endless Platformization"}`,
      `Peak Market Cap: ${formatMarketCap(snap.peakMarketCapMillions)} | Final: ${formatMarketCap(snap.marketCapMillions)}`,
      `Companies Platformized: ${snap.dealsClosed} | Real Palo Alto Deals: ${snap.realPanwDealsClosed}/33 | Peak Combo: ${snap.peakCombo}×`,
      topDeals ? `Biggest Buys: ${topDeals}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(report);
    } catch {
      // Clipboard unavailable in insecure contexts
    }
    setCopiedReport(true);
    window.setTimeout(() => setCopiedReport(false), 2000);
  }, []);

  // Fullscreen state listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keyboard listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const curStatus = stateRef.current.status;
      if (
        curStatus === "playing" &&
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)
      ) {
        e.preventDefault();
      }
      if ((code === "KeyP" || code === "Escape") && (curStatus === "playing" || curStatus === "paused")) {
        e.preventDefault();
        togglePause();
        return;
      }
      keysRef.current.add(code);
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        mouseActiveRef.current = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const onBlur = () => {
      keysRef.current.clear();
      mouseBoostRef.current = false;
      touchBoostRef.current = false;
    };

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause]);

  // Canvas resize observer & main 60 FPS loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, Math.round(rect.width));
      const h = Math.max(360, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { w, h };
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const state = stateRef.current;
      const input = inputRef.current;
      const { w, h } = sizeRef.current;
      const viewportMin = Math.min(w, h);

      // Combine keyboard, mouse pointer, and touch joystick inputs
      const keys = keysRef.current;
      let kx = 0;
      let ky = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) ky -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) ky += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) kx -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) kx += 1;

      if (input.joystickActive) {
        const dx = input.joyCurrentX - input.joyOriginX;
        const dy = input.joyCurrentY - input.joyOriginY;
        if (Math.hypot(dx, dy) > 8) {
          input.targetAngle = Math.atan2(dy, dx);
        }
      } else if (kx !== 0 || ky !== 0) {
        input.targetAngle = Math.atan2(ky, kx);
      } else if (mouseActiveRef.current) {
        const dx = mousePosRef.current.x - w / 2;
        const dy = mousePosRef.current.y - h / 2;
        if (Math.hypot(dx, dy) > 16) {
          input.targetAngle = Math.atan2(dy, dx);
        }
      }

      input.boostRequested =
        keys.has("Space") ||
        keys.has("ShiftLeft") ||
        keys.has("ShiftRight") ||
        mouseBoostRef.current ||
        touchBoostRef.current;

      if (state.status === "menu") {
        stepMenuPreview(state, dt, viewportMin);
      } else if (state.status === "playing") {
        const ev = stepGame(state, input, dt, viewportMin);
        if (ev.acquiredDeal) {
          if (ev.acquiredDeal.isMega || ev.acquiredDeal.isBoss) {
            gameAudio.playMegaDeal();
          } else {
            gameAudio.playChomp(state.player.comboCount);
          }
        }
        if (ev.powerUpCollected) gameAudio.playPowerUp();
        if (ev.shieldBlocked) gameAudio.playShieldBlock();
        if (ev.bouncePenalty) gameAudio.playBouncePenalty();
        if (ev.bossAlert) gameAudio.playBossAlert();

        const highEvent =
          ev.acquiredDeal ||
          ev.powerUpCollected ||
          ev.shieldBlocked ||
          ev.bouncePenalty ||
          ev.bossAlert ||
          ev.gameEnded;

        if (ev.gameEnded) {
          const prevBest = readStoredBestCap();
          if (state.player.peakMarketCapMillions > prevBest) {
            saveStoredBestCap(state.player.peakMarketCapMillions);
            setBestCapMillions(state.player.peakMarketCapMillions);
            setNewRecord(true);
            fireCelebrationConfetti();
          }
          if (ev.gameEnded === "victory") {
            gameAudio.playVictory();
            fireCelebrationConfetti();
          } else {
            gameAudio.playGameOver();
          }
        }

        hudSyncAccumRef.current += dt;
        if (highEvent || hudSyncAccumRef.current >= 0.066) {
          hudSyncAccumRef.current = 0;
          setHud(buildHudSnapshot(state));
        }
      }

      renderGame(ctx, state, input, w, h);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Pointer handlers on canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stateRef.current.status !== "playing") return;
    gameAudio.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (e.pointerType === "touch") {
      joyPointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      inputRef.current.joystickActive = true;
      inputRef.current.joyOriginX = x;
      inputRef.current.joyOriginY = y;
      inputRef.current.joyCurrentX = x;
      inputRef.current.joyCurrentY = y;
    } else if (e.button === 0) {
      mousePosRef.current = { x, y };
      mouseActiveRef.current = true;
      mouseBoostRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stateRef.current.status !== "playing") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (e.pointerType === "touch" && joyPointerIdRef.current === e.pointerId) {
      inputRef.current.joyCurrentX = x;
      inputRef.current.joyCurrentY = y;
    } else if (e.pointerType !== "touch") {
      mousePosRef.current = { x, y };
      mouseActiveRef.current = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && joyPointerIdRef.current === e.pointerId) {
      joyPointerIdRef.current = null;
      inputRef.current.joystickActive = false;
    } else if (e.pointerType !== "touch") {
      mouseBoostRef.current = false;
    }
  };

  const capFlow = splitCapForFlow(hud.marketCapMillions);
  const tickerBg =
    hud.latestTicker?.kind === "deal"
      ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[var(--fg)]"
      : hud.latestTicker?.kind === "penalty"
        ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[var(--fg)]"
        : hud.latestTicker?.kind === "powerup"
          ? "border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[var(--fg)]"
          : "border-[#FA582D]/40 bg-[#FA582D]/10 text-[var(--fg)]";

  return (
    <div
      ref={containerRef}
      className={`flex flex-col overflow-hidden rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] shadow-lg ${
        isFullscreen ? "h-screen w-screen rounded-none border-0" : ""
      }`}
    >
      {/* Top Telemetry & Controls HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--content)] px-3 py-2 sm:px-4 sm:py-2.5">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          {/* Live Market Cap */}
          <div className="min-w-[104px]">
            <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Palo Alto Cap
            </div>
            <div className="font-mono-tabular text-lg font-black leading-tight text-[#FA582D] sm:text-xl">
              $<NumberFlow value={capFlow.value} format={{ maximumFractionDigits: capFlow.decimals }} />
              {capFlow.suffix}
            </div>
          </div>

          {/* Deals Closed */}
          <div>
            <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Deals
            </div>
            <div className="font-mono-tabular text-lg font-bold leading-tight text-[var(--fg)] sm:text-xl">
              <NumberFlow value={hud.dealsClosed} />
              {hud.comboCount >= 2 && (
                <span className="ml-1.5 rounded bg-[#F59E0B] px-1.5 py-0.5 text-[10px] font-black text-[#18181b] align-middle">
                  {computeComboMultiplier(hud.comboCount).toFixed(2).replace(/\.00$/, "")}×
                </span>
              )}
            </div>
          </div>

          {/* Real Palo Alto Acquisitions */}
          <div>
            <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#FA582D]">
              Real Palo Deals
            </div>
            <div className="font-mono-tabular text-lg font-bold leading-tight text-[var(--fg)] sm:text-xl">
              <span className="text-[#FA582D]"><NumberFlow value={hud.realPanwDealsClosed} /></span>
              <span className="text-xs font-semibold text-[var(--muted)]">/33</span>
            </div>
          </div>

          {/* Board Strikes / Shields */}
          <div>
            <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Board Trust
            </div>
            <div className="flex items-center gap-1 pt-0.5" aria-label={`${hud.strikesRemaining} of ${MAX_STRIKES} board shields remaining`}>
              {Array.from({ length: MAX_STRIKES }).map((_, idx) => {
                const active = idx < hud.strikesRemaining;
                return (
                  <Shield
                    key={idx}
                    className={`h-4 w-4 sm:h-5 sm:w-5 transition ${
                      active ? "fill-[#FA582D] text-[#FA582D]" : "text-[var(--muted)]/40"
                    }`}
                  />
                );
              })}
              {hud.strikesRemaining < MAX_STRIKES && (
                <span className="ml-1 font-mono-tabular text-[10px] text-[var(--muted)]">
                  ({hud.dealsSinceStrikeHeal}/{DEALS_PER_STRIKE_HEAL})
                </span>
              )}
            </div>
          </div>

          {/* Timer / Mode */}
          <div>
            <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {hud.mode === "timed" ? "Quarter Clock" : "Next Boss"}
            </div>
            {hud.mode === "timed" ? (
              <div
                className={`font-mono-tabular text-lg font-black leading-tight sm:text-xl ${
                  hud.timeRemaining <= 30 && hud.status === "playing"
                    ? "text-[#EF4444]"
                    : "text-[var(--fg)]"
                }`}
              >
                {formatClock(hud.timeRemaining)}
              </div>
            ) : (
              <div className="font-mono-tabular text-xs font-bold leading-snug text-[var(--fg)] sm:text-sm">
                {hud.nextBossName
                  ? `${hud.nextBossName} (${formatMarketCap(hud.nextBossCapMillions ?? 0)})`
                  : "All Bosses Acquired!"}
              </div>
            )}
          </div>
        </div>

        {/* Stamina + Active Power-ups + Buttons */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Active Power-up Chips */}
          <div className="hidden items-center gap-1.5 md:flex">
            {hud.magnetTimer > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[#06B6D4]/50 bg-[#06B6D4]/15 px-2 py-0.5 font-mono-tabular text-xs font-bold text-[#06B6D4]">
                <Magnet className="h-3 w-3" /> {Math.ceil(hud.magnetTimer)}s
              </span>
            )}
            {hud.surgeTimer > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-2 py-0.5 font-mono-tabular text-xs font-bold text-[#F59E0B]">
                <Flame className="h-3 w-3" /> {Math.ceil(hud.surgeTimer)}s
              </span>
            )}
            {hud.shieldTimer > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[#22C55E]/50 bg-[#22C55E]/15 px-2 py-0.5 font-mono-tabular text-xs font-bold text-[#22C55E]">
                <Shield className="h-3 w-3" /> {Math.ceil(hud.shieldTimer)}s
              </span>
            )}
          </div>

          {/* Deal Stamina */}
          <div className="hidden w-24 sm:block">
            <div className="flex items-center justify-between font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
              <span>Boost</span>
              <span>{Math.round(hud.stamina)}%</span>
            </div>
            <div className="mt-0.5 h-2 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--bg)]">
              <div
                className={`h-full transition-all duration-75 ${
                  hud.surgeTimer > 0 ? "bg-[#F59E0B]" : "bg-[#FA582D]"
                }`}
                style={{ width: `${Math.round(hud.stamina)}%` }}
              />
            </div>
          </div>

          <button
            id="pause-game-btn"
            type="button"
            onClick={togglePause}
            disabled={hud.status !== "playing" && hud.status !== "paused"}
            aria-label={hud.status === "paused" ? "Resume game" : "Pause game"}
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--fg)] transition hover:border-[#FA582D] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {hud.status === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>

          <button
            id="mute-game-btn"
            type="button"
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--fg)] transition hover:border-[#FA582D]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#FA582D]" />}
          </button>

          <button
            id="fullscreen-game-btn"
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--fg)] transition hover:border-[#FA582D]"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Interactive Canvas Arena */}
      <div
        className={`relative w-full select-none overflow-hidden bg-[#111115] ${
          isFullscreen ? "flex-1 min-h-0" : "h-[62vh] min-h-[430px] sm:h-[68vh] sm:min-h-[520px] max-h-[780px]"
        }`}
      >
        <canvas
          ref={canvasRef}
          id="palo-clash-canvas"
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="block h-full w-full cursor-crosshair touch-none focus:outline-none"
        />

        {/* Top-Right Live Arena Leaderboard */}
        {hud.status !== "menu" && (
          <div className="pointer-events-none absolute right-3 top-3 w-48 rounded-lg border border-[var(--border)] bg-[var(--surface)]/88 p-2.5 backdrop-blur-sm sm:w-56">
            <div className="mb-1.5 flex items-center justify-between font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              <span className="inline-flex items-center gap-1">
                <Trophy className="h-3 w-3 text-[#F59E0B]" /> Live Board
              </span>
              <span>Rank #{hud.playerRank}</span>
            </div>
            <ol className="space-y-1 font-mono-tabular text-[11px]">
              {hud.leaderboard.map((entry) => (
                <li
                  key={entry.id}
                  className={`flex items-center justify-between gap-2 rounded px-1.5 py-0.5 ${
                    entry.isPlayer
                      ? "bg-[#FA582D]/20 font-bold text-[#FA582D]"
                      : "text-[var(--fg)]"
                  }`}
                >
                  <span className="truncate">
                    #{entry.rank} {entry.isRealPanwDeal ? <span className="text-[#FA582D]">★ </span> : null}
                    {entry.name}
                  </span>
                  <span className="shrink-0 font-bold">{formatMarketCap(entry.capMillions)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Mobile/Compact Boost Thumb Button */}
        {hud.status === "playing" && (
          <button
            id="boost-btn"
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchBoostRef.current = true;
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              touchBoostRef.current = false;
            }}
            onPointerCancel={() => {
              touchBoostRef.current = false;
            }}
            onPointerLeave={() => {
              touchBoostRef.current = false;
            }}
            className="cursor-pointer absolute bottom-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-full border-2 border-[#FA582D] bg-[#FA582D]/90 px-4 py-2.5 font-mono-tabular text-xs font-black uppercase tracking-wider text-white shadow-lg transition active:scale-95"
          >
            <Zap className="h-4 w-4" />
            Boost
          </button>
        )}

        {/* Start Screen Overlay */}
        {hud.status === "menu" && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0f0f12]/72 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-lg space-y-5 rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-2xl sm:p-7">
              <div className="space-y-1.5">
                <div className="font-mono-tabular text-xs font-bold uppercase tracking-widest text-[#FA582D]">
                  90 Real Companies • All 33 Palo Alto Deals • $15M to $3.56T
                </div>
                <h2 className="text-2xl font-black uppercase tracking-tight text-[var(--fg)] sm:text-3xl">
                  Palo Alto M&amp;A Pac-Clash
                </h2>
                <p className="text-sm text-[var(--muted)]">
                  Steer <strong className="text-[#FA582D]">Palo Alto Networks</strong> with your live market cap on top. All <strong>33 real companies Palo Alto bought</strong> roam the arena marked{" "}
                  <strong className="text-[#FA582D]">★ Bought by Palo</strong> alongside 57 cybersecurity peers &amp; Mega-Cap Bosses.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-left">
                <button
                  id="mode-timed-btn"
                  type="button"
                  onClick={() => selectModeOnMenu("timed")}
                  className={`cursor-pointer rounded-lg border-2 p-3 transition ${
                    selectedMode === "timed"
                      ? "border-[#FA582D] bg-[#FA582D]/12"
                      : "border-[var(--border)] bg-[var(--content)] hover:border-[#FA582D]/50"
                  }`}
                >
                  <div className="font-mono-tabular text-xs font-black uppercase text-[var(--fg)]">
                    Quarter Blitz
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">
                    {formatClock(TIMED_ROUND_SECONDS)} timed round + final 30s boss wave
                  </div>
                </button>

                <button
                  id="mode-endless-btn"
                  type="button"
                  onClick={() => selectModeOnMenu("endless")}
                  className={`cursor-pointer rounded-lg border-2 p-3 transition ${
                    selectedMode === "endless"
                      ? "border-[#FA582D] bg-[#FA582D]/12"
                      : "border-[var(--border)] bg-[var(--content)] hover:border-[#FA582D]/50"
                  }`}
                >
                  <div className="font-mono-tabular text-xs font-black uppercase text-[var(--fg)]">
                    Endless Mode
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">
                    No clock — eat past $411B Palo Alto Networks to Alphabet ($3.56T)
                  </div>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 font-mono-tabular text-xs text-[var(--muted)]">
                <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1">
                  Mouse / WASD / Touch Joystick
                </span>
                <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1">
                  Hold Space / Click = Boost
                </span>
                {bestCapMillions > 0 && (
                  <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 py-1 font-bold text-[#F59E0B]">
                    Best: {formatMarketCap(bestCapMillions)}
                  </span>
                )}
              </div>

              <button
                id="start-game-btn"
                type="button"
                onClick={() => startGame(selectedMode)}
                className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#FA582D] px-6 py-3.5 text-base font-black uppercase tracking-wide text-white shadow-md transition hover:brightness-110 active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-current" />
                Launch M&amp;A Spree
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {hud.status === "paused" && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0f0f12]/72 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-sm space-y-4 rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-2xl">
              <h2 className="text-2xl font-black uppercase tracking-tight">Trading Halted</h2>
              <p className="text-sm text-[var(--muted)]">
                Current Cap: <strong className="font-mono-tabular text-[#FA582D]">{formatMarketCap(hud.marketCapMillions)}</strong> • {hud.dealsClosed} deals closed
              </p>
              <div className="grid gap-2">
                <button
                  id="resume-game-btn"
                  type="button"
                  onClick={togglePause}
                  className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-md bg-[#FA582D] px-4 py-2.5 text-sm font-bold text-white hover:brightness-110"
                >
                  <Play className="h-4 w-4 fill-current" /> Resume Session
                </button>
                <button
                  id="restart-from-pause-btn"
                  type="button"
                  onClick={() => startGame(hud.mode)}
                  className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border)] bg-[var(--content)] px-4 py-2.5 text-sm font-medium text-[var(--fg)] hover:border-[#FA582D]"
                >
                  <RotateCcw className="h-4 w-4" /> Restart Quarter
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Game Over / Victory Post-Run Autopsy */}
        {(hud.status === "gameover" || hud.status === "victory") && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0f0f12]/78 p-4 backdrop-blur-sm">
            <div className="flex max-h-[92%] w-full max-w-xl flex-col gap-4 overflow-hidden rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl sm:p-6">
              <div className="space-y-1 text-center">
                <div
                  className={`font-mono-tabular text-xs font-bold uppercase tracking-widest ${
                    hud.status === "victory" ? "text-[#22C55E]" : "text-[#EF4444]"
                  }`}
                >
                  {hud.status === "victory" ? "QUARTER CLOSED • VICTORY" : "HOSTILE TAKEOVER"}
                  {newRecord && " • NEW RECORD!"}
                </div>
                <h2 className="text-2xl font-black uppercase tracking-tight sm:text-3xl">
                  {hud.endReason ?? "Run Complete"}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono-tabular sm:grid-cols-5">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--content)] p-2.5 text-center">
                  <div className="text-[10px] uppercase text-[var(--muted)]">Peak Cap</div>
                  <div className="mt-0.5 text-lg font-black text-[#FA582D]">
                    {formatMarketCap(hud.peakMarketCapMillions)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--content)] p-2.5 text-center">
                  <div className="text-[10px] uppercase text-[var(--muted)]">Deals</div>
                  <div className="mt-0.5 text-lg font-black text-[var(--fg)]">{hud.dealsClosed}</div>
                </div>
                <div className="rounded-lg border border-[#FA582D]/40 bg-[#FA582D]/10 p-2.5 text-center">
                  <div className="text-[10px] uppercase text-[#FA582D]">Real Palo</div>
                  <div className="mt-0.5 text-lg font-black text-[#FA582D]">
                    {hud.realPanwDealsClosed}/33
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--content)] p-2.5 text-center">
                  <div className="text-[10px] uppercase text-[var(--muted)]">Peak Spree</div>
                  <div className="mt-0.5 text-lg font-black text-[#F59E0B]">{hud.peakCombo}×</div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--content)] p-2.5 text-center">
                  <div className="text-[10px] uppercase text-[var(--muted)]">Biggest Buy</div>
                  <div className="mt-0.5 truncate text-sm font-black text-[var(--fg)]">
                    {hud.biggestDeal ? hud.biggestDeal.name : "—"}
                  </div>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                <div className="border-b border-[var(--border)] px-3 py-2 font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Acquired Portfolio Ledger ({hud.acquiredTokens.length} retained • {hud.realPanwDealsClosed}/33 real Palo Alto deals)
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border)]/60 px-3">
                  {hud.acquiredTokens.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[var(--muted)]">
                      No acquisitions closed before the board intervened. Try scooping revenue orbs first!
                    </div>
                  ) : (
                    [...hud.acquiredTokens].reverse().map((tok) => (
                      <div key={tok.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-[var(--fg)]">
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: tok.accentColor }}
                            />
                            <span className="truncate">{tok.name}</span>
                            {tok.isRealPanwDeal && tok.panwSlug && (
                              <a
                                href={`/acquisitions/${tok.panwSlug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] font-semibold text-[#FA582D] hover:underline"
                              >
                                ★ Bought by Palo{tok.dealYear ? ` (${tok.dealYear})` : ""} <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                          <div className="truncate font-mono-tabular text-[10px] text-[var(--muted)]">
                            → Rebranded to {tok.rebrandTarget}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono-tabular font-bold text-[var(--fg)]">
                          {formatMarketCap(tok.valuationMillions)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  id="play-again-btn"
                  type="button"
                  onClick={() => startGame(hud.mode)}
                  className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-[#FA582D] px-4 py-2.5 text-sm font-black uppercase tracking-wide text-white hover:brightness-110"
                >
                  <RotateCcw className="h-4 w-4" />
                  Run Another Quarter
                </button>
                {hud.status === "victory" && hud.mode === "endless" && (
                  <button
                    id="continue-endless-btn"
                    type="button"
                    onClick={handleContinueEndless}
                    className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-md border border-[#22C55E] bg-[#22C55E]/15 px-4 py-2.5 text-sm font-bold text-[#22C55E] hover:bg-[#22C55E]/25"
                  >
                    Keep Eating
                  </button>
                )}
                <button
                  id="copy-run-btn"
                  type="button"
                  onClick={handleCopyReport}
                  className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--content)] px-4 py-2.5 text-sm font-bold text-[var(--fg)] hover:border-[#FA582D]"
                >
                  {copiedReport ? <Check className="h-4 w-4 text-[#22C55E]" /> : <Copy className="h-4 w-4" />}
                  {copiedReport ? "Copied!" : "Copy M&A Report"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Live Deal Ticker */}
      <div className={`border-t px-3 py-2 font-mono-tabular text-xs sm:px-4 ${tickerBg}`}>
        <span className="font-bold uppercase text-[#FA582D]">WIRE:</span>{" "}
        <span>{hud.latestTicker?.text ?? "Ready for platformization."}</span>
      </div>
    </div>
  );
}

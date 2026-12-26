import { useEffect, useRef, useState } from "react";
import NumberFlow from "@number-flow/react";
import confetti from "canvas-confetti";
import { Volume2, VolumeX, Zap } from "lucide-react";
import { SIMULATED_BREAKERS, type SiteStats } from "@boughtbypalo/data";

interface Props {
  initialStats: SiteStats;
}

let chimeCtx: AudioContext | null = null;

function playCashChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!chimeCtx || chimeCtx.state === "closed") {
      chimeCtx = new AudioCtx();
    }
    const ctx = chimeCtx;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [880, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.08, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.26);
    });
  } catch {
    // AudioContext blocked or unsupported
  }
}

export function SafetyBoardHero({ initialStats }: Props) {
  const [baseTs, setBaseTs] = useState<number>(() =>
    Date.parse(initialStats.latestDeal.announcedTimestampUtc),
  );
  const [elapsed, setElapsed] = useState({ days: initialStats.daysSinceLast, h: 0, m: 0, s: 0 });
  const [simCount, setSimCount] = useState(0);
  const [banner, setBanner] = useState<{ label: string; text: string }>({
    label: `Counter Reset (${initialStats.latestDeal.announcedDate}):`,
    text: `${initialStats.latestDeal.name} (${initialStats.latestDeal.hqCity}, ${initialStats.latestDeal.priceDisplay}) — ${initialStats.deals2026}th deal of 2026 & ${initialStats.dealsDec2026}th this month.`,
  });
  const [soundOn, setSoundOn] = useState(false);
  const simBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const tick = () => {
      const diff = Math.max(0, Date.now() - baseTs);
      const totalSec = Math.floor(diff / 1000);
      setElapsed({
        days: Math.floor(totalSec / 86400),
        h: Math.floor((totalSec % 86400) / 3600),
        m: Math.floor((totalSec % 3600) / 60),
        s: totalSec % 60,
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [baseTs]);

  const handleSimulate = () => {
    const fake = SIMULATED_BREAKERS[simCount % SIMULATED_BREAKERS.length]!;
    setSimCount((c) => c + 1);
    setBaseTs(Date.now());
    setBanner({
      label: "[SIMULATED BREAKING]:",
      text: `${fake.title} (${fake.price}) -> ${fake.brand} — ${fake.note}`,
    });
    if (soundOn) playCashChime();

    try {
      const rect = simBtnRef.current?.getBoundingClientRect();
      const origin = rect
        ? {
            x: (rect.left + rect.width / 2) / window.innerWidth,
            y: (rect.top + rect.height / 2) / window.innerHeight,
          }
        : { x: 0.5, y: 0.45 };
      const shapes =
        typeof confetti.shapeFromText === "function"
          ? [
              confetti.shapeFromText({ text: "💸", scalar: 1.8 }),
              confetti.shapeFromText({ text: "🛡️", scalar: 1.6 }),
            ]
          : undefined;
      void confetti({
        particleCount: 28,
        spread: 75,
        origin,
        colors: ["#FA582D", "#F59E0B", "#FFFFFF"],
        ...(shapes ? { shapes, scalar: 1.5 } : {}),
      });
    } catch {
      // Skip confetti in constrained headless contexts
    }
  };

  const hh = String(elapsed.h).padStart(2, "0");
  const mm = String(elapsed.m).padStart(2, "0");
  const ss = String(elapsed.s).padStart(2, "0");

  return (
    <section className="rounded-xl border-2 border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--content)] px-5 py-3">
        <div className="flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
          <span className="inline-block rounded bg-[#FA582D] px-2 py-0.5 font-bold text-white">
            WORKPLACE NOTICE
          </span>
          <span>Santa Clara &amp; Tel Aviv M&amp;A Facility</span>
        </div>
        <button
          type="button"
          onClick={() => setSoundOn((v) => !v)}
          aria-pressed={soundOn}
          className="cursor-pointer inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-mono-tabular text-[var(--muted)] hover:text-[var(--fg)]"
        >
          {soundOn ? <Volume2 className="h-3.5 w-3.5 text-[#FA582D]" /> : <VolumeX className="h-3.5 w-3.5" />}
          <span>{soundOn ? "Chime On" : "Chime Muted"}</span>
        </button>
      </div>

      <div className="space-y-6 p-6 text-center sm:p-8 lg:p-10">
        <h1 className="mx-auto max-w-3xl text-2xl font-black uppercase tracking-tight leading-tight sm:text-4xl">
          Days Since Palo Alto Networks Acquired a Startup
        </h1>

        <div className="flex flex-col items-center gap-4">
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5">
            <div className="flip-digit rounded-lg border-2 border-[var(--border)] bg-[var(--bg)] px-6 py-4 sm:px-9 sm:py-5">
              <div className="font-mono-tabular text-6xl font-black leading-none text-[#FA582D] sm:text-8xl">
                <NumberFlow value={elapsed.days} />
              </div>
              <div className="mt-2 font-mono-tabular text-xs uppercase tracking-widest text-[var(--muted)]">
                Days
              </div>
            </div>

            <div className="space-y-2 text-left">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5">
                <div className="font-mono-tabular text-xs uppercase tracking-wider text-[var(--muted)]">
                  Elapsed Since Last PR
                </div>
                <div className="font-mono-tabular text-2xl font-bold tracking-tight sm:text-3xl">
                  {hh}:{mm}:{ss}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-2 font-mono-tabular text-xs text-[var(--muted)]">
                Prev. streak:{" "}
                <strong className="text-[var(--fg)]">{initialStats.previousStreakDays} days</strong>{" "}
                (Dec 17 → Dec 23)
              </div>
            </div>
          </div>

          <div className="w-full max-w-3xl rounded-lg border border-[#FA582D]/40 bg-[#FA582D]/10 px-4 py-3 text-sm">
            <span className="font-mono-tabular font-bold uppercase text-[#FA582D]">{banner.label}</span>{" "}
            <span className="text-[var(--fg)]">{banner.text}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              ref={simBtnRef}
              type="button"
              onClick={handleSimulate}
              className="cursor-pointer inline-flex items-center gap-2 rounded-md bg-[#FA582D] px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 active:scale-[0.98]"
            >
              <Zap className="h-4 w-4" />
              Simulate Tomorrow&apos;s Acquisition
            </button>
            <a
              id="hero-play-game-link"
              href="/play"
              className="inline-flex items-center gap-2 rounded-md border-2 border-[#FA582D] bg-[var(--surface)] px-4 py-2.5 text-sm font-bold text-[#FA582D] transition hover:bg-[#FA582D] hover:text-white"
            >
              Play M&amp;A Pac-Clash →
            </a>
            <a
              href="#triage"
              className="rounded-md border border-[var(--border)] bg-[var(--content)] px-4 py-2.5 text-sm font-medium text-[var(--fg)] transition hover:bg-[var(--sidebar)]"
            >
              Will PANW Buy My Startup? ↓
            </a>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--content)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="border-r border-[var(--border)] p-4 text-center sm:p-5 lg:border-r-0">
          <div className="font-mono-tabular text-2xl font-black sm:text-3xl">
            <NumberFlow value={initialStats.totalDeals + simCount} />
          </div>
          <div className="mt-1 font-mono-tabular text-xs uppercase tracking-wider text-[var(--muted)]">
            Total Verified Deals
          </div>
        </div>
        <div className="p-4 text-center sm:p-5">
          <div className="font-mono-tabular text-2xl font-black sm:text-3xl">
            ${initialStats.headlineSpendBillions}B+
          </div>
          <div className="mt-1 font-mono-tabular text-xs uppercase tracking-wider text-[var(--muted)]">
            Headline Spend (2014–26)
          </div>
        </div>
        <div className="border-r border-[var(--border)] p-4 text-center sm:p-5 lg:border-r-0">
          <div className="font-mono-tabular text-2xl font-black sm:text-3xl">
            {initialStats.israelPct}%
          </div>
          <div className="mt-1 font-mono-tabular text-xs uppercase tracking-wider text-[var(--muted)]">
            Israeli-Founded ({initialStats.israelCount}/{initialStats.totalDeals})
          </div>
        </div>
        <div className="p-4 text-center sm:p-5">
          <div className="font-mono-tabular text-2xl font-black sm:text-3xl">
            <NumberFlow value={initialStats.deals2026 + simCount} />
          </div>
          <div className="mt-1 font-mono-tabular text-xs uppercase tracking-wider text-[var(--muted)]">
            Deals in 2026 (Record)
          </div>
        </div>
      </div>
    </section>
  );
}

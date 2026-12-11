"use client";

import { Play, SlidersHorizontal } from "lucide-react";

interface LandingScreenProps {
  onQuickStart: () => void;
  onDesignOrchestra: () => void;
}

export function LandingScreen({
  onQuickStart,
  onDesignOrchestra,
}: LandingScreenProps) {
  return (
    <main className="relative min-h-dvh w-full flex flex-col items-center justify-center px-6 py-12 overflow-hidden">
      {/* Subtle concert hall spotlight */}
      <div
        className="pointer-events-none absolute top-[-18%] left-1/2 -translate-x-1/2 w-[680px] h-[520px] rounded-full opacity-30 blur-[120px]"
        style={{
          background:
            "radial-gradient(circle, rgba(229,192,123,0.45) 0%, rgba(16,185,129,0.12) 45%, transparent 75%)",
        }}
      />

      <div className="relative z-10 max-w-xl w-full flex flex-col items-center text-center">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1 text-[11px] uppercase tracking-[0.22em] text-zinc-400">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" />
          Live Strudel.cc × OpenRouter
        </div>

        <h1 className="font-oswald text-6xl sm:text-7xl md:text-8xl font-bold uppercase tracking-tight text-white leading-[0.95] drop-shadow-[0_6px_30px_rgba(255,255,255,0.08)]">
          AGENT ORCHESTRA
        </h1>

        <p className="mt-5 max-w-md text-base sm:text-lg text-zinc-400 leading-relaxed font-normal">
          Every AI startup has a musical name. None of them actually make music.
        </p>

        <div className="mt-10 w-full max-w-xs flex flex-col gap-3.5">
          <button
            type="button"
            onClick={onQuickStart}
            className="group relative w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-zinc-100 text-zinc-950 px-6 py-4 text-sm sm:text-base font-semibold tracking-wide transition-all duration-200 hover:bg-white hover:scale-[1.015] active:scale-[0.985] shadow-[0_10px_40px_rgba(255,255,255,0.12)] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-zinc-950 transition-transform group-hover:translate-x-0.5" />
            <span>Quick Start (DEMO)</span>
          </button>

          <button
            type="button"
            onClick={onDesignOrchestra}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.04] text-zinc-200 px-6 py-4 text-sm sm:text-base font-medium tracking-wide transition-all duration-200 hover:bg-white/[0.09] hover:border-white/25 hover:text-white active:scale-[0.985] cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-zinc-400" />
            <span>Design your Orchestra</span>
          </button>
        </div>

        <p className="mt-10 text-xs text-zinc-600 tracking-wide">
          Allow camera &amp; mic in Quick Start to conduct with your voice.
        </p>
      </div>
    </main>
  );
}

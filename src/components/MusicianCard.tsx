"use client";

import { Code2 } from "lucide-react";
import { MusicianAgent } from "@/lib/orchestra";
import { BrandLogo } from "./BrandLogo";

interface MusicianCardProps {
  musician: MusicianAgent;
  isAudible: boolean;
  isDucked: boolean;
  queuedCue?: string;
  onToggle: (id: string) => void;
  onInspect: (musician: MusicianAgent) => void;
  className?: string;
}

export function MusicianCard({
  musician,
  isAudible,
  isDucked,
  queuedCue,
  onToggle,
  onInspect,
  className = "",
}: MusicianCardProps) {
  return (
    <div className={`group relative flex flex-col items-center ${className}`}>
      <div className="relative">
        {/* Compact icon-only smoothed border-radius card */}
        <button
          type="button"
          onClick={() => onToggle(musician.id)}
          title={`Toggle ${musician.modelName} (${musician.instrument})`}
          className={`relative w-[54px] h-[54px] sm:w-[70px] sm:h-[70px] md:w-[82px] md:h-[82px] rounded-[16px] sm:rounded-[20px] md:rounded-[22px] border transition-all duration-300 flex items-center justify-center p-2.5 sm:p-3.5 cursor-pointer overflow-hidden ${
            musician.solo
              ? "bg-zinc-900/95 border-amber-300/80 shadow-[0_0_24px_rgba(251,191,36,0.3)] scale-[1.05]"
              : isAudible
                ? "bg-zinc-900/90 border-white/25 shadow-[0_8px_24px_rgba(255,255,255,0.08)] hover:border-white/40"
                : "bg-zinc-950/85 border-white/10 opacity-45 hover:opacity-80 hover:border-white/20"
          }`}
        >
          {/* Subtle active ambient glow */}
          {isAudible && (
            <div
              className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
                isDucked ? "opacity-20" : "animate-stage-glow"
              }`}
              style={{
                background: `radial-gradient(circle at 50% 45%, ${musician.accentColor}30 0%, transparent 72%)`,
              }}
            />
          )}

          {/* Active / SOLO status dot */}
          <span className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2">
            {musician.solo ? (
              <span className="block rounded-full bg-amber-300 text-zinc-950 px-1 py-[1px] text-[7px] sm:text-[8px] font-bold uppercase tracking-wider leading-none">
                SOLO
              </span>
            ) : (
              <span
                className={`block h-1.5 w-1.5 rounded-full transition-colors ${
                  isAudible
                    ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                    : "bg-zinc-700"
                }`}
              />
            )}
          </span>

          {/* Smaller, crisp Brandfetch model logo */}
          <BrandLogo
            domain={musician.domain}
            provider={musician.provider}
            accentColor={musician.accentColor}
            className="relative z-10 w-6 h-6 sm:w-8 sm:h-8 md:w-9 md:h-9 transition-transform duration-300 group-hover:scale-105"
          />
        </button>

        {/* Discreet inspect Strudel code button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspect(musician);
          }}
          title={`View / edit ${musician.modelName} Strudel code`}
          className="absolute -top-1.5 -right-1.5 z-20 p-1 rounded-full bg-zinc-950/90 border border-white/10 text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-zinc-100 hover:border-white/25 transition-all cursor-pointer"
          aria-label={`Inspect ${musician.modelName} code`}
        >
          <Code2 className="w-3 h-3" />
        </button>
      </div>

      {/* Model name (smaller) + INSTRUMENT (larger uppercase) below card */}
      <div className="mt-1.5 text-center leading-tight select-none max-w-[72px] sm:max-w-[96px]">
        <p className="text-[9px] sm:text-[11px] font-medium text-zinc-400 tracking-wide truncate">
          {musician.modelName}
        </p>
        <p
          className={`mt-0.5 font-oswald text-[11px] sm:text-sm md:text-[15px] font-semibold uppercase tracking-[0.07em] transition-colors truncate ${
            isAudible ? "text-white" : "text-zinc-500"
          }`}
        >
          {musician.instrument}
        </p>
        {queuedCue && (
          <span className="mt-0.5 inline-block truncate max-w-full rounded-full bg-amber-400/15 border border-amber-300/30 px-1.5 py-[1px] text-[8px] font-mono text-amber-200">
            {queuedCue}
          </span>
        )}
      </div>
    </div>
  );
}

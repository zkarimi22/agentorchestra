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
    <div
      className={`group relative flex flex-col items-center ${className}`}
    >
      {/* Main icon-only smoothed border-radius card */}
      <button
        type="button"
        onClick={() => onToggle(musician.id)}
        title={`Toggle ${musician.modelName} (${musician.instrument})`}
        className={`relative w-full aspect-square max-w-[116px] sm:max-w-[144px] md:max-w-[156px] rounded-[24px] sm:rounded-[28px] border transition-all duration-300 flex items-center justify-center p-4 sm:p-6 cursor-pointer overflow-hidden ${
          musician.solo
            ? "bg-zinc-900/95 border-amber-300/80 shadow-[0_0_32px_rgba(251,191,36,0.28)] scale-[1.03]"
            : isAudible
              ? "bg-zinc-900/90 border-white/25 shadow-[0_12px_36px_rgba(255,255,255,0.08)] hover:border-white/40"
              : "bg-zinc-950/80 border-white/10 opacity-50 hover:opacity-80 hover:border-white/20"
        }`}
      >
        {/* Subtle active ambient glow */}
        {isAudible && (
          <div
            className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
              isDucked ? "opacity-20" : "animate-stage-glow"
            }`}
            style={{
              background: `radial-gradient(circle at 50% 45%, ${musician.accentColor}2b 0%, transparent 72%)`,
            }}
          />
        )}

        {/* Solo or active status dot */}
        <span className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 flex items-center gap-1">
          {musician.solo ? (
            <span className="rounded-full bg-amber-300 text-zinc-950 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
              SOLO
            </span>
          ) : (
            <span
              className={`h-2 w-2 rounded-full transition-colors ${
                isAudible
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                  : "bg-zinc-700"
              }`}
            />
          )}
        </span>

        {/* Brandfetch model icon */}
        <BrandLogo
          domain={musician.domain}
          provider={musician.provider}
          accentColor={musician.accentColor}
          className="relative z-10 w-11 h-11 sm:w-14 sm:h-14 md:w-16 md:h-16 transition-transform duration-300 group-hover:scale-105"
        />

        {/* Queued cue pill */}
        {queuedCue && (
          <span className="absolute bottom-2 inset-x-2 truncate rounded-full bg-amber-400/15 border border-amber-300/30 px-2 py-0.5 text-[9px] font-mono text-amber-200 text-center">
            {queuedCue}
          </span>
        )}
      </button>

      {/* Discreet inspect Strudel code button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onInspect(musician);
        }}
        title={`View / edit ${musician.modelName} Strudel code`}
        className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-20 p-1.5 rounded-full text-zinc-500 hover:text-zinc-100 hover:bg-white/10 transition-colors cursor-pointer"
        aria-label={`Inspect ${musician.modelName} code`}
      >
        <Code2 className="w-3.5 h-3.5" />
      </button>

      {/* Model name (smaller) + INSTRUMENT (larger uppercase) below card */}
      <div className="mt-2 sm:mt-2.5 text-center leading-tight select-none">
        <p className="text-[11px] sm:text-xs font-medium text-zinc-400 tracking-wide truncate max-w-[116px] sm:max-w-[152px]">
          {musician.modelName}
        </p>
        <p
          className={`mt-0.5 font-oswald text-sm sm:text-base md:text-lg font-semibold uppercase tracking-[0.08em] transition-colors ${
            isAudible ? "text-white" : "text-zinc-500"
          }`}
        >
          {musician.instrument}
        </p>
      </div>
    </div>
  );
}

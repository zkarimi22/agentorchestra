"use client";

import { useState } from "react";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";

const GITHUB_REPO_URL = "https://github.com/zkarimi22/agentorchestra";

interface LandingScreenProps {
  openRouterKey: string;
  onChangeOpenRouterKey: (key: string) => void;
  onQuickStart: () => void;
  onDesignOrchestra: () => void;
}

export function LandingScreen({
  openRouterKey,
  onChangeOpenRouterKey,
  onQuickStart,
  onDesignOrchestra,
}: LandingScreenProps) {
  const [showKey, setShowKey] = useState(false);
  const [promptedForKey, setPromptedForKey] = useState(false);

  const hasKey = openRouterKey.trim().length > 0;

  const handleGuardedAction = (action: () => void) => {
    if (!hasKey) {
      setPromptedForKey(true);
      return;
    }
    action();
  };

  return (
    <main className="relative min-h-dvh w-full flex flex-col items-center justify-center px-6 py-10 overflow-hidden">
      {/* Subtle concert hall spotlight */}
      <div
        className="pointer-events-none absolute top-[-18%] left-1/2 -translate-x-1/2 w-[680px] h-[520px] rounded-full opacity-30 blur-[120px]"
        style={{
          background:
            "radial-gradient(circle, rgba(229,192,123,0.45) 0%, rgba(16,185,129,0.12) 45%, transparent 75%)",
        }}
      />

      <div className="relative z-10 max-w-xl w-full flex flex-col items-center text-center">
        <h1 className="font-oswald text-6xl sm:text-7xl md:text-8xl font-bold uppercase tracking-tight text-white leading-[0.95] drop-shadow-[0_6px_30px_rgba(255,255,255,0.08)]">
          AGENT ORCHESTRA
        </h1>

        <p className="mt-4 max-w-md text-base sm:text-lg text-zinc-400 leading-relaxed font-normal">
          Every AI startup has a musical name. None of them actually make music.
        </p>

        {/* BYOK OpenRouter API Key Card — strictly browser-local, never saved on server */}
        <div
          className={`mt-8 w-full max-w-sm rounded-3xl border p-4 text-left backdrop-blur transition-colors ${
            promptedForKey && !hasKey
              ? "border-amber-300/70 bg-amber-300/[0.06] shadow-[0_0_28px_rgba(251,191,36,0.14)]"
              : hasKey
                ? "border-emerald-400/30 bg-zinc-900/80"
                : "border-white/12 bg-zinc-900/75"
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <label
              htmlFor="openrouter-api-key"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100 tracking-wide"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-300" />
              <span>Your OpenRouter API Key</span>
            </label>

            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 hover:text-amber-200 transition-colors"
            >
              <span>Get a key</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="relative flex items-center">
            <input
              id="openrouter-api-key"
              type={showKey ? "text" : "password"}
              value={openRouterKey}
              onChange={(e) => {
                onChangeOpenRouterKey(e.target.value);
                if (promptedForKey) setPromptedForKey(false);
              }}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-2xl border border-white/12 bg-zinc-950/90 pl-3.5 pr-16 py-2.5 font-mono text-xs sm:text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-amber-300/60"
            />

            <div className="absolute right-2 flex items-center gap-1">
              {hasKey && (
                <button
                  type="button"
                  onClick={() => onChangeOpenRouterKey("")}
                  title="Clear key from your browser"
                  aria-label="Clear key from browser"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                title={showKey ? "Hide API key" : "Show API key"}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {promptedForKey && !hasKey ? (
            <p className="mt-2 text-[11px] font-medium text-amber-200">
              Enter your OpenRouter API key above to conduct with AI models, or{" "}
              <button
                type="button"
                onClick={onQuickStart}
                className="underline underline-offset-2 text-white hover:text-amber-200 cursor-pointer"
              >
                try offline presets without a key
              </button>
              .
            </p>
          ) : hasKey ? (
            <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-emerald-300">
              <Check className="w-3.5 h-3.5" />
              <span>Stored only in your browser — ready to conduct.</span>
            </p>
          ) : null}

          {/* Explicit privacy / non-storage guarantee + open-source GitHub link */}
          <div className="mt-2.5 pt-2.5 border-t border-white/8 flex items-start gap-2 text-[11px] text-zinc-400 leading-relaxed">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-zinc-200 font-medium">
                Never saved on our servers.
              </strong>{" "}
              Your key stays strictly in your own browser and is only forwarded
              to OpenRouter when you conduct. Inspect the open-source code on{" "}
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-200 underline underline-offset-2 hover:text-white transition-colors"
              >
                GitHub
              </a>
              .
            </p>
          </div>
        </div>

        <div className="mt-6 w-full max-w-sm flex flex-col gap-3">
          <button
            type="button"
            onClick={() => handleGuardedAction(onQuickStart)}
            className="group relative w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-zinc-100 text-zinc-950 px-6 py-3.5 text-sm sm:text-base font-semibold tracking-wide transition-all duration-200 hover:bg-white hover:scale-[1.015] active:scale-[0.985] shadow-[0_10px_40px_rgba(255,255,255,0.12)] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-zinc-950 transition-transform group-hover:translate-x-0.5" />
            <span>Quick Start (DEMO)</span>
          </button>

          <button
            type="button"
            onClick={() => handleGuardedAction(onDesignOrchestra)}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.04] text-zinc-200 px-6 py-3.5 text-sm sm:text-base font-medium tracking-wide transition-all duration-200 hover:bg-white/[0.09] hover:border-white/25 hover:text-white active:scale-[0.985] cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-zinc-400" />
            <span>Design your Orchestra</span>
          </button>
        </div>

        {/* Clean GitHub Repo Link */}
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-zinc-400 hover:text-white hover:border-white/25 hover:bg-white/[0.07] transition-all"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="w-3.5 h-3.5 fill-current"
          >
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
          </svg>
          <span>zkarimi22/agentorchestra</span>
          <ExternalLink className="w-3 h-3 opacity-60" />
        </a>
      </div>
    </main>
  );
}

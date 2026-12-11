"use client";

import { useState } from "react";
import { ArrowLeft, Play, Plus, Trash2 } from "lucide-react";
import {
  INSTRUMENT_PRESETS,
  MODEL_CATALOG,
  MusicianAgent,
  createQuickStartOrchestra,
} from "@/lib/orchestra";
import { BrandLogo } from "./BrandLogo";

interface DesignOrchestraProps {
  onBack: () => void;
  onLaunch: (musicians: MusicianAgent[]) => void;
}

export function DesignOrchestra({ onBack, onLaunch }: DesignOrchestraProps) {
  const [roster, setRoster] = useState<MusicianAgent[]>(() =>
    createQuickStartOrchestra()
  );

  const handleModelChange = (id: string, modelName: string) => {
    const picked = MODEL_CATALOG.find((m) => m.modelName === modelName);
    if (!picked) return;
    setRoster((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              modelName: picked.modelName,
              provider: picked.provider,
              domain: picked.domain,
              openRouterModel: picked.openRouterModel,
              accentColor: picked.accentColor,
            }
          : m
      )
    );
  };

  const handleInstrumentChange = (id: string, instrument: string) => {
    const preset = INSTRUMENT_PRESETS.find((p) => p.instrument === instrument);
    if (!preset) return;
    setRoster((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              instrument: preset.instrument,
              strudelCode: preset.strudelCode,
            }
          : m
      )
    );
  };

  const handleAddSeat = () => {
    if (roster.length >= 9) return;
    const model = MODEL_CATALOG[roster.length % MODEL_CATALOG.length];
    const preset = INSTRUMENT_PRESETS[roster.length % INSTRUMENT_PRESETS.length];
    setRoster((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${prev.length}`,
        modelName: model.modelName,
        provider: model.provider,
        domain: model.domain,
        openRouterModel: model.openRouterModel,
        instrument: preset.instrument,
        role: preset.role,
        register: preset.register,
        pairsBestWith: ["DRUMS", "TRIANGLE", "SAWTOOTH"],
        description: `${model.description} Playing ${preset.description}.`,
        strudelCode: preset.strudelCode,
        active: true,
        muted: false,
        solo: false,
        startingOrder: prev.length + 1,
        accentColor: model.accentColor,
      },
    ]);
  };

  const handleRemoveSeat = (id: string) => {
    if (roster.length <= 1) return;
    setRoster((prev) => prev.filter((m) => m.id !== id));
  };

  const handleToggleStartActive = (id: string) => {
    setRoster((prev) =>
      prev.map((m) => (m.id === id ? { ...m, active: !m.active } : m))
    );
  };

  return (
    <div className="min-h-dvh w-full px-4 sm:px-6 py-6 max-w-4xl mx-auto flex flex-col">
      <header className="flex items-center justify-between gap-3 mb-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-300 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const hasActive = roster.some((m) => m.active);
            const finalRoster = hasActive
              ? roster
              : roster.map((m, i) => (i === 0 ? { ...m, active: true } : m));
            onLaunch(finalRoster);
          }}
          className="inline-flex items-center gap-2 rounded-full bg-zinc-100 text-zinc-950 px-5 py-2 text-xs sm:text-sm font-semibold hover:bg-white transition-colors shadow-[0_6px_24px_rgba(255,255,255,0.12)] cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-zinc-950" />
          <span>Take the Stage</span>
        </button>
      </header>

      <div className="mb-6">
        <h1 className="font-oswald text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white">
          Design Your Orchestra
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Assign OpenRouter AI models to Strudel instruments. Logos load live
          via Brandfetch.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {roster.map((seat, idx) => (
          <div
            key={seat.id}
            className="rounded-3xl border border-white/10 bg-zinc-900/70 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-zinc-950 border border-white/10 flex items-center justify-center p-2">
                  <BrandLogo
                    domain={seat.domain}
                    provider={seat.provider}
                    accentColor={seat.accentColor}
                    className="w-7 h-7"
                  />
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                    Seat {idx + 1}
                  </span>
                  <p className="font-oswald text-base uppercase text-white leading-tight">
                    {seat.instrument}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleRemoveSeat(seat.id)}
                disabled={roster.length <= 1}
                className="p-2 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-white/5 disabled:opacity-30 cursor-pointer"
                aria-label="Remove musician"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block">
                <span className="text-[11px] text-zinc-400">AI Model</span>
                <select
                  value={seat.modelName}
                  onChange={(e) => handleModelChange(seat.id, e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-300/50"
                >
                  {MODEL_CATALOG.map((m) => (
                    <option key={m.modelName} value={m.modelName}>
                      {m.modelName} ({m.provider})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-[11px] text-zinc-400">
                  Strudel Instrument
                </span>
                <select
                  value={seat.instrument}
                  onChange={(e) =>
                    handleInstrumentChange(seat.id, e.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-300/50"
                >
                  {INSTRUMENT_PRESETS.map((p) => (
                    <option key={p.instrument} value={p.instrument}>
                      {p.instrument} — {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              onClick={() => handleToggleStartActive(seat.id)}
              className={`mt-auto rounded-xl border px-3 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                seat.active
                  ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                  : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {seat.active ? "Starts Playing Immediately" : "Starts on Standby"}
            </button>
          </div>
        ))}

        {roster.length < 9 && (
          <button
            type="button"
            onClick={handleAddSeat}
            className="min-h-[200px] rounded-3xl border border-dashed border-white/15 bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/30 flex flex-col items-center justify-center gap-2 text-zinc-400 hover:text-white transition-all cursor-pointer"
          >
            <Plus className="w-6 h-6" />
            <span className="text-xs font-medium tracking-wide">
              Add AI Musician
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

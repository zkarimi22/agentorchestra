"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Mic,
  Music2,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { canShareRecordingFile } from "@/lib/recording/capabilities";
import type { CompletedRecording } from "@/lib/recording/sessionRecorder";

interface RecordingReviewModalProps {
  recording: CompletedRecording;
  onDiscard: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RecordingReviewModal({
  recording,
  onDiscard,
}: RecordingReviewModalProps) {
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const canNativeShare = canShareRecordingFile(recording.file);

  const handleShare = async () => {
    setShareStatus(null);
    try {
      await navigator.share({
        files: [recording.file],
        title: "Agent Orchestra Demo",
      });
      setShareStatus("Shared / saved successfully.");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return; // user closed share sheet
      }
      setShareStatus("Native share was cancelled or unavailable — use Download.");
    }
  };

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = recording.url;
    a.download = recording.file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const strategyLabel =
    recording.strategy === "display-media"
      ? "Screen Capture"
      : recording.strategy === "app-canvas"
        ? "In-App Canvas"
        : "Mixed Audio Only";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onDiscard}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-white/15 bg-zinc-950 p-4 sm:p-5 shadow-2xl flex flex-col gap-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-400">
              {strategyLabel} • {recording.extension.toUpperCase()} •{" "}
              {formatDuration(recording.durationMs)} •{" "}
              {formatBytes(recording.sizeBytes)}
            </p>
            <h2 className="font-oswald text-xl sm:text-2xl uppercase tracking-wide text-white mt-0.5">
              Recording Ready
            </h2>
          </div>
          <button
            type="button"
            onClick={onDiscard}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close recording preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Warning banner if fallback / interruption occurred */}
        {recording.warning && (
          <p className="rounded-2xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[11px] text-amber-200 leading-snug">
            {recording.warning}
          </p>
        )}

        {/* Preview player */}
        <div className="w-full rounded-2xl overflow-hidden border border-white/10 bg-black flex items-center justify-center">
          {recording.audioOnly ? (
            <div className="w-full p-5 flex flex-col items-center gap-3">
              <p className="text-xs text-zinc-400 text-center">
                Mixed Audio Recording (Microphone + Orchestra)
              </p>
              <audio src={recording.url} controls className="w-full" />
            </div>
          ) : (
            <video
              src={recording.url}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[48dvh] object-contain bg-black"
            />
          )}
        </div>

        {/* Audio source verification strip */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              recording.diagnostics.sawAppSignal
                ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                : "border-white/10 bg-white/[0.04] text-zinc-400"
            }`}
          >
            <Music2 className="w-3 h-3" />
            <span>
              App Audio:{" "}
              {recording.diagnostics.sawAppSignal ? "Captured" : "Silent"}
            </span>
            {recording.diagnostics.sawAppSignal && (
              <CheckCircle2 className="w-3 h-3" />
            )}
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              recording.diagnostics.sawMicSignal
                ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                : "border-white/10 bg-white/[0.04] text-zinc-400"
            }`}
          >
            <Mic className="w-3 h-3" />
            <span>
              Voice Mic:{" "}
              {recording.diagnostics.sawMicSignal
                ? "Captured"
                : recording.diagnostics.micActive
                  ? "Quiet"
                  : "Off"}
            </span>
            {recording.diagnostics.sawMicSignal && (
              <CheckCircle2 className="w-3 h-3" />
            )}
          </span>
        </div>

        {shareStatus && (
          <p className="text-[11px] text-zinc-300 text-center">{shareStatus}</p>
        )}

        {/* Export actions: Share/Save (iOS Photos) + Download + Discard */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          {canNativeShare && (
            <button
              type="button"
              onClick={handleShare}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-zinc-100 text-zinc-950 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>
                {recording.audioOnly ? "Share / Save Audio" : "Save / Share Video"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className={`flex-1 inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              canNativeShare
                ? "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]"
                : "bg-zinc-100 text-zinc-950 hover:bg-white"
            }`}
          >
            <Download className="w-4 h-4" />
            <span>Download .{recording.extension}</span>
          </button>

          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300 px-3.5 py-3 text-xs font-medium hover:bg-rose-500/20 transition-colors cursor-pointer"
            title="Discard recording"
          >
            <Trash2 className="w-4 h-4" />
            <span className="sm:hidden">Discard</span>
          </button>
        </div>

        <p className="text-[10px] text-zinc-500 text-center">
          Recorded locally on your device — nothing is uploaded.
        </p>
      </div>
    </div>
  );
}

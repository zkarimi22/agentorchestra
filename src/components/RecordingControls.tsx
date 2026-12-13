"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Circle, Mic, Music2, Square } from "lucide-react";
import {
  CompletedRecording,
  recordingController,
} from "@/lib/recording/sessionRecorder";
import type { AudioLevels } from "@/lib/recording/audioPipeline";
import type { StageRenderSnapshot } from "@/lib/recording/stageCanvasRenderer";
import { RecordingReviewModal } from "./RecordingReviewModal";

interface RecordingControlsProps {
  getStageSnapshot: () => StageRenderSnapshot;
  onAudioLevelsChange?: (levels: AudioLevels) => void;
  onStatusMessage?: (message: string) => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function RecordingControls({
  getStageSnapshot,
  onAudioLevelsChange,
  onStatusMessage,
}: RecordingControlsProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [levels, setLevels] = useState<AudioLevels>({
    mic: 0,
    app: 0,
    external: 0,
  });
  const [completed, setCompleted] = useState<CompletedRecording | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const onLevelsRef = useRef(onAudioLevelsChange);
  useEffect(() => {
    onLevelsRef.current = onAudioLevelsChange;
  }, [onAudioLevelsChange]);

  const onStatusRef = useRef(onStatusMessage);
  useEffect(() => {
    onStatusRef.current = onStatusMessage;
  }, [onStatusMessage]);

  // Live meter & elapsed clock loop while recording
  useEffect(() => {
    if (!isRecording) {
      onLevelsRef.current?.({ mic: 0, app: 0, external: 0 });
      return;
    }

    let rafId = 0;
    const tick = () => {
      const nextLevels = recordingController.getAudioLevels();
      setLevels(nextLevels);
      onLevelsRef.current?.(nextLevels);
      setElapsedMs(recordingController.getElapsedMs());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isRecording]);

  // Cleanup any active recording or blob URL on unmount
  useEffect(() => {
    return () => {
      if (recordingController.isRecording()) {
        void recordingController.stop();
      }
    };
  }, []);

  const handleDiscard = useCallback(() => {
    setCompleted((prev) => {
      if (prev?.url) {
        URL.revokeObjectURL(prev.url);
      }
      return null;
    });
  }, []);

  const handleStart = useCallback(async () => {
    if (isBusy || isRecording) return;
    setErrorText(null);
    setIsBusy(true);

    // Revoke any previous preview blob before starting a fresh session
    setCompleted((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });

    try {
      const caps = recordingController.getCapabilities();
      // On desktop, default to Strategy A (native screen capture) with automatic Strategy B fallback;
      // On iOS / mobile where getDisplayMedia is unavailable, immediately use Strategy B (app canvas)
      const preferredStrategy = caps.supportsDisplayMedia
        ? "display-media"
        : caps.supportsCanvasCapture
          ? "app-canvas"
          : "audio-only";

      const res = await recordingController.start({
        preferredStrategy,
        getStageSnapshot,
        includeMic: true,
        onWarning: (w) => {
          onStatusRef.current?.(w);
        },
        onInterrupted: (rec, reason) => {
          setIsRecording(false);
          setIsBusy(false);
          if (rec) {
            setCompleted(rec);
          }
          onStatusRef.current?.(reason);
        },
      });

      setIsRecording(true);
      setElapsedMs(0);

      const modeLabel =
        res.strategy === "display-media"
          ? "Screen + Mixed Audio"
          : res.strategy === "app-canvas"
            ? "Stage Video + Mixed Audio"
            : "Mixed Audio Only";
      onStatusRef.current?.(
        res.warning ?? `Recording started (${modeLabel}).`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not start recording.";
      setErrorText(msg);
      onStatusRef.current?.(msg);
    } finally {
      setIsBusy(false);
    }
  }, [getStageSnapshot, isBusy, isRecording]);

  const handleStop = useCallback(async () => {
    if (isBusy || !isRecording) return;
    setIsBusy(true);
    try {
      const result = await recordingController.stop();
      setIsRecording(false);
      setLevels({ mic: 0, app: 0, external: 0 });
      if (result) {
        setCompleted(result);
        onStatusRef.current?.("Recording saved locally — ready to preview or share.");
      } else {
        setErrorText("Recording was empty — try recording for a couple seconds.");
      }
    } catch (err) {
      setIsRecording(false);
      setErrorText(
        err instanceof Error ? err.message : "Failed to finalize recording."
      );
    } finally {
      setIsBusy(false);
    }
  }, [isBusy, isRecording]);

  return (
    <>
      {/* Discreet floating recording pill — intentionally excluded from Strategy B canvas video */}
      <div
        data-recording-ui="true"
        className="inline-flex items-center gap-1.5"
      >
        {!isRecording ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={handleStart}
            title="Record demo video with your voice and orchestra audio"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-rose-400/50 hover:text-white hover:bg-zinc-800/90 transition-all disabled:opacity-50 cursor-pointer"
          >
            <Circle className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
            <span>{isBusy ? "Starting..." : "Rec"}</span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/50 bg-zinc-950/95 backdrop-blur px-2.5 py-1 shadow-[0_0_24px_rgba(244,63,94,0.22)]">
            {/* Red pulsing indicator + elapsed timer */}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
              <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-200">
                {formatElapsed(elapsedMs)}
              </span>
            </span>

            {/* Mic + App audio level meters */}
            <div
              className="flex items-center gap-1.5 pl-1 border-l border-white/10"
              title="Live Mic & App Audio Levels"
            >
              <div className="flex items-center gap-1" aria-label="Microphone level">
                <Mic className="w-2.5 h-2.5 text-zinc-400" />
                <div className="w-6 sm:w-8 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                    style={{ width: `${Math.round(levels.mic * 100)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-1" aria-label="Application audio level">
                <Music2 className="w-2.5 h-2.5 text-zinc-400" />
                <div className="w-6 sm:w-8 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-300 transition-[width] duration-75"
                    style={{ width: `${Math.round(levels.app * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Stop button */}
            <button
              type="button"
              disabled={isBusy}
              onClick={handleStop}
              aria-label="Stop recording"
              title="Stop recording"
              className="inline-flex items-center gap-1 rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10px] font-semibold hover:bg-rose-400 transition-colors cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-white" />
              <span>Stop</span>
            </button>
          </div>
        )}

        {errorText && !isRecording && (
          <span className="hidden md:inline text-[10px] text-rose-300 max-w-[180px] truncate">
            {errorText}
          </span>
        )}
      </div>

      {/* Preview / Save / Share / Download / Discard Modal */}
      {completed && (
        <RecordingReviewModal
          recording={completed}
          onDiscard={handleDiscard}
        />
      )}
    </>
  );
}

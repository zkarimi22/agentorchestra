"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Clock,
  Keyboard,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { MusicianAgent, ScheduledEvent } from "@/lib/orchestra";
import { strudelEngine } from "@/lib/strudelEngine";
import type { ConductAction } from "@/app/api/conduct/route";
import { MusicianCard } from "./MusicianCard";

interface OrchestraStageProps {
  initialMusicians: MusicianAgent[];
  onBack: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function OrchestraStage({
  initialMusicians,
  onBack,
}: OrchestraStageProps) {
  const [musicians, setMusicians] = useState<MusicianAgent[]>(initialMusicians);
  const [isPlaying, setIsPlaying] = useState(true);
  const [audioStatus, setAudioStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [audioError, setAudioError] = useState<string | null>(null);

  // Second-based timeclock (XX format: 0, 1, 2, ..., 320)
  const [seconds, setSeconds] = useState(0);
  const [schedule, setSchedule] = useState<ScheduledEvent[]>([]);

  // Webcam state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camState, setCamState] = useState<"prompting" | "live" | "denied">(
    "prompting"
  );

  // Voice conducting & volume ducking
  const [isListening, setIsListening] = useState(false);
  const [isProcessingCue, setIsProcessingCue] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [conductorMessage, setConductorMessage] = useState<string>(
    "Tap the wave above your cam to conduct by voice."
  );
  const [showTextCue, setShowTextCue] = useState(false);
  const [textCue, setTextCue] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef("");

  // Inspect / edit single musician Strudel code modal
  const [inspectedAgentId, setInspectedAgentId] = useState<string | null>(null);
  const [draftCode, setDraftCode] = useState("");

  const isDucked = isListening || showTextCue;

  const musiciansRef = useRef(musicians);
  useEffect(() => {
    musiciansRef.current = musicians;
  }, [musicians]);

  const secondsRef = useRef(seconds);
  useEffect(() => {
    secondsRef.current = seconds;
  }, [seconds]);

  // 1. Prompt & start user webcam on mount
  const startCamera = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCamState("denied");
      return;
    }
    setCamState("prompting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 480 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCamState("live");
    } catch {
      setCamState("denied");
    }
  }, []);

  useEffect(() => {
    startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [startCamera]);

  useEffect(() => {
    if (camState === "live" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [camState]);

  // 2. Sync Strudel audio engine whenever musicians, playing, or ducked changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await strudelEngine.sync(musicians, {
          playing: isPlaying,
          ducked: isDucked,
        });
        if (!cancelled) {
          setAudioStatus(result.error ? "error" : "ready");
          setAudioError(result.error ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setAudioStatus("error");
          setAudioError(
            err instanceof Error ? err.message : "Audio engine error"
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [musicians, isPlaying, isDucked]);

  // Stop Strudel on unmount
  useEffect(() => {
    return () => {
      strudelEngine.stop();
    };
  }, []);

  // 3. Apply a single conducting action to orchestra state
  const applyAction = useCallback((action: ConductAction) => {
    setMusicians((prev) => {
      switch (action.type) {
        case "solo":
          return prev.map((m) =>
            m.id === action.targetAgentId
              ? { ...m, active: true, muted: false, solo: true }
              : { ...m, solo: false, muted: true }
          );
        case "all_on":
          return prev.map((m) => ({
            ...m,
            active: true,
            muted: false,
            solo: false,
          }));
        case "mute":
          return prev.map((m) =>
            m.id === action.targetAgentId
              ? { ...m, muted: true, solo: false }
              : m
          );
        case "unmute":
        case "activate":
          return prev.map((m) =>
            m.id === action.targetAgentId
              ? { ...m, active: true, muted: false }
              : m
          );
        case "update_code":
          if (!action.strudelCode) return prev;
          return prev.map((m) =>
            m.id === action.targetAgentId
              ? {
                  ...m,
                  active: true,
                  muted: false,
                  strudelCode: action.strudelCode!,
                  lastInstruction: action.description,
                }
              : m
          );
        case "add_agent": {
          if (!action.newAgent) return prev;
          const newId = `agent-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;
          const added: MusicianAgent = {
            id: newId,
            modelName: action.newAgent.modelName,
            provider: action.newAgent.provider,
            domain: action.newAgent.domain,
            openRouterModel: action.newAgent.openRouterModel,
            instrument: action.newAgent.instrument.toUpperCase(),
            strudelCode: action.newAgent.strudelCode,
            active: true,
            muted: false,
            solo: false,
            startingOrder: prev.length + 1,
            accentColor: action.newAgent.accentColor || "#E5C07B",
            lastInstruction: action.description,
          };
          return [...prev, added];
        }
        default:
          return prev;
      }
    });
  }, []);

  // 4. Second-by-second timeclock & scheduled cue execution
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  useEffect(() => {
    const due = schedule.filter(
      (ev) => !ev.executed && ev.triggerSecond <= seconds
    );
    if (due.length === 0) return;

    due.forEach((ev) => {
      applyAction({
        type: ev.type,
        triggerSecond: ev.triggerSecond,
        targetAgentId: ev.targetAgentId,
        targetAgentName: ev.targetAgentName,
        strudelCode: ev.strudelCode,
        newAgent: ev.newAgent
          ? {
              modelName: ev.newAgent.modelName,
              provider: ev.newAgent.provider,
              domain: ev.newAgent.domain,
              openRouterModel: ev.newAgent.openRouterModel,
              instrument: ev.newAgent.instrument,
              strudelCode: ev.newAgent.strudelCode,
              accentColor: ev.newAgent.accentColor,
            }
          : undefined,
        description: ev.description,
      });
    });

    setConductorMessage(
      `Executed @ ${seconds}s: ${due.map((d) => d.description).join(" • ")}`
    );

    setSchedule((prev) =>
      prev.map((ev) =>
        due.some((d) => d.id === ev.id) ? { ...ev, executed: true } : ev
      )
    );
  }, [seconds, schedule, applyAction]);

  // 5. Submit transcript (from voice or text box) to /api/conduct
  const submitConductorInstruction = useCallback(
    async (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;

      setIsProcessingCue(true);
      setConductorMessage(`"${cleaned}" — conducting...`);

      try {
        const res = await fetch("/api/conduct", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            transcript: cleaned,
            currentSecond: secondsRef.current,
            musicians: musiciansRef.current,
          }),
        });

        if (!res.ok) {
          setConductorMessage("Could not process cue. Try again.");
          return;
        }

        const data = (await res.json()) as {
          reply: string;
          actions: ConductAction[];
        };

        setConductorMessage(data.reply || "Cue applied.");

        const now = secondsRef.current;
        const futureEvents: ScheduledEvent[] = [];

        for (const action of data.actions ?? []) {
          if (action.triggerSecond <= now) {
            applyAction(action);
          } else {
            futureEvents.push({
              id: `cue-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              triggerSecond: action.triggerSecond,
              type: action.type,
              targetAgentId: action.targetAgentId,
              targetAgentName: action.targetAgentName,
              description: action.description,
              strudelCode: action.strudelCode,
              newAgent: action.newAgent
                ? {
                    id: `pending-${Date.now()}`,
                    ...action.newAgent,
                    active: true,
                    muted: false,
                    solo: false,
                    startingOrder: musiciansRef.current.length + 1,
                  }
                : undefined,
              executed: false,
            });
          }
        }

        if (futureEvents.length > 0) {
          setSchedule((prev) =>
            [...prev, ...futureEvents].sort(
              (a, b) => a.triggerSecond - b.triggerSecond
            )
          );
        }
      } catch {
        setConductorMessage("Network error while contacting AI conductor.");
      } finally {
        setIsProcessingCue(false);
      }
    },
    [applyAction]
  );

  // 6. Wave icon click -> duck audio & start/stop voice dictation
  const toggleVoiceConducting = useCallback(() => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setShowTextCue(true);
      setConductorMessage(
        "Voice recognition isn't available in this browser — type your cue below (audio ducked)."
      );
      return;
    }

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    finalTranscriptRef.current = "";
    setInterimTranscript("");

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      if (finalChunk) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${finalChunk}`.trim();
      }
      setInterimTranscript(
        `${finalTranscriptRef.current} ${interim}`.trim()
      );
    };

    recognition.onerror = (e) => {
      setIsListening(false);
      if (e.error === "not-allowed") {
        setConductorMessage(
          "Microphone permission denied. Tap the keyboard icon to type cues."
        );
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const spoken = finalTranscriptRef.current.trim();
      setInterimTranscript("");
      if (spoken) {
        submitConductorInstruction(spoken);
      }
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    setShowTextCue(false);
    setConductorMessage("Listening... audio lowered. Speak your cue.");
    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  }, [isListening, submitConductorInstruction]);

  // Card tap toggle
  const handleToggleMusician = useCallback((id: string) => {
    setMusicians((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        if (m.solo) return { ...m, solo: false };
        if (m.muted) return { ...m, muted: false, active: true };
        return { ...m, active: !m.active };
      })
    );
  }, []);

  // Cue next instrument in starting 1..6 order
  const nextInactiveInOrder = useMemo(() => {
    return [...musicians]
      .filter((m) => !m.active)
      .sort((a, b) => a.startingOrder - b.startingOrder)[0];
  }, [musicians]);

  const handleCueNext = useCallback(() => {
    if (!nextInactiveInOrder) return;
    setMusicians((prev) =>
      prev.map((m) =>
        m.id === nextInactiveInOrder.id
          ? { ...m, active: true, muted: false }
          : m
      )
    );
    setConductorMessage(
      `Cued #${nextInactiveInOrder.startingOrder}: ${nextInactiveInOrder.modelName} (${nextInactiveInOrder.instrument})`
    );
  }, [nextInactiveInOrder]);

  const handleAllIn = useCallback(() => {
    setMusicians((prev) =>
      prev.map((m) => ({ ...m, active: true, muted: false, solo: false }))
    );
    setConductorMessage("Full orchestra active.");
  }, []);

  const anySolo = musicians.some((m) => m.solo && m.active);
  const isMusicianAudible = (m: MusicianAgent) => {
    if (!m.active || !isPlaying) return false;
    if (anySolo) return m.solo;
    return !m.muted;
  };

  // Split musicians into Row 1 (first 3), Row 2 (next 3), and any extra rows
  const row1 = musicians.slice(0, 3);
  const row2 = musicians.slice(3, 6);
  const extraRows = musicians.slice(6);

  const upcomingSchedule = schedule.filter((ev) => !ev.executed);

  const inspectedAgent = useMemo(
    () => musicians.find((m) => m.id === inspectedAgentId) ?? null,
    [musicians, inspectedAgentId]
  );

  const openInspectModal = (m: MusicianAgent) => {
    setInspectedAgentId(m.id);
    setDraftCode(m.strudelCode);
  };

  const saveInspectedCode = () => {
    if (!inspectedAgentId) return;
    setMusicians((prev) =>
      prev.map((m) =>
        m.id === inspectedAgentId
          ? { ...m, strudelCode: draftCode, active: true, muted: false }
          : m
      )
    );
    setInspectedAgentId(null);
  };

  const getQueuedCueForAgent = (agentId: string): string | undefined => {
    const next = upcomingSchedule.find((ev) => ev.targetAgentId === agentId);
    if (!next) return undefined;
    return `${next.type.toUpperCase()} @ ${next.triggerSecond}s`;
  };

  return (
    <div className="relative min-h-dvh w-full flex flex-col justify-between px-3 sm:px-6 pt-3 pb-6 overflow-x-hidden">
      {/* Subtle overhead stage light */}
      <div
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[560px] h-[320px] rounded-full opacity-20 blur-[110px]"
        style={{
          background:
            "radial-gradient(circle, rgba(229,192,123,0.45) 0%, transparent 72%)",
        }}
      />

      {/* TOP BAR: Controls left, Second-based Time Clock right */}
      <header className="relative z-20 w-full max-w-5xl mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              strudelEngine.stop();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Stage</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              isPlaying
                ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Live</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Play</span>
              </>
            )}
          </button>

          {nextInactiveInOrder ? (
            <button
              type="button"
              onClick={handleCueNext}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-300/20 transition-colors cursor-pointer"
              title={`Bring in starting #${nextInactiveInOrder.startingOrder}: ${nextInactiveInOrder.instrument}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                Cue {nextInactiveInOrder.instrument}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleAllIn}
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>All In</span>
          </button>
        </div>

        {/* TOP-RIGHT TIME CLOCK (seconds format: XXs, e.g., 42s, 320s) */}
        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-zinc-900/90 backdrop-blur px-3.5 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.4)]"
            title="Orchestra timeclock in seconds — reference this exact number when conducting (e.g. 'at 45, sonnet 5.5 solo')"
          >
            <Clock className="w-3.5 h-3.5 text-amber-300" />
            <span className="font-mono text-base sm:text-lg font-semibold tabular-nums text-white tracking-tight">
              {seconds}
            </span>
            <span className="font-mono text-[11px] uppercase text-zinc-400">
              sec
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSeconds(0);
              setSchedule((prev) =>
                prev.map((e) => ({ ...e, executed: false }))
              );
            }}
            title="Reset clock to 0"
            className="p-2 rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.09] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* CENTER STAGE: Wave Icon + Square Webcam + Orchestra Cards */}
      <main className="relative z-10 w-full max-w-4xl mx-auto flex-1 flex flex-col items-center justify-center py-3 sm:py-5">
        {/* WAVE-LIKE ICON ABOVE WEBCAM */}
        <div className="flex flex-col items-center mb-2.5 sm:mb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceConducting}
              disabled={isProcessingCue}
              aria-label="Dictate conducting instruction"
              title="Click to lower volume and speak a conducting instruction"
              className={`group relative inline-flex items-center justify-center gap-1 h-10 sm:h-11 px-4 rounded-full border transition-all duration-200 cursor-pointer ${
                isListening
                  ? "bg-amber-300/20 border-amber-300 text-amber-200 shadow-[0_0_28px_rgba(251,191,36,0.35)] scale-105"
                  : "bg-zinc-900/90 border-white/15 text-zinc-200 hover:border-white/35 hover:bg-zinc-800/90"
              }`}
            >
              {isProcessingCue ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
              ) : (
                <div className="flex items-center gap-[3px] h-5">
                  {[0.45, 0.9, 0.65, 1, 0.6, 0.85, 0.4].map((h, idx) => (
                    <span
                      key={idx}
                      className={`w-[2.5px] rounded-full transition-colors ${
                        isListening
                          ? "bg-amber-300 animate-wave-bar"
                          : "bg-zinc-300 group-hover:bg-white"
                      }`}
                      style={{
                        height: `${Math.round(h * 18)}px`,
                        animationDelay: `${idx * 0.09}s`,
                      }}
                    />
                  ))}
                </div>
              )}
              <span className="ml-1.5 text-[11px] font-medium tracking-wide uppercase">
                {isListening ? "Listening" : isProcessingCue ? "Syncing" : "Conduct"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowTextCue((s) => !s)}
              title="Type a conducting cue instead"
              className={`p-2.5 rounded-full border transition-colors cursor-pointer ${
                showTextCue
                  ? "border-amber-300/60 bg-amber-300/15 text-amber-200"
                  : "border-white/10 bg-zinc-900/80 text-zinc-400 hover:text-white hover:border-white/25"
              }`}
            >
              <Keyboard className="w-4 h-4" />
            </button>
          </div>

          {/* Volume ducking indicator */}
          {isDucked && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-amber-200/90">
              <VolumeX className="w-3 h-3" />
              <span>Orchestra volume ducked while you direct</span>
            </div>
          )}
        </div>

        {/* SQUARE WEBCAM WITH SMOOTHENED BORDER RADIUS NEAR TOP CENTER */}
        <div className="relative">
          <div
            className={`relative w-32 h-32 sm:w-40 sm:h-40 md:w-44 md:h-44 rounded-[28px] sm:rounded-[34px] overflow-hidden border-2 transition-all duration-300 bg-zinc-900/90 shadow-[0_18px_50px_rgba(0,0,0,0.65)] ${
              isListening
                ? "border-amber-300 shadow-[0_0_38px_rgba(251,191,36,0.3)]"
                : "border-white/20"
            }`}
          >
            {camState === "live" ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover -scale-x-100"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-b from-zinc-900 to-zinc-950">
                {camState === "prompting" ? (
                  <>
                    <Camera className="w-6 h-6 text-zinc-400 animate-pulse mb-1.5" />
                    <span className="text-[10px] uppercase tracking-widest text-zinc-400">
                      Allow Cam
                    </span>
                  </>
                ) : (
                  <>
                    <CameraOff className="w-5 h-5 text-zinc-500 mb-1.5" />
                    <span className="text-[10px] text-zinc-400 leading-tight">
                      Conductor Cam Off
                    </span>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="mt-1.5 text-[10px] text-amber-300 underline underline-offset-2 cursor-pointer"
                    >
                      Enable
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Subtle conductor badge */}
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 backdrop-blur-md border border-white/10 px-2.5 py-0.5 text-[9px] uppercase tracking-[0.18em] text-zinc-200 whitespace-nowrap">
              Conductor
            </div>
          </div>
        </div>

        {/* LIVE TRANSCRIPT / TEXT CUE INPUT / CONDUCTOR FEEDBACK */}
        <div className="mt-3 w-full max-w-md flex flex-col items-center gap-2 min-h-[28px]">
          {showTextCue && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!textCue.trim()) return;
                submitConductorInstruction(textCue);
                setTextCue("");
                setShowTextCue(false);
              }}
              className="w-full flex items-center gap-1.5 rounded-2xl border border-amber-300/40 bg-zinc-900/95 px-3 py-1.5 shadow-lg"
            >
              <input
                type="text"
                value={textCue}
                onChange={(e) => setTextCue(e.target.value)}
                placeholder='e.g. "at 45, sonnet 5.5 solo" or "add mistral on piano"'
                autoFocus
                className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isProcessingCue}
                className="p-1.5 rounded-xl bg-amber-300 text-zinc-950 hover:bg-amber-200 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {interimTranscript ? (
            <p className="text-xs sm:text-sm text-amber-200 font-medium text-center px-3 py-1 rounded-full bg-amber-300/10 border border-amber-300/20">
              “{interimTranscript}”
            </p>
          ) : (
            <p className="text-[11px] sm:text-xs text-zinc-400 text-center max-w-sm leading-snug">
              {audioStatus === "loading" && isPlaying
                ? "Warming up Strudel synths & soundfonts..."
                : audioError
                  ? `Strudel error: ${audioError}`
                  : conductorMessage}
            </p>
          )}
        </div>

        {/* UPCOMING SCHEDULED CUES STRIP */}
        {upcomingSchedule.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 max-w-xl">
            {upcomingSchedule.map((ev) => (
              <span
                key={ev.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-0.5 text-[11px] font-mono text-amber-200"
              >
                <span>@{ev.triggerSecond}s</span>
                <span className="text-zinc-200 font-sans">{ev.description}</span>
                <button
                  type="button"
                  onClick={() =>
                    setSchedule((prev) => prev.filter((x) => x.id !== ev.id))
                  }
                  className="text-amber-200/70 hover:text-white cursor-pointer"
                  aria-label="Cancel cue"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* ORCHESTRA SEATING: TWO ROWS OF 3 SMOOTHENED CARDS */}
        <section
          aria-label="AI Orchestra Lineup"
          className="mt-5 sm:mt-8 w-full max-w-2xl flex flex-col gap-5 sm:gap-7"
        >
          {/* ROW 1 — flows in from the LEFT */}
          <div className="animate-row-left grid grid-cols-3 gap-3 sm:gap-7 md:gap-10 items-start justify-items-center">
            {row1.map((musician, idx) => (
              <MusicianCard
                key={musician.id}
                musician={musician}
                isAudible={isMusicianAudible(musician)}
                isDucked={isDucked}
                queuedCue={getQueuedCueForAgent(musician.id)}
                onToggle={handleToggleMusician}
                onInspect={openInspectModal}
                className={
                  idx === 1
                    ? "w-full sm:translate-y-3"
                    : "w-full"
                }
              />
            ))}
          </div>

          {/* ROW 2 — flows in from the RIGHT */}
          {row2.length > 0 && (
            <div className="animate-row-right grid grid-cols-3 gap-3 sm:gap-7 md:gap-10 items-start justify-items-center">
              {row2.map((musician, idx) => (
                <MusicianCard
                  key={musician.id}
                  musician={musician}
                  isAudible={isMusicianAudible(musician)}
                  isDucked={isDucked}
                  queuedCue={getQueuedCueForAgent(musician.id)}
                  onToggle={handleToggleMusician}
                  onInspect={openInspectModal}
                  className={
                    idx === 1
                      ? "w-full sm:translate-y-3"
                      : "w-full"
                  }
                />
              ))}
            </div>
          )}

          {/* EXTRA MUSICIANS ADDED LIVE VIA VOICE OR DESIGNER */}
          {extraRows.length > 0 && (
            <div className="animate-row-left grid grid-cols-3 gap-3 sm:gap-7 md:gap-10 items-start justify-items-center pt-1">
              {extraRows.map((musician) => (
                <MusicianCard
                  key={musician.id}
                  musician={musician}
                  isAudible={isMusicianAudible(musician)}
                  isDucked={isDucked}
                  queuedCue={getQueuedCueForAgent(musician.id)}
                  onToggle={handleToggleMusician}
                  onInspect={openInspectModal}
                  className="w-full"
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* SUBTLE FOOTER HINT */}
      <footer className="relative z-10 w-full max-w-4xl mx-auto pt-4 flex items-center justify-center gap-3 text-[11px] text-zinc-500">
        <span className="inline-flex items-center gap-1">
          <Volume2 className="w-3.5 h-3.5" />
          Tap any musician to toggle
        </span>
        <span>•</span>
        <span className="truncate">
          Try: “Luna solo at {seconds + 15}” or “all back on at {seconds + 30}”
        </span>
      </footer>

      {/* STRUDEL CODE INSPECTOR MODAL */}
      {inspectedAgent && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectedAgentId(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-white/15 bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-xs text-zinc-400">
                  {inspectedAgent.modelName} ({inspectedAgent.openRouterModel})
                </p>
                <h3 className="font-oswald text-xl uppercase tracking-wide text-white">
                  {inspectedAgent.instrument} — Strudel Pattern
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedAgentId(null)}
                className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value)}
              rows={7}
              spellCheck={false}
              className="w-full rounded-2xl border border-white/10 bg-zinc-900 p-3.5 font-mono text-xs sm:text-sm text-amber-100 focus:outline-none focus:border-amber-300/50"
            />

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspectedAgentId(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveInspectedCode}
                className="rounded-xl bg-zinc-100 text-zinc-950 px-4 py-2 text-xs font-semibold hover:bg-white cursor-pointer"
              >
                Update Live Pattern
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Clock,
  KeyRound,
  Keyboard,
  Loader2,
  Lock,
  MicOff,
  Minus,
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
import {
  DEFAULT_BPM,
  MusicianAgent,
  ScheduledEvent,
  VIBE_CHIPS,
} from "@/lib/orchestra";
import { strudelEngine } from "@/lib/strudelEngine";
import type { ConductAction } from "@/app/api/conduct/route";
import type { AudioLevels } from "@/lib/recording/audioPipeline";
import type { StageRenderSnapshot } from "@/lib/recording/stageCanvasRenderer";
import { MusicianCard } from "./MusicianCard";
import { RecordingControls } from "./RecordingControls";

interface OrchestraStageProps {
  initialMusicians: MusicianAgent[];
  openRouterKey: string;
  onChangeOpenRouterKey: (key: string) => void;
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
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function OrchestraStage({
  initialMusicians,
  openRouterKey,
  onChangeOpenRouterKey,
  onBack,
}: OrchestraStageProps) {
  const [musicians, setMusicians] = useState<MusicianAgent[]>(initialMusicians);
  const [isPlaying, setIsPlaying] = useState(true);
  const [audioStatus, setAudioStatus] = useState<
    "loading" | "ready" | "suspended" | "error"
  >("loading");
  const [audioError, setAudioError] = useState<string | null>(null);

  // Second-based timeclock (XX format: 0, 1, 2, ..., 320) & Silent Master BPM
  const [seconds, setSeconds] = useState(0);
  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [schedule, setSchedule] = useState<ScheduledEvent[]>([]);

  // Webcam state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camState, setCamState] = useState<"prompting" | "live" | "denied">(
    "prompting"
  );

  // Voice conducting (locked-ON / red-OFF toggle) & dynamic volume ducking
  const [micLockedOn, setMicLockedOn] = useState(false);
  const [micExplicitlyMuted, setMicExplicitlyMuted] = useState(false);
  const [isActivelySpeaking, setIsActivelySpeaking] = useState(false);
  const [isProcessingCue, setIsProcessingCue] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [conductorMessage, setConductorMessage] = useState<string>(
    "Tap the wave above your cam once to lock voice conducting on."
  );
  const [showTextCue, setShowTextCue] = useState(false);
  const [textCue, setTextCue] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const micLockedOnRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const lastSubmittedRef = useRef<{ text: string; at: number }>({
    text: "",
    at: 0,
  });

  // Inspect / edit single musician Strudel code modal & browser API key modal
  const [inspectedAgentId, setInspectedAgentId] = useState<string | null>(null);
  const [draftCode, setDraftCode] = useState("");
  const [showKeyModal, setShowKeyModal] = useState(false);

  const openRouterKeyRef = useRef(openRouterKey);
  useEffect(() => {
    openRouterKeyRef.current = openRouterKey;
  }, [openRouterKey]);

  // Duck volume dynamically while speaking (or typing a cue), so locked-ON mic doesn't permanently quiet the music
  const isDucked =
    (micLockedOn && (isActivelySpeaking || interimTranscript.length > 0)) ||
    showTextCue;

  const musiciansRef = useRef(musicians);
  useEffect(() => {
    musiciansRef.current = musicians;
  }, [musicians]);

  const secondsRef = useRef(seconds);
  useEffect(() => {
    secondsRef.current = seconds;
  }, [seconds]);

  const bpmRef = useRef(bpm);
  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  // Silent visual 4-beat conductor pulse locked to Strudel's live scheduler clock
  useEffect(() => {
    if (!isPlaying) {
      setActiveBeat(-1);
      return;
    }
    let rafId = 0;
    const tick = () => {
      const pos = strudelEngine.getBeatPosition();
      setActiveBeat(pos ? pos.beat : -1);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // 1. Prompt & start user webcam on mount
  const startCamera = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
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

  // 2. Sync Strudel audio engine whenever musicians, playing, bpm, or ducked changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await strudelEngine.sync(musicians, {
          playing: isPlaying,
          ducked: isDucked,
          bpm,
        });
        if (!cancelled) {
          if (result.error) {
            setAudioStatus("error");
            setAudioError(result.error);
          } else if (isPlaying && result.audioState === "suspended") {
            setAudioStatus("suspended");
            setAudioError(null);
          } else {
            setAudioStatus("ready");
            setAudioError(null);
          }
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
  }, [musicians, isPlaying, isDucked, bpm]);

  // Stop Strudel on unmount
  useEffect(() => {
    return () => {
      strudelEngine.stop();
    };
  }, []);

  const handleManualAudioUnlock = useCallback(async () => {
    const state = await strudelEngine.unlockAudio();
    const res = await strudelEngine.sync(musiciansRef.current, {
      playing: true,
      ducked: isDucked,
      bpm: bpmRef.current,
      force: true,
    });
    setIsPlaying(true);
    if (res.error) {
      setAudioStatus("error");
      setAudioError(res.error);
    } else if (state === "running" || res.audioState === "running") {
      setAudioStatus("ready");
      setAudioError(null);
    }
  }, [isDucked]);

  // 3. Apply a single conducting action to orchestra state
  const applyAction = useCallback((action: ConductAction) => {
    if (action.type === "set_bpm" && typeof action.bpm === "number") {
      const clamped = Math.min(200, Math.max(50, Math.round(action.bpm)));
      setBpm(clamped);
      return;
    }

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
              ? { ...m, active: true, muted: false, solo: false }
              : { ...m, solo: false }
          );
        case "update_code":
          if (!action.strudelCode) return prev;
          return prev.map((m) =>
            m.id === action.targetAgentId
              ? {
                  ...m,
                  active: true,
                  muted: false,
                  solo: false,
                  strudelCode: action.strudelCode!,
                  lastInstruction: action.description,
                }
              : { ...m, solo: false }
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
            role: action.newAgent.role ?? "lead",
            register: action.newAgent.register ?? "octave 4-5",
            pairsBestWith: action.newAgent.pairsBestWith ?? [
              "TRIANGLE",
              "DRUMS",
            ],
            description:
              action.newAgent.description ||
              `Live-added ${action.newAgent.instrument} musician`,
            strudelCode: action.newAgent.strudelCode,
            active: true,
            muted: false,
            solo: false,
            startingOrder: prev.length + 1,
            accentColor: action.newAgent.accentColor || "#E5C07B",
            lastInstruction: action.description,
          };
          return [...prev.map((m) => ({ ...m, solo: false })), added];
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
        bpm: ev.bpm,
        newAgent: ev.newAgent
          ? {
              modelName: ev.newAgent.modelName,
              provider: ev.newAgent.provider,
              domain: ev.newAgent.domain,
              openRouterModel: ev.newAgent.openRouterModel,
              instrument: ev.newAgent.instrument,
              role: ev.newAgent.role,
              register: ev.newAgent.register,
              pairsBestWith: ev.newAgent.pairsBestWith,
              description: ev.newAgent.description,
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
      setConductorMessage(`"${cleaned}" — orchestrating...`);

      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        const userKey = openRouterKeyRef.current.trim();
        if (userKey) {
          headers["x-openrouter-key"] = userKey;
        }

        const res = await fetch("/api/conduct", {
          method: "POST",
          headers,
          body: JSON.stringify({
            transcript: cleaned,
            currentSecond: secondsRef.current,
            bpm: bpmRef.current,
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
              bpm: action.bpm,
              newAgent: action.newAgent
                ? {
                    id: `pending-${Date.now()}`,
                    ...action.newAgent,
                    role: action.newAgent.role ?? "lead",
                    register: action.newAgent.register ?? "octave 4-5",
                    pairsBestWith: action.newAgent.pairsBestWith ?? [
                      "TRIANGLE",
                      "DRUMS",
                    ],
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
        setConductorMessage("Network error while contacting AI orchestrator.");
      } finally {
        setIsProcessingCue(false);
      }
    },
    [applyAction]
  );

  // 6. Wave icon click -> Locked-ON continuous conducting / RED muted-OFF toggle
  const stopRecognitionEngine = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
    }
    setIsActivelySpeaking(false);
    setInterimTranscript("");
  }, []);

  const startContinuousRecognition = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      micLockedOnRef.current = false;
      setMicLockedOn(false);
      setShowTextCue(true);
      setConductorMessage(
        "Voice recognition isn't available in this browser — type your cue below."
      );
      return;
    }

    stopRecognitionEngine();

    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onspeechstart = () => {
      setIsActivelySpeaking(true);
    };

    recognition.onspeechend = () => {
      setIsActivelySpeaking(false);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += ` ${res[0].transcript}`;
        } else {
          interim += ` ${res[0].transcript}`;
        }
      }

      const trimmedInterim = interim.trim();
      setInterimTranscript(trimmedInterim);
      setIsActivelySpeaking(trimmedInterim.length > 0);

      const spoken = finalChunk.trim();
      if (spoken) {
        setInterimTranscript("");
        setIsActivelySpeaking(false);

        const now = Date.now();
        const prev = lastSubmittedRef.current;
        if (
          spoken.toLowerCase() !== prev.text.toLowerCase() ||
          now - prev.at > 1500
        ) {
          lastSubmittedRef.current = { text: spoken, at: now };
          void submitConductorInstruction(spoken);
        }
      }
    };

    recognition.onerror = (e) => {
      if (
        e.error === "not-allowed" ||
        e.error === "service-not-allowed" ||
        e.error === "audio-capture"
      ) {
        micLockedOnRef.current = false;
        setMicLockedOn(false);
        setMicExplicitlyMuted(true);
        stopRecognitionEngine();
        setConductorMessage(
          "Microphone blocked. Tap the keyboard icon to type cues or allow mic access."
        );
      }
    };

    recognition.onend = () => {
      setIsActivelySpeaking(false);
      setInterimTranscript("");
      // Keep mic locked ON across browser idle timeouts until user taps to mute
      if (micLockedOnRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          if (micLockedOnRef.current) {
            startContinuousRecognition();
          }
        }, 250);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      if (micLockedOnRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          if (micLockedOnRef.current) startContinuousRecognition();
        }, 400);
      }
    }
  }, [stopRecognitionEngine, submitConductorInstruction]);

  useEffect(() => {
    return () => {
      micLockedOnRef.current = false;
      stopRecognitionEngine();
    };
  }, [stopRecognitionEngine]);

  const toggleVoiceConducting = useCallback(() => {
    void strudelEngine.unlockAudio();

    if (micLockedOnRef.current) {
      // Turn OFF -> RED muted state
      micLockedOnRef.current = false;
      setMicLockedOn(false);
      setMicExplicitlyMuted(true);
      stopRecognitionEngine();
      setConductorMessage("Mic muted. Tap the wave button to lock conducting back on.");
      return;
    }

    // Lock ON -> stays continuously armed until pressed again
    micLockedOnRef.current = true;
    setMicLockedOn(true);
    setMicExplicitlyMuted(false);
    setShowTextCue(false);
    setConductorMessage(
      "Voice conducting locked ON — speak anytime. Tap again to mute."
    );
    startContinuousRecognition();
  }, [startContinuousRecognition, stopRecognitionEngine]);

  // Card tap toggle (also ensures WebAudio is unlocked on gesture)
  const handleToggleMusician = useCallback((id: string) => {
    strudelEngine.unlockAudio();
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
    strudelEngine.unlockAudio();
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
    strudelEngine.unlockAudio();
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

  // U-shape orchestra seating:
  // Row 1 (outer U-arc of 5 around the webcam): Luna (top-left), Sonnet (mid-left), Gemini (center), Grok (mid-right), Llama (top-right)
  // Row 2 (closer concentric arc of up to 4 below): DeepSeek + any added musicians
  const outerArc = musicians.slice(0, 5);
  const innerArc = musicians.slice(5, 9);
  const overflowArc = musicians.slice(9);

  // U-curve vertical offsets for the 5-seat outer arc wrapping around the webcam
  const outerArcOffsets = [
    "-translate-y-10 sm:-translate-y-24 md:-translate-y-28", // 0: Top-left (GPT-6 Luna)
    "-translate-y-2 sm:-translate-y-8 md:-translate-y-10", // 1: Mid-left (Sonnet 5.5)
    "translate-y-3 sm:translate-y-2 md:translate-y-2", // 2: Bottom-center (Gemini 3 Pro)
    "-translate-y-2 sm:-translate-y-8 md:-translate-y-10", // 3: Mid-right (Grok 4)
    "-translate-y-10 sm:-translate-y-24 md:-translate-y-28", // 4: Top-right (Llama 4)
  ];

  // Gentle U-curve vertical offsets for the tighter 4-seat second row
  const getInnerArcOffset = (idx: number, count: number): string => {
    if (count <= 2) return "";
    if (count === 3) {
      return idx === 1 ? "translate-y-2 sm:translate-y-3" : "-translate-y-1";
    }
    // 4 seats: outer 2 slightly raised, middle 2 slightly lower
    return idx === 0 || idx === 3
      ? "-translate-y-2 sm:-translate-y-3"
      : "translate-y-2 sm:translate-y-3";
  };

  const upcomingSchedule = schedule.filter((ev) => !ev.executed);

  const inspectedAgent = useMemo(
    () => musicians.find((m) => m.id === inspectedAgentId) ?? null,
    [musicians, inspectedAgentId]
  );

  // Live snapshot ref for Strategy B (iPhone-compatible) 30 FPS canvas renderer — zero extra re-renders
  const liveLevelsRef = useRef<AudioLevels>({ mic: 0, app: 0, external: 0 });
  const stageSnapshotRef = useRef<StageRenderSnapshot>({
    musicians,
    isPlaying,
    seconds,
    bpm,
    activeBeat,
    micLockedOn,
    micExplicitlyMuted,
    isActivelySpeaking,
    isProcessingCue,
    isDucked,
    interimTranscript,
    conductorMessage,
    upcomingSchedule,
    camState,
    videoElement: null,
    inspectedAgent,
    draftCode,
    appLevel: 0,
    micLevel: 0,
  });

  useEffect(() => {
    stageSnapshotRef.current = {
      musicians,
      isPlaying,
      seconds,
      bpm,
      activeBeat,
      micLockedOn,
      micExplicitlyMuted,
      isActivelySpeaking,
      isProcessingCue,
      isDucked,
      interimTranscript,
      conductorMessage,
      upcomingSchedule,
      camState,
      videoElement: videoRef.current,
      inspectedAgent,
      draftCode,
      appLevel: liveLevelsRef.current.app,
      micLevel: liveLevelsRef.current.mic,
    };
  }, [
    musicians,
    isPlaying,
    seconds,
    bpm,
    activeBeat,
    micLockedOn,
    micExplicitlyMuted,
    isActivelySpeaking,
    isProcessingCue,
    isDucked,
    interimTranscript,
    conductorMessage,
    upcomingSchedule,
    camState,
    inspectedAgent,
    draftCode,
  ]);

  const getStageSnapshot = useCallback((): StageRenderSnapshot => {
    return {
      ...stageSnapshotRef.current,
      videoElement: videoRef.current,
      appLevel: liveLevelsRef.current.app,
      micLevel: liveLevelsRef.current.mic,
    };
  }, []);

  const handleRecordingLevels = useCallback((levels: AudioLevels) => {
    liveLevelsRef.current = levels;
  }, []);

  const openInspectModal = (m: MusicianAgent) => {
    setInspectedAgentId(m.id);
    setDraftCode(m.strudelCode);
  };

  const saveInspectedCode = () => {
    if (!inspectedAgentId) return;
    strudelEngine.unlockAudio();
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
    <div className="relative min-h-dvh w-full flex flex-col justify-between px-3 sm:px-6 pt-3 pb-5 overflow-x-hidden">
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
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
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
            onClick={() => {
              strudelEngine.unlockAudio();
              setIsPlaying((p) => !p);
            }}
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

          {audioStatus === "suspended" && (
            <button
              type="button"
              onClick={handleManualAudioUnlock}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-300/20 px-3 py-1.5 text-xs font-semibold text-amber-200 animate-pulse cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Tap for Sound</span>
            </button>
          )}

          {nextInactiveInOrder ? (
            <button
              type="button"
              onClick={handleCueNext}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-300/20 transition-colors cursor-pointer"
              title={`Bring in starting #${nextInactiveInOrder.startingOrder}: ${nextInactiveInOrder.instrument}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Cue {nextInactiveInOrder.instrument}</span>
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

          <RecordingControls
            getStageSnapshot={getStageSnapshot}
            onAudioLevelsChange={handleRecordingLevels}
            onStatusMessage={setConductorMessage}
          />

          <button
            type="button"
            onClick={() => setShowKeyModal(true)}
            title={
              openRouterKey.trim()
                ? "OpenRouter key active (stored only in your browser)"
                : "Add your OpenRouter API key (stored only in your browser)"
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
              openRouterKey.trim()
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20"
                : "border-amber-300/35 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20"
            }`}
          >
            <KeyRound className="w-3 h-3" />
            <span className="hidden md:inline">
              {openRouterKey.trim() ? "API Key" : "Add Key"}
            </span>
          </button>
        </div>

        {/* TOP-RIGHT: SILENT MASTER BPM + TIME CLOCK (seconds format) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Silent Master BPM pill with visual-only 4-beat conductor pulse */}
          <div
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/90 backdrop-blur px-2 sm:px-2.5 py-1.5"
            title="Silent master BPM grid — every Strudel instrument locks to this exact tempo (no clicking)"
          >
            <button
              type="button"
              onClick={() => setBpm((b) => Math.max(60, b - 5))}
              className="p-0.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Decrease BPM"
            >
              <Minus className="w-3 h-3" />
            </button>
            <div className="flex flex-col items-center leading-none px-0.5">
              <span className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
                {bpm}{" "}
                <span className="text-[9px] text-zinc-400 font-normal">BPM</span>
              </span>
              <div className="mt-1 flex items-center gap-1" aria-hidden="true">
                {[0, 1, 2, 3].map((b) => (
                  <span
                    key={b}
                    className={`h-1 w-1 rounded-full transition-all duration-75 ${
                      activeBeat === b
                        ? b === 0
                          ? "bg-amber-300 scale-125 shadow-[0_0_6px_rgba(251,191,36,0.9)]"
                          : "bg-zinc-200 scale-110"
                        : "bg-zinc-700"
                    }`}
                  />
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBpm((b) => Math.min(180, b + 5))}
              className="p-0.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Increase BPM"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div
            className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-zinc-900/90 backdrop-blur px-3 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.4)]"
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

      {/* CENTER STAGE: Wave Icon + Square Webcam + U-Shaped Orchestra Seating */}
      <main className="relative z-10 w-full max-w-4xl mx-auto flex-1 flex flex-col items-center justify-center py-3 sm:py-4">
        {/* WAVE-LIKE ICON ABOVE WEBCAM */}
        <div className="flex flex-col items-center mb-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceConducting}
              aria-label={
                micLockedOn
                  ? "Mute conducting microphone"
                  : "Lock on voice conducting"
              }
              title={
                micLockedOn
                  ? "Locked ON — tap to mute mic"
                  : "Tap to lock voice conducting ON"
              }
              className={`group relative inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-full border transition-all duration-200 cursor-pointer ${
                micLockedOn
                  ? "bg-emerald-400/15 border-emerald-400/70 text-emerald-200 shadow-[0_0_26px_rgba(52,211,153,0.28)]"
                  : micExplicitlyMuted
                    ? "bg-rose-500/20 border-rose-500/75 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.22)] hover:bg-rose-500/30"
                    : "bg-zinc-900/90 border-white/15 text-zinc-200 hover:border-white/35 hover:bg-zinc-800/90"
              }`}
            >
              {isProcessingCue ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
              ) : micExplicitlyMuted && !micLockedOn ? (
                <MicOff className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <div className="flex items-center gap-[3px] h-4">
                  {[0.45, 0.9, 0.65, 1, 0.6, 0.85, 0.4].map((h, idx) => (
                    <span
                      key={idx}
                      className={`w-[2.5px] rounded-full transition-colors ${
                        micLockedOn
                          ? isActivelySpeaking
                            ? "bg-amber-300 animate-wave-bar"
                            : "bg-emerald-300 animate-wave-bar"
                          : "bg-zinc-300 group-hover:bg-white"
                      }`}
                      style={{
                        height: `${Math.round(h * 16)}px`,
                        animationDelay: `${idx * 0.09}s`,
                      }}
                    />
                  ))}
                </div>
              )}
              <span className="text-[11px] font-medium tracking-wide uppercase inline-flex items-center gap-1">
                {micLockedOn ? (
                  <>
                    <Lock className="w-2.5 h-2.5" />
                    <span>
                      {isProcessingCue
                        ? "Syncing"
                        : isActivelySpeaking
                          ? "Hearing"
                          : "Mic On"}
                    </span>
                  </>
                ) : micExplicitlyMuted ? (
                  <span>Mic Off</span>
                ) : (
                  <span>Conduct</span>
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                strudelEngine.unlockAudio();
                setShowTextCue((s) => !s);
              }}
              title="Type a conducting cue instead"
              className={`p-2 rounded-full border transition-colors cursor-pointer ${
                showTextCue
                  ? "border-amber-300/60 bg-amber-300/15 text-amber-200"
                  : "border-white/10 bg-zinc-900/80 text-zinc-400 hover:text-white hover:border-white/25"
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          </div>

          {isDucked && (
            <div className="mt-1 inline-flex items-center gap-1.5 text-[10px] text-amber-200/90">
              <VolumeX className="w-3 h-3" />
              <span>Orchestra volume ducked while you direct</span>
            </div>
          )}
        </div>

        {/* SQUARE WEBCAM WITH SMOOTHENED BORDER RADIUS AT TOP CENTER */}
        <div className="relative z-20">
          <div
            className={`relative w-28 h-28 sm:w-36 sm:h-36 md:w-40 md:h-40 rounded-[26px] sm:rounded-[32px] overflow-hidden border-2 transition-all duration-300 bg-zinc-900/90 shadow-[0_18px_50px_rgba(0,0,0,0.65)] ${
              micLockedOn
                ? isActivelySpeaking
                  ? "border-amber-300 shadow-[0_0_38px_rgba(251,191,36,0.35)]"
                  : "border-emerald-400/70 shadow-[0_0_28px_rgba(52,211,153,0.22)]"
                : micExplicitlyMuted
                  ? "border-rose-500/50"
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
                    <Camera className="w-5 h-5 text-zinc-400 animate-pulse mb-1" />
                    <span className="text-[10px] uppercase tracking-widest text-zinc-400">
                      Allow Cam
                    </span>
                  </>
                ) : (
                  <>
                    <CameraOff className="w-5 h-5 text-zinc-500 mb-1" />
                    <span className="text-[10px] text-zinc-400 leading-tight">
                      Cam Off
                    </span>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="mt-1 text-[10px] text-amber-300 underline underline-offset-2 cursor-pointer"
                    >
                      Enable
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-black/55 backdrop-blur-md border border-white/10 px-2 py-0.5 text-[8px] uppercase tracking-[0.18em] text-zinc-200 whitespace-nowrap">
              Conductor
            </div>
          </div>
        </div>

        {/* LIVE TRANSCRIPT / TEXT CUE INPUT / CONDUCTOR FEEDBACK */}
        <div className="relative z-20 mt-2.5 w-full max-w-sm flex flex-col items-center gap-1.5 min-h-[24px]">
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
                className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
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
            <p className="text-xs text-amber-200 font-medium text-center px-3 py-1 rounded-full bg-amber-300/10 border border-amber-300/20">
              “{interimTranscript}”
            </p>
          ) : (
            <p className="text-[11px] text-zinc-400 text-center max-w-xs leading-snug">
              {audioStatus === "loading" && isPlaying
                ? "Warming up Strudel synths & soundfonts..."
                : audioStatus === "suspended"
                  ? "Browser paused audio — tap 'Tap for Sound' or any musician."
                  : audioError
                    ? `Strudel error: ${audioError}`
                    : conductorMessage}
            </p>
          )}
        </div>

        {/* MOBILE-FRIENDLY ONE-TAP VIBE CHIPS */}
        <div
          aria-label="Quick Vibe Cues"
          className="relative z-20 mt-2.5 w-full max-w-xl flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto pb-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {VIBE_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              disabled={isProcessingCue}
              onClick={() => {
                void strudelEngine.unlockAudio();
                void submitConductorInstruction(chip.prompt);
              }}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.1] hover:border-amber-300/40 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* UPCOMING SCHEDULED CUES STRIP */}
        {upcomingSchedule.length > 0 && (
          <div className="relative z-20 mt-2 flex flex-wrap items-center justify-center gap-1.5 max-w-xl">
            {upcomingSchedule.map((ev) => (
              <span
                key={ev.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-0.5 text-[10px] font-mono text-amber-200"
              >
                <span>@{ev.triggerSecond}s</span>
                <span className="text-zinc-200 font-sans">
                  {ev.description}
                </span>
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

        {/* ORCHESTRA SEATING FORMATION: U-SHAPE AROUND WEBCAM */}
        <section
          aria-label="AI Orchestra Seating Formation"
          className="relative z-10 mt-6 sm:mt-4 w-full max-w-[380px] sm:max-w-[660px] md:max-w-[780px] flex flex-col items-center"
        >
          {/* Subtle decorative orchestra arc guide line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 sm:-top-16 left-1/2 -translate-x-1/2 w-[92%] h-[170px] sm:h-[240px] rounded-b-[999px] border-b border-x border-white/[0.04]"
          />

          {/* ROW 1 — 5-seat U-arc wrapping around the conductor (flows in from LEFT) */}
          <div className="animate-row-left w-full grid grid-cols-5 gap-1.5 sm:gap-4 md:gap-6 items-start justify-items-center pt-2 sm:pt-4">
            {outerArc.map((musician, idx) => (
              <MusicianCard
                key={musician.id}
                musician={musician}
                isAudible={isMusicianAudible(musician)}
                isDucked={isDucked}
                queuedCue={getQueuedCueForAgent(musician.id)}
                onToggle={handleToggleMusician}
                onInspect={openInspectModal}
                className={outerArcOffsets[idx] ?? ""}
              />
            ))}
          </div>

          {/* ROW 2 — up to 4 seats, closer together in a concentric arc (flows in from RIGHT) */}
          {innerArc.length > 0 && (
            <div className="animate-row-right mt-5 sm:mt-8 w-full max-w-[290px] sm:max-w-[440px] md:max-w-[500px] flex items-start justify-center gap-3 sm:gap-6 md:gap-8">
              {innerArc.map((musician, idx) => (
                <MusicianCard
                  key={musician.id}
                  musician={musician}
                  isAudible={isMusicianAudible(musician)}
                  isDucked={isDucked}
                  queuedCue={getQueuedCueForAgent(musician.id)}
                  onToggle={handleToggleMusician}
                  onInspect={openInspectModal}
                  className={getInnerArcOffset(idx, innerArc.length)}
                />
              ))}
            </div>
          )}

          {/* OVERFLOW ROW if user adds > 9 musicians */}
          {overflowArc.length > 0 && (
            <div className="animate-row-left mt-6 w-full max-w-[360px] sm:max-w-[520px] flex flex-wrap items-start justify-center gap-3 sm:gap-6">
              {overflowArc.map((musician) => (
                <MusicianCard
                  key={musician.id}
                  musician={musician}
                  isAudible={isMusicianAudible(musician)}
                  isDucked={isDucked}
                  queuedCue={getQueuedCueForAgent(musician.id)}
                  onToggle={handleToggleMusician}
                  onInspect={openInspectModal}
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

      {/* BROWSER-ONLY OPENROUTER API KEY MODAL */}
      {showKeyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowKeyModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/15 bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-300" />
                <h3 className="font-oswald text-lg uppercase tracking-wide text-white">
                  Your OpenRouter API Key
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="password"
              value={openRouterKey}
              onChange={(e) => onChangeOpenRouterKey(e.target.value)}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-2xl border border-white/12 bg-zinc-900 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-amber-300/60"
            />

            <p className="mt-2.5 text-[11px] text-zinc-400 leading-relaxed">
              Never saved on our servers — stored strictly in your own browser
              and sent directly to OpenRouter when you conduct. Open-source on{" "}
              <a
                href="https://github.com/zkarimi22/agentorchestra"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-200 underline underline-offset-2 hover:text-white"
              >
                GitHub
              </a>
              .
            </p>

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onChangeOpenRouterKey("")}
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                Clear Key
              </button>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded-xl bg-zinc-100 text-zinc-950 px-4 py-2 text-xs font-semibold hover:bg-white cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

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

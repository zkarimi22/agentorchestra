"use client";

import {
  AudioLevels,
  AudioPipelineDiagnostics,
  recordingAudioPipeline,
} from "./audioPipeline";
import {
  RecordingCapabilities,
  RecordingStrategy,
  detectRecordingCapabilities,
  getExtensionForMimeType,
} from "./capabilities";
import {
  StageCanvasRenderer,
  StageRenderSnapshot,
} from "./stageCanvasRenderer";

export interface CompletedRecording {
  blob: Blob;
  url: string;
  file: File;
  mimeType: string;
  extension: string;
  durationMs: number;
  sizeBytes: number;
  strategy: RecordingStrategy;
  audioOnly: boolean;
  diagnostics: AudioPipelineDiagnostics;
  warning?: string;
}

export interface StartRecordingOptions {
  preferredStrategy?: RecordingStrategy;
  getStageSnapshot: () => StageRenderSnapshot;
  existingMicStream?: MediaStream | null;
  includeMic?: boolean;
  onInterrupted?: (result: CompletedRecording | null, reason: string) => void;
  onWarning?: (warning: string) => void;
}

// Conservative memory guard for iOS WKWebView tabs (~180 MB)
const MOBILE_MAX_BYTES = 180 * 1024 * 1024;
const DESKTOP_MAX_BYTES = 500 * 1024 * 1024;

export class RecordingSessionController {
  private recorder: MediaRecorder | null = null;
  private canvasRenderer: StageCanvasRenderer | null = null;
  private displayStream: MediaStream | null = null;
  private combinedStream: MediaStream | null = null;

  private chunks: Blob[] = [];
  private totalBytes = 0;
  private startedAt = 0;
  private activeStrategy: RecordingStrategy = "app-canvas";
  private activeMimeType = "";
  private isAudioOnly = false;
  private recording = false;
  private stopping = false;
  private warningMessage: string | undefined;

  private capabilities: RecordingCapabilities;
  private onInterruptedCb:
    | ((result: CompletedRecording | null, reason: string) => void)
    | null = null;
  private onWarningCb: ((warning: string) => void) | null = null;
  private boundVisibilityChange: (() => void) | null = null;
  private stopPromiseResolver:
    | ((rec: CompletedRecording | null) => void)
    | null = null;

  constructor() {
    this.capabilities = detectRecordingCapabilities();
  }

  getCapabilities(): RecordingCapabilities {
    this.capabilities = detectRecordingCapabilities();
    return this.capabilities;
  }

  isRecording(): boolean {
    return this.recording;
  }

  getActiveStrategy(): RecordingStrategy {
    return this.activeStrategy;
  }

  getAudioLevels(): AudioLevels {
    return recordingAudioPipeline.getLevels();
  }

  getElapsedMs(): number {
    if (!this.recording || this.startedAt === 0) return 0;
    return Math.max(0, Date.now() - this.startedAt);
  }

  async start(options: StartRecordingOptions): Promise<{
    strategy: RecordingStrategy;
    mimeType: string;
    audioOnly: boolean;
    warning?: string;
  }> {
    if (this.recording) {
      throw new Error("A recording session is already in progress.");
    }

    this.capabilities = detectRecordingCapabilities();
    if (!this.capabilities.supportsMediaRecorder) {
      throw new Error(
        "MediaRecorder is not supported in this browser. Update iOS/Chrome or try Safari/Chrome on a supported version."
      );
    }

    this.chunks = [];
    this.totalBytes = 0;
    this.stopping = false;
    this.warningMessage = undefined;
    this.onInterruptedCb = options.onInterrupted ?? null;
    this.onWarningCb = options.onWarning ?? null;

    // 1. Prepare centralized Web Audio pipeline (Strudel app audio + microphone + any incoming streams)
    const { mixedStream, micError } = await recordingAudioPipeline.prepare({
      existingMicStream: options.existingMicStream ?? null,
      includeMic: options.includeMic !== false,
    });

    if (micError) {
      this.warningMessage = micError;
      this.onWarningCb?.(micError);
    }

    // 2. Acquire video track based on runtime capabilities
    let strategy: RecordingStrategy =
      options.preferredStrategy ??
      this.capabilities.recommendedStrategy ??
      "audio-only";

    let videoTrack: MediaStreamTrack | null = null;

    // Strategy A: Native screen/tab capture (desktop only — never assumed on iOS)
    if (strategy === "display-media") {
      if (!this.capabilities.supportsDisplayMedia) {
        strategy = this.capabilities.supportsCanvasCapture
          ? "app-canvas"
          : "audio-only";
      } else {
        try {
          // Request video-only from getDisplayMedia; we mix all audio internally to avoid duplicate audio
          const display = await navigator.mediaDevices.getDisplayMedia({
            video: {
              frameRate: { ideal: 30, max: 30 },
            },
            audio: false,
          });
          const track = display.getVideoTracks()[0];
          if (track && track.readyState === "live") {
            this.displayStream = display;
            videoTrack = track;
          } else {
            display.getTracks().forEach((t) => t.stop());
            throw new Error("Screen capture returned no live video track.");
          }
        } catch (err) {
          // If user dismissed screen share or browser denied it, cleanly fall back to Strategy B (App Canvas)
          if (this.capabilities.supportsCanvasCapture) {
            strategy = "app-canvas";
            const msg =
              err instanceof DOMException && err.name === "NotAllowedError"
                ? "Screen capture dismissed — switched to in-app stage canvas recording."
                : "Native screen capture unavailable — switched to in-app stage canvas recording.";
            this.warningMessage = msg;
            this.onWarningCb?.(msg);
          } else {
            strategy = "audio-only";
          }
        }
      }
    }

    // Strategy B: iPhone-compatible live canvas renderer
    if (strategy === "app-canvas" && !videoTrack) {
      if (this.capabilities.supportsCanvasCapture) {
        try {
          const renderer = new StageCanvasRenderer(options.getStageSnapshot);
          const canvasStream = renderer.start();
          const track = canvasStream.getVideoTracks()[0];
          if (track && track.readyState === "live") {
            this.canvasRenderer = renderer;
            videoTrack = track;
          } else {
            renderer.stop();
            throw new Error("Canvas stream returned no live video track.");
          }
        } catch (err) {
          console.warn(
            "[RecordingSessionController] Canvas capture failed, falling back to audio-only:",
            err
          );
          strategy = "audio-only";
          const msg =
            "Video capture could not start on this device — recording mixed audio (your voice + orchestra) instead.";
          this.warningMessage = msg;
          this.onWarningCb?.(msg);
        }
      } else {
        strategy = "audio-only";
        const msg =
          "Canvas video capture is unavailable in this browser — recording mixed audio (your voice + orchestra) instead.";
        this.warningMessage = msg;
        this.onWarningCb?.(msg);
      }
    }

    // 3. Build combined MediaStream & initialize MediaRecorder with codec fallback
    const audioTracks = mixedStream.getAudioTracks();
    const audioOnly = strategy === "audio-only" || !videoTrack;
    const tracks: MediaStreamTrack[] = videoTrack
      ? [videoTrack, ...audioTracks]
      : [...audioTracks];

    if (tracks.length === 0) {
      this.cleanupCaptureSources();
      throw new Error("No audio or video tracks available to record.");
    }

    const combined = new MediaStream(tracks);
    this.combinedStream = combined;

    const recorderInit = this.createMediaRecorderWithFallback(
      combined,
      audioOnly,
      audioTracks
    );

    this.recorder = recorderInit.recorder;
    this.activeMimeType = recorderInit.mimeType;
    this.isAudioOnly = recorderInit.audioOnly;
    this.activeStrategy = recorderInit.audioOnly ? "audio-only" : strategy;
    if (recorderInit.warning) {
      this.warningMessage = recorderInit.warning;
      this.onWarningCb?.(recorderInit.warning);
    }

    const maxBytes = this.capabilities.isMobile
      ? MOBILE_MAX_BYTES
      : DESKTOP_MAX_BYTES;

    this.recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
        this.totalBytes += ev.data.size;
        if (this.totalBytes >= maxBytes && !this.stopping) {
          const msg =
            "Recording reached device memory limit and was saved automatically.";
          this.warningMessage = msg;
          this.onWarningCb?.(msg);
          void this.finishDueToInterruption(msg);
        }
      }
    };

    this.recorder.onerror = (ev) => {
      console.error("[RecordingSessionController] MediaRecorder error:", ev);
      if (!this.stopping) {
        void this.finishDueToInterruption(
          "Recording was interrupted by the browser."
        );
      }
    };

    this.recorder.onstop = () => {
      const completed = this.buildCompletedRecording();
      this.cleanupCaptureSources();
      this.recording = false;
      this.stopping = false;
      if (this.stopPromiseResolver) {
        const resolve = this.stopPromiseResolver;
        this.stopPromiseResolver = null;
        resolve(completed);
      }
    };

    // If native screen share track ends (user clicks "Stop sharing" in browser bar), finalize cleanly
    if (videoTrack) {
      videoTrack.onended = () => {
        if (this.recording && !this.stopping) {
          void this.finishDueToInterruption(
            "Video capture ended — your recording has been saved."
          );
        }
      };
    }

    // Handle iOS/mobile tab backgrounding gracefully
    this.boundVisibilityChange = () => {
      if (!this.recording || this.stopping) return;
      if (document.visibilityState === "hidden") {
        const msg = this.capabilities.isIOS
          ? "App went to background — iOS may pause capture until you return."
          : "Tab backgrounded during recording.";
        this.onWarningCb?.(msg);
      } else if (document.visibilityState === "visible") {
        // Check if iOS killed the recorder or tracks while backgrounded
        if (this.recorder && this.recorder.state === "inactive") {
          void this.finishDueToInterruption(
            "Recording stopped while the app was backgrounded."
          );
        }
      }
    };
    document.addEventListener("visibilitychange", this.boundVisibilityChange);

    // Start recording with 1s incremental chunks so memory stays smooth and partial data is preserved
    try {
      this.recorder.start(1000);
    } catch {
      this.recorder.start();
    }

    this.startedAt = Date.now();
    this.recording = true;

    return {
      strategy: this.activeStrategy,
      mimeType: this.activeMimeType,
      audioOnly: this.isAudioOnly,
      warning: this.warningMessage,
    };
  }

  private createMediaRecorderWithFallback(
    stream: MediaStream,
    audioOnly: boolean,
    audioTracks: MediaStreamTrack[]
  ): {
    recorder: MediaRecorder;
    mimeType: string;
    audioOnly: boolean;
    warning?: string;
  } {
    const preferred = audioOnly
      ? this.capabilities.preferredAudioMimeType
      : this.capabilities.preferredVideoMimeType;

    // Attempt 1: Preferred codec (MP4 H.264+AAC on iOS/Safari, WebM VP9/VP8 on desktop)
    if (preferred) {
      try {
        const rec = new MediaRecorder(stream, {
          mimeType: preferred,
          videoBitsPerSecond: audioOnly
            ? undefined
            : this.capabilities.isMobile
              ? 2_200_000
              : 3_500_000,
          audioBitsPerSecond: 128_000,
        });
        return { recorder: rec, mimeType: rec.mimeType || preferred, audioOnly };
      } catch (err) {
        console.warn(
          `[RecordingSessionController] MediaRecorder failed with mimeType "${preferred}", trying default:`,
          err
        );
      }
    }

    // Attempt 2: Browser default codec on the combined stream
    try {
      const rec = new MediaRecorder(stream);
      return {
        recorder: rec,
        mimeType: rec.mimeType || (audioOnly ? "audio/mp4" : "video/mp4"),
        audioOnly,
      };
    } catch (err) {
      console.warn(
        "[RecordingSessionController] Default video MediaRecorder failed:",
        err
      );
    }

    // Attempt 3: Fall back cleanly to mixed-audio-only recording if video codec init failed
    if (!audioOnly && audioTracks.length > 0) {
      this.canvasRenderer?.stop();
      this.canvasRenderer = null;
      this.displayStream?.getTracks().forEach((t) => t.stop());
      this.displayStream = null;

      const audioOnlyStream = new MediaStream(audioTracks);
      this.combinedStream = audioOnlyStream;

      const audioMime = this.capabilities.preferredAudioMimeType;
      const rec = audioMime
        ? new MediaRecorder(audioOnlyStream, { mimeType: audioMime })
        : new MediaRecorder(audioOnlyStream);

      return {
        recorder: rec,
        mimeType: rec.mimeType || audioMime || "audio/mp4",
        audioOnly: true,
        warning:
          "Video codec initialization failed on this browser — switched to mixed audio recording (your voice + orchestra).",
      };
    }

    throw new Error(
      "Unable to initialize MediaRecorder with any supported codec on this browser."
    );
  }

  private async finishDueToInterruption(reason: string): Promise<void> {
    const result = await this.stop();
    this.onInterruptedCb?.(result, reason);
  }

  async stop(): Promise<CompletedRecording | null> {
    if (!this.recording || !this.recorder) {
      this.cleanupCaptureSources();
      return null;
    }

    if (this.stopping) {
      return new Promise((resolve) => {
        const prev = this.stopPromiseResolver;
        this.stopPromiseResolver = (res) => {
          prev?.(res);
          resolve(res);
        };
      });
    }

    this.stopping = true;

    return new Promise<CompletedRecording | null>((resolve) => {
      this.stopPromiseResolver = resolve;

      if (this.recorder && this.recorder.state !== "inactive") {
        try {
          this.recorder.requestData?.();
        } catch {
          // ignore if unsupported
        }
        try {
          this.recorder.stop();
        } catch {
          const completed = this.buildCompletedRecording();
          this.cleanupCaptureSources();
          this.recording = false;
          this.stopping = false;
          this.stopPromiseResolver = null;
          resolve(completed);
        }
      } else {
        const completed = this.buildCompletedRecording();
        this.cleanupCaptureSources();
        this.recording = false;
        this.stopping = false;
        this.stopPromiseResolver = null;
        resolve(completed);
      }
    });
  }

  private buildCompletedRecording(): CompletedRecording | null {
    const diagnostics = recordingAudioPipeline.getDiagnostics();
    const durationMs = Math.max(0, Date.now() - this.startedAt);

    if (this.chunks.length === 0) {
      return null;
    }

    const mimeType =
      this.activeMimeType ||
      this.chunks[0]?.type ||
      (this.isAudioOnly ? "audio/mp4" : "video/mp4");

    const blob = new Blob(this.chunks, { type: mimeType });
    if (blob.size === 0) {
      return null;
    }

    const extension = getExtensionForMimeType(mimeType, this.isAudioOnly);
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-")
      .slice(0, 19);
    const filename = `agent-orchestra-${stamp}.${extension}`;
    const file = new File([blob], filename, { type: mimeType });
    const url = URL.createObjectURL(blob);

    return {
      blob,
      url,
      file,
      mimeType,
      extension,
      durationMs,
      sizeBytes: blob.size,
      strategy: this.activeStrategy,
      audioOnly: this.isAudioOnly,
      diagnostics,
      warning: this.warningMessage,
    };
  }

  private cleanupCaptureSources(): void {
    if (this.boundVisibilityChange) {
      document.removeEventListener(
        "visibilitychange",
        this.boundVisibilityChange
      );
      this.boundVisibilityChange = null;
    }

    this.canvasRenderer?.stop();
    this.canvasRenderer = null;

    if (this.displayStream) {
      this.displayStream.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
    }

    this.combinedStream = null;
    this.recorder = null;
    this.chunks = [];
    this.totalBytes = 0;

    // Release audio pipeline tap (keep owned mic stopped when idle so iOS mic indicator turns off)
    recordingAudioPipeline.release({ stopOwnedMic: true });
  }
}

export const recordingController = new RecordingSessionController();

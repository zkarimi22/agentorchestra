"use client";

import { strudelEngine } from "@/lib/strudelEngine";

export interface AudioLevels {
  mic: number; // 0..1 normalized RMS
  app: number; // 0..1 normalized RMS
  external: number; // 0..1 normalized RMS
}

export interface AudioPipelineDiagnostics {
  micActive: boolean;
  appSourceConnected: boolean;
  externalSourceCount: number;
  sawMicSignal: boolean;
  sawAppSignal: boolean;
  sawExternalSignal: boolean;
  audioContextState: AudioContextState | "uninitialized";
}

interface ExternalSourceEntry {
  id: string;
  stream: MediaStream;
  sourceNode: MediaStreamAudioSourceNode;
  gainNode: GainNode;
}

/**
 * Centralized Web Audio mixing pipeline for in-app recording.
 *
 * Audio Graph (all on the shared Strudel AudioContext):
 *
 *   [Strudel superdough destinationGain] ──► (speakers untouched via ctx.destination)
 *                                       └──► [appGain] ──► [appAnalyser] ──┐
 *                                                                          ▼
 *   [Mic MediaStream] ──► [micSource] ────► [micGain] ──► [micAnalyser] ──┼──► [limiter] ──► [MediaStreamDestination]
 *   (NEVER connected to ctx.destination!)                                  ▲
 *                                                                          │
 *   [Incoming WebRTC / AI Audio] ─────────► [extGain] ──► [extAnalyser] ──┘
 */
export class RecordingAudioPipeline {
  private ctx: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;

  private appGain: GainNode | null = null;
  private appAnalyser: AnalyserNode | null = null;
  private tappedAppNode: AudioNode | null = null;

  private micGain: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private ownsMicStream = false;

  private externalMixGain: GainNode | null = null;
  private externalAnalyser: AnalyserNode | null = null;
  private externalSources = new Map<string, ExternalSourceEntry>();

  private appBuffer: Float32Array<ArrayBuffer> | null = null;
  private micBuffer: Float32Array<ArrayBuffer> | null = null;
  private extBuffer: Float32Array<ArrayBuffer> | null = null;

  private sawMicSignal = false;
  private sawAppSignal = false;
  private sawExternalSignal = false;

  private tapWatchTimer: number | null = null;
  private unsubscribeCtxChange: (() => void) | null = null;
  private boundHandleDeviceChange: (() => void) | null = null;
  private boundHandleCtxStateChange: (() => void) | null = null;

  /**
   * Initializes the mixer on the shared Strudel AudioContext and attaches
   * both Strudel application audio and the microphone stream.
   */
  async prepare(options?: {
    existingMicStream?: MediaStream | null;
    includeMic?: boolean;
    appVolume?: number;
    micVolume?: number;
  }): Promise<{
    mixedStream: MediaStream;
    micGranted: boolean;
    micError?: string;
  }> {
    // Ensure Strudel's AudioContext is initialized and unlocked on user gesture
    await strudelEngine.unlockAudio();
    const sharedCtx = strudelEngine.getAudioContext();
    if (!sharedCtx) {
      throw new Error("Web Audio API AudioContext is unavailable in this browser.");
    }

    if (sharedCtx.state === "suspended") {
      await sharedCtx.resume();
    }

    this.buildGraphOnContext(sharedCtx, {
      appVolume: options?.appVolume ?? 1.0,
      micVolume: options?.micVolume ?? 1.15,
    });

    this.sawMicSignal = false;
    this.sawAppSignal = false;
    this.sawExternalSignal = false;

    // Tap Strudel's master output node (and keep watching for replacements)
    this.ensureAppSourceTapped();
    this.startMonitoring();

    // Attach or acquire microphone stream without duplicating an existing live stream
    let micGranted = false;
    let micError: string | undefined;

    if (options?.includeMic !== false) {
      const micResult = await this.ensureMicrophoneAttached(
        options?.existingMicStream ?? null
      );
      micGranted = micResult.granted;
      micError = micResult.error;
    }

    if (!this.destination) {
      throw new Error("Failed to create MediaStreamAudioDestinationNode.");
    }

    return {
      mixedStream: this.destination.stream,
      micGranted,
      micError,
    };
  }

  private buildGraphOnContext(
    ctx: AudioContext,
    gains: { appVolume: number; micVolume: number }
  ): void {
    if (this.ctx === ctx && this.destination && this.limiter) {
      if (this.appGain) this.appGain.gain.value = gains.appVolume;
      if (this.micGain) this.micGain.gain.value = gains.micVolume;
      return;
    }

    this.teardownGraphOnly();
    this.ctx = ctx;

    // Soft brickwall limiter prevents clipping when mic + 6-layer orchestra overlap
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;

    const destination = ctx.createMediaStreamDestination();
    limiter.connect(destination);

    // iOS WebKit MediaRecorder MP4 safeguard: feed an inaudible (-100 dB) keepalive
    // signal into the destination so AAC audio track timestamps stay locked from frame 0
    // even if recording starts while paused or silent.
    try {
      const keepAliveOsc = ctx.createOscillator();
      const keepAliveGain = ctx.createGain();
      keepAliveGain.gain.value = 0.00001;
      keepAliveOsc.connect(keepAliveGain);
      keepAliveGain.connect(limiter);
      keepAliveOsc.start();
      this.keepAliveOsc = keepAliveOsc;
      this.keepAliveGain = keepAliveGain;
    } catch {
      // ignore if oscillator cannot start yet
    }

    // Application audio branch (Strudel)
    const appGain = ctx.createGain();
    appGain.gain.value = gains.appVolume;
    const appAnalyser = ctx.createAnalyser();
    appAnalyser.fftSize = 256;
    appAnalyser.smoothingTimeConstant = 0.65;
    appGain.connect(appAnalyser);
    appAnalyser.connect(limiter);

    // Microphone branch — NEVER routed to ctx.destination!
    const micGain = ctx.createGain();
    micGain.gain.value = gains.micVolume;
    const micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 256;
    micAnalyser.smoothingTimeConstant = 0.65;
    micGain.connect(micAnalyser);
    micAnalyser.connect(limiter);

    // External incoming streams branch (WebRTC / AI TTS / HTMLAudio streams)
    const externalMixGain = ctx.createGain();
    externalMixGain.gain.value = 1.0;
    const externalAnalyser = ctx.createAnalyser();
    externalAnalyser.fftSize = 256;
    externalAnalyser.smoothingTimeConstant = 0.65;
    externalMixGain.connect(externalAnalyser);
    externalAnalyser.connect(limiter);

    this.limiter = limiter;
    this.destination = destination;
    this.appGain = appGain;
    this.appAnalyser = appAnalyser;
    this.micGain = micGain;
    this.micAnalyser = micAnalyser;
    this.externalMixGain = externalMixGain;
    this.externalAnalyser = externalAnalyser;

    this.appBuffer = new Float32Array(new ArrayBuffer(appAnalyser.fftSize * 4));
    this.micBuffer = new Float32Array(new ArrayBuffer(micAnalyser.fftSize * 4));
    this.extBuffer = new Float32Array(
      new ArrayBuffer(externalAnalyser.fftSize * 4)
    );

    // Re-attach any previously registered external streams to the new context
    const prevExternal = Array.from(this.externalSources.values());
    this.externalSources.clear();
    for (const entry of prevExternal) {
      if (entry.stream.getAudioTracks().some((t) => t.readyState === "live")) {
        this.attachExternalStream(entry.id, entry.stream, entry.gainNode.gain.value);
      }
    }

    // Re-attach existing mic stream if still live
    if (this.micStream && this.hasLiveAudioTrack(this.micStream)) {
      this.connectMicStreamToGraph(this.micStream);
    }

    // Auto-resume AudioContext if suspended by iOS route change or interruption
    this.boundHandleCtxStateChange = () => {
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
    };
    ctx.addEventListener("statechange", this.boundHandleCtxStateChange);
  }

  private hasLiveAudioTrack(stream: MediaStream | null): boolean {
    if (!stream) return false;
    return stream.getAudioTracks().some((t) => t.readyState === "live");
  }

  /**
   * Reuses an existing live microphone stream if available; otherwise requests
   * one with echo cancellation & noise suppression to avoid speaker bleed.
   */
  private async ensureMicrophoneAttached(
    providedStream: MediaStream | null
  ): Promise<{ granted: boolean; error?: string }> {
    // 1. Prefer caller's existing live microphone stream (no duplicate request!)
    if (this.hasLiveAudioTrack(providedStream)) {
      if (this.micStream !== providedStream) {
        if (this.ownsMicStream && this.micStream) {
          this.micStream.getTracks().forEach((t) => t.stop());
        }
        this.micStream = providedStream;
        this.ownsMicStream = false;
      }
      this.connectMicStreamToGraph(providedStream!);
      return { granted: true };
    }

    // 2. Reuse our own previously acquired live microphone stream
    if (this.hasLiveAudioTrack(this.micStream)) {
      this.connectMicStreamToGraph(this.micStream!);
      return { granted: true };
    }

    // 3. Request a single clean microphone stream with acoustic echo cancellation
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return {
        granted: false,
        error: "Microphone capture is not supported in this browser.",
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.micStream = stream;
      this.ownsMicStream = true;
      this.connectMicStreamToGraph(stream);
      return { granted: true };
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission was denied — recording application audio only."
          : "Could not access microphone — recording application audio only.";
      return { granted: false, error: message };
    }
  }

  private connectMicStreamToGraph(stream: MediaStream): void {
    if (!this.ctx || !this.micGain) return;
    try {
      this.micSource?.disconnect();
    } catch {
      // ignore
    }
    try {
      const src = this.ctx.createMediaStreamSource(stream);
      src.connect(this.micGain);
      this.micSource = src;
    } catch (err) {
      console.warn("[RecordingAudioPipeline] Failed to bind mic stream:", err);
    }
  }

  /**
   * Taps Strudel superdough's master destinationGain node in parallel.
   * Safe to call repeatedly — only reconnects if superdough replaced the node.
   */
  ensureAppSourceTapped(): boolean {
    if (!this.ctx || !this.appGain) return false;
    const masterGain = strudelEngine.getAppMasterGainNode();
    if (!masterGain) return false;

    if (this.tappedAppNode === masterGain) {
      return true;
    }

    if (this.tappedAppNode) {
      try {
        this.tappedAppNode.disconnect(this.appGain);
      } catch {
        // previous node may already be disconnected/disposed
      }
      this.tappedAppNode = null;
    }

    try {
      masterGain.connect(this.appGain);
      this.tappedAppNode = masterGain;
      return true;
    } catch (err) {
      console.warn(
        "[RecordingAudioPipeline] Could not tap Strudel master node:",
        err
      );
      return false;
    }
  }

  /**
   * Attaches or replaces an incoming WebRTC / AI speech / HTMLMediaElement audio
   * stream dynamically during an active recording.
   */
  attachExternalStream(
    id: string,
    stream: MediaStream,
    gain = 1.0
  ): boolean {
    if (!this.ctx || !this.externalMixGain) return false;
    if (!this.hasLiveAudioTrack(stream)) return false;

    this.detachExternalStream(id);

    try {
      const sourceNode = this.ctx.createMediaStreamSource(stream);
      const gainNode = this.ctx.createGain();
      gainNode.gain.value = gain;
      sourceNode.connect(gainNode);
      gainNode.connect(this.externalMixGain);

      this.externalSources.set(id, { id, stream, sourceNode, gainNode });
      return true;
    } catch (err) {
      console.warn(
        `[RecordingAudioPipeline] Failed to attach external stream "${id}":`,
        err
      );
      return false;
    }
  }

  detachExternalStream(id: string): void {
    const existing = this.externalSources.get(id);
    if (!existing) return;
    try {
      existing.sourceNode.disconnect();
      existing.gainNode.disconnect();
    } catch {
      // ignore
    }
    this.externalSources.delete(id);
  }

  getSharedMicStream(): MediaStream | null {
    return this.hasLiveAudioTrack(this.micStream) ? this.micStream : null;
  }

  private startMonitoring(): void {
    this.stopMonitoring();

    // Watch for Strudel AudioContext recreation or superdough controller resets
    this.unsubscribeCtxChange = strudelEngine.onAudioContextChange((newCtx) => {
      this.buildGraphOnContext(newCtx, {
        appVolume: this.appGain?.gain.value ?? 1.0,
        micVolume: this.micGain?.gain.value ?? 1.15,
      });
      this.ensureAppSourceTapped();
    });

    // Periodically verify superdough destinationGain hasn't been replaced on reset()
    this.tapWatchTimer = window.setInterval(() => {
      this.ensureAppSourceTapped();
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
    }, 500);

    // Handle audio route changes (Bluetooth headphones / AirPods connect/disconnect on iOS)
    if (typeof navigator !== "undefined" && navigator.mediaDevices) {
      this.boundHandleDeviceChange = () => {
        if (this.ctx && this.ctx.state === "suspended") {
          void this.ctx.resume().catch(() => undefined);
        }
        this.ensureAppSourceTapped();
      };
      navigator.mediaDevices.addEventListener?.(
        "devicechange",
        this.boundHandleDeviceChange
      );
    }
  }

  private stopMonitoring(): void {
    if (this.tapWatchTimer !== null) {
      window.clearInterval(this.tapWatchTimer);
      this.tapWatchTimer = null;
    }
    if (this.unsubscribeCtxChange) {
      this.unsubscribeCtxChange();
      this.unsubscribeCtxChange = null;
    }
    if (
      this.boundHandleDeviceChange &&
      typeof navigator !== "undefined" &&
      navigator.mediaDevices
    ) {
      navigator.mediaDevices.removeEventListener?.(
        "devicechange",
        this.boundHandleDeviceChange
      );
      this.boundHandleDeviceChange = null;
    }
  }

  private computeRms(
    analyser: AnalyserNode | null,
    buf: Float32Array<ArrayBuffer> | null
  ): number {
    if (!analyser || !buf) return 0;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const sample = buf[i];
      sum += sample * sample;
    }
    const rms = Math.sqrt(sum / buf.length);
    // Boost gentle speech/music RMS into a responsive 0..1 UI meter curve
    return Math.min(1, rms * 3.8);
  }

  getLevels(): AudioLevels {
    const app = this.computeRms(this.appAnalyser, this.appBuffer);
    const mic = this.computeRms(this.micAnalyser, this.micBuffer);
    const external = this.computeRms(this.externalAnalyser, this.extBuffer);

    if (app > 0.015) this.sawAppSignal = true;
    if (mic > 0.015) this.sawMicSignal = true;
    if (external > 0.015) this.sawExternalSignal = true;

    return { mic, app, external };
  }

  getDiagnostics(): AudioPipelineDiagnostics {
    return {
      micActive: this.hasLiveAudioTrack(this.micStream),
      appSourceConnected: this.tappedAppNode !== null,
      externalSourceCount: this.externalSources.size,
      sawMicSignal: this.sawMicSignal,
      sawAppSignal: this.sawAppSignal,
      sawExternalSignal: this.sawExternalSignal,
      audioContextState: this.ctx?.state ?? "uninitialized",
    };
  }

  private teardownGraphOnly(): void {
    if (this.ctx && this.boundHandleCtxStateChange) {
      this.ctx.removeEventListener("statechange", this.boundHandleCtxStateChange);
      this.boundHandleCtxStateChange = null;
    }
    if (this.tappedAppNode && this.appGain) {
      try {
        this.tappedAppNode.disconnect(this.appGain);
      } catch {
        // ignore
      }
    }
    this.tappedAppNode = null;

    try {
      this.keepAliveOsc?.stop();
      this.keepAliveOsc?.disconnect();
      this.keepAliveGain?.disconnect();
    } catch {
      // ignore
    }
    this.keepAliveOsc = null;
    this.keepAliveGain = null;

    try {
      this.micSource?.disconnect();
      this.appGain?.disconnect();
      this.appAnalyser?.disconnect();
      this.micGain?.disconnect();
      this.micAnalyser?.disconnect();
      this.externalMixGain?.disconnect();
      this.externalAnalyser?.disconnect();
      this.limiter?.disconnect();
    } catch {
      // ignore
    }

    for (const entry of this.externalSources.values()) {
      try {
        entry.sourceNode.disconnect();
        entry.gainNode.disconnect();
      } catch {
        // ignore
      }
    }

    this.micSource = null;
    this.appGain = null;
    this.appAnalyser = null;
    this.micGain = null;
    this.micAnalyser = null;
    this.externalMixGain = null;
    this.externalAnalyser = null;
    this.limiter = null;
    this.destination = null;
  }

  /**
   * Detaches recording tap when recording stops, while optionally keeping the
   * microphone stream alive if shared or releasing it cleanly when owned.
   */
  release(options?: { stopOwnedMic?: boolean }): void {
    this.stopMonitoring();
    this.teardownGraphOnly();

    if (options?.stopOwnedMic && this.ownsMicStream && this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
      this.ownsMicStream = false;
    }
  }
}

export const recordingAudioPipeline = new RecordingAudioPipeline();

"use client";

import { DEFAULT_BPM, MusicianAgent, buildStackCode } from "./orchestra";
import type { StrudelRepl } from "@strudel/webaudio";

type CoreMod = typeof import("@strudel/core");
type MiniMod = typeof import("@strudel/mini");
type TonalMod = typeof import("@strudel/tonal");
type TranspilerMod = typeof import("@strudel/transpiler");
type WebAudioMod = typeof import("@strudel/webaudio");
type SoundfontsMod = typeof import("@strudel/soundfonts");

interface LoadedModules {
  core: CoreMod;
  mini: MiniMod;
  tonal: TonalMod;
  transpilerMod: TranspilerMod;
  webaudio: WebAudioMod;
  soundfonts: SoundfontsMod;
}

class StrudelOrchestraEngine {
  private mods: LoadedModules | null = null;
  private preloadPromise: Promise<LoadedModules> | null = null;
  private repl: StrudelRepl | null = null;
  private audioCtx: AudioContext | null = null;
  private initPromise: Promise<void> | null = null;
  private samplesPromise: Promise<void> | null = null;
  private audioUnlocked = false;
  private ready = false;
  private lastEvaluatedCode: string | null = null;
  private lastEvalError: string | null = null;
  private audioContextListeners = new Set<(ctx: AudioContext) => void>();

  onAudioContextChange(listener: (ctx: AudioContext) => void): () => void {
    this.audioContextListeners.add(listener);
    return () => {
      this.audioContextListeners.delete(listener);
    };
  }

  private notifyAudioContextChange(ctx: AudioContext): void {
    this.audioContextListeners.forEach((fn) => {
      try {
        fn(ctx);
      } catch {
        // ignore listener errors
      }
    });
  }

  getAudioContext(): AudioContext | null {
    try {
      const ctx = this.audioCtx ?? this.mods?.webaudio.getAudioContext();
      return ctx ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Returns superdough's master destinationGain node (all Strudel synths,
   * soundfonts, reverb, delay, and samples flow through this single node).
   * Tapping it in parallel preserves normal speaker output with zero duplication.
   */
  getAppMasterGainNode(): GainNode | null {
    if (!this.mods?.webaudio?.getSuperdoughAudioController) return null;
    if (!this.audioCtx || this.audioCtx.state === "closed") return null;
    try {
      const controller = this.mods.webaudio.getSuperdoughAudioController();
      return controller?.output?.destinationGain ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Preload JS modules without touching AudioContext yet
   * (AudioContext should be constructed on user gesture so it starts unlocked).
   */
  preload(): Promise<LoadedModules> {
    if (this.mods) return Promise.resolve(this.mods);
    if (this.preloadPromise) return this.preloadPromise;

    this.preloadPromise = Promise.all([
      import("@strudel/core"),
      import("@strudel/mini"),
      import("@strudel/tonal"),
      import("@strudel/transpiler"),
      import("@strudel/webaudio"),
      import("@strudel/soundfonts"),
    ]).then(([core, mini, tonal, transpilerMod, webaudio, soundfonts]) => {
      this.mods = { core, mini, tonal, transpilerMod, webaudio, soundfonts };
      return this.mods;
    });

    return this.preloadPromise;
  }

  async init(): Promise<void> {
    if (this.ready && this.audioCtx && this.audioCtx.state !== "closed") return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const { core, mini, tonal, transpilerMod, webaudio, soundfonts } =
        await this.preload();

      // Enable mini-notation strings ("c4 eb4 g4")
      mini.miniAllStrings();

      // Register all Strudel functions into global eval scope
      await core.evalScope(
        core.evalScope,
        core,
        mini,
        tonal,
        webaudio,
        soundfonts
      );

      // Register built-in WebAudio synths (sawtooth, triangle, sine, square)
      await webaudio.registerSynthSounds();

      // IMPORTANT WORKAROUND for @strudel/webaudio@1.4.0 + superdough bug:
      // webaudioRepl() without an explicit audioContext calls getAudioContext()
      // and then passes that SAME instance to setAudioContext(), which closes
      // the previous AudioContext (itself!) leaving ctx.state === "closed".
      // Passing a fresh AudioContext directly prevents self-closing!
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const freshCtx = new AudioCtxCtor();
      this.audioCtx = freshCtx;

      const repl = webaudio.webaudioRepl({
        audioContext: freshCtx,
        getTime: () =>
          (this.audioCtx ?? webaudio.getAudioContext()).currentTime,
        transpiler: transpilerMod.transpiler,
        onEvalError: (err: unknown) => {
          console.error("[Strudel eval error]", err);
          this.lastEvalError =
            err instanceof Error ? err.message : String(err);
        },
      });

      core.setTime(() => repl.scheduler.now());
      core.setClockTime(() => repl.scheduler.getTime());

      this.repl = repl;
      this.ready = true;
      this.notifyAudioContextChange(freshCtx);

      // Load General MIDI soundfonts (gm_viola, gm_violin, gm_string_ensemble_2)
      // and Dirt drum samples (bd, sd) on the SAME superdough instance
      this.samplesPromise = Promise.allSettled([
        soundfonts.registerSoundfonts(),
        webaudio.samples("github:tidalcycles/dirt-samples"),
      ]).then(() => undefined);
    })();

    return this.initPromise;
  }

  /**
   * Call inside a user click/tap gesture so AudioContext & superdough worklets
   * unlock cleanly across Chrome, Safari, and mobile browsers.
   */
  async unlockAudio(): Promise<AudioContextState | "uninitialized"> {
    await this.init();
    const webaudio = this.mods?.webaudio;
    if (!webaudio) return "uninitialized";

    try {
      let ctx = this.audioCtx ?? webaudio.getAudioContext();
      if (ctx.state === "closed") {
        // Recover if context was somehow closed
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        ctx = new AudioCtxCtor();
        this.audioCtx = ctx;
        webaudio.setAudioContext(ctx);
        this.audioUnlocked = false;
        this.notifyAudioContextChange(ctx);
      }

      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      if (!this.audioUnlocked) {
        await webaudio.initAudio();
        this.audioUnlocked = true;
      }
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      return ctx.state;
    } catch (err) {
      console.error("[Strudel audio unlock error]", err);
      return this.audioCtx?.state ?? "uninitialized";
    }
  }

  getAudioState(): AudioContextState | "uninitialized" {
    try {
      const ctx = this.audioCtx ?? this.mods?.webaudio.getAudioContext();
      return ctx ? ctx.state : "uninitialized";
    } catch {
      return "uninitialized";
    }
  }

  getBeatPosition(): { bar: number; beat: number } | null {
    if (!this.repl?.scheduler?.started) return null;
    try {
      const cycle = this.repl.scheduler.now();
      if (!Number.isFinite(cycle) || cycle < 0) return null;
      const bar = Math.floor(cycle) + 1;
      const beat = Math.floor((cycle % 1) * 4); // 0..3 for 4/4 bar
      return { bar, beat };
    } catch {
      return null;
    }
  }

  async sync(
    musicians: MusicianAgent[],
    options: {
      playing: boolean;
      ducked: boolean;
      bpm?: number;
      force?: boolean;
    }
  ): Promise<{
    code: string | null;
    audioState: AudioContextState | "uninitialized";
    error?: string;
  }> {
    if (!options.playing) {
      this.stop();
      return { code: null, audioState: this.getAudioState() };
    }

    await this.init();
    const audioState = await this.unlockAudio();

    const bpm = options.bpm ?? DEFAULT_BPM;
    const code = buildStackCode(musicians, options.ducked, bpm);
    if (!code) {
      this.stop();
      return { code: null, audioState };
    }

    // Keep scheduler CPS locked to the silent master BPM
    try {
      this.repl?.scheduler?.setCps?.(bpm / 60 / 4);
    } catch {
      // setcpm() in evaluated code also sets cps
    }

    // If pattern uses GM soundfonts or drum samples, wait briefly for them to register
    if (this.samplesPromise && (/\bgm_/.test(code) || /\bs\(/.test(code))) {
      await Promise.race([
        this.samplesPromise,
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    }

    if (!options.force && code === this.lastEvaluatedCode) {
      return { code, audioState };
    }

    this.lastEvalError = null;

    try {
      await this.repl?.evaluate(code, true);
      if (this.repl && !this.repl.scheduler.started) {
        this.repl.scheduler.start();
      }
      if (this.lastEvalError) {
        return {
          code,
          audioState: this.getAudioState(),
          error: this.lastEvalError,
        };
      }
      this.lastEvaluatedCode = code;
      return { code, audioState: this.getAudioState() };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to evaluate Strudel code";
      return { code, audioState: this.getAudioState(), error: message };
    }
  }

  stop(): void {
    try {
      this.repl?.stop();
    } catch {
      // ignore if not started yet
    }
    this.lastEvaluatedCode = null;
  }
}

export const strudelEngine = new StrudelOrchestraEngine();

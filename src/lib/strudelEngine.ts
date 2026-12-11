"use client";

import { MusicianAgent, buildStackCode } from "./orchestra";
import type { StrudelRepl } from "@strudel/webaudio";

type WebAudioMod = typeof import("@strudel/webaudio");

class StrudelOrchestraEngine {
  private repl: StrudelRepl | null = null;
  private webaudio: WebAudioMod | null = null;
  private initPromise: Promise<void> | null = null;
  private samplesPromise: Promise<void> | null = null;
  private audioUnlocked = false;
  private ready = false;
  private lastEvaluatedCode: string | null = null;
  private lastEvalError: string | null = null;

  async init(): Promise<void> {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const [core, mini, tonal, transpilerMod, webaudio, soundfonts] =
        await Promise.all([
          import("@strudel/core"),
          import("@strudel/mini"),
          import("@strudel/tonal"),
          import("@strudel/transpiler"),
          import("@strudel/webaudio"),
          import("@strudel/soundfonts"),
        ]);

      this.webaudio = webaudio;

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

      // Register built-in WebAudio synths (sawtooth, triangle, sine, square) immediately
      await webaudio.registerSynthSounds();

      // Create the WebAudio REPL with explicit error capture
      const repl = webaudio.webaudioRepl({
        defaultOutput: webaudio.webaudioOutput,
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

      // Load General MIDI soundfonts (gm_viola, gm_violin, gm_string_ensemble_2)
      // and Dirt drum samples (bd, sd) in the background on the SAME superdough instance
      this.samplesPromise = Promise.allSettled([
        soundfonts.registerSoundfonts(),
        webaudio.samples("github:tidalcycles/dirt-samples"),
      ]).then(() => undefined);
    })();

    return this.initPromise;
  }

  /**
   * Must be called inside a user gesture (click/tap) so superdough's
   * AudioContext & AudioWorklets unlock cleanly across Chrome/Safari/iOS.
   */
  async unlockAudio(): Promise<AudioContextState | "uninitialized"> {
    await this.init();
    try {
      const ctx = this.webaudio?.getAudioContext();
      if (ctx && ctx.state === "suspended") {
        await ctx.resume();
      }
      if (!this.audioUnlocked && this.webaudio?.initAudio) {
        await this.webaudio.initAudio();
        this.audioUnlocked = true;
      }
      const afterCtx = this.webaudio?.getAudioContext();
      if (afterCtx) {
        if (afterCtx.state === "suspended") {
          await afterCtx.resume();
        }
        return afterCtx.state;
      }
    } catch (err) {
      console.error("[Strudel audio unlock error]", err);
    }
    return "uninitialized";
  }

  getAudioState(): AudioContextState | "uninitialized" {
    try {
      const ctx = this.webaudio?.getAudioContext();
      return ctx ? ctx.state : "uninitialized";
    } catch {
      return "uninitialized";
    }
  }

  async sync(
    musicians: MusicianAgent[],
    options: { playing: boolean; ducked: boolean; force?: boolean }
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

    const code = buildStackCode(musicians, options.ducked);
    if (!code) {
      this.stop();
      return { code: null, audioState };
    }

    // If pattern uses GM soundfonts or drum samples, wait briefly for them to register
    if (
      this.samplesPromise &&
      (/\bgm_/.test(code) || /\bs\(/.test(code))
    ) {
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

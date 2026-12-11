"use client";

import { MusicianAgent, buildStackCode } from "./orchestra";

type StrudelModule = {
  initStrudel: (options?: {
    prebake?: () => Promise<void>;
  }) => Promise<unknown>;
  initAudio?: () => Promise<void>;
  registerSynthSounds?: () => Promise<void>;
  evaluate: (code: string, autoplay?: boolean) => Promise<unknown>;
  hush: () => void;
  samples: (url: string) => Promise<unknown>;
  getAudioContext?: () => AudioContext;
};

class StrudelOrchestraEngine {
  private strudel: StrudelModule | null = null;
  private initPromise: Promise<void> | null = null;
  private audioUnlocked = false;
  private ready = false;
  private lastEvaluatedCode: string | null = null;

  async init(): Promise<void> {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const [strudelMod, soundfontsMod] = await Promise.all([
        import("@strudel/web"),
        import("@strudel/soundfonts"),
      ]);

      const mod = strudelMod as unknown as StrudelModule;
      const registerSoundfonts = (
        soundfontsMod as unknown as { registerSoundfonts: () => Promise<void> }
      ).registerSoundfonts;

      this.strudel = mod;

      await mod.initStrudel({
        prebake: async () => {
          // Load synth sounds immediately; load soundfonts & drum samples without blocking failure
          await Promise.allSettled([
            mod.registerSynthSounds?.(),
            registerSoundfonts(),
            mod.samples("github:tidalcycles/dirt-samples"),
          ]);
        },
      });

      this.ready = true;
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
      if (!this.audioUnlocked && this.strudel?.initAudio) {
        await this.strudel.initAudio();
        this.audioUnlocked = true;
      }
      const ctx = this.strudel?.getAudioContext?.();
      if (ctx) {
        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        return ctx.state;
      }
    } catch (err) {
      console.error("Audio unlock error:", err);
    }
    return "uninitialized";
  }

  getAudioState(): AudioContextState | "uninitialized" {
    try {
      const ctx = this.strudel?.getAudioContext?.();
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

    if (!options.force && code === this.lastEvaluatedCode) {
      return { code, audioState };
    }

    try {
      await this.strudel?.evaluate(code, true);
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
      this.strudel?.hush();
    } catch {
      // ignore if not started yet
    }
    this.lastEvaluatedCode = null;
  }
}

export const strudelEngine = new StrudelOrchestraEngine();

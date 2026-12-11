"use client";

import { MusicianAgent, buildStackCode } from "./orchestra";

type StrudelModule = {
  initStrudel: (options?: {
    prebake?: () => Promise<void>;
  }) => Promise<unknown>;
  evaluate: (code: string, autoplay?: boolean) => Promise<unknown>;
  hush: () => void;
  samples: (url: string) => Promise<unknown>;
  getAudioContext?: () => AudioContext;
};

class StrudelOrchestraEngine {
  private strudel: StrudelModule | null = null;
  private initPromise: Promise<void> | null = null;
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
          await Promise.allSettled([
            registerSoundfonts(),
            mod.samples("github:tidalcycles/dirt-samples"),
          ]);
        },
      });

      this.ready = true;
    })();

    return this.initPromise;
  }

  async resumeAudio(): Promise<void> {
    try {
      const ctx = this.strudel?.getAudioContext?.();
      if (ctx && ctx.state === "suspended") {
        await ctx.resume();
      }
    } catch {
      // Ignore if AudioContext not yet created
    }
  }

  async sync(
    musicians: MusicianAgent[],
    options: { playing: boolean; ducked: boolean }
  ): Promise<{ code: string | null; error?: string }> {
    if (!options.playing) {
      this.stop();
      return { code: null };
    }

    await this.init();
    await this.resumeAudio();

    const code = buildStackCode(musicians, options.ducked);
    if (!code) {
      this.stop();
      return { code: null };
    }

    if (code === this.lastEvaluatedCode) {
      return { code };
    }

    try {
      await this.strudel?.evaluate(code, true);
      this.lastEvaluatedCode = code;
      return { code };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to evaluate Strudel code";
      return { code, error: message };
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

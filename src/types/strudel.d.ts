declare module "@strudel/core" {
  export function evalScope(...modules: unknown[]): Promise<void>;
  export function setTime(fn: () => number): void;
  export function setClockTime(fn: () => number): void;
}

declare module "@strudel/mini" {
  export function miniAllStrings(): void;
}

declare module "@strudel/tonal" {
  const tonal: Record<string, unknown>;
  export default tonal;
}

declare module "@strudel/transpiler" {
  export function transpiler(code: string, options?: unknown): unknown;
}

declare module "@strudel/webaudio" {
  export interface StrudelRepl {
    scheduler: {
      now: () => number;
      getTime: () => number;
      start: () => void;
      stop: () => void;
      setCps?: (cps: number) => void;
      started?: boolean;
      cps?: number;
    };
    evaluate: (code: string, autoplay?: boolean) => Promise<unknown>;
    stop: () => void;
  }

  export function webaudioRepl(options?: {
    audioContext?: AudioContext;
    onSchedule?: unknown;
    transpiler?: unknown;
    getTime?: () => number;
    onEvalError?: (err: unknown) => void;
  }): StrudelRepl;
  export const webaudioOutput: unknown;
  export function initAudio(): Promise<void>;
  export function registerSynthSounds(): Promise<void>;
  export function samples(url: string): Promise<unknown>;
  export interface SuperdoughAudioController {
    audioContext?: AudioContext;
    output?: {
      destinationGain?: GainNode | null;
      channelMerger?: ChannelMergerNode | null;
    };
  }

  export function getAudioContext(): AudioContext;
  export function setAudioContext(ctx: AudioContext): AudioContext;
  export function getSuperdoughAudioController(): SuperdoughAudioController;
}

declare module "@strudel/soundfonts" {
  export function registerSoundfonts(): Promise<void>;
}

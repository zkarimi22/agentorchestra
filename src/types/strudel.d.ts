declare module "@strudel/web" {
  export function initStrudel(options?: {
    prebake?: () => Promise<void>;
  }): Promise<unknown>;
  export function initAudio(): Promise<void>;
  export function registerSynthSounds(): Promise<void>;
  export function evaluate(code: string, autoplay?: boolean): Promise<unknown>;
  export function hush(): void;
  export function samples(url: string): Promise<unknown>;
  export function getAudioContext(): AudioContext;
}

declare module "@strudel/soundfonts" {
  export function registerSoundfonts(): Promise<void>;
}

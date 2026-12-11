export interface MusicianAgent {
  id: string;
  modelName: string;
  provider: string;
  domain: string;
  openRouterModel: string;
  instrument: string;
  description: string;
  strudelCode: string;
  active: boolean;
  muted: boolean;
  solo: boolean;
  startingOrder: number;
  accentColor: string;
  lastInstruction?: string;
}

export type ScheduledEventType =
  | "solo"
  | "all_on"
  | "mute"
  | "unmute"
  | "activate"
  | "update_code"
  | "add_agent"
  | "set_bpm";

export interface ScheduledEvent {
  id: string;
  triggerSecond: number;
  type: ScheduledEventType;
  targetAgentId?: string;
  targetAgentName?: string;
  description: string;
  strudelCode?: string;
  bpm?: number;
  newAgent?: MusicianAgent;
  executed: boolean;
}

export const DEFAULT_BPM = 120;

export const CONDUCTOR_SHEET = {
  timeSignature: "4/4 (1 Strudel cycle = 1 four-beat bar)",
  key: "C minor (c, d, eb, f, g, ab, bb)",
  phraseLength: "2 bars (.slow(2))",
  chordProgression:
    "Bar 1: Cm (c, eb, g) | Bar 2: Ab -> G/Fm turnaround (ab, c, eb -> f, eb, d)",
  gridRules: [
    "Master tempo is enforced globally via setcpm(bpm/4) — NEVER put setcpm/setcps inside an individual instrument.",
    "Melodic, pad, and string layers MUST align to the 2-bar phrase using 4, 8, or 16 evenly spaced steps with .slow(2).",
    "Drum and percussion layers MUST align to a 1-bar (4-beat) grid using 4, 8, or 16 steps (no .slow(2)) so downbeats land on beat 1 and snares on 2/4 or 3.",
  ],
};

export interface ModelCatalogItem {
  modelName: string;
  provider: string;
  domain: string;
  openRouterModel: string;
  description: string;
  accentColor: string;
}

export interface InstrumentPreset {
  instrument: string;
  label: string;
  description: string;
  strudelCode: string;
}

export const ORCHESTRATOR_MODEL_DEFAULT = "deepseek/deepseek-v4.1-flash";

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    modelName: "GPT-6 Luna",
    provider: "OpenAI",
    domain: "openai.com",
    openRouterModel: "openai/gpt-6-luna",
    description:
      "Punchy, precise rhythmic backbone. Excels at cinematic drums, percussion grooves, and driving tempo changes.",
    accentColor: "#10A37F",
  },
  {
    modelName: "Sonnet 5.5",
    provider: "Anthropic",
    domain: "anthropic.com",
    openRouterModel: "anthropic/claude-sonnet-5.5",
    description:
      "Expressive melodic storyteller. Excels at lead synth melodies, sawtooth hooks, and emotive harmonic phrasing.",
    accentColor: "#D97757",
  },
  {
    modelName: "Gemini 3 Pro",
    provider: "Google",
    domain: "google.com",
    openRouterModel: "google/gemini-3.8-flash",
    description:
      "Lush atmospheric architect. Excels at warm triangle pads, ambient beds, and harmonic foundation.",
    accentColor: "#4285F4",
  },
  {
    modelName: "Grok 4",
    provider: "xAI",
    domain: "x.ai",
    openRouterModel: "x-ai/grok-4.7",
    description:
      "Bold mid-range counterweight. Excels at dramatic viola lines, edgy counter-melodies, and tension.",
    accentColor: "#E5E7EB",
  },
  {
    modelName: "Llama 4",
    provider: "Meta",
    domain: "meta.com",
    openRouterModel: "meta-llama/llama-4-maverick",
    description:
      "Wide symphonic ensemble player. Excels at soaring string ensemble layers and grand orchestral swells.",
    accentColor: "#0668E1",
  },
  {
    modelName: "DeepSeek 4.1",
    provider: "DeepSeek",
    domain: "deepseek.com",
    openRouterModel: "deepseek/deepseek-v4.1-flash",
    description:
      "Agile virtuoso soloist. Excels at intricate high-register violin lines, arpeggios, and nimble flourishes.",
    accentColor: "#4D6BFE",
  },
  {
    modelName: "Mistral Large",
    provider: "Mistral",
    domain: "mistral.ai",
    openRouterModel: "mistralai/mistral-large-4-0",
    description:
      "European chamber specialist. Excels at moody grand piano chords, harps, and neoclassical voicings.",
    accentColor: "#FA520F",
  },
  {
    modelName: "Sonar Pro",
    provider: "Perplexity",
    domain: "perplexity.ai",
    openRouterModel: "perplexity/sonar-pro",
    description:
      "Textural innovator. Excels at crisp plucked strings, basslines, and shimmering high harmonics.",
    accentColor: "#20B2AA",
  },
];

export const INSTRUMENT_PRESETS: InstrumentPreset[] = [
  {
    instrument: "SAWTOOTH",
    label: "Lead Sawtooth",
    description: "Main cinematic lead synth melody in C minor",
    strudelCode: `note("c4 d4 eb4 g4 ~ g4 eb4 d4 c4 ab3 c4 d4 f4 ~ eb4 d4")
  .sound("sawtooth")
  .slow(2)
  .lpf(800)
  .room(0.6)
  .delay(0.3)
  .gain(0.8)`,
  },
  {
    instrument: "TRIANGLE",
    label: "String Pad",
    description: "Warm low-passed triangle wave pad",
    strudelCode: `note("c4 ~ ~ ~ ab3 ~ ~ ~")
  .sound("triangle")
  .slow(2)
  .lpf(600)
  .room(1)
  .gain(0.9)`,
  },
  {
    instrument: "DRUMS",
    label: "Cinematic Drums",
    description: "Deep cinematic kick and snare pulse",
    strudelCode: `s("bd ~ ~ sd ~ ~ bd ~")
  .gain(0.9)
  .room(0.4)`,
  },
  {
    instrument: "VIOLA",
    label: "Mid Strings (Viola)",
    description: "Rich mid-register viola counter-melody",
    strudelCode: `note("g4 ~ eb4 ~ d4 ~ c4 ~")
  .sound("gm_viola")
  .midichan(5)
  .slow(2)
  .gain(0.9)
  .room(0.8)`,
  },
  {
    instrument: "ENSEMBLE",
    label: "String Ensemble Top",
    description: "Lush upper string ensemble sustain",
    strudelCode: `note("c5 ~ ~ ~ ab4 ~ ~ ~")
  .sound("gm_string_ensemble_2")
  .midichan(7)
  .slow(2)
  .gain(0.3)
  .room(1)`,
  },
  {
    instrument: "VIOLIN",
    label: "Solo Violin",
    description: "Soaring high-register solo violin motif",
    strudelCode: `note("~ ~ g5 ~ eb5 ~ d5 ~ c5 ~ d5 ~ eb5 ~ g5 ~")
  .sound("gm_violin")
  .midichan(1)
  .slow(2)
  .gain(0.58)
  .room(1.2)
  .delay(0.08)
  .lpf(2200)`,
  },
  {
    instrument: "PIANO",
    label: "Grand Piano",
    description: "Moody acoustic grand piano chords in C minor",
    strudelCode: `note("c3 eb3 g3 c4 ab2 c3 eb3 ab3")
  .sound("gm_acoustic_grand_piano")
  .slow(2)
  .room(0.8)
  .gain(0.75)`,
  },
  {
    instrument: "BASS",
    label: "Sub Bass",
    description: "Deep filtered sawtooth bassline",
    strudelCode: `note("c2 ~ c2 ~ ab1 ~ g1 ~")
  .sound("sawtooth")
  .lpf(260)
  .slow(2)
  .gain(0.85)`,
  },
  {
    instrument: "HARP",
    label: "Orchestral Harp",
    description: "Shimmering orchestral harp arpeggio",
    strudelCode: `note("c4 eb4 g4 c5 g4 eb4 d4 f4")
  .sound("gm_orchestral_harp")
  .slow(2)
  .room(1)
  .delay(0.2)
  .gain(0.65)`,
  },
];

/**
 * Default Quick Start (DEMO) orchestra in U-shaped seating formation:
 * Outer U-arc (5 seats around conductor webcam):
 *   1. Top-left:     GPT-6 Luna (DRUMS)       — starting 3
 *   2. Mid-left:     Sonnet 5.5 (SAWTOOTH)    — starting 1
 *   3. Bottom-mid:   Gemini 3 Pro (TRIANGLE)  — starting 2
 *   4. Mid-right:    Grok 4 (VIOLA)           — starting 4
 *   5. Top-right:    Llama 4 (ENSEMBLE)       — starting 5
 * Inner/Second arc (closer together, up to 4 seats):
 *   6. Center-left:  DeepSeek 4.1 (VIOLIN)    — starting 6
 */
export function createQuickStartOrchestra(): MusicianAgent[] {
  return [
    {
      id: "luna-drums",
      modelName: "GPT-6 Luna",
      provider: "OpenAI",
      domain: "openai.com",
      openRouterModel: "openai/gpt-6-luna",
      instrument: "DRUMS",
      description:
        "Cinematic percussion & drum kit (bd/sd). Drives rhythm, groove, and impact.",
      strudelCode: `s("bd ~ ~ sd ~ ~ bd ~")
  .gain(0.9)
  .room(0.4)`,
      active: false,
      muted: false,
      solo: false,
      startingOrder: 3,
      accentColor: "#10A37F",
    },
    {
      id: "sonnet-sawtooth",
      modelName: "Sonnet 5.5",
      provider: "Anthropic",
      domain: "anthropic.com",
      openRouterModel: "anthropic/claude-sonnet-5.5",
      instrument: "SAWTOOTH",
      description:
        "Main melodic lead synth (sawtooth with low-pass filter and delay). Carries the central theme.",
      strudelCode: `note("c4 d4 eb4 g4 ~ g4 eb4 d4 c4 ab3 c4 d4 f4 ~ eb4 d4")
  .sound("sawtooth")
  .slow(2)
  .lpf(800)
  .room(0.6)
  .delay(0.3)
  .gain(0.8)`,
      active: true,
      muted: false,
      solo: false,
      startingOrder: 1,
      accentColor: "#D97757",
    },
    {
      id: "gemini-triangle",
      modelName: "Gemini 3 Pro",
      provider: "Google",
      domain: "google.com",
      openRouterModel: "google/gemini-3.8-flash",
      instrument: "TRIANGLE",
      description:
        "Warm atmospheric string pad (filtered triangle synth). Provides lush harmonic foundation.",
      strudelCode: `note("c4 ~ ~ ~ ab3 ~ ~ ~")
  .sound("triangle")
  .slow(2)
  .lpf(600)
  .room(1)
  .gain(0.9)`,
      active: false,
      muted: false,
      solo: false,
      startingOrder: 2,
      accentColor: "#4285F4",
    },
    {
      id: "grok-viola",
      modelName: "Grok 4",
      provider: "xAI",
      domain: "x.ai",
      openRouterModel: "x-ai/grok-4.7",
      instrument: "VIOLA",
      description:
        "Mid-register orchestral strings (gm_viola). Adds dramatic counter-melody and weight.",
      strudelCode: `note("g4 ~ eb4 ~ d4 ~ c4 ~")
  .sound("gm_viola")
  .midichan(5)
  .slow(2)
  .gain(0.9)
  .room(0.8)`,
      active: false,
      muted: false,
      solo: false,
      startingOrder: 4,
      accentColor: "#E5E7EB",
    },
    {
      id: "llama-ensemble",
      modelName: "Llama 4",
      provider: "Meta",
      domain: "meta.com",
      openRouterModel: "meta-llama/llama-4-maverick",
      instrument: "ENSEMBLE",
      description:
        "Upper symphonic string ensemble layer (gm_string_ensemble_2). Creates cinematic lift.",
      strudelCode: `note("c5 ~ ~ ~ ab4 ~ ~ ~")
  .sound("gm_string_ensemble_2")
  .midichan(7)
  .slow(2)
  .gain(0.3)
  .room(1)`,
      active: false,
      muted: false,
      solo: false,
      startingOrder: 5,
      accentColor: "#0668E1",
    },
    {
      id: "deepseek-violin",
      modelName: "DeepSeek 4.1",
      provider: "DeepSeek",
      domain: "deepseek.com",
      openRouterModel: "deepseek/deepseek-v4.1-flash",
      instrument: "VIOLIN",
      description:
        "Soaring high-register solo violin (gm_violin). Adds emotional filigree and top-line sparkle.",
      strudelCode: `note("~ ~ g5 ~ eb5 ~ d5 ~ c5 ~ d5 ~ eb5 ~ g5 ~")
  .sound("gm_violin")
  .midichan(1)
  .slow(2)
  .gain(0.58)
  .room(1.2)
  .delay(0.08)
  .lpf(2200)`,
      active: false,
      muted: false,
      solo: false,
      startingOrder: 6,
      accentColor: "#4D6BFE",
    },
  ];
}

export function buildStackCode(
  musicians: MusicianAgent[],
  ducked: boolean,
  bpm: number = DEFAULT_BPM
): string | null {
  const anySolo = musicians.some((m) => m.solo && m.active);
  const audible = musicians.filter((m) => {
    if (!m.active) return false;
    if (anySolo) return m.solo;
    return !m.muted;
  });

  if (audible.length === 0) return null;

  const clampedBpm = Math.min(200, Math.max(50, Math.round(bpm)));
  const layers = audible.map((m) => m.strudelCode.trim()).join(",\n");
  const baseStack = `stack(\n${layers}\n)`;
  const finalPattern = ducked ? `${baseStack}.gain(0.18)` : baseStack;

  // Silent master BPM grid (4 beats per cycle) — every musician locks to this exact clock
  return `setcpm(${clampedBpm}/4)\n${finalPattern}`;
}

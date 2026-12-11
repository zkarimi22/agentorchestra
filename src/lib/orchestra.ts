export interface MusicianAgent {
  id: string;
  modelName: string;
  provider: string;
  domain: string;
  openRouterModel: string;
  instrument: string;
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
  | "add_agent";

export interface ScheduledEvent {
  id: string;
  triggerSecond: number;
  type: ScheduledEventType;
  targetAgentId?: string;
  targetAgentName?: string;
  description: string;
  strudelCode?: string;
  newAgent?: MusicianAgent;
  executed: boolean;
}

export interface ModelCatalogItem {
  modelName: string;
  provider: string;
  domain: string;
  openRouterModel: string;
  accentColor: string;
}

export interface InstrumentPreset {
  instrument: string;
  label: string;
  strudelCode: string;
}

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    modelName: "GPT-6 Luna",
    provider: "OpenAI",
    domain: "openai.com",
    openRouterModel: "openai/gpt-4o",
    accentColor: "#10A37F",
  },
  {
    modelName: "Sonnet 5.5",
    provider: "Anthropic",
    domain: "anthropic.com",
    openRouterModel: "anthropic/claude-sonnet-4",
    accentColor: "#D97757",
  },
  {
    modelName: "Gemini 3 Pro",
    provider: "Google",
    domain: "google.com",
    openRouterModel: "google/gemini-2.5-pro",
    accentColor: "#4285F4",
  },
  {
    modelName: "Grok 4",
    provider: "xAI",
    domain: "x.ai",
    openRouterModel: "x-ai/grok-3",
    accentColor: "#E5E7EB",
  },
  {
    modelName: "Llama 4",
    provider: "Meta",
    domain: "meta.com",
    openRouterModel: "meta-llama/llama-3.3-70b-instruct",
    accentColor: "#0668E1",
  },
  {
    modelName: "DeepSeek R2",
    provider: "DeepSeek",
    domain: "deepseek.com",
    openRouterModel: "deepseek/deepseek-chat",
    accentColor: "#4D6BFE",
  },
  {
    modelName: "Mistral Large",
    provider: "Mistral",
    domain: "mistral.ai",
    openRouterModel: "mistralai/mistral-large-2411",
    accentColor: "#FA520F",
  },
  {
    modelName: "Sonar Pro",
    provider: "Perplexity",
    domain: "perplexity.ai",
    openRouterModel: "perplexity/sonar-pro",
    accentColor: "#20B2AA",
  },
];

export const INSTRUMENT_PRESETS: InstrumentPreset[] = [
  {
    instrument: "SAWTOOTH",
    label: "Lead Sawtooth",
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
    strudelCode: `s("bd ~ ~ sd ~ ~ bd ~")
  .gain(0.9)
  .room(0.4)`,
  },
  {
    instrument: "VIOLA",
    label: "Mid Strings (Viola)",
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
    strudelCode: `note("c3 eb3 g3 c4 ab2 c3 eb3 ab3")
  .sound("gm_acoustic_grand_piano")
  .slow(2)
  .room(0.8)
  .gain(0.75)`,
  },
  {
    instrument: "BASS",
    label: "Sub Bass",
    strudelCode: `note("c2 ~ c2 ~ ab1 ~ g1 ~")
  .sound("sawtooth")
  .lpf(260)
  .slow(2)
  .gain(0.85)`,
  },
  {
    instrument: "HARP",
    label: "Orchestral Harp",
    strudelCode: `note("c4 eb4 g4 c5 g4 eb4 d4 f4")
  .sound("gm_orchestral_harp")
  .slow(2)
  .room(1)
  .delay(0.2)
  .gain(0.65)`,
  },
];

/**
 * Default Quick Start (DEMO) 6-piece orchestra.
 * Row 1: GPT-6 Luna (DRUMS), Sonnet 5.5 (SAWTOOTH), Gemini 3 Pro (TRIANGLE)
 * Row 2: Grok 4 (VIOLA), Llama 4 (ENSEMBLE), DeepSeek R2 (VIOLIN)
 *
 * startingOrder reflects the exact 1..6 entrance order from the composition.
 */
export function createQuickStartOrchestra(): MusicianAgent[] {
  return [
    {
      id: "luna-drums",
      modelName: "GPT-6 Luna",
      provider: "OpenAI",
      domain: "openai.com",
      openRouterModel: "openai/gpt-4o",
      instrument: "DRUMS",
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
      openRouterModel: "anthropic/claude-sonnet-4",
      instrument: "SAWTOOTH",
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
      openRouterModel: "google/gemini-2.5-pro",
      instrument: "TRIANGLE",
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
      openRouterModel: "x-ai/grok-3",
      instrument: "VIOLA",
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
      openRouterModel: "meta-llama/llama-3.3-70b-instruct",
      instrument: "ENSEMBLE",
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
      modelName: "DeepSeek R2",
      provider: "DeepSeek",
      domain: "deepseek.com",
      openRouterModel: "deepseek/deepseek-chat",
      instrument: "VIOLIN",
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
  ducked: boolean
): string | null {
  const anySolo = musicians.some((m) => m.solo && m.active);
  const audible = musicians.filter((m) => {
    if (!m.active) return false;
    if (anySolo) return m.solo;
    return !m.muted;
  });

  if (audible.length === 0) return null;

  const layers = audible.map((m) => m.strudelCode.trim()).join(",\n");
  const baseStack = `stack(\n${layers}\n)`;

  if (ducked) {
    return `${baseStack}.gain(0.18)`;
  }
  return baseStack;
}

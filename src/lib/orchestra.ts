export type MusicalRole = "pulse" | "foundation" | "motion" | "lead" | "air";

export type MusicalKey = "C:minor" | "E:minor" | "A:minor" | "atonal";

export interface MusicianAgent {
  id: string;
  modelName: string;
  provider: string;
  domain: string;
  openRouterModel: string;
  instrument: string;
  role: MusicalRole;
  register: string;
  pairsBestWith: string[];
  description: string;
  strudelCode: string;
  active: boolean;
  muted: boolean;
  solo: boolean;
  startingOrder: number;
  accentColor: string;
  lastInstruction?: string;
}

export interface MotifPreset {
  id: string;
  title: string;
  instrument: string;
  role: MusicalRole;
  moods: string[];
  description: string;
  nativeKey: MusicalKey;
  pairsBestWith: string[];
  preferredModelName: string;
  strudelCode: string;
}

export interface VibeChip {
  id: string;
  label: string;
  prompt: string;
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
export const MASTER_KEY: MusicalKey = "C:minor";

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
    "Respect frequency lanes so layers never clash: pulse (drums), foundation (octave 1-3), motion (octave 4), lead (octave 4-5), air (octave 5-6).",
  ],
};

const KEY_TO_SEMITONE_FROM_C_MINOR: Record<MusicalKey, number> = {
  "C:minor": 0,
  "E:minor": -4, // Em -> Cm (e4->c4, b4->g4, g4->eb4, c4->ab3 — exact Cm -> Ab progression!)
  "A:minor": 3, // Am -> Cm (a4->c5, e5->g5, c5->eb5, b4->d5, g4->bb4)
  atonal: 0,
};

/**
 * Automatically locks any motif written in another minor key to the orchestra's
 * active master key using Strudel's `.transpose()` so there are zero clashing notes.
 */
export function keyLockMotifCode(
  code: string,
  nativeKey: MusicalKey,
  masterKey: MusicalKey = MASTER_KEY
): string {
  if (nativeKey === "atonal" || nativeKey === masterKey) {
    return code.trim();
  }
  const shift =
    KEY_TO_SEMITONE_FROM_C_MINOR[nativeKey] -
    KEY_TO_SEMITONE_FROM_C_MINOR[masterKey];
  if (shift === 0) return code.trim();

  // Insert `.transpose(shift)` immediately after the note("...") call
  if (/note\([^)]*\)/.test(code)) {
    return code.trim().replace(/(note\([^)]*\))/, `$1.transpose(${shift})`);
  }
  return `${code.trim()}.transpose(${shift})`;
}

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
  role: MusicalRole;
  register: string;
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
      "Lush atmospheric architect. Excels at warm triangle pads, hypnotic electronic arpeggios, and harmonic foundation.",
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
      "Agile virtuoso soloist. Excels at intricate high-register violin lines, sparkling textures, and nimble flourishes.",
    accentColor: "#4D6BFE",
  },
  {
    modelName: "Mistral Large",
    provider: "Mistral",
    domain: "mistral.ai",
    openRouterModel: "mistralai/mistral-large-4-0",
    description:
      "European chamber specialist. Excels at moody grand piano melodies, harps, and neoclassical voicings.",
    accentColor: "#FA520F",
  },
  {
    modelName: "Sonar Pro",
    provider: "Perplexity",
    domain: "perplexity.ai",
    openRouterModel: "perplexity/sonar-pro",
    description:
      "Textural innovator. Excels at high sparkling sine textures, sub basslines, and shimmering harmonics.",
    accentColor: "#20B2AA",
  },
];

/**
 * Curated Musical Playbook: pre-vetted, harmonically aligned motifs the orchestrator
 * can select or remix whenever a human conductor describes a vibe in natural language.
 */
export const MOTIF_PLAYBOOK: MotifPreset[] = [
  {
    id: "piano-main-melody",
    title: "Emotional Main Piano Melody",
    instrument: "PIANO",
    role: "lead",
    moods: ["piano", "emotional", "melodic", "cinematic", "main melody", "nostalgic"],
    description:
      "Expressive 2-bar grand piano lead melody with gentle room reverb and subtle delay.",
    nativeKey: "A:minor",
    pairsBestWith: ["TRIANGLE", "DRUMS", "ENSEMBLE", "SPARKLE"],
    preferredModelName: "Mistral Large",
    strudelCode: `note("a4 e5 c5 b4 ~ g4 a4 c5 e5 ~ d5 c5 b4 g4 e4 ~")
  .sound("gm_piano")
  .slow(2)
  .gain(0.65)
  .room(0.65)
  .delay(0.12)`,
  },
  {
    id: "triangle-hypnotic-arp",
    title: "Hypnotic Electronic Arpeggio",
    instrument: "TRIANGLE",
    role: "motion",
    moods: ["hypnotic", "electronic", "arpeggio", "arp", "trance", "pulsing", "dreamy"],
    description:
      "16-step hypnotic triangle-wave electronic arpeggio that weaves seamlessly under leads and drums.",
    nativeKey: "E:minor",
    pairsBestWith: ["PIANO", "SAWTOOTH", "DRUMS", "SPARKLE"],
    preferredModelName: "Gemini 3 Pro",
    strudelCode: `note("e4 b4 g4 b4 e5 b4 g4 b4 c4 g4 e4 g4 c5 g4 e4 g4")
  .sound("triangle")
  .slow(2)
  .lpf(1800)
  .gain(0.45)
  .room(0.5)
  .delay(0.25)`,
  },
  {
    id: "sine-high-sparkle",
    title: "High Sparkling Texture",
    instrument: "SPARKLE",
    role: "air",
    moods: ["sparkling", "sparkle", "shimmer", "airy", "high", "texture", "ethereal", "stars"],
    description:
      "Sparse, crystalline high-register sine shimmer that floats gracefully above the full orchestra.",
    nativeKey: "E:minor",
    pairsBestWith: ["TRIANGLE", "PIANO", "SAWTOOTH", "ENSEMBLE"],
    preferredModelName: "Sonar Pro",
    strudelCode: `note("e5 ~ b5 ~ g5 ~ b5 ~")
  .sound("sine")
  .slow(2)
  .gain(0.15)
  .room(0.8)
  .delay(0.3)`,
  },
  {
    id: "drums-cinematic",
    title: "Cinematic Pulse Drums",
    instrument: "DRUMS",
    role: "pulse",
    moods: ["cinematic", "steady", "drums", "beat", "classic"],
    description: "Deep cinematic kick and snare pulse on an 8-step grid.",
    nativeKey: "atonal",
    pairsBestWith: ["SAWTOOTH", "TRIANGLE", "VIOLA", "VIOLIN"],
    preferredModelName: "GPT-6 Luna",
    strudelCode: `s("bd ~ ~ sd ~ ~ bd ~")
  .gain(0.9)
  .room(0.4)`,
  },
  {
    id: "drums-driving-intense",
    title: "Driving Intense Drums",
    instrument: "DRUMS",
    role: "pulse",
    moods: ["intense", "driving", "energetic", "harder", "faster", "build", "drop"],
    description:
      "Higher-energy driving drum pattern with crisp hi-hats and punchy kick/snare momentum.",
    nativeKey: "atonal",
    pairsBestWith: ["SAWTOOTH", "TRIANGLE", "BASS", "PIANO"],
    preferredModelName: "GPT-6 Luna",
    strudelCode: `s("bd ~ hh sd ~ bd hh sd")
  .gain(0.88)
  .room(0.35)`,
  },
  {
    id: "drums-halftime",
    title: "Minimal Half-Time Drums",
    instrument: "DRUMS",
    role: "pulse",
    moods: ["minimal", "half-time", "slow", "sparse", "breakdown"],
    description: "Spacious half-time kick and snare for dramatic breakdowns.",
    nativeKey: "atonal",
    pairsBestWith: ["TRIANGLE", "PIANO", "SPARKLE", "ENSEMBLE"],
    preferredModelName: "GPT-6 Luna",
    strudelCode: `s("bd ~ ~ ~ sd ~ ~ ~")
  .gain(0.92)
  .room(0.6)`,
  },
  {
    id: "sawtooth-cinematic-lead",
    title: "Cinematic Sawtooth Lead",
    instrument: "SAWTOOTH",
    role: "lead",
    moods: ["cinematic", "lead", "theme", "original", "synth"],
    description: "Signature warm low-pass sawtooth lead theme in C minor.",
    nativeKey: "C:minor",
    pairsBestWith: ["TRIANGLE", "DRUMS", "VIOLA", "ENSEMBLE"],
    preferredModelName: "Sonnet 5.5",
    strudelCode: `note("c4 d4 eb4 g4 ~ g4 eb4 d4 c4 ab3 c4 d4 f4 ~ eb4 d4")
  .sound("sawtooth")
  .slow(2)
  .lpf(800)
  .room(0.6)
  .delay(0.3)
  .gain(0.8)`,
  },
  {
    id: "triangle-warm-pad",
    title: "Warm Triangle String Pad",
    instrument: "TRIANGLE",
    role: "foundation",
    moods: ["warm", "pad", "ambient", "calm", "soft", "original"],
    description: "Slow sustained C minor -> Ab triangle pad foundation.",
    nativeKey: "C:minor",
    pairsBestWith: ["SAWTOOTH", "VIOLIN", "PIANO", "SPARKLE"],
    preferredModelName: "Gemini 3 Pro",
    strudelCode: `note("c4 ~ ~ ~ ab3 ~ ~ ~")
  .sound("triangle")
  .slow(2)
  .lpf(600)
  .room(1)
  .gain(0.9)`,
  },
  {
    id: "viola-tension-ostinato",
    title: "Tension Strings Ostinato",
    instrument: "VIOLA",
    role: "motion",
    moods: ["tension", "dramatic", "strings", "urgent", "build", "hans zimmer"],
    description: "Pulsing rhythmic viola ostinato that builds cinematic tension.",
    nativeKey: "C:minor",
    pairsBestWith: ["DRUMS", "ENSEMBLE", "VIOLIN", "BASS"],
    preferredModelName: "Grok 4",
    strudelCode: `note("g4 g4 eb4 eb4 d4 d4 c4 c4")
  .sound("gm_viola")
  .midichan(5)
  .slow(2)
  .gain(0.82)
  .room(0.8)`,
  },
  {
    id: "bass-cinematic-sub",
    title: "Deep Cinematic Sub Bass",
    instrument: "BASS",
    role: "foundation",
    moods: ["bass", "sub", "deep", "heavy", "dark", "foundation"],
    description: "Low-passed sub bass anchoring the Cm -> Ab -> G progression.",
    nativeKey: "C:minor",
    pairsBestWith: ["DRUMS", "TRIANGLE", "PIANO", "SAWTOOTH"],
    preferredModelName: "Sonar Pro",
    strudelCode: `note("c2 ~ c2 ~ ab1 ~ g1 ~")
  .sound("sawtooth")
  .slow(2)
  .lpf(240)
  .gain(0.82)`,
  },
];

/**
 * One-tap mobile Vibe Chips that trigger natural-language conducting cues
 * and teach users what kinds of phrases they can speak out loud.
 */
export const VIBE_CHIPS: VibeChip[] = [
  {
    id: "vibe-hypnotic-arp",
    label: "Hypnotic Arp",
    prompt: "Switch triangle to the hypnotic electronic arpeggio",
  },
  {
    id: "vibe-piano-melody",
    label: "Piano Melody",
    prompt: "Add Mistral on piano with the emotional main piano melody",
  },
  {
    id: "vibe-sparkle-top",
    label: "Sparkle Top",
    prompt: "Add a high sparkling sine texture floating on top",
  },
  {
    id: "vibe-intense-drums",
    label: "Intense Drums",
    prompt: "Bring in GPT-6 Luna with driving intense drums",
  },
  {
    id: "vibe-tension-strings",
    label: "Tension Strings",
    prompt: "Bring in viola tension ostinato and violin strings",
  },
  {
    id: "vibe-sub-bass",
    label: "Sub Bass",
    prompt: "Add a deep cinematic sub bass foundation",
  },
  {
    id: "vibe-all-in",
    label: "Full Swell",
    prompt: "Bring everyone back on for a full orchestra swell",
  },
];

export const INSTRUMENT_PRESETS: InstrumentPreset[] = [
  {
    instrument: "SAWTOOTH",
    label: "Lead Sawtooth",
    role: "lead",
    register: "octave 4",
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
    role: "foundation",
    register: "octave 3-4",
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
    role: "pulse",
    register: "percussion",
    description: "Deep cinematic kick and snare pulse",
    strudelCode: `s("bd ~ ~ sd ~ ~ bd ~")
  .gain(0.9)
  .room(0.4)`,
  },
  {
    instrument: "VIOLA",
    label: "Mid Strings (Viola)",
    role: "motion",
    register: "octave 4",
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
    role: "air",
    register: "octave 4-5",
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
    role: "air",
    register: "octave 5",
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
    label: "Main Piano Melody",
    role: "lead",
    register: "octave 4-5",
    description: "Emotional grand piano melody (key-locked to C minor)",
    strudelCode: keyLockMotifCode(
      `note("a4 e5 c5 b4 ~ g4 a4 c5 e5 ~ d5 c5 b4 g4 e4 ~")
  .sound("gm_piano")
  .slow(2)
  .gain(0.65)
  .room(0.65)
  .delay(0.12)`,
      "A:minor"
    ),
  },
  {
    instrument: "SPARKLE",
    label: "High Sparkling Texture",
    role: "air",
    register: "octave 5-6",
    description: "High shimmering sine texture (key-locked to C minor)",
    strudelCode: keyLockMotifCode(
      `note("e5 ~ b5 ~ g5 ~ b5 ~")
  .sound("sine")
  .slow(2)
  .gain(0.15)
  .room(0.8)
  .delay(0.3)`,
      "E:minor"
    ),
  },
  {
    instrument: "BASS",
    label: "Sub Bass",
    role: "foundation",
    register: "octave 1-2",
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
    role: "motion",
    register: "octave 4-5",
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
 *   6. Center:       DeepSeek 4.1 (VIOLIN)    — starting 6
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
      role: "pulse",
      register: "percussion",
      pairsBestWith: ["SAWTOOTH", "TRIANGLE", "BASS", "PIANO"],
      description:
        "Cinematic percussion & drum kit (bd/sd/hh). Drives rhythm, groove, and impact.",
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
      role: "lead",
      register: "octave 4",
      pairsBestWith: ["TRIANGLE", "DRUMS", "VIOLA", "SPARKLE"],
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
      role: "foundation",
      register: "octave 3-4",
      pairsBestWith: ["SAWTOOTH", "PIANO", "DRUMS", "SPARKLE"],
      description:
        "Warm atmospheric string pad & hypnotic electronic arpeggios (triangle synth). Provides lush harmonic motion.",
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
      role: "motion",
      register: "octave 4",
      pairsBestWith: ["ENSEMBLE", "VIOLIN", "DRUMS", "SAWTOOTH"],
      description:
        "Mid-register orchestral strings (gm_viola). Adds dramatic counter-melody and rhythmic tension.",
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
      role: "air",
      register: "octave 4-5",
      pairsBestWith: ["VIOLA", "VIOLIN", "TRIANGLE", "PIANO"],
      description:
        "Upper symphonic string ensemble layer (gm_string_ensemble_2). Creates cinematic lift and swell.",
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
      role: "air",
      register: "octave 5",
      pairsBestWith: ["ENSEMBLE", "VIOLA", "TRIANGLE", "PIANO"],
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

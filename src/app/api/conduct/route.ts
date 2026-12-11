import { NextRequest, NextResponse } from "next/server";
import {
  INSTRUMENT_PRESETS,
  MODEL_CATALOG,
  MusicianAgent,
} from "@/lib/orchestra";

interface ConductRequest {
  transcript: string;
  currentSecond: number;
  musicians: MusicianAgent[];
}

export interface ConductAction {
  type:
    | "solo"
    | "all_on"
    | "mute"
    | "unmute"
    | "activate"
    | "update_code"
    | "add_agent";
  triggerSecond: number;
  targetAgentId?: string;
  targetAgentName?: string;
  strudelCode?: string;
  newAgent?: {
    modelName: string;
    provider: string;
    domain: string;
    openRouterModel: string;
    instrument: string;
    strudelCode: string;
    accentColor: string;
  };
  description: string;
}

interface ConductResponse {
  reply: string;
  actions: ConductAction[];
  mode: "openrouter" | "local-fallback";
}

function resolveModelOverride(slug: string): string {
  if (slug.startsWith("openai/") && process.env.OPENROUTER_MODEL_OPENAI) {
    return process.env.OPENROUTER_MODEL_OPENAI;
  }
  if (slug.startsWith("anthropic/") && process.env.OPENROUTER_MODEL_ANTHROPIC) {
    return process.env.OPENROUTER_MODEL_ANTHROPIC;
  }
  if (slug.startsWith("google/") && process.env.OPENROUTER_MODEL_GOOGLE) {
    return process.env.OPENROUTER_MODEL_GOOGLE;
  }
  if (slug.startsWith("x-ai/") && process.env.OPENROUTER_MODEL_XAI) {
    return process.env.OPENROUTER_MODEL_XAI;
  }
  if (slug.startsWith("meta-llama/") && process.env.OPENROUTER_MODEL_META) {
    return process.env.OPENROUTER_MODEL_META;
  }
  if (slug.startsWith("deepseek/") && process.env.OPENROUTER_MODEL_DEEPSEEK) {
    return process.env.OPENROUTER_MODEL_DEEPSEEK;
  }
  if (slug.startsWith("mistralai/") && process.env.OPENROUTER_MODEL_MISTRAL) {
    return process.env.OPENROUTER_MODEL_MISTRAL;
  }
  return slug;
}

function findMusicianInText(
  text: string,
  musicians: MusicianAgent[]
): MusicianAgent | undefined {
  const lower = text.toLowerCase();
  return musicians.find((m) => {
    const tokens = [
      m.modelName.toLowerCase(),
      ...m.modelName.toLowerCase().split(/\s+/),
      m.provider.toLowerCase(),
      m.instrument.toLowerCase(),
    ].filter((t) => t.length >= 3);
    return tokens.some((tok) => lower.includes(tok));
  });
}

function extractSecond(text: string, currentSecond: number): number {
  const atMatch = text.match(/(?:at|@)\s*(\d{1,5})(?:\s*(?:s|sec|seconds?))?/i);
  if (atMatch) return Math.max(0, parseInt(atMatch[1], 10));

  const inMatch = text.match(/in\s+(\d{1,4})\s*(?:s|sec|seconds?)/i);
  if (inMatch) return currentSecond + parseInt(inMatch[1], 10);

  return currentSecond;
}

function localFallbackParse(
  transcript: string,
  currentSecond: number,
  musicians: MusicianAgent[]
): ConductResponse {
  const lower = transcript.toLowerCase();
  const triggerSecond = extractSecond(transcript, currentSecond);
  const target = findMusicianInText(transcript, musicians);
  const actions: ConductAction[] = [];

  if (
    /all\s+back|everyone\s+back|unmute\s+all|all\s+on|full\s+orchestra|bring\s+everyone/i.test(
      lower
    )
  ) {
    actions.push({
      type: "all_on",
      triggerSecond,
      description:
        triggerSecond > currentSecond
          ? `All musicians back on at ${triggerSecond}s`
          : "All musicians back on now",
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Scheduled full orchestra back on at ${triggerSecond}s.`
          : "Bringing the entire orchestra back in.",
      actions,
      mode: "local-fallback",
    };
  }

  if (/solo/i.test(lower) && target) {
    actions.push({
      type: "solo",
      triggerSecond,
      targetAgentId: target.id,
      targetAgentName: target.modelName,
      description: `${target.modelName} (${target.instrument}) SOLO at ${triggerSecond}s`,
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Locked in: ${target.modelName} will solo at ${triggerSecond}s while everyone else goes quiet.`
          : `${target.modelName} is soloing now.`,
      actions,
      mode: "local-fallback",
    };
  }

  if (/(?:mute|quiet|silence|stop|drop)/i.test(lower) && target) {
    actions.push({
      type: "mute",
      triggerSecond,
      targetAgentId: target.id,
      targetAgentName: target.modelName,
      description: `Mute ${target.modelName} at ${triggerSecond}s`,
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Will mute ${target.modelName} at ${triggerSecond}s.`
          : `Muted ${target.modelName}.`,
      actions,
      mode: "local-fallback",
    };
  }

  if (
    /(?:start|bring\s+in|enable|unmute|play|wake|cue|turn\s+on)/i.test(lower) &&
    target
  ) {
    actions.push({
      type: "activate",
      triggerSecond,
      targetAgentId: target.id,
      targetAgentName: target.modelName,
      description: `Bring in ${target.modelName} (${target.instrument}) at ${triggerSecond}s`,
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Queued ${target.modelName} (${target.instrument}) at ${triggerSecond}s.`
          : `Bringing in ${target.modelName} on ${target.instrument}.`,
      actions,
      mode: "local-fallback",
    };
  }

  if (/(?:add|new|invite)/i.test(lower)) {
    const matchedModel =
      MODEL_CATALOG.find(
        (m) =>
          lower.includes(m.provider.toLowerCase()) ||
          lower.includes(m.modelName.toLowerCase().split(" ")[0])
      ) ?? MODEL_CATALOG[MODEL_CATALOG.length - 1];

    const matchedInstrument =
      INSTRUMENT_PRESETS.find((p) =>
        lower.includes(p.instrument.toLowerCase())
      ) ?? INSTRUMENT_PRESETS[6]; // Piano default

    actions.push({
      type: "add_agent",
      triggerSecond,
      newAgent: {
        modelName: matchedModel.modelName,
        provider: matchedModel.provider,
        domain: matchedModel.domain,
        openRouterModel: matchedModel.openRouterModel,
        instrument: matchedInstrument.instrument,
        strudelCode: matchedInstrument.strudelCode,
        accentColor: matchedModel.accentColor,
      },
      description: `Add ${matchedModel.modelName} on ${matchedInstrument.instrument}`,
    });

    return {
      reply: `Added ${matchedModel.modelName} on ${matchedInstrument.instrument}. (Add OPENROUTER_API_KEY in .env.local for custom AI-composed Strudel patterns.)`,
      actions,
      mode: "local-fallback",
    };
  }

  return {
    reply:
      "Couldn't match that cue locally. Try 'Luna solo at 45', 'all back on at 60', 'start drums', or add OPENROUTER_API_KEY for full AI conducting & Strudel generation.",
    actions: [],
    mode: "local-fallback",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ConductRequest;
    const { transcript, currentSecond, musicians } = body;

    if (!transcript || typeof transcript !== "string") {
      return NextResponse.json(
        { error: "transcript is required" },
        { status: 400 }
      );
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) {
      return NextResponse.json(
        localFallbackParse(transcript, currentSecond, musicians)
      );
    }

    const targetMusician = findMusicianInText(transcript, musicians);
    const chosenSlug = resolveModelOverride(
      targetMusician?.openRouterModel ?? "anthropic/claude-sonnet-4"
    );

    const systemPrompt = `You are the AI Conductor & Strudel.cc Live-Coding Orchestrator for "Agent Orchestra".
The human conductor speaks live instructions while watching a second-based clock (currentSecond = ${currentSecond}).

Current orchestra lineup:
${JSON.stringify(
  musicians.map((m) => ({
    id: m.id,
    modelName: m.modelName,
    provider: m.provider,
    instrument: m.instrument,
    active: m.active,
    muted: m.muted,
    solo: m.solo,
    strudelCode: m.strudelCode,
  })),
  null,
  2
)}

Available model catalog if adding a new musician:
${JSON.stringify(MODEL_CATALOG)}

Return STRICT JSON ONLY (no markdown fences, no commentary outside JSON) matching this schema:
{
  "reply": "Short, charismatic 1-sentence conductor confirmation",
  "actions": [
    {
      "type": "solo" | "all_on" | "mute" | "unmute" | "activate" | "update_code" | "add_agent",
      "triggerSecond": number, // integer second on the clock; use ${currentSecond} for immediate execution
      "targetAgentId": "string (required for solo, mute, unmute, activate, update_code)",
      "targetAgentName": "string",
      "strudelCode": "valid single Strudel JS expression like note(\"c4 eb4 g4\").sound(\"sawtooth\").slow(2).room(0.7).gain(0.8) — ONLY for update_code",
      "newAgent": { // ONLY for add_agent
        "modelName": "string",
        "provider": "string",
        "domain": "company domain for Brandfetch e.g. mistral.ai",
        "openRouterModel": "openrouter slug",
        "instrument": "UPPERCASE SHORT LABEL e.g. PIANO, BASS, HARP, FLUTE",
        "strudelCode": "valid single Strudel JS expression",
        "accentColor": "#hex"
      },
      "description": "short label for the schedule badge e.g. 'Sonnet 5.5 SOLO @ 320s'"
    }
  ]
}

STRUDEL RULES:
- Use valid Strudel JS functions: note("..."), s("..."), .sound("sawtooth"|"triangle"|"sine"|"square"|"gm_violin"|"gm_viola"|"gm_cello"|"gm_string_ensemble_2"|"gm_acoustic_grand_piano"|"gm_orchestral_harp"|"gm_flute"|"gm_trumpet"|"gm_french_horn"), .slow(n), .fast(n), .lpf(n), .room(n), .delay(n), .gain(n).
- For drums use s("bd ~ sd ~ hh*4").gain(0.9).room(0.4).
- NEVER wrap individual strudelCode in stack(...) or .play() — the engine stacks them automatically.
- Keep harmony compatible with C minor (c, d, eb, f, g, ab, bb) unless asked otherwise.
- If the user asks for multiple timed events (e.g. "Luna solo at 45 and all back on at 60"), emit multiple items in "actions".`;

    const orRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openRouterKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer":
          process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
        "X-Title": "Agent Orchestra",
      },
      body: JSON.stringify({
        model: chosenSlug,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: transcript },
        ],
      }),
    });

    if (!orRes.ok) {
      const errText = await orRes.text();
      console.error("OpenRouter error:", orRes.status, errText);
      const fallback = localFallbackParse(transcript, currentSecond, musicians);
      return NextResponse.json({
        ...fallback,
        reply: `${fallback.reply} (OpenRouter returned ${orRes.status})`,
      });
    }

    const orData = await orRes.json();
    const rawContent: string = orData?.choices?.[0]?.message?.content ?? "{}";

    const cleaned = rawContent
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned) as {
      reply?: string;
      actions?: ConductAction[];
    };

    return NextResponse.json({
      reply: parsed.reply || "Cue received.",
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      mode: "openrouter",
    } satisfies ConductResponse);
  } catch (err) {
    console.error("Conduct API error:", err);
    return NextResponse.json(
      { error: "Failed to process conducting instruction" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  CONDUCTOR_SHEET,
  DEFAULT_BPM,
  INSTRUMENT_PRESETS,
  MODEL_CATALOG,
  MusicianAgent,
  ORCHESTRATOR_MODEL_DEFAULT,
} from "@/lib/orchestra";

interface ConductRequest {
  transcript: string;
  currentSecond: number;
  bpm?: number;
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
    | "add_agent"
    | "set_bpm";
  triggerSecond: number;
  targetAgentId?: string;
  targetAgentName?: string;
  strudelCode?: string;
  bpm?: number;
  newAgent?: {
    modelName: string;
    provider: string;
    domain: string;
    openRouterModel: string;
    instrument: string;
    description: string;
    strudelCode: string;
    accentColor: string;
  };
  description: string;
}

interface ConductResponse {
  reply: string;
  actions: ConductAction[];
  orchestratorModel: string;
  mode: "openrouter" | "local-fallback";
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
  musicians: MusicianAgent[],
  orchestratorModel: string
): ConductResponse {
  const lower = transcript.toLowerCase();
  const triggerSecond = extractSecond(transcript, currentSecond);
  const target = findMusicianInText(transcript, musicians);
  const actions: ConductAction[] = [];

  const bpmMatch = lower.match(
    /(?:bpm|tempo|pace|speed)\s*(?:to|at)?\s*(\d{2,3})|(\d{2,3})\s*bpm/i
  );
  if (bpmMatch) {
    const rawBpm = parseInt(bpmMatch[1] || bpmMatch[2], 10);
    const clamped = Math.min(200, Math.max(50, rawBpm));
    actions.push({
      type: "set_bpm",
      triggerSecond,
      bpm: clamped,
      description: `Set master BPM to ${clamped}`,
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Scheduled tempo change to ${clamped} BPM at ${triggerSecond}s.`
          : `Locked the whole orchestra to ${clamped} BPM.`,
      actions,
      orchestratorModel,
      mode: "local-fallback",
    };
  }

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
      orchestratorModel,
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
      orchestratorModel,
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
      orchestratorModel,
      mode: "local-fallback",
    };
  }

  if (
    /(?:include|start|bring\s+in|enable|unmute|play|wake|cue|turn\s+on|layer|join)/i.test(
      lower
    ) &&
    target
  ) {
    actions.push({
      type: "activate",
      triggerSecond,
      targetAgentId: target.id,
      targetAgentName: target.modelName,
      description: `Include ${target.modelName} (${target.instrument}) at ${triggerSecond}s`,
    });
    return {
      reply:
        triggerSecond > currentSecond
          ? `Queued ${target.modelName} (${target.instrument}) to join at ${triggerSecond}s.`
          : `Added ${target.modelName} (${target.instrument}) into the mix.`,
      actions,
      orchestratorModel,
      mode: "local-fallback",
    };
  }

  if (/(?:add|new|invite|include)/i.test(lower)) {
    if (target) {
      actions.push({
        type: "activate",
        triggerSecond,
        targetAgentId: target.id,
        targetAgentName: target.modelName,
        description: `Include ${target.modelName} (${target.instrument}) at ${triggerSecond}s`,
      });
      return {
        reply:
          triggerSecond > currentSecond
            ? `Queued ${target.modelName} (${target.instrument}) to join at ${triggerSecond}s.`
            : `Added ${target.modelName} (${target.instrument}) into the mix.`,
        actions,
        orchestratorModel,
        mode: "local-fallback",
      };
    }
    const matchedModel =
      MODEL_CATALOG.find(
        (m) =>
          lower.includes(m.provider.toLowerCase()) ||
          lower.includes(m.modelName.toLowerCase().split(" ")[0])
      ) ?? MODEL_CATALOG[MODEL_CATALOG.length - 2];

    const matchedInstrument =
      INSTRUMENT_PRESETS.find((p) =>
        lower.includes(p.instrument.toLowerCase())
      ) ?? INSTRUMENT_PRESETS[6];

    actions.push({
      type: "add_agent",
      triggerSecond,
      newAgent: {
        modelName: matchedModel.modelName,
        provider: matchedModel.provider,
        domain: matchedModel.domain,
        openRouterModel: matchedModel.openRouterModel,
        instrument: matchedInstrument.instrument,
        description: matchedInstrument.description,
        strudelCode: matchedInstrument.strudelCode,
        accentColor: matchedModel.accentColor,
      },
      description: `Add ${matchedModel.modelName} on ${matchedInstrument.instrument}`,
    });

    return {
      reply: `Added ${matchedModel.modelName} on ${matchedInstrument.instrument}.`,
      actions,
      orchestratorModel,
      mode: "local-fallback",
    };
  }

  return {
    reply:
      "Couldn't match that cue locally. Try 'Luna solo at 45', 'all back on at 60', or 'start drums'.",
    actions: [],
    orchestratorModel,
    mode: "local-fallback",
  };
}

async function callOpenRouterOrchestrator(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
) {
  const payload = {
    model,
    temperature: 0.3,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  return fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer":
        process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
      "X-Title": "Agent Orchestra",
    },
    body: JSON.stringify(payload),
  });
}

export async function POST(req: NextRequest) {
  const orchestratorModel =
    process.env.OPENROUTER_ORCHESTRATOR_MODEL?.trim() ||
    ORCHESTRATOR_MODEL_DEFAULT;

  try {
    const body = (await req.json()) as ConductRequest;
    const { transcript, currentSecond, musicians } = body;
    const bpm = Math.min(200, Math.max(50, Math.round(body.bpm ?? DEFAULT_BPM)));

    if (!transcript || typeof transcript !== "string") {
      return NextResponse.json(
        { error: "transcript is required" },
        { status: 400 }
      );
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!openRouterKey) {
      return NextResponse.json(
        localFallbackParse(
          transcript,
          currentSecond,
          musicians,
          orchestratorModel
        )
      );
    }

    const systemPrompt = `You are the Master Orchestrator Agent (${orchestratorModel}) for "Agent Orchestra", a live-conducted AI orchestra running on Strudel.cc.
Your job is to understand the human conductor's spoken or typed intent, inspect the descriptions of every AI model and its instrument in the orchestra, select the right agent + instrument combo (or add a new one), and return structured conducting actions with valid Strudel JS code locked to the shared conductor's sheet.

SHARED CONDUCTOR'S SHEET (ALL MUSICIANS MUST FOLLOW THIS EXACT GRID):
- Master Tempo: ${bpm} BPM (silent global clock via setcpm(${bpm}/4))
- Time Signature: ${CONDUCTOR_SHEET.timeSignature}
- Key: ${CONDUCTOR_SHEET.key}
- Phrase Length: ${CONDUCTOR_SHEET.phraseLength}
- Chord Progression: ${CONDUCTOR_SHEET.chordProgression}
- Grid Rules:
  1. ${CONDUCTOR_SHEET.gridRules[0]}
  2. ${CONDUCTOR_SHEET.gridRules[1]}
  3. ${CONDUCTOR_SHEET.gridRules[2]}

Current orchestra timeclock: ${currentSecond} seconds.

Current musicians on stage:
${JSON.stringify(
  musicians.map((m) => ({
    id: m.id,
    modelName: m.modelName,
    provider: m.provider,
    instrument: m.instrument,
    description: m.description,
    active: m.active,
    muted: m.muted,
    solo: m.solo,
    strudelCode: m.strudelCode,
  })),
  null,
  2
)}

Available AI models to recruit when adding a new musician:
${JSON.stringify(MODEL_CATALOG, null, 2)}

Return STRICT JSON ONLY (no markdown fences, no commentary outside JSON):
{
  "reply": "Short, charismatic 1-sentence confirmation naming which model + instrument you routed to",
  "actions": [
    {
      "type": "solo" | "all_on" | "mute" | "unmute" | "activate" | "update_code" | "add_agent" | "set_bpm",
      "triggerSecond": number,
      "targetAgentId": "string (required for solo, mute, unmute, activate, update_code)",
      "targetAgentName": "string",
      "bpm": number, // ONLY for set_bpm (integer 50..200)
      "strudelCode": "valid single Strudel JS expression — ONLY for update_code",
      "newAgent": {
        "modelName": "string",
        "provider": "string",
        "domain": "company domain for Brandfetch e.g. mistral.ai",
        "openRouterModel": "openrouter slug",
        "instrument": "UPPERCASE SHORT LABEL e.g. PIANO, BASS, HARP, FLUTE",
        "description": "1-sentence musical role description",
        "strudelCode": "valid single Strudel JS expression",
        "accentColor": "#hex"
      },
      "description": "short badge text e.g. 'Sonnet 5.5 SOLO @ 320s'"
    }
  ]
}

ORCHESTRATION & STRUDEL RULES:
- CRITICAL — DO NOT SOLO BY DEFAULT: NEVER use action type "solo" unless the user EXPLICITLY asks for a solo (e.g. says "solo", "only", "by itself", "just <name>", or "everyone else quiet").
- When the user says "include <instrument>", "add <instrument>", "bring in <instrument>", "turn on <instrument>", "layer in <instrument>", or "start <instrument>":
  - If a musician with that instrument or model is ALREADY on stage (just inactive or muted), emit action type "activate" (NOT "solo"!) so it joins the existing playing instruments in the track list.
  - If no musician on stage has that instrument/model yet, emit action type "add_agent" (NOT "solo"!) so a new musician joins the orchestra alongside the currently playing tracks.
- Use each musician's description and instrument to match intent even when the user doesn't name the model directly (e.g. "bring in the melody" -> Sonnet 5.5 SAWTOOTH, "include drums" -> GPT-6 Luna DRUMS, "add warm pads" -> Gemini 3 Pro TRIANGLE).
- Use valid Strudel JS functions: note("..."), s("..."), .sound("sawtooth"|"triangle"|"sine"|"square"|"gm_violin"|"gm_viola"|"gm_cello"|"gm_string_ensemble_2"|"gm_acoustic_grand_piano"|"gm_orchestral_harp"|"gm_flute"|"gm_trumpet"|"gm_french_horn"), .slow(n), .fast(n), .lpf(n), .room(n), .delay(n), .gain(n).
- For drums use s("bd ~ sd ~ hh*4").gain(0.9).room(0.4).
- NEVER wrap individual strudelCode in stack(...) or .play() — the engine stacks them automatically.
- Keep harmony compatible with C minor (c, d, eb, f, g, ab, bb) unless asked otherwise.
- For immediate actions, set triggerSecond to ${currentSecond}. For timed cues like "at 320", set triggerSecond to 320.
- If the user asks for multiple cues in one breath (e.g. "Luna solo at 45 and all back on at 60"), emit multiple items in "actions".`;

    const orRes = await callOpenRouterOrchestrator(
      openRouterKey,
      orchestratorModel,
      systemPrompt,
      transcript
    );

    if (!orRes.ok) {
      const errText = await orRes.text();
      console.error(
        `OpenRouter error (${orchestratorModel}):`,
        orRes.status,
        errText
      );
      const fallback = localFallbackParse(
        transcript,
        currentSecond,
        musicians,
        orchestratorModel
      );
      return NextResponse.json({
        ...fallback,
        reply: `${fallback.reply} (OpenRouter ${orRes.status} on ${orchestratorModel})`,
      });
    }

    const orData = await orRes.json();
    const rawContent: string = orData?.choices?.[0]?.message?.content ?? "{}";

    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    const cleaned = (jsonMatch ? jsonMatch[0] : rawContent)
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned) as {
      reply?: string;
      actions?: ConductAction[];
    };

    const userAskedForSolo =
      /\b(solo|only|alone|by itself|everyone else|quiet|silence everyone)\b/i.test(
        transcript
      );

    const sanitizeLayerCode = (code?: string) =>
      code
        ? code
            .replace(/^\s*setcp[ms]\([^)]*\)\s*;?\s*/gim, "")
            .replace(/\.cp[ms]\([^)]*\)/gim, "")
            .trim()
        : code;

    const normalizedActions: ConductAction[] = (
      Array.isArray(parsed.actions) ? parsed.actions : []
    ).map((action) => {
      const cleanedAction: ConductAction = {
        ...action,
        strudelCode: sanitizeLayerCode(action.strudelCode),
        newAgent: action.newAgent
          ? {
              ...action.newAgent,
              strudelCode:
                sanitizeLayerCode(action.newAgent.strudelCode) ??
                action.newAgent.strudelCode,
            }
          : undefined,
      };
      if (cleanedAction.type === "solo" && !userAskedForSolo) {
        return {
          ...cleanedAction,
          type: "activate",
          description: cleanedAction.description.replace(/\bSOLO\b/gi, "JOIN"),
        };
      }
      return cleanedAction;
    });

    return NextResponse.json({
      reply: parsed.reply || "Cue orchestrated.",
      actions: normalizedActions,
      orchestratorModel,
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

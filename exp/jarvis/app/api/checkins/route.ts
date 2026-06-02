import { NextRequest, NextResponse } from "next/server";
import { runJarvisAi } from "@/lib/ai";
import { emptyInterpretation, mergeMemory, normalizeInterpretation, readJarvisData, safeJsonFromText, writeJarvisData } from "@/lib/jarvis-store";
import type { CheckIn, EmotionType, Interpretation } from "@/lib/types";

function localInterpretation(text: string): Interpretation {
  const lower = text.toLowerCase();
  const emotionTypes: EmotionType[] = [];
  if (/(excited|hyped|momentum|build|ship|coding|codex)/.test(lower)) emotionTypes.push("excitement", "momentum");
  if (/(scared|afraid|worried|anxious|fear)/.test(lower)) emotionTypes.push("fear");
  if (/(shame|embarrass|insecure|chubby|body)/.test(lower)) emotionTypes.push("insecurity", "shame");
  if (/(money|bill|bills|broke|cash|rent|payment)/.test(lower)) emotionTypes.push("money stress");
  if (/(tired|sleep|fatigue|exhausted)/.test(lower)) emotionTypes.push("fatigue");
  const high = /(!|fuck|shit|urgent|stress|insecure|money|afraid|scared)/.test(lower) || text.length > 800;
  return normalizeInterpretation({
    ...emptyInterpretation,
    whatHappened: "James added a raw thought dump.",
    whatJamesWants: "James wants Jarvis to preserve signal and find the next useful move.",
    whatChanged: "New raw context entered Jarvis.",
    likelyRealMeaning: "This needs deeper interpretation when an API key is available.",
    hiddenThemes: ["thought dump"],
    priority: high ? "high" : "medium",
    emotionalIntensity: high ? "high" : "medium",
    emotionTypes: Array.from(new Set(emotionTypes)),
    suggestedNextActions: ["Run Brain Loop", "Consolidate Memory"]
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Check-in text is required." }, { status: 400 });
  const data = await readJarvisData();
  const aiText = await runJarvisAi({
    provider: data.settings.provider,
    system: "You are Jarvis thought metabolism. Extract structured signal from rambling thought dumps. Return strict JSON only.",
    prompt: JSON.stringify({
      schema: emptyInterpretation,
      instruction: "Identify what happened, what James wants, what changed, emotional signals, hidden themes, priority, and likely real meaning. High emotion is signal, not an automatic action.",
      memory: data.memory,
      recentCheckIns: data.checkIns.slice(0, 6),
      newEntry: text
    })
  });
  const interpretation = aiText ? normalizeInterpretation(safeJsonFromText(aiText, emptyInterpretation)) : localInterpretation(text);
  const checkIn: CheckIn = { id: crypto.randomUUID(), text, createdAt: new Date().toISOString(), interpretation };
  data.checkIns.unshift(checkIn);
  data.memory = mergeMemory(data.memory, checkIn);
  data.logs.unshift(`Check-in metabolized: ${interpretation.emotionalIntensity} intensity, ${interpretation.priority} priority.`);
  await writeJarvisData(data);
  return NextResponse.json({ ok: true });
}

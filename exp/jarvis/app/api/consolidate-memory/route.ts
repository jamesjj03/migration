import { NextResponse } from "next/server";
import { runJarvisAi } from "@/lib/ai";
import { applyConsolidation, readJarvisData, safeJsonFromText, writeJarvisData } from "@/lib/jarvis-store";
import type { MemoryConsolidation } from "@/lib/types";

function fallbackConsolidation(ids: string[]): MemoryConsolidation {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    sourceCheckInIds: ids,
    dailySummary: "Recent entries were captured and should be treated as raw signal.",
    whatMatters: ["Keep feeding Jarvis raw thoughts and imports."],
    whatChanged: ["New context entered the system."],
    repeatingPatterns: [],
    whatJamesSeemsToWant: ["A private assistant that metabolizes chaos into useful next moves."],
    remember: ["High emotion is signal, not command."],
    downgradeOrForget: [],
    projectMemoryUpdates: { Jarvis: ["Jarvis needs memory consolidation and bulk import to understand James quickly."] },
    peopleMemoryUpdates: { "James Johnson": ["James wants highest leverage with lowest chaos."] },
    personalPatternUpdates: ["James thinks out loud and finds clarity through messy drafts."],
    longTermRuleUpdates: ["Optimize for highest leverage with lowest chaos."]
  };
}

export async function POST() {
  const data = await readJarvisData();
  const recent = data.checkIns.slice(0, 12);
  if (!recent.length && !data.imports.length) return NextResponse.json({ error: "No memory to consolidate." }, { status: 400 });
  const ids = recent.map((c) => c.id);
  const schema = fallbackConsolidation(ids);
  const aiText = await runJarvisAi({
    provider: data.settings.provider,
    system: "You are Jarvis memory consolidation. Compress raw logs into durable memory. Return strict JSON only.",
    prompt: JSON.stringify({
      schema,
      memory: data.memory,
      recentCheckIns: recent,
      recentImports: data.imports.slice(0, 3).map((i) => ({ title: i.title, synthesis: i.synthesis })),
      rule: "Keep what repeats or matters. Downgrade one-off noise. High emotion matters but does not automatically become action."
    })
  });
  const c = safeJsonFromText(aiText ?? "", schema);
  const consolidation: MemoryConsolidation = { ...schema, ...c, id: crypto.randomUUID(), createdAt: new Date().toISOString(), sourceCheckInIds: ids };
  data.consolidations.unshift(consolidation);
  data.memory = applyConsolidation(data.memory, consolidation);
  data.brainState.recentPatterns = consolidation.repeatingPatterns.slice(0, 8);
  data.brainState.whatJarvisThinksThisMeans = consolidation.whatJamesSeemsToWant[0] ?? consolidation.dailySummary;
  data.logs.unshift("Memory consolidated into durable layers.");
  await writeJarvisData(data);
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { runJarvisAi } from "@/lib/ai";
import { applyLifeRead, emptyLifeRead, localLifeRead, readJarvisData, safeJsonFromText, writeJarvisData } from "@/lib/jarvis-store";
import type { ChatImport, LifeRead } from "@/lib/types";

function chunks(text: string, size = 12000) {
  const clean = text.replace(/\r\n/g, "\n").trim();
  const out: string[] = [];
  for (let i = 0; i < clean.length; i += size) out.push(clean.slice(i, i + size));
  return out;
}

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeLifeRead(input: Partial<LifeRead>, fallback: LifeRead): LifeRead {
  const arr = (value: unknown) => (Array.isArray(value) ? value.map(String).slice(0, 20) : []);
  return {
    currentRead: String(input.currentRead ?? fallback.currentRead),
    whatIsGoingOn: arr(input.whatIsGoingOn),
    whatJamesWants: arr(input.whatJamesWants),
    topProjects: arr(input.topProjects),
    recurringProblems: arr(input.recurringProblems),
    emotionalPatterns: arr(input.emotionalPatterns),
    people: arr(input.people),
    longTermRules: arr(input.longTermRules),
    ignoreOrDowngrade: arr(input.ignoreOrDowngrade),
    highestLeverageMoves: arr(input.highestLeverageMoves)
  };
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const title = String(body.title ?? "Imported Chat").trim();
  const source = String(body.source ?? "ChatGPT").trim();
  const dateRange = String(body.dateRange ?? "").trim();
  const rawText = String(body.rawText ?? "").trim();
  if (rawText.length < 50) return NextResponse.json({ error: "Paste a longer transcript." }, { status: 400 });

  const data = await readJarvisData();
  const parts = chunks(rawText);
  const chunkSummaries: string[] = [];
  const maxAiChunks = 18;

  for (const [index, chunk] of parts.slice(0, maxAiChunks).entries()) {
    const aiText = await runJarvisAi({
      provider: data.settings.provider,
      system: "You summarize James's ChatGPT logs for Jarvis memory. Separate James from AI responses when possible. Return concise plain text.",
      prompt: JSON.stringify({
        task: "Summarize this transcript chunk for memory extraction.",
        focus: ["James's projects", "people", "goals", "stressors", "emotional themes", "decisions", "repeated patterns", "action ideas"],
        chunkNumber: index + 1,
        chunk
      })
    });
    chunkSummaries.push(aiText ?? `Local chunk ${index + 1}: ${chunk.slice(0, 800)}`);
  }

  const fallback = localLifeRead(rawText);
  const synthesisText = await runJarvisAi({
    provider: data.settings.provider,
    system: "You are Jarvis Life Read. Build a private operating model of James from imported ChatGPT logs. Return strict JSON only.",
    prompt: JSON.stringify({
      schema: emptyLifeRead,
      instruction: "Separate durable signal from noise. Identify current read, projects, people, repeated loops, emotional patterns, what James wants, what to ignore, and highest-leverage next moves.",
      chunkSummaries,
      fallbackLocalRead: fallback
    })
  });
  const synthesis = synthesisText ? normalizeLifeRead(safeJsonFromText(synthesisText, fallback), fallback) : fallback;
  const imported: ChatImport = {
    id: crypto.randomUUID(),
    title,
    source,
    dateRange,
    rawText,
    createdAt: new Date().toISOString(),
    wordCount: wordCount(rawText),
    chunkCount: parts.length,
    chunkSummaries,
    synthesis
  };

  data.imports.unshift(imported);
  data.imports = data.imports.slice(0, 20);
  data.memory = applyLifeRead(data.memory, synthesis);
  data.brainState.whatJarvisThinksThisMeans = synthesis.currentRead;
  data.brainState.recentPatterns = synthesis.emotionalPatterns.slice(0, 8);
  data.brainState.emotionalSignals = synthesis.emotionalPatterns.slice(0, 8);
  data.brainState.highestLeverageTask = synthesis.highestLeverageMoves[0] ?? data.brainState.highestLeverageTask;
  data.brainState.bestNextMove = synthesis.highestLeverageMoves[0] ?? data.brainState.bestNextMove;
  data.logs.unshift(`Imported ${imported.wordCount.toLocaleString()} words from ${source}.`);
  await writeJarvisData(data);
  return NextResponse.json({ ok: true, importId: imported.id });
}

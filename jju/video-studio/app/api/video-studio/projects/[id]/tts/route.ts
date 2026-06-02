import { writeFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { isLocalVideoStudioRequest, localOnlyResponse } from "@/lib/localOnly";
import { ensureVideoStudioDirs, readProject, saveProject } from "@/lib/videoStudio";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  if (!isLocalVideoStudioRequest(request)) return localOnlyResponse();

  try {
    const { id } = await context.params;
    const project = await readProject(id);
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Add OPENAI_API_KEY to enable generated voiceover. The project can still render with captions only." },
        { status: 400 },
      );
    }

    const input = project.scenes.map(scene => scene.narration).join("\n\n").slice(0, 4000);
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.JJU_TTS_MODEL || "gpt-4o-mini-tts",
        voice: process.env.JJU_TTS_VOICE || "alloy",
        input,
        response_format: "mp3",
        instructions: "Speak like an energetic educational trailer narrator. Clear, warm, and fast enough for a vertical short.",
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(detail || "Voiceover generation failed.");
    }

    await ensureVideoStudioDirs();
    const audioPath = path.join(process.cwd(), "public", "video-studio", "audio", `${project.id}.mp3`);
    await writeFile(audioPath, Buffer.from(await response.arrayBuffer()));
    const next = await saveProject({ ...project, status: "voice-generated", voiceoverUrl: `/video-studio/audio/${project.id}.mp3` });

    return NextResponse.json({ project: next });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not generate voiceover." },
      { status: 500 },
    );
  }
}

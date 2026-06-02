import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { NextResponse } from "next/server";
import { isLocalVideoStudioRequest, localOnlyResponse } from "@/lib/localOnly";
import { ensureVideoStudioDirs, readProject, saveProject } from "@/lib/videoStudio";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const execFileAsync = promisify(execFile);

export async function POST(request: Request, context: RouteContext) {
  if (!isLocalVideoStudioRequest(request)) return localOnlyResponse();

  try {
    const { id } = await context.params;
    const project = await readProject(id);
    await ensureVideoStudioDirs();

    const outputLocation = path.join(process.cwd(), "public", "video-studio", "renders", `${project.id}.mp4`);
    const scriptPath = path.join(process.cwd(), "scripts", "render-video.mjs");
    await execFileAsync(process.execPath, [scriptPath, project.id, outputLocation], {
      cwd: process.cwd(),
      timeout: 1000 * 60 * 10,
      maxBuffer: 1024 * 1024 * 8,
    });

    const next = await saveProject({
      ...project,
      status: "rendered",
      exportUrl: `/video-studio/renders/${project.id}.mp4`,
    });

    return NextResponse.json({ project: next });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not render MP4." },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";
import { isLocalVideoStudioRequest, localOnlyResponse } from "@/lib/localOnly";
import { readProject, saveProject, type VideoProject } from "@/lib/videoStudio";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  if (!isLocalVideoStudioRequest(_request)) return localOnlyResponse();

  try {
    const { id } = await context.params;
    return NextResponse.json({ project: await readProject(id) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load video project." },
      { status: 404 },
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  if (!isLocalVideoStudioRequest(request)) return localOnlyResponse();

  try {
    const { id } = await context.params;
    const current = await readProject(id);
    const patch = await request.json().catch(() => ({})) as Partial<VideoProject>;
    const project = await saveProject({
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: current.updatedAt,
    });

    return NextResponse.json({ project });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save video project." },
      { status: 500 },
    );
  }
}

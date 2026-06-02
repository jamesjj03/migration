import { NextResponse } from "next/server";
import { isLocalVideoStudioRequest, localOnlyResponse } from "@/lib/localOnly";
import { createVideoProject, type VideoTargetType } from "@/lib/videoStudio";

export async function POST(request: Request) {
  if (!isLocalVideoStudioRequest(request)) return localOnlyResponse();

  try {
    const body = await request.json().catch(() => ({}));
    const targetType = String(body.targetType || "book") as VideoTargetType;
    const targetId = String(body.targetId || "").trim();
    const templateId = String(body.templateId || "book-promo-15").trim();

    if (!["book", "series", "path", "tag", "custom"].includes(targetType)) {
      throw new Error("Choose a valid target type.");
    }

    const project = await createVideoProject(targetType, targetId, templateId);
    return NextResponse.json({ project });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create video project." },
      { status: 500 },
    );
  }
}

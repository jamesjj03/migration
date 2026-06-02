import { NextResponse } from "next/server";
import { isLocalVideoStudioRequest, localOnlyResponse } from "@/lib/localOnly";
import { buildOptions, readBooks, readPathsFile } from "@/lib/videoStudio";

export async function GET(request: Request) {
  if (!isLocalVideoStudioRequest(request)) return localOnlyResponse();

  try {
    const [books, pathsFile] = await Promise.all([readBooks(), readPathsFile()]);
    return NextResponse.json(buildOptions(books, pathsFile));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Video Studio options." },
      { status: 500 },
    );
  }
}

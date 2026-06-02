import { NextRequest, NextResponse } from "next/server";
import { normalizeProvider } from "@/lib/ai";
import { readJarvisData, writeJarvisData } from "@/lib/jarvis-store";

export async function PATCH(request: NextRequest) {
  const body = await request.json();
  const data = await readJarvisData();
  data.settings.provider = normalizeProvider(body.provider);
  data.logs.unshift(`Provider set to ${data.settings.provider}.`);
  await writeJarvisData(data);
  return NextResponse.json({ ok: true });
}

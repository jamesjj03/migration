import { NextResponse } from "next/server";
import { providerStatus } from "@/lib/ai";
import { readJarvisData } from "@/lib/jarvis-store";
import { loadJarvisPolicy } from "@/lib/policy/checkAction";

export async function GET() {
  const data = await readJarvisData();
  const policy = await loadJarvisPolicy();
  return NextResponse.json({ ...data, policy, api: providerStatus(data.settings.provider) });
}

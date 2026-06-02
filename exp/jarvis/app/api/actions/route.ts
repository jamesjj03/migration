import { NextRequest, NextResponse } from "next/server";
import { readJarvisData, writeJarvisData } from "@/lib/jarvis-store";
import type { ActionItem } from "@/lib/types";

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as { id?: string; status?: ActionItem["status"] };
  if (!body.id || !body.status) return NextResponse.json({ error: "Missing action id or status." }, { status: 400 });
  const data = await readJarvisData();
  data.actionQueue = data.actionQueue.map((a) => (a.id === body.id ? { ...a, status: body.status as ActionItem["status"] } : a));
  data.brainState.preparedActions = data.brainState.preparedActions.map((a) => (a.id === body.id ? { ...a, status: body.status as ActionItem["status"] } : a));
  data.logs.unshift(`Action marked ${body.status}.`);
  await writeJarvisData(data);
  return NextResponse.json({ ok: true });
}

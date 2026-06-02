import { NextResponse } from "next/server";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);

function hostnameFrom(value: string | null) {
  if (!value) return "";
  const host = value.split(",")[0].trim();
  if (host.startsWith("[")) return host.slice(0, host.indexOf("]") + 1);
  return host.split(":")[0].toLowerCase();
}

export function isLocalVideoStudioHost(host: string | null) {
  if (process.env.JJU_VIDEO_STUDIO_PUBLIC === "true") return true;
  const hostname = hostnameFrom(host);
  return LOCAL_HOSTS.has(hostname) || hostname.startsWith("127.");
}

export function isLocalVideoStudioRequest(request: Request) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host");
  return isLocalVideoStudioHost(host);
}

export function localOnlyResponse() {
  return NextResponse.json(
    { error: "JJU Video Studio is local-only. Open it from localhost or set JJU_VIDEO_STUDIO_PUBLIC=true intentionally." },
    { status: 404 },
  );
}

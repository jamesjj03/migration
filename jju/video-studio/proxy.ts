import { NextResponse, type NextRequest } from "next/server";

const ADMIN_PATHS = ["/admin", "/api/admin"];

function isAdminPath(pathname: string) {
  return ADMIN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`));
}

function unauthorized() {
  return new NextResponse("Admin access required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="JJ University Admin", charset="UTF-8"',
    },
  });
}

export function proxy(request: NextRequest) {
  if (!isAdminPath(request.nextUrl.pathname)) return NextResponse.next();

  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === "development") return NextResponse.next();
    return new NextResponse("Not found.", { status: 404 });
  }

  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return unauthorized();

  const decoded = atob(auth.slice("Basic ".length));
  const provided = decoded.includes(":") ? decoded.split(":").slice(1).join(":") : decoded;

  if (provided !== password) return unauthorized();
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};

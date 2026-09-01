import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, isValidSession } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicPath = pathname === "/login" || pathname === "/api/auth/login" || pathname.startsWith("/_next/") || pathname === "/favicon.ico";
  if (publicPath) return NextResponse.next();

  const valid = await isValidSession(request.cookies.get(COOKIE_NAME)?.value);
  if (valid) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Inte inloggad." }, { status: 401 });
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };

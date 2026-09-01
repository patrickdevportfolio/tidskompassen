import { NextResponse } from "next/server";
import { COOKIE_NAME, createSessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  const { username, password } = (await request.json()) as { username?: string; password?: string };
  const expectedUser = process.env.APP_USERNAME || "patrick";
  const expectedPassword = process.env.APP_PASSWORD || "demo";
  if (username !== expectedUser || password !== expectedPassword) {
    return NextResponse.json({ error: "Felaktiga uppgifter." }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, await createSessionToken(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}

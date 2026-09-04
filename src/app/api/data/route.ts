import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { COOKIE_NAME, isAuthorizedSession } from "@/lib/auth";

export const runtime = "nodejs";

async function authorized(request: Request) {
  const token = request.headers.get("cookie")?.match(new RegExp(`${COOKIE_NAME}=([^;]+)`))?.[1];
  return isAuthorizedSession(token);
}

function databaseError(error: unknown) {
  console.error("Turso operation failed", error);
  const message = error instanceof Error ? error.message : String(error);
  const authFailed = message.includes("401") || message.toLowerCase().includes("unauthorized");
  return NextResponse.json({ error: authFailed ? "Turso-tokenen är ogiltig eller har gått ut." : "Kunde inte ansluta till Turso." }, { status: 502 });
}

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  try {
    await ensureSchema();
    const result = await db.execute("SELECT key, value FROM app_state");
    const data: Record<string, unknown> = {};
    for (const row of result.rows) data[String(row.key)] = JSON.parse(String(row.value));
    return NextResponse.json(data);
  } catch (error) { return databaseError(error); }
}

export async function PUT(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  try {
    await ensureSchema();
    const body = await request.json() as Record<string, unknown>;
    for (const [key, value] of Object.entries(body)) {
      await db.execute({ sql: "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [key, JSON.stringify(value)] });
    }
    return NextResponse.json({ ok: true });
  } catch (error) { return databaseError(error); }
}

export async function DELETE(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  try {
    await ensureSchema();
    await db.execute("DELETE FROM app_state");
    return NextResponse.json({ ok: true });
  } catch (error) { return databaseError(error); }
}

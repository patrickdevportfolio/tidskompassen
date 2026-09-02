import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { COOKIE_NAME, isValidSession } from "@/lib/auth";

export const runtime = "nodejs";

async function authorized(request: Request) {
  const token = request.headers.get("cookie")?.match(new RegExp(`${COOKIE_NAME}=([^;]+)`))?.[1];
  return isValidSession(token);
}

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  await ensureSchema();
  const result = await db.execute("SELECT key, value FROM app_state");
  const data: Record<string, unknown> = {};
  for (const row of result.rows) data[String(row.key)] = JSON.parse(String(row.value));
  return NextResponse.json(data);
}

export async function PUT(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  await ensureSchema();
  const body = await request.json() as Record<string, unknown>;
  for (const [key, value] of Object.entries(body)) {
    await db.execute({ sql: "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [key, JSON.stringify(value)] });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  await ensureSchema();
  await db.execute("DELETE FROM app_state");
  return NextResponse.json({ ok: true });
}

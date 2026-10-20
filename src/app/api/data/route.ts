import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { COOKIE_NAME, isAuthorizedSession, isDevelopmentAuthBypassed } from "@/lib/auth";

export const runtime = "nodejs";

const STATE_KEYS = ["entries", "projects", "learningExamples", "learningModeVersion", "monthlyTexts", "settings"] as const;
const DEVELOPMENT_PREFIX = "dev:";

function storageScope() {
  const prefix = isDevelopmentAuthBypassed() ? DEVELOPMENT_PREFIX : "";
  return { prefix, keys: STATE_KEYS.map((key) => `${prefix}${key}`) };
}

function selectedStateQuery(prefix: string) {
  return {
    sql: `SELECT key, value FROM app_state WHERE key IN (${STATE_KEYS.map(() => "?").join(", ")})`,
    args: STATE_KEYS.map((key) => `${prefix}${key}`),
  };
}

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
    const { prefix } = storageScope();
    const result = await db.execute(selectedStateQuery(prefix));
    const data: Record<string, unknown> = {};
    for (const row of result.rows) data[String(row.key).slice(prefix.length)] = JSON.parse(String(row.value));
    return NextResponse.json(data, { headers: { "x-worklog-storage-scope": prefix ? "development" : "production" } });
  } catch (error) { return databaseError(error); }
}

export async function PUT(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  try {
    await ensureSchema();
    const parsed = await request.json() as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return NextResponse.json({ error: "Ogiltig appdata." }, { status: 400 });
    const body = parsed as Record<string, unknown>;
    const invalidKeys = Object.keys(body).filter((key) => !STATE_KEYS.includes(key as typeof STATE_KEYS[number]));
    if (invalidKeys.length) return NextResponse.json({ error: "Appdatan innehåller okända fält." }, { status: 400 });
    const { prefix } = storageScope();
    for (const [key, value] of Object.entries(body)) {
      await db.execute({ sql: "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [`${prefix}${key}`, JSON.stringify(value)] });
    }
    return NextResponse.json({ ok: true }, { headers: { "x-worklog-storage-scope": prefix ? "development" : "production" } });
  } catch (error) { return databaseError(error); }
}

export async function DELETE(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Ej inloggad." }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Turso är inte konfigurerat." }, { status: 503 });
  try {
    await ensureSchema();
    const { prefix, keys } = storageScope();
    await db.execute({ sql: `DELETE FROM app_state WHERE key IN (${STATE_KEYS.map(() => "?").join(", ")})`, args: keys });
    return NextResponse.json({ ok: true }, { headers: { "x-worklog-storage-scope": prefix ? "development" : "production" } });
  } catch (error) { return databaseError(error); }
}

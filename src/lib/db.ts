import { createClient } from "@libsql/client";

export const db = process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN
  ? createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN })
  : null;

let schemaReady: Promise<void> | null = null;
export function ensureSchema() {
  if (!db) return Promise.resolve();
  schemaReady ??= db.execute("CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)").then(() => undefined);
  return schemaReady;
}

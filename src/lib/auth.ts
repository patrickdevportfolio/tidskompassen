const COOKIE_NAME = "worklog_session";
const SESSION_VALUE = "tidskompassen-session-v1";

function secret() {
  return process.env.AUTH_SECRET || "local-development-secret-change-me";
}

async function hmac(value: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export { COOKIE_NAME };

export function isDevelopmentAuthBypassed() {
  if (process.env.NODE_ENV !== "development") return false;
  return process.env.DEV_AUTH_BYPASS !== "false";
}

export async function createSessionToken() {
  return `${SESSION_VALUE}.${await hmac(SESSION_VALUE)}`;
}

export async function isValidSession(token?: string) {
  if (!token) return false;
  const [value, signature] = token.split(".");
  if (value !== SESSION_VALUE || !signature) return false;
  return signature === (await hmac(value));
}

export async function isAuthorizedSession(token?: string) {
  // Production and preview builds can never bypass the signed session check.
  if (process.env.NODE_ENV !== "development") return isValidSession(token);
  if (isDevelopmentAuthBypassed()) return true;
  return isValidSession(token);
}

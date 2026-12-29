import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { UserSession } from "@/types/calora";
import { ensureDbHydrated, getDb } from "@/lib/db/sqlite";

const COOKIE_NAME = "calora_session";

function getSecretKey(): Uint8Array {
  const secret =
    process.env.CALORA_SESSION_SECRET ||
    "calora-local-dev-secret-please-override-in-production-env-2026";
  return new TextEncoder().encode(secret);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.startsWith("scrypt:")) return false;
  const [, salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function createSessionToken(userId: string, role: string): Promise<string> {
  return new SignJWT({ sub: userId, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getSecretKey());
}

export async function setSessionCookie(userId: string, role: string): Promise<void> {
  const token = await createSessionToken(userId, role);
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getCurrentUser(): Promise<UserSession | null> {
  try {
    await ensureDbHydrated();
    const store = await cookies();
    const token = store.get(COOKIE_NAME)?.value;
    if (!token) return null;

    const { payload } = await jwtVerify(token, getSecretKey());
    const userId = payload.sub;
    if (!userId) return null;

    const db = getDb();
    const row = db
      .prepare(
        `SELECT id, email, role, locale, theme, ramadan_mode, consent_location, consent_ai_vision, consent_health_sync
         FROM users WHERE id = ?`
      )
      .get(userId) as Record<string, unknown> | undefined;

    if (!row) return null;

    return {
      id: String(row.id),
      email: String(row.email),
      role: row.role as UserSession["role"],
      locale: (row.locale as UserSession["locale"]) || "ar",
      theme: (row.theme as UserSession["theme"]) || "dark",
      ramadan_mode: Boolean(row.ramadan_mode),
      consent_location: Boolean(row.consent_location),
      consent_ai_vision: Boolean(row.consent_ai_vision),
      consent_health_sync: Boolean(row.consent_health_sync),
    };
  } catch {
    return null;
  }
}

export async function getOrDefaultDemoUser(): Promise<UserSession> {
  const existing = await getCurrentUser();
  if (existing) return existing;

  // Return the seeded default active workspace user for frictionless first visit
  // (users can register/sign in with their own account at any time)
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, email, role, locale, theme, ramadan_mode, consent_location, consent_ai_vision, consent_health_sync
       FROM users WHERE email = ?`
    )
    .get("demo@calora.sa") as Record<string, unknown> | undefined;

  if (row) {
    return {
      id: String(row.id),
      email: String(row.email),
      role: row.role as UserSession["role"],
      locale: (row.locale as UserSession["locale"]) || "ar",
      theme: (row.theme as UserSession["theme"]) || "dark",
      ramadan_mode: Boolean(row.ramadan_mode),
      consent_location: Boolean(row.consent_location),
      consent_ai_vision: Boolean(row.consent_ai_vision),
      consent_health_sync: Boolean(row.consent_health_sync),
    };
  }
  throw new Error("Database not initialized");
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbHydrated, getDb } from "@/lib/db/sqlite";
import { setSessionCookie, verifyPassword } from "@/lib/auth/session";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { email, password } = loginSchema.parse(body);
    await ensureDbHydrated();
    const db = getDb();

    const user = db
      .prepare(`SELECT id, email, password_hash, role, locale, theme FROM users WHERE LOWER(email) = LOWER(?)`)
      .get(email) as
      | { id: string; email: string; password_hash: string; role: string; locale: string; theme: string }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    await setSessionCookie(user.id, user.role);
    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        locale: user.locale,
        theme: user.theme,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "بيانات الدخول غير صالحة" },
      { status: 400 }
    );
  }
}

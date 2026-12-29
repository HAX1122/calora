import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { ensureDailyLog, getDailyDashboardData } from "@/lib/db/queries";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function GET(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const data = getDailyDashboardData(user.id, date);
  return NextResponse.json({ ...data, user });
}

export async function PATCH(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const date = body.date || new Date().toISOString().slice(0, 10);
    const logId = ensureDailyLog(user.id, date);
    const db = getDb();

    db.prepare(
      `UPDATE daily_logs SET
        steps = COALESCE(?, steps),
        sleep_hours = COALESCE(?, sleep_hours),
        is_training_day = COALESCE(?, is_training_day),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      body.steps !== undefined ? Number(body.steps) : null,
      body.sleep_hours !== undefined ? Number(body.sleep_hours) : null,
      body.is_training_day !== undefined ? (body.is_training_day ? 1 : 0) : null,
      body.notes ?? null,
      logId
    );

    await persistDbSnapshot();
    const updated = getDailyDashboardData(user.id, date);
    return NextResponse.json({ ok: true, ...updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحديث السجل اليومي" },
      { status: 400 }
    );
  }
}

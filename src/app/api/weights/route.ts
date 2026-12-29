import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM weight_logs WHERE user_id = ? ORDER BY log_date ASC`)
    .all(user.id) as Array<Record<string, unknown>>;

  // Calculate 7-day moving average
  const enriched = rows.map((row, idx) => {
    const window = rows.slice(Math.max(0, idx - 6), idx + 1);
    const avg =
      window.reduce((sum, r) => sum + Number(r.weight_kg), 0) / window.length;
    return {
      ...row,
      weight_kg: Number(row.weight_kg),
      moving_avg_7d: Math.round(avg * 100) / 100,
    };
  });

  return NextResponse.json({ logs: enriched });
}

export async function POST(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const weightKg = Number(body.weight_kg);
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 350) {
    return NextResponse.json({ error: "قيمة الوزن غير صالحة" }, { status: 400 });
  }
  const logDate = body.log_date || new Date().toISOString().slice(0, 10);
  const db = getDb();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO weight_logs (id, user_id, log_date, weight_kg, waist_cm, chest_cm, hip_cm, body_fat_pct, photo_storage_path, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    logDate,
    weightKg,
    body.waist_cm ?? null,
    body.chest_cm ?? null,
    body.hip_cm ?? null,
    body.body_fat_pct ?? null,
    body.photo_storage_path ?? null,
    body.notes ?? null
  );

  // Sync current weight on profile
  db.prepare(`UPDATE profiles SET current_weight_kg = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
    weightKg,
    user.id
  );

  await persistDbSnapshot();
  return NextResponse.json({ ok: true, id });
}

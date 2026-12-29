import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function POST(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const logDate = body.date || new Date().toISOString().slice(0, 10);
  const durationMin = Number(body.duration_min || 30);
  const caloriesBurned = Number(body.calories_burned || 180);
  const stepsAdded = Number(body.steps_added || 0);

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO activity_logs (id, user_id, log_date, activity_name_ar, activity_name_en, duration_min, calories_burned, steps_added, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    logDate,
    body.activity_name_ar || "تمرين رياضي",
    body.activity_name_en || null,
    durationMin,
    caloriesBurned,
    stepsAdded,
    body.source || "manual"
  );

  await persistDbSnapshot();
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = getDb();
  db.prepare(`DELETE FROM activity_logs WHERE id = ? AND user_id = ?`).run(id, user.id);
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

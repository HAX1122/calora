import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function POST(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const amountMl = Number(body.amount_ml || 250);
  const logDate = body.date || new Date().toISOString().slice(0, 10);

  if (!Number.isFinite(amountMl) || amountMl <= 0) {
    return NextResponse.json({ error: "كمية الماء غير صالحة" }, { status: 400 });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO water_logs (id, user_id, log_date, amount_ml) VALUES (?, ?, ?, ?)`
  ).run(id, user.id, logDate, Math.round(amountMl));

  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount_ml), 0) as total_ml FROM water_logs WHERE user_id = ? AND log_date = ?`
    )
    .get(user.id, logDate) as { total_ml: number };

  await persistDbSnapshot();
  return NextResponse.json({ ok: true, id, total_ml: row.total_ml });
}

export async function DELETE(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const db = getDb();
  // Undo last water entry for today
  const last = db
    .prepare(
      `SELECT id FROM water_logs WHERE user_id = ? AND log_date = ? ORDER BY logged_at DESC LIMIT 1`
    )
    .get(user.id, date) as { id: string } | undefined;
  if (last) {
    db.prepare(`DELETE FROM water_logs WHERE id = ?`).run(last.id);
  }
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount_ml), 0) as total_ml FROM water_logs WHERE user_id = ? AND log_date = ?`
    )
    .get(user.id, date) as { total_ml: number };
  await persistDbSnapshot();
  return NextResponse.json({ ok: true, total_ml: row.total_ml });
}

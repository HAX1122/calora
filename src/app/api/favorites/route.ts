import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM favorites WHERE user_id = ? ORDER BY created_at DESC`)
    .all(user.id) as Record<string, unknown>[];

  return NextResponse.json({
    favorites: rows.map((r) => ({
      ...r,
      payload_json: JSON.parse(String(r.payload_json || "{}")),
    })),
  });
}

export async function POST(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO favorites (id, user_id, entity_type, entity_id, label_ar, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    body.entity_type || "food",
    body.entity_id || crypto.randomUUID(),
    body.label_ar || "مفضلة",
    JSON.stringify(body.payload || {})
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
  db.prepare(`DELETE FROM favorites WHERE id = ? AND user_id = ?`).run(id, user.id);
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

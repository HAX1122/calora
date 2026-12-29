import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM recipes WHERE user_id = ? OR is_public = 1 ORDER BY created_at DESC`
    )
    .all(user.id) as Record<string, unknown>[];

  return NextResponse.json({
    recipes: rows.map((r) => ({
      ...r,
      ingredients_json: JSON.parse(String(r.ingredients_json || "[]")),
      steps_ar: JSON.parse(String(r.steps_ar || "[]")),
      is_family_pot: Boolean(r.is_family_pot),
    })),
  });
}

export async function POST(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const db = getDb();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO recipes (
      id, user_id, title_ar, title_en, description_ar, prep_minutes, servings,
      total_cooked_weight_g, ingredients_json, steps_ar, total_calories,
      total_protein_g, total_carbs_g, total_fat_g, cost_sar, is_family_pot
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    body.title_ar || "وصفة محفوظة",
    body.title_en || null,
    body.description_ar || null,
    Number(body.prep_minutes ?? 15),
    Number(body.servings ?? 1),
    body.total_cooked_weight_g ?? null,
    JSON.stringify(body.ingredients || []),
    JSON.stringify(body.steps_ar || []),
    body.total_calories ?? null,
    body.total_protein_g ?? null,
    body.total_carbs_g ?? null,
    body.total_fat_g ?? null,
    body.cost_sar ?? null,
    body.is_family_pot ? 1 : 0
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
  db.prepare(`DELETE FROM recipes WHERE id = ? AND user_id = ?`).run(id, user.id);
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

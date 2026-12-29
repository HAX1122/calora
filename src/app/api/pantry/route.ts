import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { getAllFoods } from "@/lib/db/queries";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();

  const items = db
    .prepare(
      `SELECT p.*, f.calories_per_100, f.protein_per_100, f.image_url, f.category, f.price_sar_per_kg
       FROM pantry p LEFT JOIN foods f ON f.id = p.food_id
       WHERE p.user_id = ?
       ORDER BY CASE WHEN p.expiry_date IS NULL THEN 1 ELSE 0 END, p.expiry_date ASC`
    )
    .all(user.id) as Record<string, unknown>[];

  const shopping = db
    .prepare(`SELECT * FROM shopping_lists WHERE user_id = ? ORDER BY is_checked ASC, created_at DESC`)
    .all(user.id) as Record<string, unknown>[];

  const now = Date.now();
  const enriched = items.map((i) => {
    let days_until_expiry: number | null = null;
    if (i.expiry_date) {
      days_until_expiry = Math.ceil(
        (new Date(String(i.expiry_date)).getTime() - now) / 86400000
      );
    }
    return {
      ...i,
      quantity_g: Number(i.quantity_g),
      days_until_expiry,
      is_expiring_soon: days_until_expiry !== null && days_until_expiry >= 0 && days_until_expiry <= 3,
      is_expired: days_until_expiry !== null && days_until_expiry < 0,
    };
  });

  return NextResponse.json({
    pantry: enriched,
    shopping_list: shopping.map((s) => ({ ...s, is_checked: Boolean(s.is_checked) })),
  });
}

export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();

    // Auto-generate shopping list for low-stock & essential Saudi healthy staples
    if (body.action === "generate_shopping_list") {
      const pantryRows = db
        .prepare(`SELECT food_id, quantity_g FROM pantry WHERE user_id = ?`)
        .all(user.id) as Array<{ food_id: string; quantity_g: number }>;
      const stockMap = new Map(pantryRows.map((p) => [p.food_id, Number(p.quantity_g)]));

      const essentials = [
        { food_id: "food-chicken-breast-grilled", target_g: 500, label: "500 جم صدور دجاج", cost: 18 },
        { food_id: "food-greek-yogurt-lowfat", target_g: 320, label: "علبتان زبادي يوناني", cost: 11 },
        { food_id: "food-egg-boiled", target_g: 300, label: "طبق بيض (12 حبة)", cost: 14 },
        { food_id: "food-white-rice-cooked", target_g: 400, label: "كيس أرز بسمتي 1 كجم", cost: 11 },
        { food_id: "food-cucumber-tomato-salad", target_g: 300, label: "خضار سلطة طازجة (خيار وطماطم)", cost: 8 },
        { food_id: "food-oats-rolled", target_g: 250, label: "علبة شوفان كويكر", cost: 12 },
      ];

      let added = 0;
      for (const e of essentials) {
        const current = stockMap.get(e.food_id) ?? 0;
        if (current < e.target_g) {
          const exists = db
            .prepare(
              `SELECT id FROM shopping_lists WHERE user_id = ? AND food_id = ? AND is_checked = 0`
            )
            .get(user.id, e.food_id);
          if (!exists) {
            db.prepare(
              `INSERT INTO shopping_lists (id, user_id, title_ar, food_id, quantity_label, estimated_cost_sar, source)
               VALUES (?, ?, ?, ?, ?, ?, 'pantry')`
            ).run(crypto.randomUUID(), user.id, e.label, e.food_id, e.label, e.cost);
            added++;
          }
        }
      }
      await persistDbSnapshot();
      return NextResponse.json({ ok: true, added });
    }

    // Add manual shopping list item
    if (body.action === "add_shopping_item") {
      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO shopping_lists (id, user_id, title_ar, food_id, quantity_label, estimated_cost_sar, source)
         VALUES (?, ?, ?, ?, ?, ?, 'manual')`
      ).run(
        id,
        user.id,
        body.title_ar,
        body.food_id ?? null,
        body.quantity_label || "1 عبوة",
        body.estimated_cost_sar ?? null
      );
      await persistDbSnapshot();
      return NextResponse.json({ ok: true, id });
    }

    // Toggle shopping item checked
    if (body.action === "toggle_shopping") {
      db.prepare(
        `UPDATE shopping_lists SET is_checked = CASE WHEN is_checked = 1 THEN 0 ELSE 1 END WHERE id = ? AND user_id = ?`
      ).run(body.id, user.id);
      await persistDbSnapshot();
      return NextResponse.json({ ok: true });
    }

    // Default: Add item to pantry («ثلاجتي»)
    const catalog = getAllFoods();
    const matched =
      catalog.find((f) => f.id === body.food_id) ||
      catalog.find(
        (f) =>
          body.name_ar &&
          (f.name_ar.includes(body.name_ar) ||
            f.name_en.toLowerCase().includes(String(body.name_ar).toLowerCase()))
      );

    const id = crypto.randomUUID();
    const qtyG = Number(body.quantity_g || 250);
    db.prepare(
      `INSERT INTO pantry (id, user_id, food_id, name_ar, name_en, quantity_g, unit_display, cooking_state, expiry_date, added_via, estimated_cost_sar)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.id,
      matched?.id ?? body.food_id ?? null,
      matched?.name_ar ?? body.name_ar ?? "منتج منزلي",
      matched?.name_en ?? body.name_en ?? null,
      qtyG,
      body.unit_display || "جرام",
      body.cooking_state || matched?.cooking_state || "raw",
      body.expiry_date || null,
      body.added_via || "manual",
      body.estimated_cost_sar ??
        (matched?.price_sar_per_kg ? Math.round(((qtyG * matched.price_sar_per_kg) / 1000) * 10) / 10 : null)
    );

    await persistDbSnapshot();
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحديث الثلاجة" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getOrDefaultDemoUser();
  const body = await req.json();
  const db = getDb();
  db.prepare(
    `UPDATE pantry SET quantity_g = COALESCE(?, quantity_g), expiry_date = COALESCE(?, expiry_date), updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(body.quantity_g ?? null, body.expiry_date ?? null, body.id, user.id);
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const target = searchParams.get("target") || "pantry";
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = getDb();
  if (target === "shopping") {
    db.prepare(`DELETE FROM shopping_lists WHERE id = ? AND user_id = ?`).run(id, user.id);
  } else {
    db.prepare(`DELETE FROM pantry WHERE id = ? AND user_id = ?`).run(id, user.id);
  }
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

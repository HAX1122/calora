import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAllFoods } from "@/lib/db/queries";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import {
  lookupOpenFoodFactsBarcode,
  searchUSDAFoods,
} from "@/lib/importers/external";
import { getOrDefaultDemoUser } from "@/lib/auth/session";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const barcode = searchParams.get("barcode") || "";
  const source = searchParams.get("source") || "local";

  const localFoods = getAllFoods(q || undefined, barcode || undefined);

  // Live barcode lookup via Open Food Facts when not found locally
  if (barcode && localFoods.length === 0) {
    try {
      const offItem = await lookupOpenFoodFactsBarcode(barcode);
      if (offItem) {
        // Persist into local catalog for fast offline-first reuse
        const db = getDb();
        const id = `food-off-${offItem.barcode}`;
        db.prepare(
          `INSERT OR IGNORE INTO foods (
            id, external_id, barcode, source_id, name_ar, name_en, brand_en, category, image_url,
            calories_per_100, protein_per_100, fat_per_100, saturated_fat_per_100, carbs_per_100,
            sugars_per_100, fiber_per_100, sodium_mg_per_100, reliability_status, source_reference
          ) VALUES (?, ?, ?, 'src-off', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          offItem.external_id,
          offItem.barcode,
          offItem.name_ar,
          offItem.name_en,
          offItem.brand_en,
          offItem.category,
          offItem.image_url,
          offItem.calories_per_100,
          offItem.protein_per_100,
          offItem.fat_per_100,
          offItem.saturated_fat_per_100,
          offItem.carbs_per_100,
          offItem.sugars_per_100,
          offItem.fiber_per_100,
          offItem.sodium_mg_per_100,
          offItem.reliability_status,
          offItem.source_reference
        );
        return NextResponse.json({
          foods: getAllFoods(undefined, barcode),
          external_imported: true,
          source: "Open Food Facts (ODbL)",
        });
      }
    } catch {
      // gracefully return empty local result
    }
  }

  // Optional live USDA FoodData Central search
  if (source === "usda" && q.trim().length >= 2) {
    try {
      const external = await searchUSDAFoods(q.trim(), 8);
      return NextResponse.json({
        foods: localFoods,
        usda_results: external,
      });
    } catch (err) {
      return NextResponse.json({
        foods: localFoods,
        usda_results: [],
        usda_error: err instanceof Error ? err.message : "USDA search unavailable",
      });
    }
  }

  return NextResponse.json({ foods: localFoods });
}

export async function POST(req: Request) {
  try {
    await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();

    const id = body.id || `food-custom-${crypto.randomUUID().slice(0, 8)}`;
    const sourceId =
      body.source_code === "USDA_FDC"
        ? "src-usda"
        : body.source_code === "OPEN_FOOD_FACTS"
        ? "src-off"
        : "src-sfda";

    db.prepare(
      `INSERT OR REPLACE INTO foods (
        id, external_id, barcode, source_id, name_ar, name_en, brand_ar, brand_en, category, image_url,
        basis_unit, cooking_state, has_bone, edible_yield_ratio, cook_yield_factor,
        calories_per_100, protein_per_100, fat_per_100, saturated_fat_per_100, carbs_per_100,
        sugars_per_100, fiber_per_100, sodium_mg_per_100, default_serving_g,
        default_serving_label_ar, default_serving_label_en, allergens, price_sar_per_kg,
        reliability_status, source_reference
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      body.external_id ?? null,
      body.barcode ?? null,
      sourceId,
      body.name_ar,
      body.name_en || body.name_ar,
      body.brand_ar ?? null,
      body.brand_en ?? null,
      body.category || "مخصص",
      body.image_url ?? null,
      body.basis_unit || "g",
      body.cooking_state || "as_sold",
      body.has_bone ? 1 : 0,
      Number(body.edible_yield_ratio ?? 1),
      Number(body.cook_yield_factor ?? 1),
      body.calories_per_100 ?? null,
      body.protein_per_100 ?? null,
      body.fat_per_100 ?? null,
      body.saturated_fat_per_100 ?? null,
      body.carbs_per_100 ?? null,
      body.sugars_per_100 ?? null,
      body.fiber_per_100 ?? null,
      body.sodium_mg_per_100 ?? null,
      Number(body.default_serving_g ?? 100),
      body.default_serving_label_ar || "100 جرام",
      body.default_serving_label_en || "100 g",
      JSON.stringify(body.allergens || []),
      body.price_sar_per_kg ?? null,
      body.reliability_status || "estimated",
      body.source_reference || "إدخال مستخدم / ملصق غذائي"
    );

    await persistDbSnapshot();
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر حفظ المنتج الغذائي" },
      { status: 400 }
    );
  }
}

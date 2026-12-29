import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { ensureDailyLog, getAllFoods } from "@/lib/db/queries";
import { aggregateCompositeMeal, calculateFoodNutrition } from "@/lib/nutrition/calculator";
import type { CookingState, MealSlot, ReliabilityStatus, UnitCode } from "@/types/calora";

export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();
    const logDate = body.date || new Date().toISOString().slice(0, 10);

    // Special action: Copy meals from a previous date
    if (body.action === "copy_day") {
      const fromDate = body.from_date;
      if (!fromDate) {
        return NextResponse.json({ error: "حدد التاريخ المراد نسخه" }, { status: 400 });
      }
      const sourceLog = db
        .prepare(`SELECT id FROM daily_logs WHERE user_id = ? AND log_date = ?`)
        .get(user.id, fromDate) as { id: string } | undefined;
      if (!sourceLog) {
        return NextResponse.json({ error: "لا توجد وجبات مسجلة في ذلك اليوم" }, { status: 404 });
      }
      const targetLogId = ensureDailyLog(user.id, logDate);
      const srcMeals = db
        .prepare(`SELECT * FROM meals WHERE daily_log_id = ?`)
        .all(sourceLog.id) as Record<string, string | number | null>[];

      let copied = 0;
      for (const m of srcMeals) {
        const newMealId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO meals (id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type, restaurant_id, menu_item_id, cost_sar, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newMealId, targetLogId, user.id, m.meal_slot, m.title_ar, m.title_en, m.source_type,
          m.restaurant_id, m.menu_item_id, m.cost_sar, m.total_calories, m.total_protein_g,
          m.total_carbs_g, m.total_fat_g, m.total_fiber_g, m.total_sugars_g, m.total_sodium_mg, m.reliability_status
        );
        copied++;
      }
      await persistDbSnapshot();
      return NextResponse.json({ ok: true, copied });
    }

    const dailyLogId = ensureDailyLog(user.id, logDate);
    const mealSlot: MealSlot = body.meal_slot || "lunch";
    const sourceType: string = body.source_type || "manual";
    const mealId = crypto.randomUUID();

    // Case 1: Ingredients-based meal (recalculate deterministically via nutrition engine!)
    if (Array.isArray(body.ingredients) && body.ingredients.length > 0) {
      const catalog = getAllFoods();
      const foodById = new Map(catalog.map((f) => [f.id, f]));

      const calculatedLines: Array<{
        food_id: string | null;
        name_ar: string;
        name_en: string | null;
        quantity: number;
        unit_code: UnitCode;
        grams: number;
        cooking_state: CookingState;
        macros: ReturnType<typeof calculateFoodNutrition>["macros"];
        reliability: ReliabilityStatus;
        cost_sar: number | null;
      }> = [];

      for (const ing of body.ingredients) {
        const food = ing.food_id ? foodById.get(ing.food_id) : undefined;
        if (food) {
          const qty = Number(ing.quantity ?? ing.grams ?? 100);
          const unit: UnitCode = ing.unit_code || "g";
          const res = calculateFoodNutrition(food, qty, unit, {
            weighedState: ing.cooking_state,
            weighedWithBone: Boolean(ing.weighed_with_bone),
            weighedUndrained: Boolean(ing.weighed_undrained),
            oilAbsorptionOverride: ing.oil_absorption_override,
          });
          calculatedLines.push({
            food_id: food.id,
            name_ar: food.name_ar,
            name_en: food.name_en,
            quantity: qty,
            unit_code: unit,
            grams: res.effectiveEdibleGrams,
            cooking_state: ing.cooking_state || food.cooking_state,
            macros: res.macros,
            reliability: res.reliability,
            cost_sar:
              food.price_sar_per_kg !== null
                ? Math.round(((res.gramsRawInput * food.price_sar_per_kg) / 1000) * 10) / 10
                : null,
          });

          // Optional pantry auto-deduction when cooking from fridge
          if (body.deduct_from_pantry) {
            db.prepare(
              `UPDATE pantry SET quantity_g = MAX(0, quantity_g - ?), updated_at = datetime('now')
               WHERE user_id = ? AND food_id = ?`
            ).run(res.gramsRawInput, user.id, food.id);
          }
        } else {
          // Direct verified custom line item
          calculatedLines.push({
            food_id: null,
            name_ar: ing.name_ar || "صنف غذائي",
            name_en: ing.name_en || null,
            quantity: Number(ing.quantity || 1),
            unit_code: (ing.unit_code as UnitCode) || "serving",
            grams: Number(ing.grams || 100),
            cooking_state: (ing.cooking_state as CookingState) || "as_sold",
            macros: {
              calories: ing.calories ?? null,
              protein_g: ing.protein_g ?? null,
              carbs_g: ing.carbs_g ?? null,
              fat_g: ing.fat_g ?? null,
              saturated_fat_g: ing.saturated_fat_g ?? null,
              fiber_g: ing.fiber_g ?? null,
              sugars_g: ing.sugars_g ?? null,
              sodium_mg: ing.sodium_mg ?? null,
            },
            reliability: ing.reliability_status || "estimated",
            cost_sar: ing.cost_sar ?? null,
          });
        }
      }

      const agg = aggregateCompositeMeal(calculatedLines);
      const totalCost =
        body.cost_sar !== undefined
          ? Number(body.cost_sar)
          : calculatedLines.reduce((a, c) => a + (c.cost_sar || 0), 0) || null;

      const titleAr =
        body.title_ar ||
        (calculatedLines.length === 1
          ? calculatedLines[0].name_ar
          : calculatedLines
              .slice(0, 2)
              .map((l) => l.name_ar.split("(")[0].trim())
              .join(" + "));

      db.prepare(
        `INSERT INTO meals (
          id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type, cost_sar,
          total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g,
          total_sugars_g, total_sodium_mg, reliability_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        mealId,
        dailyLogId,
        user.id,
        mealSlot,
        titleAr,
        body.title_en || null,
        sourceType,
        totalCost ? Math.round(totalCost * 10) / 10 : null,
        agg.totals.calories,
        agg.totals.protein_g,
        agg.totals.carbs_g,
        agg.totals.fat_g,
        agg.totals.fiber_g,
        agg.totals.sugars_g,
        agg.totals.sodium_mg,
        agg.reliability
      );

      const insIng = db.prepare(
        `INSERT INTO meal_ingredients (
          id, meal_id, food_id, name_ar, name_en, quantity, unit_code, grams_calculated,
          cooking_state, calories, protein_g, carbs_g, fat_g, fiber_g, sugars_g, sodium_mg, reliability_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const l of calculatedLines) {
        insIng.run(
          crypto.randomUUID(),
          mealId,
          l.food_id,
          l.name_ar,
          l.name_en,
          l.quantity,
          l.unit_code,
          l.grams,
          l.cooking_state,
          l.macros.calories,
          l.macros.protein_g,
          l.macros.carbs_g,
          l.macros.fat_g,
          l.macros.fiber_g,
          l.macros.sugars_g,
          l.macros.sodium_mg,
          l.reliability
        );
      }

      await persistDbSnapshot();
      return NextResponse.json({ ok: true, id: mealId, totals: agg.totals, reliability: agg.reliability });
    }

    // Case 2: Restaurant menu item or direct total entry
    db.prepare(
      `INSERT INTO meals (
        id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type,
        restaurant_id, menu_item_id, cost_sar, total_calories, total_protein_g,
        total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      mealId,
      dailyLogId,
      user.id,
      mealSlot,
      body.title_ar || "وجبة مسجلة",
      body.title_en || null,
      sourceType,
      body.restaurant_id ?? null,
      body.menu_item_id ?? null,
      body.cost_sar ?? null,
      body.total_calories ?? null,
      body.total_protein_g ?? null,
      body.total_carbs_g ?? null,
      body.total_fat_g ?? null,
      body.total_fiber_g ?? null,
      body.total_sugars_g ?? null,
      body.total_sodium_mg ?? null,
      body.reliability_status || "estimated"
    );

    await persistDbSnapshot();
    return NextResponse.json({ ok: true, id: mealId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تسجيل الوجبة" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "معرف الوجبة مطلوب" }, { status: 400 });
  }
  const db = getDb();
  db.prepare(`DELETE FROM meals WHERE id = ? AND user_id = ?`).run(id, user.id);
  await persistDbSnapshot();
  return NextResponse.json({ ok: true });
}

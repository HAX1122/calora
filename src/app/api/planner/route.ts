import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getAllFoods, getUserProfileAndGoal } from "@/lib/db/queries";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { generateOptimizedMeals } from "@/lib/optimizer/meal-optimizer";

const DAYS_AR = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const latest = db
    .prepare(`SELECT * FROM meal_plans WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(user.id) as Record<string, unknown> | undefined;

  if (!latest) return NextResponse.json({ plan: null });
  return NextResponse.json({
    plan: {
      id: latest.id,
      span_type: latest.span_type,
      start_date: latest.start_date,
      days: JSON.parse(String(latest.plan_json || "[]")),
      shopping_list: JSON.parse(String(latest.shopping_list_json || "[]")),
      created_at: latest.created_at,
    },
  });
}

export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();
    const { profile, goal } = getUserProfileAndGoal(user.id);
    const catalog = getAllFoods();

    const spanType: "daily" | "weekly" | "monthly" = body.span_type || "weekly";
    const numDays = spanType === "daily" ? 1 : spanType === "monthly" ? 14 : 7;
    const baseCalories = Number(body.calories_target || goal?.calories_target || 2100);
    const mealsPerDay = Number(body.meals_per_day || profile?.meals_per_day || 3);
    const maxCookMinutes = Number(body.max_cook_minutes || 25);
    const trainingDays: number[] = Array.isArray(body.training_days)
      ? body.training_days
      : [0, 2, 4, 5];
    const allergies = profile?.allergies || [];

    const breakfastFoods = catalog.filter((f) =>
      [
        "food-egg-boiled",
        "food-toast-wholewheat",
        "food-oats-rolled",
        "food-greek-yogurt-lowfat",
        "food-milk-lowfat",
        "food-foul-medames",
        "food-banana",
        "food-dates-sukkari",
        "food-cottage-cheese",
      ].includes(f.id)
    );
    const mainMealFoods = catalog.filter((f) =>
      [
        "food-chicken-breast-grilled",
        "food-white-rice-cooked",
        "food-potato-baked",
        "food-sweet-potato-baked",
        "food-salmon-grilled",
        "food-shrimp-grilled",
        "food-beef-lean-grilled",
        "food-tuna-water-drained",
        "food-cucumber-tomato-salad",
        "food-greek-yogurt-lowfat",
        "food-lentils-cooked",
        "food-avocado",
      ].includes(f.id)
    );

    const slotNames =
      mealsPerDay >= 4
        ? [
            { slot: "breakfast", label: "الإفطار", ratio: 0.25 },
            { slot: "lunch", label: "الغداء", ratio: 0.35 },
            { slot: "snack", label: "سناك", ratio: 0.15 },
            { slot: "dinner", label: "العشاء", ratio: 0.25 },
          ]
        : [
            { slot: "breakfast", label: "الإفطار", ratio: 0.28 },
            { slot: "lunch", label: "الغداء", ratio: 0.42 },
            { slot: "dinner", label: "العشاء", ratio: 0.3 },
          ];

    const shoppingTotals = new Map<string, { name_ar: string; grams: number; cost_sar: number }>();
    const startDate = new Date();
    const days = [];

    for (let d = 0; d < numDays; d++) {
      const dateObj = new Date(startDate.getTime() + d * 86400000);
      const dayOfWeek = dateObj.getDay();
      const isTraining = trainingDays.includes(dayOfWeek);
      const dayTargetCal = isTraining ? Math.round(baseCalories * 1.06) : Math.round(baseCalories * 0.96);

      const dayMeals = slotNames.map((s, sIdx) => {
        const slotCal = Math.round(dayTargetCal * s.ratio);
        const pool = s.slot === "breakfast" || s.slot === "snack" ? breakfastFoods : mainMealFoods;
        const opt = generateOptimizedMeals({
          targetCalories: slotCal,
          targetProteinG: Math.round(((goal?.protein_g || 150) * s.ratio)),
          ingredients: pool.map((f) => ({ food: f, maxAvailableG: null })),
          allergies,
          modifiers: {
            noCook: maxCookMinutes <= 10 || s.slot === "snack",
            variantOffset: d + sIdx,
          },
        });
        const chosen = opt.recipes[0];
        if (chosen) {
          for (const ing of chosen.ingredients) {
            const prev = shoppingTotals.get(ing.food_id) || {
              name_ar: ing.name_ar,
              grams: 0,
              cost_sar: 0,
            };
            prev.grams += ing.grams;
            prev.cost_sar += ing.estimated_cost_sar || 0;
            shoppingTotals.set(ing.food_id, prev);
          }
        }
        return {
          slot: s.slot,
          label_ar: s.label,
          target_calories: slotCal,
          recipe: chosen || null,
        };
      });

      const dayTotalCal = Math.round(
        dayMeals.reduce((acc, m) => acc + (m.recipe?.total_calories || 0), 0)
      );
      const dayTotalPro = Math.round(
        dayMeals.reduce((acc, m) => acc + (m.recipe?.total_protein_g || 0), 0)
      );
      const dayTotalCost =
        Math.round(dayMeals.reduce((acc, m) => acc + (m.recipe?.estimated_cost_sar || 0), 0) * 10) / 10;

      days.push({
        day_index: d,
        date: dateObj.toISOString().slice(0, 10),
        day_name_ar: DAYS_AR[dayOfWeek],
        is_training_day: isTraining,
        target_calories: dayTargetCal,
        total_calories: dayTotalCal,
        total_protein_g: dayTotalPro,
        estimated_cost_sar: dayTotalCost,
        meals: dayMeals,
      });
    }

    const shoppingList = Array.from(shoppingTotals.entries()).map(([food_id, v]) => ({
      food_id,
      name_ar: v.name_ar,
      total_grams: Math.round(v.grams),
      estimated_cost_sar: Math.round(v.cost_sar * 10) / 10,
    }));

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO meal_plans (id, user_id, span_type, start_date, plan_json, shopping_list_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.id,
      spanType,
      startDate.toISOString().slice(0, 10),
      JSON.stringify(days),
      JSON.stringify(shoppingList)
    );

    await persistDbSnapshot();
    return NextResponse.json({
      ok: true,
      plan: { id, span_type: spanType, start_date: startDate.toISOString().slice(0, 10), days, shopping_list: shoppingList },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إنشاء خطة الوجبات" },
      { status: 400 }
    );
  }
}

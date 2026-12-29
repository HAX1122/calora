import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getAllFoods, getDailyDashboardData } from "@/lib/db/queries";
import { getDb } from "@/lib/db/sqlite";
import { parseArabicMealText, parseWhatToEatPrompt } from "@/lib/ai/parser";
import {
  generateOptimizedMeals,
  type AvailableIngredient,
  type OptimizerModifiers,
} from "@/lib/optimizer/meal-optimizer";

export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();
    const today = body.date || new Date().toISOString().slice(0, 10);

    const dash = getDailyDashboardData(user.id, today);
    const catalog = getAllFoods();
    const foodById = new Map(catalog.map((f) => [f.id, f]));

    const promptText: string = body.prompt || "";
    const parsedPrompt = parseWhatToEatPrompt(promptText);

    const targetCalories =
      body.target_calories !== undefined && body.target_calories !== null
        ? Number(body.target_calories)
        : parsedPrompt.calories ?? Math.max(250, Math.round(dash.remaining.calories));

    const targetProteinG =
      body.target_protein_g !== undefined && body.target_protein_g !== null
        ? Number(body.target_protein_g)
        : parsedPrompt.protein ?? Math.max(25, Math.round(dash.remaining.protein_g * 0.65));

    // Collect available ingredients from:
    // (a) explicit selected ingredients, OR (b) natural language prompt mentions, OR (c) user's smart fridge (pantry)
    let available: AvailableIngredient[] = [];

    if (Array.isArray(body.ingredients) && body.ingredients.length > 0) {
      for (const item of body.ingredients) {
        const food = foodById.get(item.food_id);
        if (!food) continue;
        available.push({
          food,
          maxAvailableG:
            item.max_available_g !== undefined && item.max_available_g !== null
              ? Number(item.max_available_g)
              : null,
          cookingState: item.cooking_state || food.cooking_state,
          isExpiringSoon: Boolean(item.is_expiring_soon),
        });
      }
    } else if (promptText.trim()) {
      const mentions = parseArabicMealText(promptText, catalog);
      for (const m of mentions) {
        available.push({
          food: m.food,
          maxAvailableG: null,
          cookingState: m.cookingState,
        });
      }
    }

    // Load from pantry if user asked to use fridge or no ingredients were parsed
    if (body.use_pantry || available.length === 0) {
      const pantryRows = db
        .prepare(`SELECT * FROM pantry WHERE user_id = ? AND quantity_g >= 5 ORDER BY expiry_date ASC`)
        .all(user.id) as Record<string, unknown>[];
      const nowMs = Date.now();
      for (const row of pantryRows) {
        const fid = String(row.food_id || "");
        const food = foodById.get(fid);
        if (!food) continue;
        if (available.some((a) => a.food.id === food.id)) continue;

        let isExpiringSoon = false;
        if (row.expiry_date) {
          const expMs = new Date(String(row.expiry_date)).getTime();
          const daysLeft = (expMs - nowMs) / 86400000;
          // Prioritize items expiring within 3 days as long as still safe (not expired)
          if (daysLeft < 0) continue; // skip expired items for safety
          if (daysLeft <= 3) isExpiringSoon = true;
        }
        available.push({
          food,
          maxAvailableG: Number(row.quantity_g),
          cookingState: (row.cooking_state as AvailableIngredient["cookingState"]) || food.cooking_state,
          isExpiringSoon,
        });
      }
    }

    const modifiers: OptimizerModifiers = {
      boostProtein: body.modifiers?.boostProtein ?? parsedPrompt.boostProtein,
      lowerFat: body.modifiers?.lowerFat ?? parsedPrompt.lowerFat,
      higherSatiety: body.modifiers?.higherSatiety ?? parsedPrompt.higherSatiety,
      noOil: body.modifiers?.noOil ?? parsedPrompt.noOil,
      noCook: body.modifiers?.noCook ?? parsedPrompt.noCook,
      lowerCost: body.modifiers?.lowerCost ?? parsedPrompt.lowerCost,
      excludedFoodIds: body.modifiers?.excludedFoodIds || [],
      lockedWeights: body.modifiers?.lockedWeights || {},
      variantOffset: Number(body.modifiers?.variantOffset || 0),
    };

    const result = generateOptimizedMeals({
      targetCalories,
      targetProteinG,
      targetCarbsG: dash.remaining.carbs_g,
      targetFatG: dash.remaining.fat_g,
      ingredients: available,
      allergies: dash.profile?.allergies || [],
      modifiers,
    });

    // Record in AI Conversations log for history & cost governance
    db.prepare(
      `INSERT INTO ai_conversations (id, user_id, feature, prompt_text, response_json, model_used, estimated_cost_usd)
       VALUES (?, ?, 'what_to_eat', ?, ?, 'constraint-optimizer-v1', 0)`
    ).run(
      crypto.randomUUID(),
      user.id,
      promptText || `تحسين وجبة ضمن ${targetCalories} سعرة`,
      JSON.stringify({
        feasible: result.feasible,
        recipes_count: result.recipes.length,
        targetCalories,
      })
    );

    return NextResponse.json({
      ...result,
      context: {
        target_calories: targetCalories,
        target_protein_g: targetProteinG,
        remaining_today: dash.remaining,
        used_ingredients_count: available.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد الوجبات" },
      { status: 400 }
    );
  }
}

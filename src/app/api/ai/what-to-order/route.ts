import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDailyDashboardData, getJeddahRestaurants } from "@/lib/db/queries";
import { getDb } from "@/lib/db/sqlite";
import { parseRestaurantAssistantQuery } from "@/lib/ai/parser";
import type { MenuItem, MenuOption } from "@/types/calora";

interface SmartSwapSuggestion {
  option: MenuOption;
  new_calories: number;
  new_price_sar: number | null;
  new_protein_g: number | null;
  reason_ar: string;
}

export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const today = body.date || new Date().toISOString().slice(0, 10);
    const dash = getDailyDashboardData(user.id, today);

    const queryText: string = body.prompt || "";
    const parsed = parseRestaurantAssistantQuery(queryText);

    const maxBudgetSar =
      body.max_budget_sar !== undefined && body.max_budget_sar !== null
        ? Number(body.max_budget_sar)
        : parsed.budgetSar ?? (dash.profile?.daily_budget_sar ? Math.round(dash.profile.daily_budget_sar * 0.6) : 45);

    const maxCalories =
      body.max_calories !== undefined && body.max_calories !== null
        ? Number(body.max_calories)
        : parsed.maxCalories ?? Math.max(350, Math.round(dash.remaining.calories));

    const minProteinG =
      body.min_protein_g !== undefined && body.min_protein_g !== null
        ? Number(body.min_protein_g)
        : parsed.minProteinG ?? 25;

    const userLat = body.lat ? Number(body.lat) : 21.563; // Central Jeddah fallback only if consented/requested
    const userLng = body.lng ? Number(body.lng) : 39.156;
    const allergies = (dash.profile?.allergies || []).map((a) => a.toLowerCase());

    const restaurants = getJeddahRestaurants({ userLat, userLng });
    const scored: Array<{
      item: MenuItem;
      restaurant_name_ar: string;
      restaurant_name_en: string;
      restaurant_slug: string;
      nearest_district_ar: string;
      distance_km: number | null;
      match_score: number;
      fits_directly: boolean;
      smart_swaps: SmartSwapSuggestion[];
    }> = [];

    for (const r of restaurants) {
      const nearestBranch = r.branches?.[0];
      for (const m of r.menu_items || []) {
        if (m.calories === null) continue;
        // Allergen safety check
        if ((m.allergens || []).some((a) => allergies.includes(a.toLowerCase()))) continue;

        // Compute beneficial swaps (reduce calories / improve protein / fit budget)
        const smartSwaps: SmartSwapSuggestion[] = [];
        for (const opt of m.options || []) {
          if (opt.calories_delta < 0 || opt.protein_delta > 0) {
            smartSwaps.push({
              option: opt,
              new_calories: Math.max(0, Math.round(m.calories + opt.calories_delta)),
              new_price_sar:
                m.price_sar !== null ? Math.max(0, Math.round((m.price_sar + opt.price_delta_sar) * 10) / 10) : null,
              new_protein_g:
                m.protein_g !== null ? Math.max(0, Math.round((m.protein_g + opt.protein_delta) * 10) / 10) : null,
              reason_ar:
                opt.calories_delta < 0
                  ? `يوفر ${Math.abs(opt.calories_delta)} سعرة حرارية`
                  : `يزيد البروتين +${opt.protein_delta} جم`,
            });
          }
        }

        // Best achievable calories after applying calorie-saving swaps
        const bestSwapSaving = smartSwaps
          .filter((s) => s.option.calories_delta < 0)
          .reduce((acc, s) => acc + s.option.calories_delta, 0);
        const lowestPossibleCal = Math.max(0, m.calories + bestSwapSaving);

        const fitsPrice = m.price_sar === null || m.price_sar <= maxBudgetSar + 5;
        const fitsCalDirectly = m.calories <= maxCalories;
        const fitsCalWithSwaps = lowestPossibleCal <= maxCalories;

        if (!fitsCalWithSwaps && m.calories > maxCalories * 1.25) continue;

        let score = 50;
        if (fitsCalDirectly) score += 25;
        else if (fitsCalWithSwaps) score += 14;
        else score -= 15;

        if (m.price_sar !== null) {
          if (m.price_sar <= maxBudgetSar) score += 18;
          else if (fitsPrice) score += 6;
          else score -= 18;
        }

        if (m.protein_g !== null) {
          if (m.protein_g >= minProteinG) score += 24;
          else score += Math.round((m.protein_g / Math.max(1, minProteinG)) * 16);
        }

        if (parsed.keywords.length > 0 && parsed.keywords.includes(r.category)) {
          score += 18;
        }
        if (parsed.preferNearest && r.distance_km !== null && r.distance_km !== undefined) {
          score += Math.max(0, 12 - r.distance_km);
        }
        if (m.reliability_status === "official_verified") score += 5;

        scored.push({
          item: m,
          restaurant_name_ar: r.name_ar,
          restaurant_name_en: r.name_en,
          restaurant_slug: r.slug,
          nearest_district_ar: nearestBranch?.district_ar || "جدة",
          distance_km: body.lat ? r.distance_km ?? null : null,
          match_score: Math.min(100, Math.max(10, Math.round(score))),
          fits_directly: fitsCalDirectly && (m.price_sar === null || m.price_sar <= maxBudgetSar),
          smart_swaps: smartSwaps,
        });
      }
    }

    scored.sort((a, b) => b.match_score - a.match_score);

    const db = getDb();
    db.prepare(
      `INSERT INTO ai_conversations (id, user_id, feature, prompt_text, response_json, model_used, estimated_cost_usd)
       VALUES (?, ?, 'what_to_order', ?, ?, 'jeddah-order-ranker-v1', 0)`
    ).run(
      crypto.randomUUID(),
      user.id,
      queryText || `بحث مطعم ضمن ${maxBudgetSar} ريال و ${maxCalories} سعرة`,
      JSON.stringify({ matches: scored.length, maxBudgetSar, maxCalories, minProteinG })
    );

    return NextResponse.json({
      criteria: {
        max_budget_sar: maxBudgetSar,
        max_calories: maxCalories,
        min_protein_g: minProteinG,
        prefer_nearest: parsed.preferNearest,
      },
      recommendations: scored.slice(0, 10),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحليل طلب المطاعم" },
      { status: 400 }
    );
  }
}

import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/sqlite";
import { getUserProfileAndGoal } from "@/lib/db/queries";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const { profile, goal } = getUserProfileAndGoal(user.id);

  // Daily calorie & macro trend over last 14 days
  const dailyTrend = db
    .prepare(
      `SELECT dl.log_date, dl.steps, dl.sleep_hours,
              COALESCE(SUM(m.total_calories), 0) as calories,
              COALESCE(SUM(m.total_protein_g), 0) as protein_g,
              COALESCE(SUM(m.total_carbs_g), 0) as carbs_g,
              COALESCE(SUM(m.total_fat_g), 0) as fat_g,
              COALESCE(SUM(m.total_fiber_g), 0) as fiber_g,
              COALESCE(SUM(m.total_sodium_mg), 0) as sodium_mg,
              COALESCE(SUM(m.cost_sar), 0) as spend_sar
       FROM daily_logs dl
       LEFT JOIN meals m ON m.daily_log_id = dl.id
       WHERE dl.user_id = ?
       GROUP BY dl.log_date
       ORDER BY dl.log_date ASC
       LIMIT 30`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const weightRows = db
    .prepare(`SELECT log_date, weight_kg, waist_cm FROM weight_logs WHERE user_id = ? ORDER BY log_date ASC LIMIT 30`)
    .all(user.id) as Array<{ log_date: string; weight_kg: number; waist_cm: number | null }>;

  const topMeals = db
    .prepare(
      `SELECT title_ar, COUNT(*) as times, ROUND(AVG(total_calories), 0) as avg_calories
       FROM meals WHERE user_id = ?
       GROUP BY title_ar ORDER BY times DESC LIMIT 5`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const topRestaurants = db
    .prepare(
      `SELECT r.name_ar, COUNT(*) as visits, ROUND(SUM(m.total_calories), 0) as total_calories, ROUND(SUM(COALESCE(m.cost_sar, 0)), 1) as total_spend_sar
       FROM meals m JOIN restaurants r ON r.id = m.restaurant_id
       WHERE m.user_id = ?
       GROUP BY r.id ORDER BY total_calories DESC LIMIT 5`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const activeDays = dailyTrend.filter((d) => Number(d.calories) > 0);
  const daysCount = Math.max(1, activeDays.length);
  const avgCalories = Math.round(activeDays.reduce((a, d) => a + Number(d.calories), 0) / daysCount);
  const avgProtein = Math.round(activeDays.reduce((a, d) => a + Number(d.protein_g), 0) / daysCount);
  const avgFiber = Math.round(activeDays.reduce((a, d) => a + Number(d.fiber_g), 0) / daysCount);
  const avgSpendSar = Math.round((activeDays.reduce((a, d) => a + Number(d.spend_sar), 0) / daysCount) * 10) / 10;

  const targetCal = goal?.calories_target ?? 2200;
  const targetPro = goal?.protein_g ?? 150;
  const targetFiber = goal?.fiber_g ?? 30;

  // Plan adherence score (% of logged days within ±12% of target calories)
  const adherentDays = activeDays.filter(
    (d) => Math.abs(Number(d.calories) - targetCal) <= targetCal * 0.12
  ).length;
  const adherencePct = activeDays.length > 0 ? Math.round((adherentDays / activeDays.length) * 100) : 0;

  // Nutrients under target
  const underTargetNutrients: Array<{ name_ar: string; avg: number; target: number; unit: string }> = [];
  if (avgProtein < targetPro * 0.9) {
    underTargetNutrients.push({ name_ar: "البروتين", avg: avgProtein, target: targetPro, unit: "جم" });
  }
  if (avgFiber < targetFiber * 0.85) {
    underTargetNutrients.push({ name_ar: "الألياف", avg: avgFiber, target: targetFiber, unit: "جم" });
  }

  // Weight trend & non-judgmental actionable goal adjustment recommendation (never auto-applies without consent!)
  const weightsEnriched = weightRows.map((w, idx) => {
    const win = weightRows.slice(Math.max(0, idx - 6), idx + 1);
    const avg7 = win.reduce((s, r) => s + Number(r.weight_kg), 0) / win.length;
    return {
      log_date: w.log_date,
      weight_kg: Number(w.weight_kg),
      moving_avg_7d: Math.round(avg7 * 100) / 100,
      waist_cm: w.waist_cm,
    };
  });

  let weightDeltaKg = 0;
  if (weightsEnriched.length >= 2) {
    weightDeltaKg =
      Math.round(
        (weightsEnriched[weightsEnriched.length - 1].moving_avg_7d -
          weightsEnriched[0].moving_avg_7d) *
          100
      ) / 100;
  }

  const insightsAr: string[] = [];
  let goalRevisionSuggestion: {
    recommended_calories: number;
    reason_ar: string;
  } | null = null;

  if (adherencePct >= 75) {
    insightsAr.push(`التزامك ممتاز خلال الأيام المسجلة (${adherencePct}%) — الاستمرارية أهم بكثير من الكمال اليومي.`);
  } else {
    insightsAr.push("توزيع السعرات يتفاوت بين الأيام؛ جرب تجهيز وجبة بروتين جاهزة في الثلاجة للأيام المزدحمة.");
  }

  if (avgFiber < targetFiber * 0.85) {
    insightsAr.push(`متوسط الألياف (${avgFiber} جم) أقل من الهدف (${targetFiber} جم) — إضافة صحن سلطة أو شوفان أو عدس يرفع الشبع مباشرة.`);
  }

  if (weightsEnriched.length >= 7) {
    if (profile?.goal_type === "fat_loss" && weightDeltaKg < -0.3) {
      insightsAr.push(`اتجاه المتوسط الأسبوعي للوزن ممتاز (${weightDeltaKg} كجم) — استمر على نفس الأهداف الحالية دون تعديل.`);
    } else if (profile?.goal_type === "fat_loss" && weightDeltaKg >= 0.1) {
      const suggested = Math.max(1500, targetCal - 120);
      goalRevisionSuggestion = {
        recommended_calories: suggested,
        reason_ar: `بناءً على بيانات أسبوعين، المتوسط الأسبوعي للوزن مستقر (${weightDeltaKg > 0 ? "+" : ""}${weightDeltaKg} كجم). هل تود خفض الهدف بـ 120 سعرة إلى ${suggested} سعرة؟ (لن يتم التعديل إلا بموافقتك).`,
      };
    }
  }

  return NextResponse.json({
    summary: {
      avg_calories: avgCalories,
      avg_protein_g: avgProtein,
      avg_fiber_g: avgFiber,
      avg_spend_sar: avgSpendSar,
      adherence_pct: adherencePct,
      weight_delta_kg: weightDeltaKg,
      logged_days: activeDays.length,
    },
    daily_trend: dailyTrend,
    weight_trend: weightsEnriched,
    top_meals: topMeals,
    top_restaurants: topRestaurants,
    under_target_nutrients: underTargetNutrients,
    insights_ar: insightsAr,
    goal_revision_suggestion: goalRevisionSuggestion,
  });
}

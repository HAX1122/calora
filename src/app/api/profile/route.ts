import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { getUserProfileAndGoal } from "@/lib/db/queries";
import { calculateNutritionGoals } from "@/lib/nutrition/goals";

export async function GET() {
  const user = await getOrDefaultDemoUser();
  const { profile, goal } = getUserProfileAndGoal(user.id);
  return NextResponse.json({ user, profile, goal });
}

export async function PUT(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();

    // Update user preferences (locale, theme, ramadan_mode, consents)
    if (
      body.locale !== undefined ||
      body.theme !== undefined ||
      body.ramadan_mode !== undefined ||
      body.consent_location !== undefined ||
      body.consent_ai_vision !== undefined ||
      body.consent_health_sync !== undefined
    ) {
      db.prepare(
        `UPDATE users SET
          locale = COALESCE(?, locale),
          theme = COALESCE(?, theme),
          ramadan_mode = COALESCE(?, ramadan_mode),
          consent_location = COALESCE(?, consent_location),
          consent_ai_vision = COALESCE(?, consent_ai_vision),
          consent_health_sync = COALESCE(?, consent_health_sync),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        body.locale ?? null,
        body.theme ?? null,
        body.ramadan_mode !== undefined ? (body.ramadan_mode ? 1 : 0) : null,
        body.consent_location !== undefined ? (body.consent_location ? 1 : 0) : null,
        body.consent_ai_vision !== undefined ? (body.consent_ai_vision ? 1 : 0) : null,
        body.consent_health_sync !== undefined ? (body.consent_health_sync ? 1 : 0) : null,
        user.id
      );
    }

    // Update Profile fields if provided
    if (body.profile) {
      const p = body.profile;
      const existing = db.prepare(`SELECT id FROM profiles WHERE user_id = ?`).get(user.id);
      if (existing) {
        db.prepare(
          `UPDATE profiles SET
            full_name = COALESCE(?, full_name),
            age = COALESCE(?, age),
            sex = COALESCE(?, sex),
            height_cm = COALESCE(?, height_cm),
            current_weight_kg = COALESCE(?, current_weight_kg),
            target_weight_kg = COALESCE(?, target_weight_kg),
            body_fat_pct = ?,
            activity_level = COALESCE(?, activity_level),
            workout_days_per_week = COALESCE(?, workout_days_per_week),
            goal_type = COALESCE(?, goal_type),
            favorite_foods = COALESCE(?, favorite_foods),
            disliked_foods = COALESCE(?, disliked_foods),
            allergies = COALESCE(?, allergies),
            diet_preference = COALESCE(?, diet_preference),
            daily_budget_sar = COALESCE(?, daily_budget_sar),
            meals_per_day = COALESCE(?, meals_per_day),
            is_pregnant = COALESCE(?, is_pregnant),
            is_breastfeeding = COALESCE(?, is_breastfeeding),
            health_conditions = COALESCE(?, health_conditions),
            city = COALESCE(?, city),
            onboarding_completed = 1,
            updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(
          p.full_name ?? null,
          p.age ?? null,
          p.sex ?? null,
          p.height_cm ?? null,
          p.current_weight_kg ?? null,
          p.target_weight_kg ?? null,
          p.body_fat_pct ?? null,
          p.activity_level ?? null,
          p.workout_days_per_week ?? null,
          p.goal_type ?? null,
          p.favorite_foods ? JSON.stringify(p.favorite_foods) : null,
          p.disliked_foods ? JSON.stringify(p.disliked_foods) : null,
          p.allergies ? JSON.stringify(p.allergies) : null,
          p.diet_preference ?? null,
          p.daily_budget_sar ?? null,
          p.meals_per_day ?? null,
          p.is_pregnant !== undefined ? (p.is_pregnant ? 1 : 0) : null,
          p.is_breastfeeding !== undefined ? (p.is_breastfeeding ? 1 : 0) : null,
          p.health_conditions ? JSON.stringify(p.health_conditions) : null,
          p.city ?? null,
          user.id
        );
      }

      // Recalculate scientific goals unless explicit manual_override provided
      const updatedData = getUserProfileAndGoal(user.id);
      if (updatedData.profile && updatedData.profile.age && updatedData.profile.height_cm && updatedData.profile.current_weight_kg) {
        const calc = calculateNutritionGoals({
          age: updatedData.profile.age,
          sex: updatedData.profile.sex || "unspecified",
          height_cm: updatedData.profile.height_cm,
          current_weight_kg: updatedData.profile.current_weight_kg,
          target_weight_kg: updatedData.profile.target_weight_kg,
          body_fat_pct: updatedData.profile.body_fat_pct,
          activity_level: updatedData.profile.activity_level,
          workout_days_per_week: updatedData.profile.workout_days_per_week,
          goal_type: updatedData.profile.goal_type,
          is_pregnant: updatedData.profile.is_pregnant,
          is_breastfeeding: updatedData.profile.is_breastfeeding,
          health_conditions: updatedData.profile.health_conditions,
        });

        db.prepare(`UPDATE nutrition_goals SET is_active = 0 WHERE user_id = ?`).run(user.id);
        db.prepare(
          `INSERT INTO nutrition_goals (
            id, user_id, bmr, tdee, bmi, calories_target, protein_g, carbs_g, fat_g,
            fiber_g, water_ml, steps_target, formula_used, formula_source, safety_notes, is_manual_override, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`
        ).run(
          crypto.randomUUID(),
          user.id,
          calc.bmr,
          calc.tdee,
          calc.bmi,
          calc.calories_target,
          calc.protein_g,
          calc.carbs_g,
          calc.fat_g,
          calc.fiber_g,
          calc.water_ml,
          calc.steps_target,
          calc.formula_used,
          calc.formula_source,
          JSON.stringify(calc.safety_notes)
        );
      }
    }

    // Support manual goal override (with safe minimum floor protection)
    if (body.manual_goal) {
      const mg = body.manual_goal;
      const current = getUserProfileAndGoal(user.id);
      const safeFloor = current.profile?.sex === "male" ? 1400 : 1200;
      const calTarget = Math.max(safeFloor, Number(mg.calories_target || 2000));

      db.prepare(`UPDATE nutrition_goals SET is_active = 0 WHERE user_id = ?`).run(user.id);
      db.prepare(
        `INSERT INTO nutrition_goals (
          id, user_id, bmr, tdee, bmi, calories_target, protein_g, carbs_g, fat_g,
          fiber_g, water_ml, steps_target, formula_used, formula_source, safety_notes, is_manual_override, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
      ).run(
        crypto.randomUUID(),
        user.id,
        current.goal?.bmr ?? 1700,
        current.goal?.tdee ?? 2400,
        current.goal?.bmi ?? null,
        calTarget,
        Number(mg.protein_g || 150),
        Number(mg.carbs_g || 200),
        Number(mg.fat_g || 65),
        Number(mg.fiber_g || 30),
        Number(mg.water_ml || 2600),
        Number(mg.steps_target || 8500),
        "تعديل يدوي بواسطة المستخدم",
        current.goal?.formula_source ?? "Mifflin-St Jeor + User Manual Override",
        JSON.stringify(
          Number(mg.calories_target) < safeFloor
            ? [`تم تطبيق الحد الأدنى الآمن (${safeFloor} سعرة) تلقائياً لحماية صحتك.`]
            : ["تم حفظ الأهداف اليدوية بنجاح."]
        )
      );
    }

    await persistDbSnapshot();
    const refreshed = getUserProfileAndGoal(user.id);
    return NextResponse.json({ ok: true, ...refreshed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحديث الملف الشخصي" },
      { status: 400 }
    );
  }
}

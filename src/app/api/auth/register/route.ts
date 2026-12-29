import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbHydrated, getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { hashPassword, setSessionCookie } from "@/lib/auth/session";
import { calculateNutritionGoals } from "@/lib/nutrition/goals";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  full_name: z.string().min(2),
  age: z.number().int().min(10).max(110).optional().default(26),
  sex: z.enum(["male", "female", "unspecified"]).optional().default("male"),
  height_cm: z.number().min(90).max(240).optional().default(175),
  current_weight_kg: z.number().min(25).max(300).optional().default(78),
  target_weight_kg: z.number().min(25).max(300).optional(),
  activity_level: z
    .enum(["sedentary", "light", "moderate", "active", "very_active"])
    .optional()
    .default("moderate"),
  workout_days_per_week: z.number().int().min(0).max(7).optional().default(3),
  goal_type: z
    .enum(["fat_loss", "weight_gain", "muscle_gain", "maintain", "healthy_habits", "recomposition"])
    .optional()
    .default("fat_loss"),
  favorite_foods: z.array(z.string()).optional().default([]),
  disliked_foods: z.array(z.string()).optional().default([]),
  allergies: z.array(z.string()).optional().default([]),
  diet_preference: z.string().optional().default("balanced"),
  daily_budget_sar: z.number().min(10).max(1000).optional().default(60),
  meals_per_day: z.number().int().min(1).max(8).optional().default(3),
  is_pregnant: z.boolean().optional().default(false),
  is_breastfeeding: z.boolean().optional().default(false),
  health_conditions: z.array(z.string()).optional().default([]),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const data = registerSchema.parse(body);
    await ensureDbHydrated();
    const db = getDb();

    const exists = db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`)
      .get(data.email);
    if (exists) {
      return NextResponse.json(
        { error: "البريد الإلكتروني مسجل مسبقاً — جرّب تسجيل الدخول." },
        { status: 409 }
      );
    }

    const userId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, locale, theme) VALUES (?, ?, ?, 'user', 'ar', 'dark')`
    ).run(userId, data.email.toLowerCase(), hashPassword(data.password));

    db.prepare(
      `INSERT INTO profiles (
        id, user_id, full_name, age, sex, height_cm, current_weight_kg, target_weight_kg,
        activity_level, workout_days_per_week, goal_type, favorite_foods, disliked_foods,
        allergies, diet_preference, daily_budget_sar, meals_per_day, is_pregnant,
        is_breastfeeding, health_conditions, city, onboarding_completed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Jeddah', 1)`
    ).run(
      crypto.randomUUID(),
      userId,
      data.full_name,
      data.age,
      data.sex,
      data.height_cm,
      data.current_weight_kg,
      data.target_weight_kg ?? data.current_weight_kg,
      data.activity_level,
      data.workout_days_per_week,
      data.goal_type,
      JSON.stringify(data.favorite_foods),
      JSON.stringify(data.disliked_foods),
      JSON.stringify(data.allergies),
      data.diet_preference,
      data.daily_budget_sar,
      data.meals_per_day,
      data.is_pregnant ? 1 : 0,
      data.is_breastfeeding ? 1 : 0,
      JSON.stringify(data.health_conditions)
    );

    const calc = calculateNutritionGoals({
      age: data.age,
      sex: data.sex,
      height_cm: data.height_cm,
      current_weight_kg: data.current_weight_kg,
      target_weight_kg: data.target_weight_kg,
      activity_level: data.activity_level,
      workout_days_per_week: data.workout_days_per_week,
      goal_type: data.goal_type,
      is_pregnant: data.is_pregnant,
      is_breastfeeding: data.is_breastfeeding,
      health_conditions: data.health_conditions,
    });

    db.prepare(
      `INSERT INTO nutrition_goals (
        id, user_id, bmr, tdee, bmi, calories_target, protein_g, carbs_g, fat_g,
        fiber_g, water_ml, steps_target, formula_used, formula_source, safety_notes, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      crypto.randomUUID(),
      userId,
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

    // Log starting weight
    db.prepare(
      `INSERT INTO weight_logs (id, user_id, log_date, weight_kg) VALUES (?, ?, ?, ?)`
    ).run(crypto.randomUUID(), userId, new Date().toISOString().slice(0, 10), data.current_weight_kg);

    await persistDbSnapshot();
    await setSessionCookie(userId, "user");

    return NextResponse.json({
      ok: true,
      user: { id: userId, email: data.email.toLowerCase(), role: "user" },
      goal: calc,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "خطأ في إنشاء الحساب" },
      { status: 400 }
    );
  }
}

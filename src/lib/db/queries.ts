import crypto from "node:crypto";
import { getDb } from "./sqlite";
import type {
  FoodPortion,
  FoodRecord,
  MealRecord,
  MenuItem,
  MenuOption,
  NutritionGoal,
  Restaurant,
  RestaurantBranch,
  UserProfile,
} from "@/types/calora";

function parseJson<T>(val: unknown, fallback: T): T {
  if (typeof val !== "string") return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export function getAllFoods(query?: string, barcode?: string): FoodRecord[] {
  const db = getDb();
  let rows: Record<string, unknown>[];

  if (barcode) {
    rows = db
      .prepare(
        `SELECT f.*, s.name_ar as source_name_ar, s.name_en as source_name_en
         FROM foods f LEFT JOIN food_sources s ON s.id = f.source_id
         WHERE f.barcode = ?`
      )
      .all(barcode) as Record<string, unknown>[];
  } else if (query && query.trim()) {
    const q = `%${query.trim()}%`;
    rows = db
      .prepare(
        `SELECT f.*, s.name_ar as source_name_ar, s.name_en as source_name_en
         FROM foods f LEFT JOIN food_sources s ON s.id = f.source_id
         WHERE f.name_ar LIKE ? OR f.name_en LIKE ? OR f.brand_ar LIKE ? OR f.category LIKE ?
         ORDER BY f.reliability_status ASC, f.name_ar ASC LIMIT 80`
      )
      .all(q, q, q, q) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(
        `SELECT f.*, s.name_ar as source_name_ar, s.name_en as source_name_en
         FROM foods f LEFT JOIN food_sources s ON s.id = f.source_id
         ORDER BY f.category ASC, f.name_ar ASC`
      )
      .all() as Record<string, unknown>[];
  }

  const portions = db
    .prepare(`SELECT id, food_id, unit_code, label_ar, label_en, gram_weight FROM food_portions`)
    .all() as unknown as FoodPortion[];
  const portionsByFood = new Map<string, FoodPortion[]>();
  for (const p of portions) {
    const list = portionsByFood.get(p.food_id) || [];
    list.push(p);
    portionsByFood.set(p.food_id, list);
  }

  return rows.map((r) => ({
    id: String(r.id),
    external_id: (r.external_id as string) || null,
    barcode: (r.barcode as string) || null,
    source_id: (r.source_id as string) || null,
    source_name_ar: (r.source_name_ar as string) || undefined,
    source_name_en: (r.source_name_en as string) || undefined,
    name_ar: String(r.name_ar),
    name_en: String(r.name_en),
    brand_ar: (r.brand_ar as string) || null,
    brand_en: (r.brand_en as string) || null,
    category: String(r.category),
    image_url: (r.image_url as string) || null,
    basis_unit: (r.basis_unit as "g" | "ml") || "g",
    cooking_state: r.cooking_state as FoodRecord["cooking_state"],
    has_bone: Boolean(r.has_bone),
    edible_yield_ratio: Number(r.edible_yield_ratio ?? 1),
    cook_yield_factor: Number(r.cook_yield_factor ?? 1),
    drained_yield_ratio: Number(r.drained_yield_ratio ?? 1),
    oil_absorption_ratio: Number(r.oil_absorption_ratio ?? 1),
    calories_per_100: r.calories_per_100 === null ? null : Number(r.calories_per_100),
    protein_per_100: r.protein_per_100 === null ? null : Number(r.protein_per_100),
    fat_per_100: r.fat_per_100 === null ? null : Number(r.fat_per_100),
    saturated_fat_per_100: r.saturated_fat_per_100 === null ? null : Number(r.saturated_fat_per_100),
    carbs_per_100: r.carbs_per_100 === null ? null : Number(r.carbs_per_100),
    sugars_per_100: r.sugars_per_100 === null ? null : Number(r.sugars_per_100),
    fiber_per_100: r.fiber_per_100 === null ? null : Number(r.fiber_per_100),
    sodium_mg_per_100: r.sodium_mg_per_100 === null ? null : Number(r.sodium_mg_per_100),
    vitamin_d_mcg_per_100: r.vitamin_d_mcg_per_100 === null ? null : Number(r.vitamin_d_mcg_per_100),
    calcium_mg_per_100: r.calcium_mg_per_100 === null ? null : Number(r.calcium_mg_per_100),
    iron_mg_per_100: r.iron_mg_per_100 === null ? null : Number(r.iron_mg_per_100),
    potassium_mg_per_100: r.potassium_mg_per_100 === null ? null : Number(r.potassium_mg_per_100),
    vitamin_c_mg_per_100: r.vitamin_c_mg_per_100 === null ? null : Number(r.vitamin_c_mg_per_100),
    default_serving_g: Number(r.default_serving_g ?? 100),
    default_serving_label_ar: String(r.default_serving_label_ar || "100 جرام"),
    default_serving_label_en: String(r.default_serving_label_en || "100 g"),
    allergens: parseJson<string[]>(r.allergens, []),
    price_sar_per_kg: r.price_sar_per_kg === null ? null : Number(r.price_sar_per_kg),
    satiety_index: Number(r.satiety_index ?? 1.0),
    reliability_status: r.reliability_status as FoodRecord["reliability_status"],
    source_reference: (r.source_reference as string) || null,
    last_verified_at: String(r.last_verified_at),
    portions: portionsByFood.get(String(r.id)) || [],
  }));
}

export function getUserProfileAndGoal(userId: string): {
  profile: UserProfile | null;
  goal: NutritionGoal | null;
} {
  const db = getDb();
  const p = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as
    | Record<string, unknown>
    | undefined;
  const g = db
    .prepare(
      `SELECT * FROM nutrition_goals WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId) as Record<string, unknown> | undefined;

  const profile: UserProfile | null = p
    ? {
        user_id: String(p.user_id),
        full_name: String(p.full_name),
        age: p.age === null ? null : Number(p.age),
        sex: (p.sex as UserProfile["sex"]) || null,
        height_cm: p.height_cm === null ? null : Number(p.height_cm),
        current_weight_kg: p.current_weight_kg === null ? null : Number(p.current_weight_kg),
        target_weight_kg: p.target_weight_kg === null ? null : Number(p.target_weight_kg),
        body_fat_pct: p.body_fat_pct === null ? null : Number(p.body_fat_pct),
        activity_level: (p.activity_level as UserProfile["activity_level"]) || "moderate",
        workout_days_per_week: Number(p.workout_days_per_week ?? 3),
        goal_type: (p.goal_type as UserProfile["goal_type"]) || "maintain",
        favorite_foods: parseJson<string[]>(p.favorite_foods, []),
        disliked_foods: parseJson<string[]>(p.disliked_foods, []),
        allergies: parseJson<string[]>(p.allergies, []),
        diet_preference: String(p.diet_preference || "balanced"),
        daily_budget_sar: Number(p.daily_budget_sar ?? 60),
        meals_per_day: Number(p.meals_per_day ?? 3),
        is_pregnant: Boolean(p.is_pregnant),
        is_breastfeeding: Boolean(p.is_breastfeeding),
        health_conditions: parseJson<string[]>(p.health_conditions, []),
        city: String(p.city || "Jeddah"),
        onboarding_completed: Boolean(p.onboarding_completed),
      }
    : null;

  const goal: NutritionGoal | null = g
    ? {
        id: String(g.id),
        user_id: String(g.user_id),
        bmr: Number(g.bmr),
        tdee: Number(g.tdee),
        bmi: g.bmi === null ? null : Number(g.bmi),
        calories_target: Number(g.calories_target),
        protein_g: Number(g.protein_g),
        carbs_g: Number(g.carbs_g),
        fat_g: Number(g.fat_g),
        fiber_g: Number(g.fiber_g),
        water_ml: Number(g.water_ml),
        steps_target: Number(g.steps_target ?? 8000),
        formula_used: String(g.formula_used),
        formula_source: String(g.formula_source),
        safety_notes: parseJson<string[]>(g.safety_notes, []),
        is_manual_override: Boolean(g.is_manual_override),
        is_active: Boolean(g.is_active),
      }
    : null;

  return { profile, goal };
}

export function ensureDailyLog(userId: string, logDate: string): string {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM daily_logs WHERE user_id = ? AND log_date = ?`)
    .get(userId, logDate) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO daily_logs (id, user_id, log_date) VALUES (?, ?, ?)`).run(
    id,
    userId,
    logDate
  );
  return id;
}

export function getDailyDashboardData(userId: string, logDate: string) {
  const db = getDb();
  const { profile, goal } = getUserProfileAndGoal(userId);
  const dailyLogId = ensureDailyLog(userId, logDate);

  const dailyLog = db.prepare(`SELECT * FROM daily_logs WHERE id = ?`).get(dailyLogId) as Record<
    string,
    unknown
  >;

  const mealRows = db
    .prepare(`SELECT * FROM meals WHERE daily_log_id = ? ORDER BY logged_at ASC`)
    .all(dailyLogId) as Record<string, unknown>[];

  const meals: MealRecord[] = mealRows.map((m) => {
    const ings = db
      .prepare(`SELECT * FROM meal_ingredients WHERE meal_id = ?`)
      .all(String(m.id)) as unknown as MealRecord["ingredients"];
    return {
      id: String(m.id),
      daily_log_id: String(m.daily_log_id),
      user_id: String(m.user_id),
      meal_slot: m.meal_slot as MealRecord["meal_slot"],
      title_ar: String(m.title_ar),
      title_en: (m.title_en as string) || null,
      source_type: String(m.source_type),
      restaurant_id: (m.restaurant_id as string) || null,
      menu_item_id: (m.menu_item_id as string) || null,
      cost_sar: m.cost_sar === null ? null : Number(m.cost_sar),
      total_calories: m.total_calories === null ? null : Number(m.total_calories),
      total_protein_g: m.total_protein_g === null ? null : Number(m.total_protein_g),
      total_carbs_g: m.total_carbs_g === null ? null : Number(m.total_carbs_g),
      total_fat_g: m.total_fat_g === null ? null : Number(m.total_fat_g),
      total_fiber_g: m.total_fiber_g === null ? null : Number(m.total_fiber_g),
      total_sugars_g: m.total_sugars_g === null ? null : Number(m.total_sugars_g),
      total_sodium_mg: m.total_sodium_mg === null ? null : Number(m.total_sodium_mg),
      reliability_status: m.reliability_status as MealRecord["reliability_status"],
      logged_at: String(m.logged_at),
      ingredients: ings,
    };
  });

  const waterRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_ml), 0) as total_ml FROM water_logs WHERE user_id = ? AND log_date = ?`
    )
    .get(userId, logDate) as { total_ml: number };

  const activityRows = db
    .prepare(`SELECT * FROM activity_logs WHERE user_id = ? AND log_date = ? ORDER BY logged_at DESC`)
    .all(userId, logDate) as Record<string, unknown>[];

  const caloriesBurned = activityRows.reduce((a, r) => a + Number(r.calories_burned || 0), 0);
  const activitySteps = activityRows.reduce((a, r) => a + Number(r.steps_added || 0), 0);

  const latestWeight = db
    .prepare(
      `SELECT weight_kg, log_date FROM weight_logs WHERE user_id = ? ORDER BY log_date DESC LIMIT 1`
    )
    .get(userId) as { weight_kg: number; log_date: string } | undefined;

  const consumed = {
    calories: Math.round(meals.reduce((a, m) => a + (m.total_calories || 0), 0) * 10) / 10,
    protein_g: Math.round(meals.reduce((a, m) => a + (m.total_protein_g || 0), 0) * 10) / 10,
    carbs_g: Math.round(meals.reduce((a, m) => a + (m.total_carbs_g || 0), 0) * 10) / 10,
    fat_g: Math.round(meals.reduce((a, m) => a + (m.total_fat_g || 0), 0) * 10) / 10,
    fiber_g: Math.round(meals.reduce((a, m) => a + (m.total_fiber_g || 0), 0) * 10) / 10,
    sugars_g: Math.round(meals.reduce((a, m) => a + (m.total_sugars_g || 0), 0) * 10) / 10,
    sodium_mg: Math.round(meals.reduce((a, m) => a + (m.total_sodium_mg || 0), 0) * 10) / 10,
    cost_sar: Math.round(meals.reduce((a, m) => a + (m.cost_sar || 0), 0) * 10) / 10,
  };

  const targetCal = goal?.calories_target ?? 2000;
  const targetPro = goal?.protein_g ?? 140;
  const targetCarb = goal?.carbs_g ?? 210;
  const targetFat = goal?.fat_g ?? 65;

  const remaining = {
    calories: Math.round((targetCal - consumed.calories) * 10) / 10,
    protein_g: Math.round((targetPro - consumed.protein_g) * 10) / 10,
    carbs_g: Math.round((targetCarb - consumed.carbs_g) * 10) / 10,
    fat_g: Math.round((targetFat - consumed.fat_g) * 10) / 10,
  };

  // Weight progress percentage toward goal
  const currentWeight = latestWeight?.weight_kg ?? profile?.current_weight_kg ?? null;
  const targetWeight = profile?.target_weight_kg ?? null;
  const firstWeightRow = db
    .prepare(`SELECT weight_kg FROM weight_logs WHERE user_id = ? ORDER BY log_date ASC LIMIT 1`)
    .get(userId) as { weight_kg: number } | undefined;
  const startWeight = firstWeightRow?.weight_kg ?? currentWeight;

  let goalProgressPct = 0;
  if (currentWeight !== null && targetWeight !== null && startWeight !== null && startWeight !== targetWeight) {
    goalProgressPct = Math.max(
      0,
      Math.min(100, Math.round(((startWeight - currentWeight) / (startWeight - targetWeight)) * 100))
    );
  } else if (targetCal > 0) {
    goalProgressPct = Math.min(100, Math.round((consumed.calories / targetCal) * 100));
  }

  return {
    date: logDate,
    profile,
    goal,
    consumed,
    remaining,
    calories_burned: Math.round(caloriesBurned),
    water_ml: waterRow.total_ml,
    steps: Number(dailyLog.steps || 0) + activitySteps,
    sleep_hours: dailyLog.sleep_hours === null ? null : Number(dailyLog.sleep_hours),
    is_training_day: Boolean(dailyLog.is_training_day),
    current_weight_kg: currentWeight,
    target_weight_kg: targetWeight,
    goal_progress_pct: goalProgressPct,
    meals,
    activities: activityRows,
  };
}

export function getJeddahRestaurants(opts?: {
  category?: string;
  search?: string;
  userLat?: number | null;
  userLng?: number | null;
}): Restaurant[] {
  const db = getDb();
  let sql = `SELECT * FROM restaurants WHERE 1=1`;
  const params: (string | number)[] = [];

  if (opts?.category && opts.category !== "all") {
    sql += ` AND category = ?`;
    params.push(opts.category);
  }
  if (opts?.search && opts.search.trim()) {
    sql += ` AND (name_ar LIKE ? OR name_en LIKE ? OR description_ar LIKE ?)`;
    const q = `%${opts.search.trim()}%`;
    params.push(q, q, q);
  }
  sql += ` ORDER BY name_ar ASC`;

  const restRows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  const branches = db.prepare(`SELECT * FROM restaurant_branches WHERE is_active = 1`).all() as Record<
    string,
    unknown
  >[];
  const items = db.prepare(`SELECT * FROM menu_items`).all() as Record<string, unknown>[];
  const options = db.prepare(`SELECT * FROM menu_options`).all() as Record<string, unknown>[];

  const optionsByItem = new Map<string, MenuOption[]>();
  for (const o of options) {
    const mid = String(o.menu_item_id);
    const arr = optionsByItem.get(mid) || [];
    arr.push({
      id: String(o.id),
      menu_item_id: mid,
      option_group: o.option_group as MenuOption["option_group"],
      name_ar: String(o.name_ar),
      name_en: String(o.name_en),
      price_delta_sar: Number(o.price_delta_sar),
      calories_delta: Number(o.calories_delta),
      protein_delta: Number(o.protein_delta),
      carbs_delta: Number(o.carbs_delta),
      fat_delta: Number(o.fat_delta),
      is_default: Boolean(o.is_default),
    });
    optionsByItem.set(mid, arr);
  }

  const branchesByRest = new Map<string, RestaurantBranch[]>();
  for (const b of branches) {
    const rid = String(b.restaurant_id);
    const arr = branchesByRest.get(rid) || [];
    arr.push({
      id: String(b.id),
      restaurant_id: rid,
      name_ar: String(b.name_ar),
      name_en: String(b.name_en),
      district_ar: String(b.district_ar),
      district_en: String(b.district_en),
      address_ar: String(b.address_ar),
      address_en: String(b.address_en),
      lat: Number(b.lat),
      lng: Number(b.lng),
      phone: (b.phone as string) || null,
      opening_hours: (b.opening_hours as string) || null,
      is_active: Boolean(b.is_active),
    });
    branchesByRest.set(rid, arr);
  }

  const itemsByRest = new Map<string, MenuItem[]>();
  for (const m of items) {
    const rid = String(m.restaurant_id);
    const arr = itemsByRest.get(rid) || [];
    arr.push({
      id: String(m.id),
      restaurant_id: rid,
      category_ar: String(m.category_ar),
      category_en: String(m.category_en),
      name_ar: String(m.name_ar),
      name_en: String(m.name_en),
      description_ar: (m.description_ar as string) || null,
      description_en: (m.description_en as string) || null,
      image_url: (m.image_url as string) || null,
      price_sar: m.price_sar === null ? null : Number(m.price_sar),
      serving_size_g: m.serving_size_g === null ? null : Number(m.serving_size_g),
      piece_count: m.piece_count === null ? null : Number(m.piece_count),
      calories: m.calories === null ? null : Number(m.calories),
      protein_g: m.protein_g === null ? null : Number(m.protein_g),
      carbs_g: m.carbs_g === null ? null : Number(m.carbs_g),
      fat_g: m.fat_g === null ? null : Number(m.fat_g),
      saturated_fat_g: m.saturated_fat_g === null ? null : Number(m.saturated_fat_g),
      fiber_g: m.fiber_g === null ? null : Number(m.fiber_g),
      sugars_g: m.sugars_g === null ? null : Number(m.sugars_g),
      sodium_mg: m.sodium_mg === null ? null : Number(m.sodium_mg),
      satiety_score: Number(m.satiety_score ?? 1.0),
      allergens: parseJson<string[]>(m.allergens, []),
      data_source: String(m.data_source),
      reliability_status: m.reliability_status as MenuItem["reliability_status"],
      last_verified_at: String(m.last_verified_at),
      options: optionsByItem.get(String(m.id)) || [],
    });
    itemsByRest.set(rid, arr);
  }

  return restRows.map((r) => {
    const rid = String(r.id);
    const rBranches = branchesByRest.get(rid) || [];
    let minDist: number | null = null;
    if (opts?.userLat && opts?.userLng && rBranches.length > 0) {
      minDist = Math.min(
        ...rBranches.map((b) => haversineKm(opts.userLat!, opts.userLng!, b.lat, b.lng))
      );
    }
    const rItems = (itemsByRest.get(rid) || []).map((it) => ({
      ...it,
      restaurant_name_ar: String(r.name_ar),
      restaurant_name_en: String(r.name_en),
      restaurant_category: r.category as Restaurant["category"],
    }));

    return {
      id: rid,
      slug: String(r.slug),
      name_ar: String(r.name_ar),
      name_en: String(r.name_en),
      category: r.category as Restaurant["category"],
      logo_url: (r.logo_url as string) || null,
      cover_image_url: (r.cover_image_url as string) || null,
      description_ar: (r.description_ar as string) || null,
      description_en: (r.description_en as string) || null,
      city: String(r.city),
      price_tier: Number(r.price_tier ?? 2),
      website_url: (r.website_url as string) || null,
      google_place_id: (r.google_place_id as string) || null,
      data_source: String(r.data_source),
      reliability_status: r.reliability_status as Restaurant["reliability_status"],
      has_complete_menu: Boolean(r.has_complete_menu),
      last_verified_at: String(r.last_verified_at),
      branches: rBranches,
      menu_items: rItems,
      distance_km: minDist,
    };
  });
}

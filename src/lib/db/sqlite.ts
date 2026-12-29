import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SEED_FOOD_SOURCES, SEED_FOODS, SEED_RESTAURANTS } from "./seed-data";

const BLOB_STORE_NAME = "calora-db-prod";
const BLOB_DB_KEY = "calora.sqlite";

const globalForDb = globalThis as unknown as {
  __caloraDb?: DatabaseSync;
  __caloraDbPath?: string;
  __caloraLastBlobSyncAt?: number;
  __caloraLastBlobEtag?: string | null;
  __caloraSyncPromise?: Promise<void> | null;
  __caloraBlobsStatus?: string;
};

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function isNetlifyBlobEnvironment(): boolean {
  const g = globalThis as unknown as Record<string, unknown>;
  return Boolean(g.netlifyBlobsContext || process.env.NETLIFY_BLOBS_CONTEXT);
}

export function getBlobsStatus(): string {
  return globalForDb.__caloraBlobsStatus || (isNetlifyBlobEnvironment() ? "ready" : "local-sqlite");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Blobs timeout after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function openNetlifyBlobStore() {
  const { getStore } = await import("@netlify/blobs");
  const fastFetch: typeof fetch = (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    return fetch(input, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  };
  return getStore({
    name: BLOB_STORE_NAME,
    consistency: "strong",
    fetch: fastFetch,
  });
}

export function getDbPath(): string {
  if (globalForDb.__caloraDbPath) return globalForDb.__caloraDbPath;

  const isServerless = Boolean(
    process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL
  );
  const candidates = isServerless
    ? [path.join(os.tmpdir(), "calora-data")]
    : [path.join(process.cwd(), "data"), path.join(os.tmpdir(), "calora-data")];

  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      const resolved = path.join(dir, "calora.db");
      globalForDb.__caloraDbPath = resolved;
      return resolved;
    } catch {
      // Fallback to next writable directory
    }
  }
  return ":memory:";
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      locale TEXT NOT NULL DEFAULT 'ar',
      theme TEXT NOT NULL DEFAULT 'dark',
      ramadan_mode INTEGER NOT NULL DEFAULT 0,
      consent_location INTEGER NOT NULL DEFAULT 0,
      consent_ai_vision INTEGER NOT NULL DEFAULT 0,
      consent_health_sync INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      age INTEGER,
      sex TEXT,
      height_cm REAL,
      current_weight_kg REAL,
      target_weight_kg REAL,
      body_fat_pct REAL,
      activity_level TEXT NOT NULL DEFAULT 'moderate',
      workout_days_per_week INTEGER NOT NULL DEFAULT 3,
      goal_type TEXT NOT NULL DEFAULT 'fat_loss',
      favorite_foods TEXT NOT NULL DEFAULT '[]',
      disliked_foods TEXT NOT NULL DEFAULT '[]',
      allergies TEXT NOT NULL DEFAULT '[]',
      diet_preference TEXT NOT NULL DEFAULT 'balanced',
      daily_budget_sar REAL DEFAULT 60,
      meals_per_day INTEGER NOT NULL DEFAULT 3,
      is_pregnant INTEGER NOT NULL DEFAULT 0,
      is_breastfeeding INTEGER NOT NULL DEFAULT 0,
      health_conditions TEXT NOT NULL DEFAULT '[]',
      city TEXT NOT NULL DEFAULT 'Jeddah',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS nutrition_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bmr REAL NOT NULL,
      tdee REAL NOT NULL,
      bmi REAL,
      calories_target REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      fiber_g REAL NOT NULL,
      water_ml INTEGER NOT NULL,
      steps_target INTEGER NOT NULL DEFAULT 8000,
      formula_used TEXT NOT NULL,
      formula_source TEXT NOT NULL,
      safety_notes TEXT NOT NULL DEFAULT '[]',
      is_manual_override INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS food_sources (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      source_type TEXT NOT NULL,
      url TEXT,
      license_note TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS foods (
      id TEXT PRIMARY KEY,
      external_id TEXT,
      barcode TEXT,
      source_id TEXT REFERENCES food_sources(id) ON DELETE SET NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      brand_ar TEXT,
      brand_en TEXT,
      category TEXT NOT NULL,
      image_url TEXT,
      basis_unit TEXT NOT NULL DEFAULT 'g',
      cooking_state TEXT NOT NULL DEFAULT 'as_sold',
      has_bone INTEGER NOT NULL DEFAULT 0,
      edible_yield_ratio REAL NOT NULL DEFAULT 1.0,
      cook_yield_factor REAL NOT NULL DEFAULT 1.0,
      drained_yield_ratio REAL NOT NULL DEFAULT 1.0,
      oil_absorption_ratio REAL NOT NULL DEFAULT 1.0,
      calories_per_100 REAL,
      protein_per_100 REAL,
      fat_per_100 REAL,
      saturated_fat_per_100 REAL,
      carbs_per_100 REAL,
      sugars_per_100 REAL,
      fiber_per_100 REAL,
      sodium_mg_per_100 REAL,
      vitamin_d_mcg_per_100 REAL,
      calcium_mg_per_100 REAL,
      iron_mg_per_100 REAL,
      potassium_mg_per_100 REAL,
      vitamin_c_mg_per_100 REAL,
      default_serving_g REAL NOT NULL DEFAULT 100,
      default_serving_label_ar TEXT NOT NULL DEFAULT '100 جرام',
      default_serving_label_en TEXT NOT NULL DEFAULT '100 g',
      allergens TEXT NOT NULL DEFAULT '[]',
      price_sar_per_kg REAL,
      satiety_index REAL DEFAULT 1.0,
      reliability_status TEXT NOT NULL DEFAULT 'estimated',
      source_reference TEXT,
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS food_portions (
      id TEXT PRIMARY KEY,
      food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
      unit_code TEXT NOT NULL,
      label_ar TEXT NOT NULL,
      label_en TEXT NOT NULL,
      gram_weight REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      category TEXT NOT NULL,
      logo_url TEXT,
      cover_image_url TEXT,
      description_ar TEXT,
      description_en TEXT,
      city TEXT NOT NULL DEFAULT 'Jeddah',
      price_tier INTEGER DEFAULT 2,
      website_url TEXT,
      google_place_id TEXT,
      data_source TEXT NOT NULL,
      reliability_status TEXT NOT NULL DEFAULT 'estimated',
      has_complete_menu INTEGER NOT NULL DEFAULT 0,
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS restaurant_branches (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      district_ar TEXT NOT NULL,
      district_en TEXT NOT NULL,
      address_ar TEXT NOT NULL,
      address_en TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      phone TEXT,
      opening_hours TEXT,
      google_place_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      category_ar TEXT NOT NULL,
      category_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description_ar TEXT,
      description_en TEXT,
      image_url TEXT,
      price_sar REAL,
      serving_size_g REAL,
      piece_count INTEGER,
      calories REAL,
      protein_g REAL,
      carbs_g REAL,
      fat_g REAL,
      saturated_fat_g REAL,
      fiber_g REAL,
      sugars_g REAL,
      sodium_mg REAL,
      satiety_score REAL DEFAULT 1.0,
      allergens TEXT NOT NULL DEFAULT '[]',
      data_source TEXT NOT NULL,
      reliability_status TEXT NOT NULL DEFAULT 'estimated',
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menu_options (
      id TEXT PRIMARY KEY,
      menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
      option_group TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      price_delta_sar REAL NOT NULL DEFAULT 0,
      calories_delta REAL NOT NULL DEFAULT 0,
      protein_delta REAL NOT NULL DEFAULT 0,
      carbs_delta REAL NOT NULL DEFAULT 0,
      fat_delta REAL NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS daily_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      notes TEXT,
      steps INTEGER NOT NULL DEFAULT 0,
      sleep_hours REAL,
      mood TEXT,
      is_training_day INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, log_date)
    );

    CREATE TABLE IF NOT EXISTS meals (
      id TEXT PRIMARY KEY,
      daily_log_id TEXT NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      meal_slot TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      title_en TEXT,
      source_type TEXT NOT NULL DEFAULT 'manual',
      restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
      menu_item_id TEXT REFERENCES menu_items(id) ON DELETE SET NULL,
      cost_sar REAL,
      total_calories REAL,
      total_protein_g REAL,
      total_carbs_g REAL,
      total_fat_g REAL,
      total_fiber_g REAL,
      total_sugars_g REAL,
      total_sodium_mg REAL,
      reliability_status TEXT NOT NULL DEFAULT 'calculated_verified',
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_ingredients (
      id TEXT PRIMARY KEY,
      meal_id TEXT NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
      food_id TEXT REFERENCES foods(id) ON DELETE SET NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT,
      quantity REAL NOT NULL,
      unit_code TEXT NOT NULL,
      grams_calculated REAL NOT NULL,
      cooking_state TEXT NOT NULL DEFAULT 'as_sold',
      calories REAL,
      protein_g REAL,
      carbs_g REAL,
      fat_g REAL,
      fiber_g REAL,
      sugars_g REAL,
      sodium_mg REAL,
      reliability_status TEXT NOT NULL DEFAULT 'official_verified'
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title_ar TEXT NOT NULL,
      title_en TEXT,
      description_ar TEXT,
      prep_minutes INTEGER DEFAULT 15,
      servings REAL NOT NULL DEFAULT 1,
      total_cooked_weight_g REAL,
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      steps_ar TEXT NOT NULL DEFAULT '[]',
      total_calories REAL,
      total_protein_g REAL,
      total_carbs_g REAL,
      total_fat_g REAL,
      cost_sar REAL,
      is_family_pot INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pantry (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      food_id TEXT REFERENCES foods(id) ON DELETE SET NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT,
      quantity_g REAL NOT NULL,
      unit_display TEXT NOT NULL DEFAULT 'جرام',
      cooking_state TEXT NOT NULL DEFAULT 'raw',
      expiry_date TEXT,
      added_via TEXT NOT NULL DEFAULT 'manual',
      estimated_cost_sar REAL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shopping_lists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title_ar TEXT NOT NULL,
      food_id TEXT REFERENCES foods(id) ON DELETE SET NULL,
      quantity_label TEXT NOT NULL,
      estimated_cost_sar REAL,
      is_checked INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'pantry',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weight_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      weight_kg REAL NOT NULL,
      waist_cm REAL,
      chest_cm REAL,
      hip_cm REAL,
      body_fat_pct REAL,
      photo_storage_path TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS water_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      amount_ml INTEGER NOT NULL,
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      activity_name_ar TEXT NOT NULL,
      activity_name_en TEXT,
      duration_min INTEGER NOT NULL,
      calories_burned REAL NOT NULL,
      steps_added INTEGER DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      label_ar TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      feature TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      response_json TEXT NOT NULL,
      model_used TEXT NOT NULL DEFAULT 'deterministic-engine',
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS data_corrections (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      submitted_name TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reviewer_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_logs (
      id TEXT PRIMARY KEY,
      admin_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_table TEXT,
      target_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      severity TEXT NOT NULL DEFAULT 'info',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      span_type TEXT NOT NULL DEFAULT 'weekly',
      start_date TEXT NOT NULL,
      plan_json TEXT NOT NULL,
      shopping_list_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_foods_name_ar ON foods(name_ar);
    CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
    CREATE INDEX IF NOT EXISTS idx_restaurants_city_cat ON restaurants(city, category);
    CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant ON menu_items(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_logs(user_id, log_date);
    CREATE INDEX IF NOT EXISTS idx_meals_user_log ON meals(user_id, daily_log_id);
    CREATE INDEX IF NOT EXISTS idx_pantry_user_expiry ON pantry(user_id, expiry_date);
  `);
}

function seedCatalogIdempotent(db: DatabaseSync): void {
  const nowIso = new Date().toISOString();

  const insertSource = db.prepare(
    `INSERT OR IGNORE INTO food_sources (id, code, name_ar, name_en, source_type, url, license_note, last_synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of SEED_FOOD_SOURCES) {
    insertSource.run(s.id, s.code, s.name_ar, s.name_en, s.source_type, s.url, s.license_note, nowIso);
  }

  const insertFood = db.prepare(
    `INSERT OR IGNORE INTO foods (
      id, external_id, barcode, source_id, name_ar, name_en, brand_ar, brand_en, category, image_url,
      basis_unit, cooking_state, has_bone, edible_yield_ratio, cook_yield_factor, drained_yield_ratio, oil_absorption_ratio,
      calories_per_100, protein_per_100, fat_per_100, saturated_fat_per_100, carbs_per_100, sugars_per_100, fiber_per_100,
      sodium_mg_per_100, vitamin_d_mcg_per_100, calcium_mg_per_100, iron_mg_per_100, potassium_mg_per_100, vitamin_c_mg_per_100,
      default_serving_g, default_serving_label_ar, default_serving_label_en, allergens, price_sar_per_kg, satiety_index,
      reliability_status, source_reference, last_verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPortion = db.prepare(
    `INSERT OR IGNORE INTO food_portions (id, food_id, unit_code, label_ar, label_en, gram_weight)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const f of SEED_FOODS) {
    const res = insertFood.run(
      f.id, f.external_id, f.barcode, f.source_id, f.name_ar, f.name_en, f.brand_ar, f.brand_en, f.category, f.image_url,
      f.basis_unit, f.cooking_state, f.has_bone ? 1 : 0, f.edible_yield_ratio, f.cook_yield_factor, f.drained_yield_ratio, f.oil_absorption_ratio,
      f.calories_per_100, f.protein_per_100, f.fat_per_100, f.saturated_fat_per_100, f.carbs_per_100, f.sugars_per_100, f.fiber_per_100,
      f.sodium_mg_per_100, f.vitamin_d_mcg_per_100, f.calcium_mg_per_100, f.iron_mg_per_100, f.potassium_mg_per_100, f.vitamin_c_mg_per_100,
      f.default_serving_g, f.default_serving_label_ar, f.default_serving_label_en, JSON.stringify(f.allergens), f.price_sar_per_kg, f.satiety_index,
      f.reliability_status, f.source_reference, nowIso
    );
    if (res.changes > 0) {
      for (const p of f.portions) {
        insertPortion.run(crypto.randomUUID(), f.id, p.unit_code, p.label_ar, p.label_en, p.gram_weight);
      }
    }
  }

  const insertRest = db.prepare(
    `INSERT OR IGNORE INTO restaurants (
      id, slug, name_ar, name_en, category, logo_url, cover_image_url, description_ar, description_en,
      city, price_tier, website_url, data_source, reliability_status, has_complete_menu, last_verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertBranch = db.prepare(
    `INSERT OR IGNORE INTO restaurant_branches (
      id, restaurant_id, name_ar, name_en, district_ar, district_en, address_ar, address_en, lat, lng, phone, opening_hours
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertMenuItem = db.prepare(
    `INSERT OR IGNORE INTO menu_items (
      id, restaurant_id, category_ar, category_en, name_ar, name_en, description_ar, description_en, image_url,
      price_sar, serving_size_g, piece_count, calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sugars_g, sodium_mg,
      satiety_score, allergens, data_source, reliability_status, last_verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertMenuOption = db.prepare(
    `INSERT OR IGNORE INTO menu_options (
      id, menu_item_id, option_group, name_ar, name_en, price_delta_sar, calories_delta, protein_delta, carbs_delta, fat_delta, is_default
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const r of SEED_RESTAURANTS) {
    insertRest.run(
      r.id, r.slug, r.name_ar, r.name_en, r.category, r.logo_url, r.cover_image_url, r.description_ar, r.description_en,
      r.city, r.price_tier, r.website_url, r.data_source, r.reliability_status, r.has_complete_menu ? 1 : 0, nowIso
    );
    for (const b of r.branches) {
      insertBranch.run(b.id, r.id, b.name_ar, b.name_en, b.district_ar, b.district_en, b.address_ar, b.address_en, b.lat, b.lng, b.phone, b.opening_hours);
    }
    for (const m of r.menu_items) {
      const mRes = insertMenuItem.run(
        m.id, r.id, m.category_ar, m.category_en, m.name_ar, m.name_en, m.description_ar, m.description_en, m.image_url,
        m.price_sar, m.serving_size_g, m.piece_count, m.calories, m.protein_g, m.carbs_g, m.fat_g, m.saturated_fat_g, m.fiber_g, m.sugars_g, m.sodium_mg,
        m.satiety_score, JSON.stringify(m.allergens), m.data_source, m.reliability_status, nowIso
      );
      if (mRes.changes > 0 && m.options) {
        for (const o of m.options) {
          insertMenuOption.run(
            crypto.randomUUID(), m.id, o.option_group, o.name_ar, o.name_en,
            o.price_delta_sar, o.calories_delta, o.protein_delta, o.carbs_delta, o.fat_delta, o.is_default ? 1 : 0
          );
        }
      }
    }
  }
}

export function seedDatabase(db: DatabaseSync): void {
  // Always ensure catalog additions (new foods/restaurants) are merged idempotently
  seedCatalogIdempotent(db);

  const existingUsers = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  if (existingUsers.c > 0) return;

  const today = new Date().toISOString().slice(0, 10);
  const adminEmail = process.env.CALORA_ADMIN_EMAIL || "admin@calora.sa";
  const adminPass = process.env.CALORA_ADMIN_PASSWORD || "CaloraAdmin#2026";
  const adminId = "user-admin-calora";
  const demoId = "user-demo-jeddah";

  db.prepare(
    `INSERT OR IGNORE INTO users (id, email, password_hash, role, locale, theme)
     VALUES (?, ?, ?, 'admin', 'ar', 'dark')`
  ).run(adminId, adminEmail, hashSeedPassword(adminPass));

  db.prepare(
    `INSERT OR IGNORE INTO profiles (id, user_id, full_name, age, sex, height_cm, current_weight_kg, target_weight_kg, activity_level, workout_days_per_week, goal_type, city, onboarding_completed)
     VALUES (?, ?, 'مدير النظام — كالورا', 30, 'male', 178, 78, 75, 'moderate', 4, 'recomposition', 'Jeddah', 1)`
  ).run(crypto.randomUUID(), adminId);

  db.prepare(
    `INSERT OR IGNORE INTO users (id, email, password_hash, role, locale, theme)
     VALUES (?, ?, ?, 'user', 'ar', 'dark')`
  ).run(demoId, "demo@calora.sa", hashSeedPassword("CaloraDemo#2026"));

  db.prepare(
    `INSERT OR IGNORE INTO profiles (
      id, user_id, full_name, age, sex, height_cm, current_weight_kg, target_weight_kg,
      activity_level, workout_days_per_week, goal_type, favorite_foods, disliked_foods, allergies,
      diet_preference, daily_budget_sar, meals_per_day, city, onboarding_completed
    ) VALUES (?, ?, 'حساب تجريبي (جدة)', 27, 'male', 177, 81.5, 75.0, 'moderate', 4, 'fat_loss', ?, ?, ?, 'high_protein', 70, 4, 'Jeddah', 1)`
  ).run(
    crypto.randomUUID(),
    demoId,
    JSON.stringify(["دجاج مشوي", "أرز بسمتي", "زبادي يوناني", "تمر سكري"]),
    JSON.stringify(["كبدة"]),
    JSON.stringify([])
  );

  db.prepare(
    `INSERT OR IGNORE INTO nutrition_goals (
      id, user_id, bmr, tdee, bmi, calories_target, protein_g, carbs_g, fat_g, fiber_g, water_ml, steps_target,
      formula_used, formula_source, safety_notes, is_manual_override, is_active
    ) VALUES (?, ?, 1791, 2776, 26.0, 2280, 165, 240, 73, 32, 2850, 9000, ?, ?, ?, 0, 1)`
  ).run(
    crypto.randomUUID(),
    demoId,
    "Mifflin-St Jeor (1990)",
    "Mifflin MD et al., Am J Clin Nutr 1990; ISSN Protein Guidelines; EFSA Hydration",
    JSON.stringify(["عجز معتدل وآمن (~500 سعرة/يوم، خسارة متوقعة ~0.45 كجم أسبوعياً)."])
  );

  const plus2Days = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const plus5Days = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const plus30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const pantryItems = [
    ["food-chicken-breast-grilled", "صدور دجاج مشوية بدون جلد وعظم (مطبوخ)", "Chicken Breast Grilled", 600, "جرام", "grilled", plus2Days, 27],
    ["food-white-rice-cooked", "أرز أبيض بسمتي (مطبوخ مسلوق بدون زيت)", "Cooked White Rice", 500, "جرام", "cooked", plus5Days, 4],
    ["food-greek-yogurt-lowfat", "زبادي يوناني قليل الدسم (سادة)", "Greek Yogurt Low-Fat", 480, "جرام", "as_sold", plus2Days, 15],
    ["food-potato-baked", "بطاطس مشوية أو مسلوقة (مطبوخة بدون زيت)", "Baked Potato", 600, "جرام", "baked", plus5Days, 4],
    ["food-egg-boiled", "بيض مسلوق كامل", "Boiled Eggs", 400, "جرام", "boiled", plus5Days, 9],
    ["food-oats-rolled", "شوفان كامل الحبة (جاف)", "Rolled Oats", 750, "جرام", "raw", plus30Days, 14],
    ["food-olive-oil", "زيت زيتون بكر ممتاز", "Olive Oil", 250, "مل", "as_sold", plus30Days, 12],
    ["food-cucumber-tomato-salad", "خضار سلطة طازجة (خيار وطماطم وخس)", "Fresh Salad Mix", 400, "جرام", "raw", plus2Days, 4],
  ];
  const insertPantry = db.prepare(
    `INSERT OR IGNORE INTO pantry (id, user_id, food_id, name_ar, name_en, quantity_g, unit_display, cooking_state, expiry_date, added_via, estimated_cost_sar)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)`
  );
  for (const p of pantryItems) {
    insertPantry.run(crypto.randomUUID(), demoId, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
  }

  const todayLogId = "log-demo-today";
  db.prepare(
    `INSERT OR IGNORE INTO daily_logs (id, user_id, log_date, steps, sleep_hours, is_training_day)
     VALUES (?, ?, ?, 6450, 7.5, 1)`
  ).run(todayLogId, demoId, today);

  const mealBId = "meal-demo-breakfast";
  db.prepare(
    `INSERT OR IGNORE INTO meals (id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type, cost_sar, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status)
     VALUES (?, ?, ?, 'breakfast', 'فطور متوازن: بيض مسلوق وتوست بر وحليب', 'Balanced Breakfast', 'manual', 9.5, 479.2, 32.3, 38.4, 20.2, 3.4, 16.0, 526.8, 'official_verified')`
  ).run(mealBId, todayLogId, demoId);

  const mealLId = "meal-demo-lunch";
  db.prepare(
    `INSERT OR IGNORE INTO meals (id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type, restaurant_id, menu_item_id, cost_sar, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status)
     VALUES (?, ?, ?, 'lunch', 'بول الدجاج المشوي والكينوا — بوغا', 'Boga Grilled Chicken Bowl', 'restaurant', 'rest-boga', 'mi-boga-grilled-chicken-bowl', 38, 485, 44, 42, 15, 8, 5, 620, 'official_verified')`
  ).run(mealLId, todayLogId, demoId);

  const mealSId = "meal-demo-snack";
  db.prepare(
    `INSERT OR IGNORE INTO meals (id, daily_log_id, user_id, meal_slot, title_ar, title_en, source_type, cost_sar, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status)
     VALUES (?, ?, ?, 'snack', 'سناك بعد التمرين: حليب بروتين ندى + 3 تمرات سكري', 'Post-Workout Snack', 'manual', 9, 295.8, 27.6, 40.1, 4.0, 2.4, 33.4, 192.6, 'official_verified')`
  ).run(mealSId, todayLogId, demoId);

  db.prepare(`INSERT INTO water_logs (id, user_id, log_date, amount_ml) VALUES (?, ?, ?, 500)`).run(crypto.randomUUID(), demoId, today);
  db.prepare(`INSERT INTO water_logs (id, user_id, log_date, amount_ml) VALUES (?, ?, ?, 750)`).run(crypto.randomUUID(), demoId, today);
  db.prepare(`INSERT INTO water_logs (id, user_id, log_date, amount_ml) VALUES (?, ?, ?, 500)`).run(crypto.randomUUID(), demoId, today);
  db.prepare(
    `INSERT INTO activity_logs (id, user_id, log_date, activity_name_ar, activity_name_en, duration_min, calories_burned, steps_added, source)
     VALUES (?, ?, ?, 'تمرين مقاومة + مشي على كورنيش جدة', 'Resistance Training + Corniche Walk', 55, 340, 3200, 'manual')`
  ).run(crypto.randomUUID(), demoId, today);

  const weights = [83.2, 83.0, 82.8, 82.9, 82.5, 82.3, 82.4, 82.1, 81.9, 82.0, 81.8, 81.7, 81.6, 81.5];
  const insertWeight = db.prepare(
    `INSERT INTO weight_logs (id, user_id, log_date, weight_kg, waist_cm) VALUES (?, ?, ?, ?, ?)`
  );
  for (let i = 0; i < weights.length; i++) {
    const d = new Date(Date.now() - (weights.length - 1 - i) * 86400000).toISOString().slice(0, 10);
    insertWeight.run(crypto.randomUUID(), demoId, d, weights[i], Number((91 - i * 0.12).toFixed(1)));
  }

  for (let daysAgo = 1; daysAgo <= 6; daysAgo++) {
    const d = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
    const logId = `log-demo-prev-${daysAgo}`;
    db.prepare(
      `INSERT OR IGNORE INTO daily_logs (id, user_id, log_date, steps, sleep_hours, is_training_day) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(logId, demoId, d, 7200 + daysAgo * 350, 7.0 + (daysAgo % 2) * 0.5, daysAgo % 2 === 0 ? 1 : 0);

    const calDay = 2120 + (daysAgo % 3) * 95;
    const proDay = 152 + (daysAgo % 3) * 8;
    db.prepare(
      `INSERT OR IGNORE INTO meals (id, daily_log_id, user_id, meal_slot, title_ar, source_type, cost_sar, total_calories, total_protein_g, total_carbs_g, total_fat_g, total_fiber_g, total_sugars_g, total_sodium_mg, reliability_status)
       VALUES (?, ?, ?, 'lunch', 'ملخص وجبات اليوم المسجل', 'manual', ?, ?, ?, ?, ?, 26, 42, 1820, 'calculated_verified')`
    ).run(crypto.randomUUID(), logId, demoId, 46 + daysAgo * 2, calDay, proDay, 225, 68);
  }

  db.prepare(`INSERT OR IGNORE INTO app_settings (key, value_json) VALUES ('branding', ?)`).run(
    JSON.stringify({
      appNameAr: "كالورا",
      appNameEn: "Calora",
      primaryColor: "#A3E635",
      announcementAr: "تغطية مطاعم جدة قيد التوسع المستمر — يمكنك رفع صورة منيو أي مطعم لإضافته بعد المراجعة.",
      announcementEn: "Jeddah restaurant coverage is continuously expanding — upload any menu photo for admin verification.",
    })
  );

  db.prepare(
    `INSERT INTO admin_logs (id, admin_user_id, action, target_table, details_json, severity)
     VALUES (?, ?, 'system_bootstrap', 'foods', ?, 'info')`
  ).run(
    crypto.randomUUID(),
    adminId,
    JSON.stringify({
      seeded_foods: SEED_FOODS.length,
      seeded_restaurants: SEED_RESTAURANTS.length,
    })
  );
}

/**
 * Hydrates SQLite database from Netlify Blobs on cold starts using a single-flight lock
 * and strict 3.5s timeout so API routes NEVER hang.
 */
export async function ensureDbHydrated(): Promise<void> {
  if (!isNetlifyBlobEnvironment()) return;

  const now = Date.now();
  if (
    globalForDb.__caloraDb &&
    globalForDb.__caloraLastBlobSyncAt &&
    now - globalForDb.__caloraLastBlobSyncAt < 6000
  ) {
    return;
  }

  if (globalForDb.__caloraSyncPromise) {
    return globalForDb.__caloraSyncPromise;
  }

  globalForDb.__caloraSyncPromise = (async () => {
    try {
      const store = await openNetlifyBlobStore();
      const entry = await withTimeout(
        globalForDb.__caloraLastBlobEtag
          ? store.getWithMetadata(BLOB_DB_KEY, {
              type: "arrayBuffer",
              etag: globalForDb.__caloraLastBlobEtag,
            })
          : store.getWithMetadata(BLOB_DB_KEY, { type: "arrayBuffer" }),
        3500
      );
      globalForDb.__caloraLastBlobSyncAt = Date.now();

      if (entry && entry.data instanceof ArrayBuffer && entry.data.byteLength > 0) {
        const dbPath = getDbPath();
        if (dbPath !== ":memory:") {
          if (globalForDb.__caloraDb) {
            try {
              globalForDb.__caloraDb.close();
            } catch {
              // ignore
            }
            globalForDb.__caloraDb = undefined;
          }
          for (const ext of ["-wal", "-shm"]) {
            try {
              if (fs.existsSync(dbPath + ext)) fs.unlinkSync(dbPath + ext);
            } catch {
              // ignore
            }
          }
          fs.writeFileSync(dbPath, Buffer.from(entry.data));
          globalForDb.__caloraLastBlobEtag = entry.etag || null;
          globalForDb.__caloraBlobsStatus = "hydrated-from-blobs";
        }
      } else {
        globalForDb.__caloraBlobsStatus = entry ? "up-to-date" : "initial-seed";
      }
    } catch (err) {
      globalForDb.__caloraLastBlobSyncAt = Date.now();
      globalForDb.__caloraBlobsStatus = `fallback:${err instanceof Error ? err.message : "err"}`;
    } finally {
      globalForDb.__caloraSyncPromise = null;
    }
  })();

  return globalForDb.__caloraSyncPromise;
}

/**
 * Flushes SQLite WAL and persists the database snapshot to Netlify Blobs immediately after writes
 * with a strict 3.5s ceiling.
 */
export async function persistDbSnapshot(): Promise<void> {
  if (!isNetlifyBlobEnvironment()) return;
  const db = globalForDb.__caloraDb;
  const dbPath = getDbPath();
  if (!db || dbPath === ":memory:") return;

  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    const fileBuf = fs.readFileSync(dbPath);
    const arrayBuf = fileBuf.buffer.slice(
      fileBuf.byteOffset,
      fileBuf.byteOffset + fileBuf.byteLength
    );
    const store = await openNetlifyBlobStore();
    const result = await withTimeout(store.set(BLOB_DB_KEY, arrayBuf), 3500);
    globalForDb.__caloraLastBlobEtag = result.etag || null;
    globalForDb.__caloraLastBlobSyncAt = Date.now();
    globalForDb.__caloraBlobsStatus = "persisted-to-blobs";
  } catch (err) {
    globalForDb.__caloraBlobsStatus = `persist-fallback:${err instanceof Error ? err.message : "err"}`;
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__caloraDb) {
    const db = new DatabaseSync(getDbPath());
    createSchema(db);
    seedDatabase(db);
    globalForDb.__caloraDb = db;
  }
  return globalForDb.__caloraDb;
}

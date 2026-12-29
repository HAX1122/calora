-- ============================================================================
-- Calora — Complete Relational Database Schema (PostgreSQL / Supabase)
-- Includes all 23 core entities + auxiliary health/planning tables
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (mirrors auth.users or standalone local auth)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'moderator')),
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  ramadan_mode BOOLEAN NOT NULL DEFAULT FALSE,
  consent_location BOOLEAN NOT NULL DEFAULT FALSE,
  consent_ai_vision BOOLEAN NOT NULL DEFAULT FALSE,
  consent_health_sync BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  age INTEGER CHECK (age >= 10 AND age <= 120),
  sex TEXT CHECK (sex IN ('male', 'female', 'unspecified')),
  height_cm NUMERIC(5,1) CHECK (height_cm >= 80 AND height_cm <= 250),
  current_weight_kg NUMERIC(5,2) CHECK (current_weight_kg >= 20 AND current_weight_kg <= 350),
  target_weight_kg NUMERIC(5,2) CHECK (target_weight_kg >= 20 AND target_weight_kg <= 350),
  body_fat_pct NUMERIC(4,1),
  activity_level TEXT NOT NULL DEFAULT 'moderate' CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  workout_days_per_week INTEGER NOT NULL DEFAULT 3 CHECK (workout_days_per_week >= 0 AND workout_days_per_week <= 7),
  goal_type TEXT NOT NULL DEFAULT 'maintain' CHECK (goal_type IN ('fat_loss', 'weight_gain', 'muscle_gain', 'maintain', 'healthy_habits', 'recomposition')),
  favorite_foods JSONB NOT NULL DEFAULT '[]'::jsonb,
  disliked_foods JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergies JSONB NOT NULL DEFAULT '[]'::jsonb,
  diet_preference TEXT NOT NULL DEFAULT 'balanced',
  daily_budget_sar NUMERIC(7,2) DEFAULT 60,
  meals_per_day INTEGER NOT NULL DEFAULT 3 CHECK (meals_per_day >= 1 AND meals_per_day <= 8),
  is_pregnant BOOLEAN NOT NULL DEFAULT FALSE,
  is_breastfeeding BOOLEAN NOT NULL DEFAULT FALSE,
  health_conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  city TEXT NOT NULL DEFAULT 'Jeddah',
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. NutritionGoals
CREATE TABLE IF NOT EXISTS nutrition_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bmr NUMERIC(7,1) NOT NULL,
  tdee NUMERIC(7,1) NOT NULL,
  bmi NUMERIC(4,1),
  calories_target NUMERIC(7,1) NOT NULL,
  protein_g NUMERIC(6,1) NOT NULL,
  carbs_g NUMERIC(6,1) NOT NULL,
  fat_g NUMERIC(6,1) NOT NULL,
  fiber_g NUMERIC(5,1) NOT NULL,
  water_ml INTEGER NOT NULL,
  steps_target INTEGER NOT NULL DEFAULT 8000,
  formula_used TEXT NOT NULL,
  formula_source TEXT NOT NULL,
  safety_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. FoodSources
CREATE TABLE IF NOT EXISTS food_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('usda', 'sfda', 'open_food_facts', 'official_label', 'restaurant_official', 'user_verified', 'calculated')),
  url TEXT,
  license_note TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Foods (NULL means genuinely unavailable — NEVER default missing nutrients to 0)
CREATE TABLE IF NOT EXISTS foods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT,
  barcode TEXT,
  source_id UUID REFERENCES food_sources(id) ON DELETE SET NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  brand_ar TEXT,
  brand_en TEXT,
  category TEXT NOT NULL,
  image_url TEXT,
  basis_unit TEXT NOT NULL DEFAULT 'g' CHECK (basis_unit IN ('g', 'ml')),
  cooking_state TEXT NOT NULL DEFAULT 'as_sold' CHECK (cooking_state IN ('raw', 'cooked', 'grilled', 'fried', 'baked', 'boiled', 'as_sold')),
  has_bone BOOLEAN NOT NULL DEFAULT FALSE,
  edible_yield_ratio NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  cook_yield_factor NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  drained_yield_ratio NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  oil_absorption_ratio NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  calories_per_100 NUMERIC(7,2),
  protein_per_100 NUMERIC(6,2),
  fat_per_100 NUMERIC(6,2),
  saturated_fat_per_100 NUMERIC(6,2),
  carbs_per_100 NUMERIC(6,2),
  sugars_per_100 NUMERIC(6,2),
  fiber_per_100 NUMERIC(6,2),
  sodium_mg_per_100 NUMERIC(7,2),
  vitamin_d_mcg_per_100 NUMERIC(6,2),
  calcium_mg_per_100 NUMERIC(7,2),
  iron_mg_per_100 NUMERIC(6,2),
  potassium_mg_per_100 NUMERIC(7,2),
  vitamin_c_mg_per_100 NUMERIC(6,2),
  default_serving_g NUMERIC(7,2) NOT NULL DEFAULT 100,
  default_serving_label_ar TEXT NOT NULL DEFAULT '100 جرام',
  default_serving_label_en TEXT NOT NULL DEFAULT '100 g',
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  price_sar_per_kg NUMERIC(7,2),
  satiety_index NUMERIC(4,2) DEFAULT 1.0,
  reliability_status TEXT NOT NULL DEFAULT 'estimated' CHECK (reliability_status IN ('official_verified', 'calculated_verified', 'estimated', 'unavailable')),
  source_reference TEXT,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. FoodPortions (food-specific unit-to-gram conversions)
CREATE TABLE IF NOT EXISTS food_portions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  food_id UUID NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  unit_code TEXT NOT NULL CHECK (unit_code IN ('g', 'kg', 'ml', 'l', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'serving', 'half_serving', 'quarter_serving')),
  label_ar TEXT NOT NULL,
  label_en TEXT NOT NULL,
  gram_weight NUMERIC(8,2) NOT NULL CHECK (gram_weight > 0)
);

-- 7. Restaurants (Jeddah & KSA Directory)
CREATE TABLE IF NOT EXISTS restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('global', 'local', 'burger', 'broast', 'shawarma', 'popular', 'mandi_kabsa', 'healthy', 'asian', 'pizza', 'cafe', 'juice', 'bakery_sweets', 'cloud_kitchen')),
  logo_url TEXT,
  cover_image_url TEXT,
  description_ar TEXT,
  description_en TEXT,
  city TEXT NOT NULL DEFAULT 'Jeddah',
  price_tier INTEGER DEFAULT 2 CHECK (price_tier BETWEEN 1 AND 4),
  website_url TEXT,
  google_place_id TEXT,
  data_source TEXT NOT NULL,
  reliability_status TEXT NOT NULL DEFAULT 'estimated' CHECK (reliability_status IN ('official_verified', 'calculated_verified', 'estimated', 'unavailable')),
  has_complete_menu BOOLEAN NOT NULL DEFAULT FALSE,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. RestaurantBranches
CREATE TABLE IF NOT EXISTS restaurant_branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  district_ar TEXT NOT NULL,
  district_en TEXT NOT NULL,
  address_ar TEXT NOT NULL,
  address_en TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  phone TEXT,
  opening_hours TEXT,
  google_place_id TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 9. MenuItems
CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_ar TEXT NOT NULL,
  category_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT,
  description_en TEXT,
  image_url TEXT,
  price_sar NUMERIC(7,2),
  serving_size_g NUMERIC(7,2),
  piece_count INTEGER,
  calories NUMERIC(7,2),
  protein_g NUMERIC(6,2),
  carbs_g NUMERIC(6,2),
  fat_g NUMERIC(6,2),
  saturated_fat_g NUMERIC(6,2),
  fiber_g NUMERIC(6,2),
  sugars_g NUMERIC(6,2),
  sodium_mg NUMERIC(7,2),
  satiety_score NUMERIC(4,2) DEFAULT 1.0,
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  data_source TEXT NOT NULL,
  reliability_status TEXT NOT NULL DEFAULT 'estimated' CHECK (reliability_status IN ('official_verified', 'calculated_verified', 'estimated', 'unavailable')),
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. MenuOptions (sizes, sauces, removable ingredients, drinks, fries)
CREATE TABLE IF NOT EXISTS menu_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  option_group TEXT NOT NULL CHECK (option_group IN ('size', 'sauce', 'remove_ingredient', 'drink', 'fries', 'addon')),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  price_delta_sar NUMERIC(6,2) NOT NULL DEFAULT 0,
  calories_delta NUMERIC(7,2) NOT NULL DEFAULT 0,
  protein_delta NUMERIC(6,2) NOT NULL DEFAULT 0,
  carbs_delta NUMERIC(6,2) NOT NULL DEFAULT 0,
  fat_delta NUMERIC(6,2) NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

-- 11. DailyLogs
CREATE TABLE IF NOT EXISTS daily_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  notes TEXT,
  steps INTEGER NOT NULL DEFAULT 0,
  sleep_hours NUMERIC(4,2),
  mood TEXT,
  is_training_day BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, log_date)
);

-- 12. Meals
CREATE TABLE IF NOT EXISTS meals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_log_id UUID NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner', 'snack', 'iftar', 'suhoor')),
  title_ar TEXT NOT NULL,
  title_en TEXT,
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'restaurant', 'ai_optimizer', 'recipe', 'camera', 'voice', 'barcode', 'planner')),
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE SET NULL,
  menu_item_id UUID REFERENCES menu_items(id) ON DELETE SET NULL,
  cost_sar NUMERIC(7,2),
  total_calories NUMERIC(7,2),
  total_protein_g NUMERIC(6,2),
  total_carbs_g NUMERIC(6,2),
  total_fat_g NUMERIC(6,2),
  total_fiber_g NUMERIC(6,2),
  total_sugars_g NUMERIC(6,2),
  total_sodium_mg NUMERIC(7,2),
  reliability_status TEXT NOT NULL DEFAULT 'calculated_verified',
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. MealIngredients
CREATE TABLE IF NOT EXISTS meal_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meal_id UUID NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_id UUID REFERENCES foods(id) ON DELETE SET NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  quantity NUMERIC(8,2) NOT NULL,
  unit_code TEXT NOT NULL,
  grams_calculated NUMERIC(8,2) NOT NULL,
  cooking_state TEXT NOT NULL DEFAULT 'as_sold',
  calories NUMERIC(7,2),
  protein_g NUMERIC(6,2),
  carbs_g NUMERIC(6,2),
  fat_g NUMERIC(6,2),
  fiber_g NUMERIC(6,2),
  sugars_g NUMERIC(6,2),
  sodium_mg NUMERIC(7,2),
  reliability_status TEXT NOT NULL DEFAULT 'official_verified'
);

-- 14. Recipes (custom + family pot splitter + saved AI meals)
CREATE TABLE IF NOT EXISTS recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT,
  description_ar TEXT,
  prep_minutes INTEGER DEFAULT 15,
  servings NUMERIC(5,2) NOT NULL DEFAULT 1,
  total_cooked_weight_g NUMERIC(8,2),
  ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  steps_ar JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_calories NUMERIC(7,2),
  total_protein_g NUMERIC(6,2),
  total_carbs_g NUMERIC(6,2),
  total_fat_g NUMERIC(6,2),
  cost_sar NUMERIC(7,2),
  is_family_pot BOOLEAN NOT NULL DEFAULT FALSE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Pantry («ثلاجتي»)
CREATE TABLE IF NOT EXISTS pantry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_id UUID REFERENCES foods(id) ON DELETE SET NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  quantity_g NUMERIC(8,2) NOT NULL CHECK (quantity_g >= 0),
  unit_display TEXT NOT NULL DEFAULT 'جرام',
  cooking_state TEXT NOT NULL DEFAULT 'raw',
  expiry_date DATE,
  added_via TEXT NOT NULL DEFAULT 'manual' CHECK (added_via IN ('manual', 'camera', 'barcode', 'voice', 'receipt')),
  estimated_cost_sar NUMERIC(7,2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. ShoppingLists
CREATE TABLE IF NOT EXISTS shopping_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  food_id UUID REFERENCES foods(id) ON DELETE SET NULL,
  quantity_label TEXT NOT NULL,
  estimated_cost_sar NUMERIC(7,2),
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'pantry' CHECK (source IN ('pantry', 'planner', 'manual')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. WeightLogs
CREATE TABLE IF NOT EXISTS weight_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  weight_kg NUMERIC(5,2) NOT NULL,
  waist_cm NUMERIC(5,1),
  chest_cm NUMERIC(5,1),
  hip_cm NUMERIC(5,1),
  body_fat_pct NUMERIC(4,1),
  photo_storage_path TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. WaterLogs
CREATE TABLE IF NOT EXISTS water_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  amount_ml INTEGER NOT NULL CHECK (amount_ml > 0),
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. ActivityLogs
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  activity_name_ar TEXT NOT NULL,
  activity_name_en TEXT,
  duration_min INTEGER NOT NULL CHECK (duration_min > 0),
  calories_burned NUMERIC(7,1) NOT NULL CHECK (calories_burned >= 0),
  steps_added INTEGER DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual',
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. Favorites
CREATE TABLE IF NOT EXISTS favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('food', 'menu_item', 'restaurant', 'recipe')),
  entity_id UUID NOT NULL,
  label_ar TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. AIConversations
CREATE TABLE IF NOT EXISTS ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK (feature IN ('what_to_eat', 'what_to_order', 'voice_log', 'camera_vision', 'ocr', 'planner')),
  prompt_text TEXT NOT NULL,
  response_json JSONB NOT NULL,
  model_used TEXT NOT NULL DEFAULT 'deterministic-engine',
  estimated_cost_usd NUMERIC(8,5) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. DataCorrections (user menu uploads, missing restaurants, nutrition reports)
CREATE TABLE IF NOT EXISTS data_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('restaurant', 'menu_item', 'food', 'menu_photo')),
  entity_id UUID,
  submitted_name TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- 23. AdminLogs
CREATE TABLE IF NOT EXISTS admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auxiliary: MealPlans & AppSettings
CREATE TABLE IF NOT EXISTS meal_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  span_type TEXT NOT NULL DEFAULT 'weekly' CHECK (span_type IN ('daily', 'weekly', 'monthly')),
  start_date DATE NOT NULL,
  plan_json JSONB NOT NULL,
  shopping_list_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_foods_name_ar ON foods(name_ar);
CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
CREATE INDEX IF NOT EXISTS idx_restaurants_city_cat ON restaurants(city, category);
CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant ON menu_items(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_logs(user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_meals_user_log ON meals(user_id, daily_log_id);
CREATE INDEX IF NOT EXISTS idx_pantry_user_expiry ON pantry(user_id, expiry_date);

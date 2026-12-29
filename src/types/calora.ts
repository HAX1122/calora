export type Locale = "ar" | "en";
export type ThemeMode = "dark" | "light";
export type UserRole = "user" | "admin" | "moderator";

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type GoalType =
  | "fat_loss"
  | "weight_gain"
  | "muscle_gain"
  | "maintain"
  | "healthy_habits"
  | "recomposition";

export type ReliabilityStatus =
  | "official_verified"
  | "calculated_verified"
  | "estimated"
  | "unavailable";

export type UnitCode =
  | "g"
  | "kg"
  | "ml"
  | "l"
  | "piece"
  | "slice"
  | "cup"
  | "tbsp"
  | "tsp"
  | "serving"
  | "half_serving"
  | "quarter_serving";

export type CookingState = "raw" | "cooked" | "grilled" | "fried" | "baked" | "boiled" | "as_sold";

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack" | "iftar" | "suhoor";

export type RestaurantCategory =
  | "global"
  | "local"
  | "burger"
  | "broast"
  | "shawarma"
  | "popular"
  | "mandi_kabsa"
  | "healthy"
  | "asian"
  | "pizza"
  | "cafe"
  | "juice"
  | "bakery_sweets"
  | "cloud_kitchen";

export interface NullableMacros {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  fiber_g: number | null;
  sugars_g: number | null;
  sodium_mg: number | null;
  vitamin_d_mcg?: number | null;
  calcium_mg?: number | null;
  iron_mg?: number | null;
  potassium_mg?: number | null;
  vitamin_c_mg?: number | null;
}

export interface FoodPortion {
  id: string;
  food_id: string;
  unit_code: UnitCode;
  label_ar: string;
  label_en: string;
  gram_weight: number;
}

export interface FoodRecord {
  id: string;
  external_id: string | null;
  barcode: string | null;
  source_id: string | null;
  source_name_ar?: string;
  source_name_en?: string;
  name_ar: string;
  name_en: string;
  brand_ar: string | null;
  brand_en: string | null;
  category: string;
  image_url: string | null;
  basis_unit: "g" | "ml";
  cooking_state: CookingState;
  has_bone: boolean;
  edible_yield_ratio: number;
  cook_yield_factor: number;
  drained_yield_ratio: number;
  oil_absorption_ratio: number;
  calories_per_100: number | null;
  protein_per_100: number | null;
  fat_per_100: number | null;
  saturated_fat_per_100: number | null;
  carbs_per_100: number | null;
  sugars_per_100: number | null;
  fiber_per_100: number | null;
  sodium_mg_per_100: number | null;
  vitamin_d_mcg_per_100: number | null;
  calcium_mg_per_100: number | null;
  iron_mg_per_100: number | null;
  potassium_mg_per_100: number | null;
  vitamin_c_mg_per_100: number | null;
  default_serving_g: number;
  default_serving_label_ar: string;
  default_serving_label_en: string;
  allergens: string[];
  price_sar_per_kg: number | null;
  satiety_index: number;
  reliability_status: ReliabilityStatus;
  source_reference: string | null;
  last_verified_at: string;
  portions?: FoodPortion[];
}

export interface UserSession {
  id: string;
  email: string;
  role: UserRole;
  locale: Locale;
  theme: ThemeMode;
  ramadan_mode: boolean;
  consent_location: boolean;
  consent_ai_vision: boolean;
  consent_health_sync: boolean;
}

export interface UserProfile {
  user_id: string;
  full_name: string;
  age: number | null;
  sex: "male" | "female" | "unspecified" | null;
  height_cm: number | null;
  current_weight_kg: number | null;
  target_weight_kg: number | null;
  body_fat_pct: number | null;
  activity_level: ActivityLevel;
  workout_days_per_week: number;
  goal_type: GoalType;
  favorite_foods: string[];
  disliked_foods: string[];
  allergies: string[];
  diet_preference: string;
  daily_budget_sar: number;
  meals_per_day: number;
  is_pregnant: boolean;
  is_breastfeeding: boolean;
  health_conditions: string[];
  city: string;
  onboarding_completed: boolean;
}

export interface NutritionGoal {
  id: string;
  user_id: string;
  bmr: number;
  tdee: number;
  bmi: number | null;
  calories_target: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  water_ml: number;
  steps_target: number;
  formula_used: string;
  formula_source: string;
  safety_notes: string[];
  is_manual_override: boolean;
  is_active: boolean;
}

export interface RestaurantBranch {
  id: string;
  restaurant_id: string;
  name_ar: string;
  name_en: string;
  district_ar: string;
  district_en: string;
  address_ar: string;
  address_en: string;
  lat: number;
  lng: number;
  phone: string | null;
  opening_hours: string | null;
  is_active: boolean;
}

export interface MenuOption {
  id: string;
  menu_item_id: string;
  option_group: "size" | "sauce" | "remove_ingredient" | "drink" | "fries" | "addon";
  name_ar: string;
  name_en: string;
  price_delta_sar: number;
  calories_delta: number;
  protein_delta: number;
  carbs_delta: number;
  fat_delta: number;
  is_default: boolean;
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  restaurant_name_ar?: string;
  restaurant_name_en?: string;
  restaurant_category?: RestaurantCategory;
  category_ar: string;
  category_en: string;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  image_url: string | null;
  price_sar: number | null;
  serving_size_g: number | null;
  piece_count: number | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  fiber_g: number | null;
  sugars_g: number | null;
  sodium_mg: number | null;
  satiety_score: number;
  allergens: string[];
  data_source: string;
  reliability_status: ReliabilityStatus;
  last_verified_at: string;
  options?: MenuOption[];
}

export interface Restaurant {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  category: RestaurantCategory;
  logo_url: string | null;
  cover_image_url: string | null;
  description_ar: string | null;
  description_en: string | null;
  city: string;
  price_tier: number;
  website_url: string | null;
  google_place_id: string | null;
  data_source: string;
  reliability_status: ReliabilityStatus;
  has_complete_menu: boolean;
  last_verified_at: string;
  branches?: RestaurantBranch[];
  menu_items?: MenuItem[];
  distance_km?: number | null;
}

export interface MealIngredientRecord {
  id: string;
  meal_id: string;
  food_id: string | null;
  name_ar: string;
  name_en: string | null;
  quantity: number;
  unit_code: UnitCode;
  grams_calculated: number;
  cooking_state: CookingState;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  sugars_g: number | null;
  sodium_mg: number | null;
  reliability_status: ReliabilityStatus;
}

export interface MealRecord {
  id: string;
  daily_log_id: string;
  user_id: string;
  meal_slot: MealSlot;
  title_ar: string;
  title_en: string | null;
  source_type: string;
  restaurant_id: string | null;
  menu_item_id: string | null;
  cost_sar: number | null;
  total_calories: number | null;
  total_protein_g: number | null;
  total_carbs_g: number | null;
  total_fat_g: number | null;
  total_fiber_g: number | null;
  total_sugars_g: number | null;
  total_sodium_mg: number | null;
  reliability_status: ReliabilityStatus;
  logged_at: string;
  ingredients?: MealIngredientRecord[];
}

-- ============================================================================
-- Calora — Row Level Security (RLS) Policies for Supabase PostgreSQL
-- ============================================================================

-- Helper function checking admin role
CREATE OR REPLACE FUNCTION is_calora_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable RLS across all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE nutrition_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_portions ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pantry ENABLE ROW LEVEL SECURITY;
ALTER TABLE shopping_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE weight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE water_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Public read-only catalog tables (writable only by admins)
CREATE POLICY "catalog_read_food_sources" ON food_sources FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_food_sources" ON food_sources FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_foods" ON foods FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_foods" ON foods FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_food_portions" ON food_portions FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_food_portions" ON food_portions FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_restaurants" ON restaurants FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_restaurants" ON restaurants FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_branches" ON restaurant_branches FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_branches" ON restaurant_branches FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_menu_items" ON menu_items FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_menu_items" ON menu_items FOR ALL USING (is_calora_admin());

CREATE POLICY "catalog_read_menu_options" ON menu_options FOR SELECT USING (TRUE);
CREATE POLICY "catalog_admin_menu_options" ON menu_options FOR ALL USING (is_calora_admin());

-- User-owned private data policies
CREATE POLICY "users_self_access" ON users FOR SELECT USING (id = auth.uid() OR is_calora_admin());
CREATE POLICY "users_self_update" ON users FOR UPDATE USING (id = auth.uid() OR is_calora_admin());

CREATE POLICY "profiles_owner" ON profiles FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "goals_owner" ON nutrition_goals FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "daily_logs_owner" ON daily_logs FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "meals_owner" ON meals FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "meal_ingredients_owner" ON meal_ingredients FOR ALL USING (
  EXISTS (SELECT 1 FROM meals m WHERE m.id = meal_ingredients.meal_id AND (m.user_id = auth.uid() OR is_calora_admin()))
);
CREATE POLICY "recipes_owner_or_public" ON recipes FOR SELECT USING (user_id = auth.uid() OR is_public = TRUE OR is_calora_admin());
CREATE POLICY "recipes_owner_write" ON recipes FOR INSERT WITH CHECK (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "recipes_owner_update" ON recipes FOR UPDATE USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "recipes_owner_delete" ON recipes FOR DELETE USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "pantry_owner" ON pantry FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "shopping_owner" ON shopping_lists FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "weight_owner" ON weight_logs FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "water_owner" ON water_logs FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "activity_owner" ON activity_logs FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "favorites_owner" ON favorites FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "ai_conversations_owner" ON ai_conversations FOR ALL USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "meal_plans_owner" ON meal_plans FOR ALL USING (user_id = auth.uid() OR is_calora_admin());

-- User data corrections: users can submit and view their own; admins review all
CREATE POLICY "corrections_submit" ON data_corrections FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "corrections_read" ON data_corrections FOR SELECT USING (user_id = auth.uid() OR is_calora_admin());
CREATE POLICY "corrections_admin_update" ON data_corrections FOR UPDATE USING (is_calora_admin());

-- Admin-only logs & app settings
CREATE POLICY "admin_logs_admin_only" ON admin_logs FOR ALL USING (is_calora_admin());
CREATE POLICY "app_settings_read" ON app_settings FOR SELECT USING (TRUE);
CREATE POLICY "app_settings_admin_write" ON app_settings FOR ALL USING (is_calora_admin());

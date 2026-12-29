import { describe, expect, it } from "vitest";
import {
  aggregateCompositeMeal,
  calcNutrientFrom100g,
  calculateFamilyPotServing,
  calculateFoodNutrition,
  resolveUnitToGrams,
} from "../src/lib/nutrition/calculator";
import { calculateNutritionGoals } from "../src/lib/nutrition/goals";
import { generateOptimizedMeals } from "../src/lib/optimizer/meal-optimizer";
import { parseArabicMealText, parseRestaurantAssistantQuery } from "../src/lib/ai/parser";
import { SEED_FOODS } from "../src/lib/db/seed-data";
import type { FoodRecord } from "../src/types/calora";

function toFoodRecord(id: string): FoodRecord {
  const f = SEED_FOODS.find((x) => x.id === id);
  if (!f) throw new Error(`Seed food not found: ${id}`);
  return {
    ...f,
    last_verified_at: new Date().toISOString(),
    portions: f.portions.map((p, idx) => ({
      id: `p-${idx}`,
      food_id: f.id,
      ...p,
    })),
  };
}

describe("1. Precision Nutrition Formula & Unit Conversions", () => {
  it("calculates exact nutrients from per-100g formula and preserves NULL for missing nutrients", () => {
    expect(calcNutrientFrom100g(180, 165)).toBe(297);
    expect(calcNutrientFrom100g(150, 31.0)).toBe(46.5);
    // Critical rule: missing data MUST stay null, NEVER 0
    expect(calcNutrientFrom100g(150, null)).toBeNull();
    expect(calcNutrientFrom100g(150, undefined)).toBeNull();
  });

  it("converts food-specific units accurately (slices, cups, pieces, kg, half/quarter servings)", () => {
    const toast = toFoodRecord("food-toast-wholewheat");
    const riceCooked = toFoodRecord("food-white-rice-cooked");
    const oil = toFoodRecord("food-olive-oil");

    expect(resolveUnitToGrams(toast, 3, "slice")).toBe(84); // 3 * 28g
    expect(resolveUnitToGrams(riceCooked, 1, "cup")).toBe(158); // food-specific cooked cup
    expect(resolveUnitToGrams(oil, 2, "tbsp")).toBe(27); // 2 * 13.5g
    expect(resolveUnitToGrams(riceCooked, 0.5, "kg")).toBe(500);
    expect(resolveUnitToGrams(riceCooked, 1, "half_serving")).toBe(75);
    expect(resolveUnitToGrams(riceCooked, 1, "quarter_serving")).toBe(37.5);
  });

  it("distinguishes raw vs cooked weight, bone-in yield, undrained tuna, and oil absorption", () => {
    // Raw white rice (365 kcal/100g raw, yield 2.8x). User weighs 280g cooked -> equals 100g raw -> 365 kcal!
    const rawRice = toFoodRecord("food-white-rice-raw");
    const riceRes = calculateFoodNutrition(rawRice, 280, "g", { weighedState: "cooked" });
    expect(riceRes.effectiveEdibleGrams).toBe(100);
    expect(riceRes.macros.calories).toBe(365);

    // Bone-in fried chicken (edible yield 0.72): 100g weighed with bone -> 72g edible
    const friedChicken = toFoodRecord("food-chicken-fried-bonein");
    const boneRes = calculateFoodNutrition(friedChicken, 100, "g", { weighedWithBone: true });
    expect(boneRes.effectiveEdibleGrams).toBe(72);
    expect(boneRes.macros.calories).toBe(187.2);

    // Canned tuna weighed before draining (drained yield 0.72)
    const tuna = toFoodRecord("food-tuna-water-drained");
    const tunaRes = calculateFoodNutrition(tuna, 185, "g", { weighedUndrained: true });
    expect(tunaRes.effectiveEdibleGrams).toBe(133.2);

    // Olive oil used in pan (13.5g = 1 tbsp) with 60% actually absorbed
    const oil = toFoodRecord("food-olive-oil");
    const oilRes = calculateFoodNutrition(oil, 1, "tbsp", { oilAbsorptionOverride: 0.6 });
    expect(oilRes.effectiveEdibleGrams).toBe(8.1);
    expect(oilRes.macros.calories).toBe(71.6);
  });
});

describe("2. Composite Meals, Family Pot Splitter & Missing Data Propagation", () => {
  it("calculates composite meal and preserves missing fields accurately", () => {
    const eggs = calculateFoodNutrition(toFoodRecord("food-egg-boiled"), 2, "piece"); // 100g = 155 kcal
    const tamees = calculateFoodNutrition(toFoodRecord("food-tamees-bread"), 75, "g"); // 221.3 kcal, vitamin D is null

    expect(tamees.macros.vitamin_d_mcg).toBeNull();
    expect(tamees.missingNutrients).toContain("vitamin_d_mcg");

    const meal = aggregateCompositeMeal([eggs, tamees]);
    expect(meal.totals.calories).toBe(376.3);
    expect(meal.partialMissingFields).toContain("vitamin_d_mcg");
    expect(meal.reliability).toBe("estimated"); // weakest link (tamees is estimated)
  });

  it("splits a weighed cooked family pot accurately per serving", () => {
    const chicken = calculateFoodNutrition(toFoodRecord("food-chicken-breast-raw"), 500, "g"); // 600 kcal
    const rice = calculateFoodNutrition(toFoodRecord("food-white-rice-raw"), 300, "g"); // 1095 kcal
    // Total pot = 1695 kcal. Final cooked pot weighs 1200g; user eats 300g (25%) -> 423.8 kcal
    const pot = calculateFamilyPotServing([chicken, rice], 1200, 300);
    expect(pot.wholePot.calories).toBe(1695);
    expect(pot.servingRatio).toBe(0.25);
    expect(pot.perServing.calories).toBe(423.8);
  });
});

describe("3. AI Constraint Optimizer («وش آكل؟»)", () => {
  const chicken = toFoodRecord("food-chicken-breast-grilled");
  const rice = toFoodRecord("food-white-rice-cooked");
  const yogurt = toFoodRecord("food-greek-yogurt-lowfat");
  const potato = toFoodRecord("food-potato-baked");

  it("generates 3 high-protein satiating recipes strictly within 500 kcal", () => {
    const res = generateOptimizedMeals({
      targetCalories: 500,
      targetProteinG: 45,
      ingredients: [
        { food: chicken, maxAvailableG: 300 },
        { food: rice, maxAvailableG: 300 },
        { food: yogurt, maxAvailableG: 300 },
        { food: potato, maxAvailableG: 300 },
      ],
      modifiers: { boostProtein: true, higherSatiety: true },
    });

    expect(res.feasible).toBe(true);
    expect(res.recipes.length).toBe(3);

    for (const r of res.recipes) {
      expect(r.total_calories).toBeLessThanOrEqual(500);
      expect(r.total_calories).toBeGreaterThan(300);
      expect(r.total_protein_g).toBeGreaterThanOrEqual(30);
      expect(r.remaining_calories_after).toBeGreaterThanOrEqual(0);
    }
  });

  it("NEVER exceeds available pantry ingredient stock grams", () => {
    const res = generateOptimizedMeals({
      targetCalories: 500,
      targetProteinG: 50,
      ingredients: [
        { food: chicken, maxAvailableG: 80 }, // strict low stock!
        { food: rice, maxAvailableG: 100 },
        { food: yogurt, maxAvailableG: 120 },
        { food: potato, maxAvailableG: 150 },
      ],
    });

    expect(res.feasible).toBe(true);
    for (const r of res.recipes) {
      for (const line of r.ingredients) {
        if (line.max_available_g !== null) {
          expect(line.grams).toBeLessThanOrEqual(line.max_available_g);
        }
      }
      expect(r.total_calories).toBeLessThanOrEqual(500);
    }
  });

  it("excludes allergens strictly and rebalances when user locks an ingredient weight", () => {
    const res = generateOptimizedMeals({
      targetCalories: 500,
      ingredients: [
        { food: chicken, maxAvailableG: 300 },
        { food: rice, maxAvailableG: 300 },
        { food: yogurt, maxAvailableG: 300 }, // contains dairy!
        { food: potato, maxAvailableG: 300 },
      ],
      allergies: ["dairy"],
      modifiers: { lockedWeights: { [chicken.id]: 200 } }, // 200g grilled chicken = 330 kcal locked
    });

    expect(res.excluded_allergen_foods.length).toBe(1);
    expect(res.feasible).toBe(true);
    const first = res.recipes[0];
    expect(first.ingredients.some((i) => i.food_id === yogurt.id)).toBe(false);
    expect(first.ingredients.find((i) => i.food_id === chicken.id)?.grams).toBe(200);
    expect(first.total_calories).toBeLessThanOrEqual(500);
  });
});

describe("4. Goal Calculations, Clinical Guardrails & Saudi Dialect Parser", () => {
  it("protects minors (<18) and pregnant users from dangerous calorie deficits", () => {
    const minor = calculateNutritionGoals({
      age: 16,
      sex: "female",
      height_cm: 160,
      current_weight_kg: 52,
      activity_level: "sedentary",
      workout_days_per_week: 1,
      goal_type: "fat_loss",
    });
    expect(minor.guardrail_triggered).toBe(true);
    expect(minor.bmi).toBeNull();
    expect(minor.calories_target).toBeGreaterThanOrEqual(1200);

    const pregnant = calculateNutritionGoals({
      age: 29,
      sex: "female",
      height_cm: 163,
      current_weight_kg: 66,
      activity_level: "light",
      workout_days_per_week: 2,
      goal_type: "fat_loss",
      is_pregnant: true,
    });
    expect(pregnant.guardrail_triggered).toBe(true);
    expect(pregnant.bmi).toBeNull();
    expect(pregnant.calories_target).toBeGreaterThanOrEqual(pregnant.tdee - 10);
  });

  it("parses Saudi conversational meal logging and restaurant queries accurately", () => {
    const catalog = SEED_FOODS.map((f) => toFoodRecord(f.id));
    const parsed = parseArabicMealText("أكلت بيضتين وثلاث شرائح توست وشربت كوب حليب", catalog);
    expect(parsed.length).toBe(3);
    expect(parsed[0].quantity).toBe(2);
    expect(parsed[1].quantity).toBe(3);
    expect(parsed[1].unitCode).toBe("slice");
    expect(parsed[2].unitCode).toBe("cup");

    const restQuery = parseRestaurantAssistantQuery(
      "معي 30 ريال وباقي لي 600 سعرة وأحتاج 40 جرام بروتين وأبي مطعم قريب مني"
    );
    expect(restQuery.budgetSar).toBe(30);
    expect(restQuery.maxCalories).toBe(600);
    expect(restQuery.minProteinG).toBe(40);
    expect(restQuery.preferNearest).toBe(true);
  });
});

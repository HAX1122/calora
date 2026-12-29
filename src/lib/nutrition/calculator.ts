import type {
  CookingState,
  FoodPortion,
  FoodRecord,
  NullableMacros,
  ReliabilityStatus,
  UnitCode,
} from "@/types/calora";

export interface CalculationOptions {
  /** Override cooking state if user weighed food in a different state than DB record */
  weighedState?: CookingState;
  /** True if user weighed bone-in food and wants edible portion calculated */
  weighedWithBone?: boolean;
  /** True if user weighed canned food before draining liquid */
  weighedUndrained?: boolean;
  /** Fraction of cooking oil actually absorbed (0..1, e.g. 0.6 for pan-searing, 1.0 for dressing) */
  oilAbsorptionOverride?: number;
}

export interface CalculatedFoodResult {
  gramsRawInput: number;
  effectiveEdibleGrams: number;
  macros: NullableMacros;
  missingNutrients: string[];
  reliability: ReliabilityStatus;
  formulaNote: string;
}

const RELIABILITY_RANK: Record<ReliabilityStatus, number> = {
  official_verified: 4,
  calculated_verified: 3,
  estimated: 2,
  unavailable: 1,
};

export function weakestReliability(statuses: ReliabilityStatus[]): ReliabilityStatus {
  if (statuses.length === 0) return "unavailable";
  return statuses.reduce((weakest, curr) =>
    RELIABILITY_RANK[curr] < RELIABILITY_RANK[weakest] ? curr : weakest
  );
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Exact deterministic formula:
 * Nutrient = grams * nutrient_per_100 / 100
 * Strictly preserves null — missing data is NEVER coerced to 0.
 */
export function calcNutrientFrom100g(
  grams: number,
  per100: number | null | undefined
): number | null {
  if (per100 === null || per100 === undefined || Number.isNaN(per100)) {
    return null;
  }
  if (!Number.isFinite(grams) || grams < 0) {
    throw new Error(`Invalid gram weight: ${grams}`);
  }
  return round1((grams * per100) / 100);
}

/**
 * Converts user quantity + unit into grams using food-specific FoodPortions first.
 */
export function resolveUnitToGrams(
  food: Pick<FoodRecord, "default_serving_g" | "basis_unit" | "portions">,
  quantity: number,
  unitCode: UnitCode
): number {
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error(`Invalid quantity: ${quantity}`);
  }
  if (unitCode === "g" || unitCode === "ml") return round1(quantity);
  if (unitCode === "kg" || unitCode === "l") return round1(quantity * 1000);

  const portions: FoodPortion[] = food.portions || [];
  const exact = portions.find((p) => p.unit_code === unitCode);
  if (exact) {
    return round1(quantity * exact.gram_weight);
  }

  // Standard serving fractions derived from the food's specific serving size
  const servingG = food.default_serving_g || 100;
  if (unitCode === "serving") return round1(quantity * servingG);
  if (unitCode === "half_serving") return round1(quantity * servingG * 0.5);
  if (unitCode === "quarter_serving") return round1(quantity * servingG * 0.25);

  // Fallback household measures only when food-specific portion isn't stored
  const fallbackMap: Record<string, number> = {
    cup: food.basis_unit === "ml" ? 240 : 150,
    tbsp: 15,
    tsp: 5,
    piece: servingG,
    slice: Math.min(servingG, 30),
  };
  const unitWeight = fallbackMap[unitCode] ?? servingG;
  return round1(quantity * unitWeight);
}

/**
 * Calculates precise macros for a food item, respecting:
 * - Food-specific unit conversions
 * - Raw vs Cooked yield conversion
 * - Bone-in vs Boneless edible yield
 * - Undrained vs Drained weight
 * - Oil used vs Oil actually absorbed
 * - Strict NULL preservation for missing nutrients
 */
export function calculateFoodNutrition(
  food: FoodRecord,
  quantity: number,
  unitCode: UnitCode,
  options: CalculationOptions = {}
): CalculatedFoodResult {
  const inputGrams = resolveUnitToGrams(food, quantity, unitCode);
  let effectiveGrams = inputGrams;
  const notes: string[] = [];

  // 1. Bone-in adjustment: convert bone-in weight to edible flesh weight
  if ((options.weighedWithBone || food.has_bone) && food.edible_yield_ratio > 0 && food.edible_yield_ratio < 1) {
    effectiveGrams = effectiveGrams * food.edible_yield_ratio;
    notes.push(`نسبة الجزء القابل للأكل ${(food.edible_yield_ratio * 100).toFixed(0)}%`);
  }

  // 2. Undrained canned food adjustment
  if (options.weighedUndrained && food.drained_yield_ratio > 0 && food.drained_yield_ratio < 1) {
    effectiveGrams = effectiveGrams * food.drained_yield_ratio;
    notes.push(`بعد التصفية ${(food.drained_yield_ratio * 100).toFixed(0)}%`);
  }

  // 3. Raw vs Cooked conversion when weighed state differs from DB record state
  if (options.weighedState && options.weighedState !== food.cooking_state) {
    const isRecordRaw = food.cooking_state === "raw";
    const isWeighedCooked = ["cooked", "grilled", "baked", "boiled", "fried"].includes(
      options.weighedState
    );
    const isRecordCooked = ["cooked", "grilled", "baked", "boiled", "fried"].includes(
      food.cooking_state
    );
    const isWeighedRaw = options.weighedState === "raw";

    if (isRecordRaw && isWeighedCooked && food.cook_yield_factor > 0 && food.cook_yield_factor !== 1) {
      // Example: DB is raw rice (yield 2.8x). User weighed 280g cooked -> equals 100g raw basis.
      // Example: DB is raw chicken (yield 0.74x). User weighed 74g grilled -> equals 100g raw basis.
      effectiveGrams = effectiveGrams / food.cook_yield_factor;
      notes.push(`تحويل من مطبوخ إلى نيء (معامل ${food.cook_yield_factor})`);
    } else if (isRecordCooked && isWeighedRaw && food.cook_yield_factor > 0 && food.cook_yield_factor !== 1) {
      effectiveGrams = effectiveGrams * food.cook_yield_factor;
      notes.push(`تحويل من نيء إلى مطبوخ (معامل ${food.cook_yield_factor})`);
    }
  }

  // 4. Oil absorption adjustment (used vs actually consumed)
  const oilFactor =
    options.oilAbsorptionOverride !== undefined
      ? Math.max(0, Math.min(1, options.oilAbsorptionOverride))
      : food.oil_absorption_ratio;
  if (oilFactor < 1) {
    effectiveGrams = effectiveGrams * oilFactor;
    notes.push(`الزيت الممتص فعلياً ${(oilFactor * 100).toFixed(0)}%`);
  }

  effectiveGrams = round1(effectiveGrams);

  const macros: NullableMacros = {
    calories: calcNutrientFrom100g(effectiveGrams, food.calories_per_100),
    protein_g: calcNutrientFrom100g(effectiveGrams, food.protein_per_100),
    carbs_g: calcNutrientFrom100g(effectiveGrams, food.carbs_per_100),
    fat_g: calcNutrientFrom100g(effectiveGrams, food.fat_per_100),
    saturated_fat_g: calcNutrientFrom100g(effectiveGrams, food.saturated_fat_per_100),
    fiber_g: calcNutrientFrom100g(effectiveGrams, food.fiber_per_100),
    sugars_g: calcNutrientFrom100g(effectiveGrams, food.sugars_per_100),
    sodium_mg: calcNutrientFrom100g(effectiveGrams, food.sodium_mg_per_100),
    vitamin_d_mcg: calcNutrientFrom100g(effectiveGrams, food.vitamin_d_mcg_per_100),
    calcium_mg: calcNutrientFrom100g(effectiveGrams, food.calcium_mg_per_100),
    iron_mg: calcNutrientFrom100g(effectiveGrams, food.iron_mg_per_100),
    potassium_mg: calcNutrientFrom100g(effectiveGrams, food.potassium_mg_per_100),
    vitamin_c_mg: calcNutrientFrom100g(effectiveGrams, food.vitamin_c_mg_per_100),
  };

  const missingNutrients = (Object.keys(macros) as Array<keyof NullableMacros>).filter(
    (k) => macros[k] === null
  );

  const reliability: ReliabilityStatus =
    macros.calories === null ? "unavailable" : food.reliability_status;

  return {
    gramsRawInput: inputGrams,
    effectiveEdibleGrams: effectiveGrams,
    macros,
    missingNutrients,
    reliability,
    formulaNote:
      notes.length > 0
        ? `${effectiveGrams}g × القيمة/100g ÷ 100 (${notes.join(" • ")})`
        : `${effectiveGrams}g × القيمة/100g ÷ 100`,
  };
}

/**
 * Sums nullable nutrient fields across multiple items.
 * If EVERY item is null for a nutrient -> returns null (unavailable).
 * If SOME items are missing -> sums available values and records partialMissingFields.
 */
export function aggregateCompositeMeal(
  items: Array<{ macros: NullableMacros; reliability: ReliabilityStatus }>
): {
  totals: NullableMacros;
  partialMissingFields: string[];
  unavailableFields: string[];
  reliability: ReliabilityStatus;
} {
  const keys: Array<keyof NullableMacros> = [
    "calories",
    "protein_g",
    "carbs_g",
    "fat_g",
    "saturated_fat_g",
    "fiber_g",
    "sugars_g",
    "sodium_mg",
    "vitamin_d_mcg",
    "calcium_mg",
    "iron_mg",
    "potassium_mg",
    "vitamin_c_mg",
  ];

  const totals = {} as NullableMacros;
  const partialMissingFields: string[] = [];
  const unavailableFields: string[] = [];

  for (const key of keys) {
    let sum = 0;
    let presentCount = 0;
    let missingCount = 0;

    for (const item of items) {
      const v = item.macros[key];
      if (v === null || v === undefined) {
        missingCount++;
      } else {
        sum += v;
        presentCount++;
      }
    }

    if (presentCount === 0) {
      totals[key] = null;
      unavailableFields.push(key);
    } else {
      totals[key] = round1(sum);
      if (missingCount > 0) {
        partialMissingFields.push(key);
      }
    }
  }

  let reliability = weakestReliability(items.map((i) => i.reliability));
  if (items.length > 1 && reliability === "official_verified") {
    reliability = "calculated_verified";
  }
  if (partialMissingFields.includes("calories")) {
    reliability = "estimated";
  }
  if (unavailableFields.includes("calories")) {
    reliability = "unavailable";
  }

  return { totals, partialMissingFields, unavailableFields, reliability };
}

/**
 * Family Pot Recipe Splitter:
 * Cook an entire pot of ingredients, weigh the final cooked pot, and divide accurately by serving weight.
 */
export function calculateFamilyPotServing(
  potItems: Array<{ macros: NullableMacros; reliability: ReliabilityStatus }>,
  totalCookedPotWeightG: number,
  servingWeightG: number
): {
  wholePot: NullableMacros;
  perServing: NullableMacros;
  per100gCooked: NullableMacros;
  servingRatio: number;
  reliability: ReliabilityStatus;
} {
  if (totalCookedPotWeightG <= 0 || servingWeightG <= 0) {
    throw new Error("Cooked pot weight and serving weight must be positive numbers");
  }
  const agg = aggregateCompositeMeal(potItems);
  const ratio = servingWeightG / totalCookedPotWeightG;
  const ratio100 = 100 / totalCookedPotWeightG;

  const scale = (m: NullableMacros, f: number): NullableMacros => {
    const out = {} as NullableMacros;
    for (const k of Object.keys(m) as Array<keyof NullableMacros>) {
      const val = m[k];
      out[k] = val === null || val === undefined ? null : round1(val * f);
    }
    return out;
  };

  return {
    wholePot: agg.totals,
    perServing: scale(agg.totals, ratio),
    per100gCooked: scale(agg.totals, ratio100),
    servingRatio: Math.round(ratio * 1000) / 1000,
    reliability: agg.reliability,
  };
}

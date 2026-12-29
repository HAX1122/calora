import type { CookingState, FoodRecord, ReliabilityStatus } from "@/types/calora";
import { calcNutrientFrom100g, weakestReliability } from "@/lib/nutrition/calculator";

export interface AvailableIngredient {
  food: FoodRecord;
  /** Maximum available grams in user's kitchen/fridge (null = unlimited) */
  maxAvailableG: number | null;
  cookingState?: CookingState;
  isExpiringSoon?: boolean;
}

export interface OptimizerModifiers {
  boostProtein?: boolean;
  lowerFat?: boolean;
  higherSatiety?: boolean;
  noOil?: boolean;
  noCook?: boolean;
  lowerCost?: boolean;
  excludedFoodIds?: string[];
  /** Locked weights when user manually edits one ingredient so others auto-rebalance */
  lockedWeights?: Record<string, number>;
  variantOffset?: number;
}

export interface OptimizerRequest {
  targetCalories: number;
  targetProteinG?: number | null;
  targetCarbsG?: number | null;
  targetFatG?: number | null;
  ingredients: AvailableIngredient[];
  allergies?: string[];
  modifiers?: OptimizerModifiers;
}

export interface OptimizedIngredientLine {
  food_id: string;
  name_ar: string;
  name_en: string;
  grams: number;
  max_available_g: number | null;
  cooking_state: CookingState;
  weight_state_label_ar: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  estimated_cost_sar: number | null;
  reliability_status: ReliabilityStatus;
  is_expiring_soon: boolean;
}

export interface OptimizedRecipe {
  id: string;
  strategy: "high_protein_satiety" | "balanced_macros" | "quick_light_budget";
  title_ar: string;
  title_en: string;
  badge_ar: string;
  image_url: string;
  prep_minutes: number;
  ingredients: OptimizedIngredientLine[];
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  total_fiber_g: number | null;
  estimated_cost_sar: number | null;
  remaining_calories_after: number;
  satiety_score: number;
  reliability_status: ReliabilityStatus;
  steps_ar: string[];
  steps_en: string[];
}

export interface OptimizerResponse {
  feasible: boolean;
  reason_ar?: string;
  reason_en?: string;
  closest_suggestion_ar?: string;
  recipes: OptimizedRecipe[];
  excluded_allergen_foods: string[];
}

const COOK_REQUIRED_STATES: CookingState[] = ["raw"];
const OIL_PATTERN = /زيت|سمن|زبدة|oil|butter|ghee/i;

function stateLabelAr(state: CookingState): string {
  switch (state) {
    case "raw":
      return "وزن نيء (قبل الطبخ)";
    case "cooked":
      return "وزن مطبوخ (بعد الطبخ)";
    case "grilled":
      return "وزن مشوي (بعد الطبخ)";
    case "baked":
      return "وزن مشوي/مسلوق (بعد الطبخ)";
    case "boiled":
      return "وزن مسلوق (بعد الطبخ)";
    case "fried":
      return "وزن مقلي (بعد الطبخ)";
    default:
      return "وزن جاهز للأكل";
  }
}

function isProteinRich(f: FoodRecord): boolean {
  return (f.protein_per_100 ?? 0) >= 12 || f.category === "بروتين";
}

function isFatRich(f: FoodRecord): boolean {
  return (f.fat_per_100 ?? 0) >= 25 || OIL_PATTERN.test(f.name_ar) || OIL_PATTERN.test(f.name_en);
}

function roundToStep(val: number, step = 5): number {
  return Math.round(val / step) * step;
}

interface CandidateSlot {
  item: AvailableIngredient;
  minG: number;
  maxG: number;
  step: number;
  kcalPerG: number;
  proPerG: number;
  carbPerG: number;
  fatPerG: number;
  satietyPer100: number;
  costPerG: number;
  locked: boolean;
}

/**
 * Core Mathematical Constraint Optimizer:
 * Solves for ingredient gram weights w_i ∈ [minG_i, maxG_i] in practical increments (5g / 1g for oils)
 * strictly enforcing:
 *   1) Σ (w_i * kcalPerG_i) <= targetCalories (NEVER exceeds calorie budget)
 *   2) w_i <= maxAvailableG_i (NEVER exceeds available kitchen/fridge stock)
 *   3) Maximizes multi-objective utility (Protein priority, Calorie utilization, Satiety, Cost, Expiry priority)
 */
function solveConstrainedWeights(
  candidates: CandidateSlot[],
  targetCalories: number,
  targetProteinG: number,
  strategy: "high_protein_satiety" | "balanced_macros" | "quick_light_budget",
  modifiers: OptimizerModifiers
): { weights: number[]; totalCalories: number; totalProtein: number } {
  const n = candidates.length;
  const weights = candidates.map((c) => (c.locked ? c.minG : 0));

  const currentCalories = () =>
    weights.reduce((acc, w, i) => acc + w * candidates[i].kcalPerG, 0);
  const currentProtein = () =>
    weights.reduce((acc, w, i) => acc + w * candidates[i].proPerG, 0);
  const currentFat = () =>
    weights.reduce((acc, w, i) => acc + w * candidates[i].fatPerG, 0);

  // Initialize unlocked items with practical baseline portions if budget permits
  const order = candidates
    .map((c, idx) => ({ idx, c }))
    .sort((a, b) => {
      // Prioritize expiring items & protein anchors first
      const expDiff = Number(Boolean(b.c.item.isExpiringSoon)) - Number(Boolean(a.c.item.isExpiringSoon));
      if (expDiff !== 0) return expDiff;
      return b.c.proPerG - a.c.proPerG;
    });

  for (const { idx, c } of order) {
    if (c.locked) continue;
    const neededCal = c.minG * c.kcalPerG;
    if (currentCalories() + neededCal <= targetCalories + 0.01 && c.minG <= c.maxG) {
      weights[idx] = c.minG;
    }
  }

  // Objective function to maximize via deterministic coordinate ascent
  const scoreState = (ws: number[]): number => {
    let kcal = 0;
    let pro = 0;
    let fat = 0;
    let sat = 0;
    let cost = 0;
    let expiryUse = 0;
    let diversity = 0;

    for (let i = 0; i < n; i++) {
      const w = ws[i];
      if (w > 0) diversity += 1;
      const c = candidates[i];
      kcal += w * c.kcalPerG;
      pro += w * c.proPerG;
      fat += w * c.fatPerG;
      sat += (w / 100) * c.satietyPer100;
      cost += w * c.costPerG;
      if (c.item.isExpiringSoon) expiryUse += w / 100;
    }

    // Hard penalty for exceeding calorie budget
    if (kcal > targetCalories) {
      return -1_000_000 - (kcal - targetCalories) * 1000;
    }

    const calUtilization = kcal / Math.max(1, targetCalories);
    const proRatio = Math.min(1.25, pro / Math.max(15, targetProteinG));

    let wPro = strategy === "high_protein_satiety" ? 55 : strategy === "balanced_macros" ? 40 : 32;
    let wSat = strategy === "high_protein_satiety" ? 20 : strategy === "quick_light_budget" ? 16 : 12;
    let wCal = 34;
    let wFatPenalty = strategy === "quick_light_budget" ? 1.2 : 0.4;
    let wCostPenalty = strategy === "quick_light_budget" ? 2.5 : 0.3;

    if (modifiers.boostProtein) wPro += 35;
    if (modifiers.higherSatiety) wSat += 28;
    if (modifiers.lowerFat) wFatPenalty += 3.0;
    if (modifiers.lowerCost) wCostPenalty += 4.5;

    // Gentle balance penalty so one ingredient doesn't eat 100% of calories if multiple exist
    const maxSharePenalty =
      n > 1
        ? ws.reduce((p, w, i) => {
            const share = (w * candidates[i].kcalPerG) / Math.max(1, targetCalories);
            return share > 0.72 ? p + (share - 0.72) * 50 : p;
          }, 0)
        : 0;

    return (
      calUtilization * wCal +
      proRatio * wPro +
      sat * wSat +
      expiryUse * 8 +
      diversity * 6 -
      fat * wFatPenalty -
      cost * wCostPenalty -
      maxSharePenalty
    );
  };

  // Iterative coordinate ascent in discrete practical gram steps (guaranteed termination & strict constraints)
  for (let iter = 0; iter < 120; iter++) {
    let improved = false;
    let bestScore = scoreState(weights);
    let bestMove: { idx: number; nextW: number } | null = null;

    for (let i = 0; i < n; i++) {
      const c = candidates[i];
      if (c.locked) continue;

      const trySteps = [c.step, c.step * 2, -c.step];
      for (const delta of trySteps) {
        const nextW = weights[i] + delta;
        if (nextW < 0 || nextW > c.maxG) continue;
        if (nextW > 0 && nextW < c.minG) continue;

        // Check strict calorie cap before scoring
        const nextCal = currentCalories() + delta * c.kcalPerG;
        if (nextCal > targetCalories + 0.001) continue;

        // Check low-fat guard if modifier active
        if (modifiers.lowerFat && delta > 0 && isFatRich(c.item.food) && currentFat() > 14) {
          continue;
        }

        const trial = [...weights];
        trial[i] = nextW;
        const sc = scoreState(trial);
        if (sc > bestScore + 0.0001) {
          bestScore = sc;
          bestMove = { idx: i, nextW };
        }
      }
    }

    if (bestMove) {
      weights[bestMove.idx] = bestMove.nextW;
      improved = true;
    }
    if (!improved) break;
  }

  // Final safety pass: guarantee sum(calories) <= targetCalories and weights <= maxAvailable
  for (let i = 0; i < n; i++) {
    if (weights[i] > candidates[i].maxG) {
      weights[i] = Math.floor(candidates[i].maxG / candidates[i].step) * candidates[i].step;
    }
  }
  while (currentCalories() > targetCalories + 0.5) {
    // Trim highest calorie-density unlocked item first
    let trimIdx = -1;
    let highestDensity = -1;
    for (let i = 0; i < n; i++) {
      if (!candidates[i].locked && weights[i] >= candidates[i].step) {
        if (candidates[i].kcalPerG > highestDensity) {
          highestDensity = candidates[i].kcalPerG;
          trimIdx = i;
        }
      }
    }
    if (trimIdx === -1) break;
    weights[trimIdx] = Math.max(0, weights[trimIdx] - candidates[trimIdx].step);
  }

  return {
    weights,
    totalCalories: Math.round(currentCalories() * 10) / 10,
    totalProtein: Math.round(currentProtein() * 10) / 10,
  };
}

function buildPrepSteps(
  lines: OptimizedIngredientLine[],
  strategy: OptimizedRecipe["strategy"],
  noCook: boolean,
  noOil: boolean
): { ar: string[]; en: string[] } {
  const namesAr = lines.map((l) => `${l.grams} جم ${l.name_ar}`).join("، ");
  const namesEn = lines.map((l) => `${l.grams}g ${l.name_en}`).join(", ");

  if (noCook) {
    return {
      ar: [
        `جهّز المكونات بالميزان الغذائي: ${namesAr}.`,
        "قطّع المكونات الجاهزة وامزجها في وعاء عميق مع رشة ليمون وفلفل أسود وكمون.",
        "قدّم الوجبة باردة وطازجة فوراً بدون الحاجة لأي طبخ.",
      ],
      en: [
        `Weigh ingredients precisely: ${namesEn}.`,
        "Combine ready-to-eat items in a bowl with lemon juice, black pepper, and herbs.",
        "Serve immediately — zero cooking required.",
      ],
    };
  }

  const oilNoteAr = noOil
    ? "استخدم مقلاة غير لاصقة أو القلاية الهوائية بدون أي زيت مضاف."
    : "استخدم بخة خفيفة أو الكمية الموزونة بدقة فقط عند الطهي.";

  const styleStepAr =
    strategy === "high_protein_satiety"
      ? "اشوِ مصدر البروتين على حرارة عالية مع بهارات سعودية (كمون، بابريكا، ثوم بودرة) ورتبه فوق النشويات المشبعة والزبادي كصوص بارد."
      : strategy === "balanced_macros"
      ? "قسّم الطبق إلى نصف بروتين مشوي وربع نشويات وربع خضار/إضافات متوازنة لامتصاص مثالي وشبع مستقر."
      : "حضّر جميع المكونات في قدر أو قلاية واحدة خلال 10 دقائق لتقليل الوقت والدهون.";

  return {
    ar: [
      `زن كل مكون بدقة وفق حالته الموضحة: ${namesAr}.`,
      oilNoteAr,
      styleStepAr,
      "تأكد من الوزن النهائي قبل التقديم ثم أضف الوجبة ليومك بضغطة واحدة.",
    ],
    en: [
      `Weigh each ingredient according to its stated raw/cooked state: ${namesEn}.`,
      noOil
        ? "Cook in an air fryer or non-stick skillet with zero added oil."
        : "Cook using only the weighed oil amount or dry seasoning.",
      "Season with garlic powder, cumin, paprika, and lemon, then plate and log immediately.",
    ],
  };
}

export function generateOptimizedMeals(req: OptimizerRequest): OptimizerResponse {
  const modifiers = req.modifiers || {};
  const allergies = (req.allergies || []).map((a) => a.toLowerCase());
  const excludedIds = new Set(modifiers.excludedFoodIds || []);
  const excludedAllergenFoods: string[] = [];

  // 1. Filter safe & eligible ingredients
  const eligible: AvailableIngredient[] = [];
  for (const item of req.ingredients) {
    if (excludedIds.has(item.food.id)) continue;
    if (item.food.calories_per_100 === null || item.food.calories_per_100 <= 0) continue;

    // Exclude allergens strictly
    const foodAllergens = (item.food.allergens || []).map((a) => a.toLowerCase());
    const hitAllergen = foodAllergens.find((a) => allergies.includes(a));
    if (hitAllergen) {
      excludedAllergenFoods.push(item.food.name_ar);
      continue;
    }

    // Apply No-Oil filter
    if (modifiers.noOil && (OIL_PATTERN.test(item.food.name_ar) || OIL_PATTERN.test(item.food.name_en))) {
      continue;
    }

    // Apply No-Cook filter (skip raw meats/grains that need cooking)
    if (
      modifiers.noCook &&
      COOK_REQUIRED_STATES.includes(item.cookingState || item.food.cooking_state) &&
      !["خضروات", "فواكه", "دهون صحية", "ألبان"].includes(item.food.category)
    ) {
      continue;
    }

    // Skip zero-stock items
    if (item.maxAvailableG !== null && item.maxAvailableG < 5) continue;

    eligible.push(item);
  }

  if (req.targetCalories < 120) {
    return {
      feasible: false,
      reason_ar: `السعرات المتبقية (${Math.round(req.targetCalories)} سعرة) منخفضة جداً لتكوين وجبة مشبعة متكاملة.`,
      reason_en: `Remaining calories (${Math.round(req.targetCalories)} kcal) are too low for a full meal.`,
      closest_suggestion_ar: "يُفضل الاكتفاء بسناك خفيف مثل علبة زبادي يوناني صغير أو خضار طازجة أو تعديل هدف اليوم.",
      recipes: [],
      excluded_allergen_foods: excludedAllergenFoods,
    };
  }

  if (eligible.length === 0) {
    return {
      feasible: false,
      reason_ar: "لا توجد مكونات متاحة صالحة بعد استبعاد مسببات الحساسية أو القيود المحددة (مثل بدون طبخ/بدون زيت).",
      reason_en: "No eligible ingredients remain after applying allergy and dietary constraints.",
      closest_suggestion_ar: "أضف مكوناً بروتينياً أو نشوياً آخر، أو أزل أحد القيود (مثل بدون طبخ) للحصول على اقتراحات.",
      recipes: [],
      excluded_allergen_foods: excludedAllergenFoods,
    };
  }

  // Check maximum possible calories from all available pantry stock
  const maxPossibleCalories = eligible.reduce((acc, item) => {
    const cap = item.maxAvailableG ?? 500;
    return acc + (cap * (item.food.calories_per_100 ?? 0)) / 100;
  }, 0);

  const locked = modifiers.lockedWeights || {};
  const lockedCalories = eligible.reduce((acc, item) => {
    const lw = locked[item.food.id];
    if (lw === undefined) return acc;
    return acc + (lw * (item.food.calories_per_100 ?? 0)) / 100;
  }, 0);

  if (lockedCalories > req.targetCalories + 1) {
    return {
      feasible: false,
      reason_ar: `الوزن المحدد يدوياً (${Math.round(lockedCalories)} سعرة) يتجاوز السعرات المتبقية (${Math.round(req.targetCalories)} سعرة).`,
      reason_en: `Manually locked ingredient weight (${Math.round(lockedCalories)} kcal) exceeds your calorie budget (${Math.round(req.targetCalories)} kcal).`,
      closest_suggestion_ar: "خفّض وزن المكون المعدّل قليلاً ليتمكن النظام من إعادة موازنة بقية المكونات تلقائياً.",
      recipes: [],
      excluded_allergen_foods: excludedAllergenFoods,
    };
  }

  // Build 3 distinct recipe subsets (when >= 3 ingredients exist, vary combinations!)
  const proteins = eligible.filter((i) => isProteinRich(i.food));
  const carbsAndVeggies = eligible.filter((i) => !isProteinRich(i.food) && !isFatRich(i.food));
  const fats = eligible.filter((i) => isFatRich(i.food));
  const offset = modifiers.variantOffset || 0;

  const pickSubset = (
    strategy: OptimizedRecipe["strategy"],
    variantIdx: number
  ): AvailableIngredient[] => {
    // Always keep locked ingredients in the recipe
    const lockedItems = eligible.filter((i) => locked[i.food.id] !== undefined);
    const chosen = new Map<string, AvailableIngredient>();
    for (const l of lockedItems) chosen.set(l.food.id, l);

    if (eligible.length <= 4 && variantIdx === 0) {
      for (const e of eligible) chosen.set(e.food.id, e);
      return Array.from(chosen.values());
    }

    // Rotate selection to produce 3 genuinely distinct meals
    if (proteins.length > 0) {
      const pIdx = (variantIdx + offset) % proteins.length;
      chosen.set(proteins[pIdx].food.id, proteins[pIdx]);
      if (strategy === "high_protein_satiety" && proteins.length > 1) {
        const p2 = proteins[(pIdx + 1) % proteins.length];
        chosen.set(p2.food.id, p2);
      }
    }

    if (carbsAndVeggies.length > 0) {
      // Strategy 1 prefers highest satiety carbs (potato/yogurt/salad); Strategy 2 prefers rice/oats; Strategy 3 alternates
      const sortedCarbs = [...carbsAndVeggies].sort((a, b) => {
        if (strategy === "high_protein_satiety") {
          return (b.food.satiety_index || 1) - (a.food.satiety_index || 1);
        }
        if (strategy === "quick_light_budget") {
          return (a.food.price_sar_per_kg ?? 30) - (b.food.price_sar_per_kg ?? 30);
        }
        return (b.food.carbs_per_100 ?? 0) - (a.food.carbs_per_100 ?? 0);
      });

      const start = (variantIdx + offset) % sortedCarbs.length;
      chosen.set(sortedCarbs[start].food.id, sortedCarbs[start]);
      if (sortedCarbs.length > 1) {
        const second = sortedCarbs[(start + 1) % sortedCarbs.length];
        chosen.set(second.food.id, second);
      }
      // Include a 3rd low-cal companion like yogurt/salad if available
      if (sortedCarbs.length > 2 && strategy !== "quick_light_budget") {
        const third = sortedCarbs[(start + 2) % sortedCarbs.length];
        if ((third.food.calories_per_100 ?? 200) <= 95) {
          chosen.set(third.food.id, third);
        }
      }
    }

    if (!modifiers.lowerFat && !modifiers.noOil && fats.length > 0 && strategy === "balanced_macros") {
      chosen.set(fats[0].food.id, fats[0]);
    }

    // Fallback: ensure at least 2 items if available
    for (const e of eligible) {
      if (chosen.size >= Math.min(3, eligible.length)) break;
      chosen.set(e.food.id, e);
    }

    return Array.from(chosen.values());
  };

  const strategies: Array<{
    key: OptimizedRecipe["strategy"];
    titleAr: (mainProtein: string, mainCarb: string) => string;
    titleEn: (mainProtein: string, mainCarb: string) => string;
    badgeAr: string;
    prepMin: number;
  }> = [
    {
      key: "high_protein_satiety",
      titleAr: (p, c) => `وجبة الشبع العالي: ${p} مع ${c}`,
      titleEn: (p, c) => `High-Satiety Protein Bowl: ${p} & ${c}`,
      badgeAr: "أعلى بروتين وشبع",
      prepMin: modifiers.noCook ? 5 : 15,
    },
    {
      key: "balanced_macros",
      titleAr: (p, c) => `طبق متوازن: ${p} و${c} بصوص خفيف`,
      titleEn: (p, c) => `Balanced Macro Plate: ${p} & ${c}`,
      badgeAr: "توازن مثالي",
      prepMin: modifiers.noCook ? 6 : 18,
    },
    {
      key: "quick_light_budget",
      titleAr: (p, c) => `خيار خفيف واقتصادي: ${p} مع ${c}`,
      titleEn: (p, c) => `Light & Budget-Smart: ${p} & ${c}`,
      badgeAr: "خفيف واقتصادي",
      prepMin: modifiers.noCook ? 4 : 10,
    },
  ];

  const desiredProtein = req.targetProteinG ?? Math.round((req.targetCalories * 0.34) / 4);
  const recipes: OptimizedRecipe[] = [];

  for (let idx = 0; idx < strategies.length; idx++) {
    const strat = strategies[idx];
    const subset = pickSubset(strat.key, idx);

    const slots: CandidateSlot[] = subset.map((item) => {
      const f = item.food;
      const isOil = OIL_PATTERN.test(f.name_ar) || OIL_PATTERN.test(f.name_en);
      const isLocked = locked[f.id] !== undefined;
      const defaultMax = isOil ? 15 : isProteinRich(f) ? 260 : 280;
      const hardCap = item.maxAvailableG !== null ? Math.min(item.maxAvailableG, 600) : defaultMax;
      const minG = isLocked
        ? Math.min(locked[f.id], hardCap)
        : isOil
        ? Math.min(5, hardCap)
        : Math.min(40, hardCap);

      return {
        item,
        minG,
        maxG: isLocked ? minG : roundToStep(hardCap, isOil ? 1 : 5),
        step: isOil ? 1 : 5,
        kcalPerG: (f.calories_per_100 ?? 0) / 100,
        proPerG: (f.protein_per_100 ?? 0) / 100,
        carbPerG: (f.carbs_per_100 ?? 0) / 100,
        fatPerG: (f.fat_per_100 ?? 0) / 100,
        satietyPer100: f.satiety_index || 1.2,
        costPerG: (f.price_sar_per_kg ?? 20) / 1000,
        locked: isLocked,
      };
    });

    const solved = solveConstrainedWeights(
      slots,
      req.targetCalories,
      desiredProtein,
      strat.key,
      modifiers
    );

    const lines: OptimizedIngredientLine[] = [];
    for (let i = 0; i < slots.length; i++) {
      const w = solved.weights[i];
      if (w <= 0) continue;
      const f = slots[i].item.food;
      const cState = slots[i].item.cookingState || f.cooking_state;
      lines.push({
        food_id: f.id,
        name_ar: f.name_ar,
        name_en: f.name_en,
        grams: w,
        max_available_g: slots[i].item.maxAvailableG,
        cooking_state: cState,
        weight_state_label_ar: stateLabelAr(cState),
        calories: calcNutrientFrom100g(w, f.calories_per_100) ?? 0,
        protein_g: calcNutrientFrom100g(w, f.protein_per_100) ?? 0,
        carbs_g: calcNutrientFrom100g(w, f.carbs_per_100) ?? 0,
        fat_g: calcNutrientFrom100g(w, f.fat_per_100) ?? 0,
        fiber_g: calcNutrientFrom100g(w, f.fiber_per_100),
        estimated_cost_sar:
          f.price_sar_per_kg !== null ? Math.round(((w * f.price_sar_per_kg) / 1000) * 10) / 10 : null,
        reliability_status: f.reliability_status,
        is_expiring_soon: Boolean(slots[i].item.isExpiringSoon),
      });
    }

    if (lines.length === 0) continue;

    const totalCal = Math.round(lines.reduce((a, b) => a + b.calories, 0) * 10) / 10;
    const totalPro = Math.round(lines.reduce((a, b) => a + b.protein_g, 0) * 10) / 10;
    const totalCarb = Math.round(lines.reduce((a, b) => a + b.carbs_g, 0) * 10) / 10;
    const totalFat = Math.round(lines.reduce((a, b) => a + b.fat_g, 0) * 10) / 10;
    const fiberVals = lines.map((l) => l.fiber_g).filter((v): v is number => v !== null);
    const totalFiber =
      fiberVals.length > 0 ? Math.round(fiberVals.reduce((a, b) => a + b, 0) * 10) / 10 : null;
    const costVals = lines
      .map((l) => l.estimated_cost_sar)
      .filter((v): v is number => v !== null);
    const totalCost =
      costVals.length > 0 ? Math.round(costVals.reduce((a, b) => a + b, 0) * 10) / 10 : null;

    const sortedByPro = [...lines].sort((a, b) => b.protein_g - a.protein_g);
    const mainP = sortedByPro[0]?.name_ar.split("(")[0].trim() || "بروتين";
    const mainC =
      lines.find((l) => l.food_id !== sortedByPro[0]?.food_id)?.name_ar.split("(")[0].trim() ||
      "إضافات صحية";
    const mainPEn = sortedByPro[0]?.name_en.split("(")[0].trim() || "Protein";
    const mainCEn =
      lines.find((l) => l.food_id !== sortedByPro[0]?.food_id)?.name_en.split("(")[0].trim() ||
      "Sides";

    const steps = buildPrepSteps(lines, strat.key, Boolean(modifiers.noCook), Boolean(modifiers.noOil));
    const satScore =
      Math.round(
        (lines.reduce((acc, l) => {
          const food = subset.find((s) => s.food.id === l.food_id)?.food;
          return acc + (l.grams / 100) * (food?.satiety_index || 1.2);
        }, 0) /
          Math.max(1, totalCal / 250)) *
          10
      ) / 10;

    recipes.push({
      id: `opt-${strat.key}-${idx + 1}`,
      strategy: strat.key,
      title_ar: strat.titleAr(mainP, mainC),
      title_en: strat.titleEn(mainPEn, mainCEn),
      badge_ar: strat.badgeAr,
      image_url:
        subset[0]?.food.image_url ||
        "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80",
      prep_minutes: strat.prepMin,
      ingredients: lines,
      total_calories: totalCal,
      total_protein_g: totalPro,
      total_carbs_g: totalCarb,
      total_fat_g: totalFat,
      total_fiber_g: totalFiber,
      estimated_cost_sar: totalCost,
      remaining_calories_after: Math.round((req.targetCalories - totalCal) * 10) / 10,
      satiety_score: satScore,
      reliability_status:
        lines.length > 1
          ? weakestReliability(lines.map((l) => l.reliability_status)) === "official_verified"
            ? "calculated_verified"
            : weakestReliability(lines.map((l) => l.reliability_status))
          : lines[0].reliability_status,
      steps_ar: steps.ar,
      steps_en: steps.en,
    });
  }

  // Note if pantry stock was lower than target calories
  const stockLimited = maxPossibleCalories < req.targetCalories * 0.65;

  return {
    feasible: recipes.length > 0,
    reason_ar: stockLimited
      ? `الكميات المتوفرة في مخزونك لا تتجاوز ${Math.round(maxPossibleCalories)} سعرة — عرضنا أفضل توزيع ممكن دون تجاوز الكميات المتاحة.`
      : undefined,
    reason_en: stockLimited
      ? `Available stock totals at most ${Math.round(maxPossibleCalories)} kcal — showing the best feasible split within stock limits.`
      : undefined,
    recipes,
    excluded_allergen_foods: excludedAllergenFoods,
  };
}

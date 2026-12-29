import type { ActivityLevel, GoalType } from "@/types/calora";

export interface GoalInput {
  age: number;
  sex: "male" | "female" | "unspecified";
  height_cm: number;
  current_weight_kg: number;
  target_weight_kg?: number | null;
  body_fat_pct?: number | null;
  activity_level: ActivityLevel;
  workout_days_per_week: number;
  goal_type: GoalType;
  is_pregnant?: boolean;
  is_breastfeeding?: boolean;
  health_conditions?: string[];
}

export interface GoalCalculationResult {
  bmr: number;
  tdee: number;
  bmi: number | null;
  bmi_note_ar: string;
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
  guardrail_triggered: boolean;
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function calculateNutritionGoals(input: GoalInput): GoalCalculationResult {
  const safetyNotes: string[] = [];
  let guardrailTriggered = false;

  const isMinor = input.age < 18;
  const isPregnant = Boolean(input.is_pregnant);
  const isBreastfeeding = Boolean(input.is_breastfeeding);
  const conditions = (input.health_conditions || []).filter(Boolean);
  const hasClinicalCondition = conditions.length > 0;

  // 1. BMR Calculation (Katch-McArdle when valid body fat % is provided, else Mifflin-St Jeor 1990)
  let bmr: number;
  let formulaUsed: string;
  let formulaSource: string;

  if (
    input.body_fat_pct !== null &&
    input.body_fat_pct !== undefined &&
    input.body_fat_pct >= 5 &&
    input.body_fat_pct <= 60
  ) {
    const leanMassKg = input.current_weight_kg * (1 - input.body_fat_pct / 100);
    bmr = 370 + 21.6 * leanMassKg;
    formulaUsed = "Katch-McArdle (Lean Body Mass)";
    formulaSource =
      "McArdle WD, Katch FI, Katch VL — Exercise Physiology (using lean body mass); ISSN Protein Guidelines; EFSA Hydration";
  } else {
    const sexOffset = input.sex === "male" ? 5 : input.sex === "female" ? -161 : -78;
    bmr = 10 * input.current_weight_kg + 6.25 * input.height_cm - 5 * input.age + sexOffset;
    formulaUsed = "Mifflin-St Jeor (1990)";
    formulaSource =
      "Mifflin MD et al., Am J Clin Nutr 1990;51(2):241-247; IOM/DRI Macros; ISSN Protein; EFSA Water Intake";
  }

  bmr = Math.round(bmr);

  // 2. TDEE Calculation
  const multiplier = ACTIVITY_MULTIPLIERS[input.activity_level] || 1.55;
  const tdee = Math.round(bmr * multiplier);

  // 3. BMI Calculation (only when appropriate: adults, non-pregnant)
  let bmi: number | null = null;
  let bmiNoteAr = "مؤشر كتلة الجسم تقديري ولا يميز بين العضلات والدهون.";
  if (isMinor) {
    bmi = null;
    bmiNoteAr = "لا يُستخدم BMI البالغين للقاصرين دون 18 عاماً — يُرجى مراجعة مخططات النمو مع الطبيب.";
  } else if (isPregnant) {
    bmi = null;
    bmiNoteAr = "مؤشر كتلة الجسم غير مناسب للتقييم خلال فترة الحمل.";
  } else {
    const hMeters = input.height_cm / 100;
    bmi = Math.round((input.current_weight_kg / (hMeters * hMeters)) * 10) / 10;
  }

  // 4. Target Calories with strict clinical safety guardrails
  let delta = 0;
  let effectiveGoal = input.goal_type;

  if (isMinor) {
    guardrailTriggered = true;
    safetyNotes.push(
      "تنبيه سلامة (دون 18 عاماً): تم إيقاف أهداف العجز الحاد في السعرات لحماية النمو الطبيعي. نوصي بالتركيز على العادات الصحية ومراجعة طبيب أو أخصائي تغذية."
    );
    if (effectiveGoal === "fat_loss") {
      effectiveGoal = "healthy_habits";
    }
  }

  if (isPregnant) {
    guardrailTriggered = true;
    safetyNotes.push(
      "تنبيه سلامة (الحمل): لا يُنصح بخسارة الوزن أثناء الحمل. تم ضبط السعرات للمحافظة مع ضرورة المتابعة الطبية لتحديد الاحتياج حسب الثلث الحملي."
    );
    effectiveGoal = "maintain";
  }

  if (isBreastfeeding) {
    guardrailTriggered = true;
    safetyNotes.push(
      "تنبيه سلامة (الرضاعة): تتطلب الرضاعة طاقة إضافية (~300–500 سعرة). تجنبي العجز الحاد واستشيري أخصائي التغذية قبل أي خطة لإنقاص الوزن."
    );
    if (effectiveGoal === "fat_loss") {
      effectiveGoal = "healthy_habits";
    }
  }

  if (hasClinicalCondition) {
    guardrailTriggered = true;
    safetyNotes.push(
      `ملاحظة طبية (${conditions.join("، ")}): كالورا أداة متابعة غذائية عامة ولا يقدم خططاً علاجية تلقائية. يُرجى اعتماد أهدافك مع طبيبك المعالج.`
    );
  }

  switch (effectiveGoal) {
    case "fat_loss":
      // Safe moderate deficit: 18% of TDEE, capped at 550 kcal/day max
      delta = -Math.min(550, Math.round(tdee * 0.18));
      break;
    case "recomposition":
      delta = -Math.min(250, Math.round(tdee * 0.08));
      break;
    case "weight_gain":
      delta = Math.min(450, Math.round(tdee * 0.15));
      break;
    case "muscle_gain":
      delta = Math.min(320, Math.round(tdee * 0.11));
      break;
    case "maintain":
    case "healthy_habits":
    default:
      delta = 0;
      break;
  }

  let caloriesTarget = tdee + delta;

  // Lactation modest baseline cushion when maintaining
  if (isBreastfeeding && delta >= 0) {
    caloriesTarget += 330;
  }

  // Enforce safe clinical floor (1200 kcal female, 1500 kcal male, 1350 unspecified)
  const safeFloor = input.sex === "male" ? 1500 : input.sex === "female" ? 1200 : 1350;
  if (caloriesTarget < safeFloor) {
    caloriesTarget = safeFloor;
    guardrailTriggered = true;
    safetyNotes.push(
      `ضابط أمان: تم رفع السعرات للحد الأدنى الآمن (${safeFloor} سعرة/يوم) لتفادي نقص المغذيات وفقدان الكتلة العضلية.`
    );
  }

  // Round to nearest 10 kcal for clean daily UX
  caloriesTarget = Math.round(caloriesTarget / 10) * 10;

  // 5. Macros Distribution (Protein g/kg based on ISSN & goal, Fat >= 25% min for hormonal health, Carbs remainder)
  const refWeight =
    input.target_weight_kg && input.target_weight_kg < input.current_weight_kg
      ? Math.max(input.target_weight_kg, input.current_weight_kg * 0.85)
      : input.current_weight_kg;

  let proteinPerKg = 1.6;
  if (effectiveGoal === "muscle_gain" || effectiveGoal === "recomposition") proteinPerKg = 1.9;
  else if (effectiveGoal === "fat_loss") proteinPerKg = 1.85;
  else if (effectiveGoal === "healthy_habits" || effectiveGoal === "maintain") proteinPerKg = 1.5;

  // Guard against excessive protein if kidney disease reported
  if (conditions.some((c) => /كلى|kidney|renal/i.test(c))) {
    proteinPerKg = 0.9;
    safetyNotes.push("تم تخفيض نسبة البروتين المبدئية لوجود ملاحظة صحية متعلقة بالكلى — يُرجى مراجعة الطبيب.");
  }

  const proteinG = Math.round(Math.min((caloriesTarget * 0.36) / 4, refWeight * proteinPerKg));
  const fatCalories = Math.max(caloriesTarget * 0.25, Math.min(caloriesTarget * 0.3, refWeight * 0.85 * 9));
  const fatG = Math.round(fatCalories / 9);
  const remainingCarbsCal = Math.max(caloriesTarget * 0.2, caloriesTarget - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingCarbsCal / 4);

  // Fiber: 14g per 1000 kcal (IOM/DRI standard), clamped 22-45g
  const fiberG = Math.round(Math.max(22, Math.min(45, (caloriesTarget / 1000) * 14)));

  // Hydration: ~35 ml/kg + workout bonus (warm Saudi climate aware)
  const waterMl =
    Math.round((input.current_weight_kg * 35 + input.workout_days_per_week * 75) / 50) * 50;

  const stepsTarget =
    input.activity_level === "sedentary"
      ? 7000
      : input.activity_level === "light"
      ? 8000
      : input.activity_level === "moderate"
      ? 9500
      : 11000;

  if (safetyNotes.length === 0) {
    safetyNotes.push("الأهداف المحسوبة تقع ضمن النطاق الآمن والمستدام علمياً.");
  }

  return {
    bmr,
    tdee,
    bmi,
    bmi_note_ar: bmiNoteAr,
    calories_target: caloriesTarget,
    protein_g: proteinG,
    carbs_g: carbsG,
    fat_g: fatG,
    fiber_g: fiberG,
    water_ml: waterMl,
    steps_target: stepsTarget,
    formula_used: formulaUsed,
    formula_source: formulaSource,
    safety_notes: safetyNotes,
    guardrail_triggered: guardrailTriggered,
  };
}

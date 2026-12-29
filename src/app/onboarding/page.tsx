"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  ShieldAlert,
  CheckCircle2,
  Sliders,
  Info,
  Droplets,
  Flame,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { calculateNutritionGoals } from "@/lib/nutrition/goals";
import type { ActivityLevel, GoalType } from "@/types/calora";

const ALLERGY_OPTIONS = [
  { id: "dairy", ar: "الألبان", en: "Dairy" },
  { id: "gluten", ar: "الجلوتين / القمح", en: "Gluten" },
  { id: "eggs", ar: "البيض", en: "Eggs" },
  { id: "fish", ar: "الأسماك", en: "Fish" },
  { id: "shellfish", ar: "القشريات / الروبيان", en: "Shellfish" },
  { id: "tree_nuts", ar: "المكسرات", en: "Tree Nuts" },
  { id: "sesame", ar: "السمسم", en: "Sesame" },
  { id: "soy", ar: "الصويا", en: "Soy" },
  { id: "legumes", ar: "البقوليات", en: "Legumes" },
];

const HEALTH_OPTIONS = [
  { id: "السكري", ar: "السكري", en: "Diabetes" },
  { id: "ضغط الدم", ar: "ضغط الدم", en: "Hypertension" },
  { id: "أمراض الكلى", ar: "أمراض الكلى", en: "Kidney Condition" },
  { id: "اضطراب أكل سابق", ar: "تاريخ اضطراب أكل", en: "History of Eating Disorder" },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { profile, goal, refreshAuth, t } = useApp();

  const [fullName, setFullName] = useState("فيصل الحربي");
  const [age, setAge] = useState(27);
  const [sex, setSex] = useState<"male" | "female" | "unspecified">("male");
  const [heightCm, setHeightCm] = useState(177);
  const [currentWeight, setCurrentWeight] = useState(81.5);
  const [targetWeight, setTargetWeight] = useState(75);
  const [bodyFatPct, setBodyFatPct] = useState<string>("");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderate");
  const [workoutDays, setWorkoutDays] = useState(4);
  const [goalType, setGoalType] = useState<GoalType>("fat_loss");
  const [favoriteFoods, setFavoriteFoods] = useState("دجاج مشوي، أرز بسمتي، زبادي يوناني، تمر");
  const [dislikedFoods, setDislikedFoods] = useState("");
  const [allergies, setAllergies] = useState<string[]>([]);
  const [dietPref, setDietPref] = useState("high_protein");
  const [budgetSar, setBudgetSar] = useState(65);
  const [mealsPerDay, setMealsPerDay] = useState(4);
  const [isPregnant, setIsPregnant] = useState(false);
  const [isBreastfeeding, setIsBreastfeeding] = useState(false);
  const [healthConditions, setHealthConditions] = useState<string[]>([]);

  // Manual override mode
  const [manualMode, setManualMode] = useState(false);
  const [manualCal, setManualCal] = useState(2200);
  const [manualPro, setManualPro] = useState(160);
  const [manualCarb, setManualCarb] = useState(230);
  const [manualFat, setManualFat] = useState(70);

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || "");
      if (profile.age) setAge(profile.age);
      if (profile.sex) setSex(profile.sex);
      if (profile.height_cm) setHeightCm(profile.height_cm);
      if (profile.current_weight_kg) setCurrentWeight(profile.current_weight_kg);
      if (profile.target_weight_kg) setTargetWeight(profile.target_weight_kg);
      if (profile.body_fat_pct) setBodyFatPct(String(profile.body_fat_pct));
      setActivityLevel(profile.activity_level);
      setWorkoutDays(profile.workout_days_per_week);
      setGoalType(profile.goal_type);
      setFavoriteFoods((profile.favorite_foods || []).join("، "));
      setDislikedFoods((profile.disliked_foods || []).join("، "));
      setAllergies(profile.allergies || []);
      setDietPref(profile.diet_preference || "balanced");
      setBudgetSar(profile.daily_budget_sar || 60);
      setMealsPerDay(profile.meals_per_day || 3);
      setIsPregnant(profile.is_pregnant);
      setIsBreastfeeding(profile.is_breastfeeding);
      setHealthConditions(profile.health_conditions || []);
    }
    if (goal) {
      setManualCal(goal.calories_target);
      setManualPro(goal.protein_g);
      setManualCarb(goal.carbs_g);
      setManualFat(goal.fat_g);
    }
  }, [profile, goal]);

  // Live deterministic calculation preview
  const liveCalc = calculateNutritionGoals({
    age: Number(age) || 25,
    sex,
    height_cm: Number(heightCm) || 170,
    current_weight_kg: Number(currentWeight) || 75,
    target_weight_kg: Number(targetWeight) || null,
    body_fat_pct: bodyFatPct ? Number(bodyFatPct) : null,
    activity_level: activityLevel,
    workout_days_per_week: workoutDays,
    goal_type: goalType,
    is_pregnant: isPregnant,
    is_breastfeeding: isBreastfeeding,
    health_conditions: healthConditions,
  });

  const toggleArr = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const payload: Record<string, unknown> = {
        profile: {
          full_name: fullName,
          age: Number(age),
          sex,
          height_cm: Number(heightCm),
          current_weight_kg: Number(currentWeight),
          target_weight_kg: Number(targetWeight),
          body_fat_pct: bodyFatPct ? Number(bodyFatPct) : null,
          activity_level: activityLevel,
          workout_days_per_week: Number(workoutDays),
          goal_type: goalType,
          favorite_foods: favoriteFoods.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
          disliked_foods: dislikedFoods.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
          allergies,
          diet_preference: dietPref,
          daily_budget_sar: Number(budgetSar),
          meals_per_day: Number(mealsPerDay),
          is_pregnant: isPregnant,
          is_breastfeeding: isBreastfeeding,
          health_conditions: healthConditions,
          city: "Jeddah",
        },
      };
      if (manualMode) {
        payload.manual_goal = {
          calories_target: manualCal,
          protein_g: manualPro,
          carbs_g: manualCarb,
          fat_g: manualFat,
          fiber_g: liveCalc.fiber_g,
          water_ml: liveCalc.water_ml,
          steps_target: liveCalc.steps_target,
        };
      }

      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await refreshAuth();
        setSavedMsg(t("تم حفظ ملفك وأهدافك الغذائية بنجاح!", "Profile & nutrition goals saved!"));
        setTimeout(() => router.push("/"), 1000);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Calculator className="h-6 w-6 text-[var(--accent-lime)]" />
          <span>{t("إعداد الملف الشخصي وحاسبة الاحتياج العلمي", "Profile & Scientific Goal Calculator")}</span>
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          {t(
            "حساب دقيق لـ BMR و TDEE والماكروز والألياف والماء بمعادلات علمية موثوقة مع ضوابط أمان صحية.",
            "Accurate BMR, TDEE, macros, fiber & water calculations with clinical safety guardrails."
          )}
        </p>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: All 13 Profile Fields */}
        <div className="lg:col-span-7 space-y-4">
          <div className="calora-card p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold">{t("1. البيانات الأساسية والقياسات", "1. Core Measurements")}</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الاسم", "Name")}</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("العمر", "Age")}</label>
                <input
                  type="number"
                  min={12}
                  max={100}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الجنس (للحساب)", "Sex (for BMR)")}</label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as "male" | "female" | "unspecified")}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <option value="male">{t("ذكر", "Male")}</option>
                  <option value="female">{t("أنثى", "Female")}</option>
                  <option value="unspecified">{t("غير محدد", "Unspecified")}</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الطول (سم)", "Height (cm)")}</label>
                <input
                  type="number"
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الوزن الحالي (كجم)", "Current Weight (kg)")}</label>
                <input
                  type="number"
                  step="0.1"
                  value={currentWeight}
                  onChange={(e) => setCurrentWeight(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الوزن المستهدف (كجم)", "Target Weight (kg)")}</label>
                <input
                  type="number"
                  step="0.1"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">
                  {t("نسبة الدهون % (اختياري — Katch-McArdle)", "Body Fat % (optional)")}
                </label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="—"
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("أيام التمرين أسبوعياً", "Workout Days / Week")}</label>
                <input
                  type="number"
                  min={0}
                  max={7}
                  value={workoutDays}
                  onChange={(e) => setWorkoutDays(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("مستوى النشاط اليومي", "Daily Activity Level")}</label>
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <option value="sedentary">{t("خامل / عمل مكتبي (×1.2)", "Sedentary (×1.2)")}</option>
                  <option value="light">{t("نشاط خفيف 1-3 أيام (×1.375)", "Light (×1.375)")}</option>
                  <option value="moderate">{t("نشاط متوسط 3-5 أيام (×1.55)", "Moderate (×1.55)")}</option>
                  <option value="active">{t("نشاط عالٍ 6-7 أيام (×1.725)", "Active (×1.725)")}</option>
                  <option value="very_active">{t("رياضي محترف / مجهود شاق (×1.9)", "Very Active (×1.9)")}</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الهدف الغذائي", "Nutrition Goal")}</label>
                <select
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as GoalType)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <option value="fat_loss">{t("خسارة الدهون", "Fat Loss")}</option>
                  <option value="weight_gain">{t("زيادة الوزن", "Weight Gain")}</option>
                  <option value="muscle_gain">{t("بناء العضلات", "Muscle Gain")}</option>
                  <option value="maintain">{t("المحافظة على الوزن", "Maintain Weight")}</option>
                  <option value="healthy_habits">{t("تحسين العادات الغذائية", "Healthy Habits")}</option>
                  <option value="recomposition">{t("إعادة تركيب الجسم", "Body Recomposition")}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="calora-card p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold">{t("2. التفضيلات والميزانية والحساسية", "2. Preferences, Budget & Allergies")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("النظام المفضل", "Diet Style")}</label>
                <select
                  value={dietPref}
                  onChange={(e) => setDietPref(e.target.value)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <option value="balanced">{t("متوازن", "Balanced")}</option>
                  <option value="high_protein">{t("عالي البروتين", "High Protein")}</option>
                  <option value="low_carb">{t("منخفض الكارب", "Low Carb")}</option>
                  <option value="mediterranean">{t("متوسطي", "Mediterranean")}</option>
                  <option value="vegetarian">{t("نباتي", "Vegetarian")}</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الميزانية اليومية (ريال)", "Daily Budget (SAR)")}</label>
                <input
                  type="number"
                  value={budgetSar}
                  onChange={(e) => setBudgetSar(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("عدد الوجبات يومياً", "Meals / Day")}</label>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={mealsPerDay}
                  onChange={(e) => setMealsPerDay(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الأطعمة المفضلة", "Favorite Foods")}</label>
                <input
                  value={favoriteFoods}
                  onChange={(e) => setFavoriteFoods(e.target.value)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الأطعمة المكروهة", "Disliked Foods")}</label>
                <input
                  value={dislikedFoods}
                  onChange={(e) => setDislikedFoods(e.target.value)}
                  placeholder={t("مثال: كبدة، قرنبيط", "e.g. liver")}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-2">
                {t("الحساسية الغذائية (تُستبعد تلقائياً في «وش آكل؟» والمطاعم)", "Allergies (auto-excluded)")}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGY_OPTIONS.map((al) => {
                  const active = allergies.includes(al.id);
                  return (
                    <button
                      type="button"
                      key={al.id}
                      onClick={() => toggleArr(allergies, al.id, setAllergies)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition ${
                        active
                          ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                          : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {t(al.ar, al.en)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clinical Safety Checks */}
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4" />
                <span>{t("ضوابط السلامة الصحية (لا نقدم خططاً علاجية تلقائية)", "Health Safety Guardrails")}</span>
              </div>
              {sex === "female" && (
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPregnant}
                      onChange={(e) => setIsPregnant(e.target.checked)}
                    />
                    <span>{t("حمل حالياً", "Currently Pregnant")}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBreastfeeding}
                      onChange={(e) => setIsBreastfeeding(e.target.checked)}
                    />
                    <span>{t("رضاعة طبيعية", "Breastfeeding")}</span>
                  </label>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {HEALTH_OPTIONS.map((hc) => {
                  const active = healthConditions.includes(hc.id);
                  return (
                    <button
                      type="button"
                      key={hc.id}
                      onClick={() => toggleArr(healthConditions, hc.id, setHealthConditions)}
                      className={`px-3 py-1.5 rounded-full text-xs border cursor-pointer ${
                        active
                          ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                          : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {t(hc.ar, hc.en)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Scientific Result & Manual Override */}
        <div className="lg:col-span-5 space-y-4">
          <div className="calora-card p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-[var(--accent-lime)]" />
                <span>{t("احتياجك المحسوب علمياً", "Calculated Daily Targets")}</span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  setManualMode(!manualMode);
                  setManualCal(liveCalc.calories_target);
                  setManualPro(liveCalc.protein_g);
                  setManualCarb(liveCalc.carbs_g);
                  setManualFat(liveCalc.fat_g);
                }}
                className="text-xs px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[var(--accent-lime)] flex items-center gap-1 cursor-pointer"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>{manualMode ? t("العودة للحساب التلقائي", "Auto Formula") : t("تعديل يدوي", "Manual Override")}</span>
              </button>
            </div>

            {/* BMR / TDEE / BMI */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="calora-surface p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">BMR</div>
                <div className="text-base font-bold tabular-nums">{liveCalc.bmr}</div>
              </div>
              <div className="calora-surface p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">TDEE</div>
                <div className="text-base font-bold tabular-nums">{liveCalc.tdee}</div>
              </div>
              <div className="calora-surface p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">BMI</div>
                <div className="text-base font-bold tabular-nums">{liveCalc.bmi ?? "—"}</div>
              </div>
            </div>

            {manualMode ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-[var(--text-secondary)]">{t("السعرات", "Calories")}</label>
                  <input
                    type="number"
                    value={manualCal}
                    onChange={(e) => setManualCal(Number(e.target.value))}
                    className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-sky-400">{t("البروتين (جم)", "Protein (g)")}</label>
                  <input
                    type="number"
                    value={manualPro}
                    onChange={(e) => setManualPro(Number(e.target.value))}
                    className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-amber-400">{t("الكارب (جم)", "Carbs (g)")}</label>
                  <input
                    type="number"
                    value={manualCarb}
                    onChange={(e) => setManualCarb(Number(e.target.value))}
                    className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-rose-400">{t("الدهون (جم)", "Fat (g)")}</label>
                  <input
                    type="number"
                    value={manualFat}
                    onChange={(e) => setManualFat(Number(e.target.value))}
                    className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums mt-1"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-[var(--accent-lime)]/10 border border-[var(--accent-lime)]/25 text-center">
                  <div className="text-xs text-[var(--text-secondary)]">{t("السعرات المستهدفة يومياً", "Daily Calorie Target")}</div>
                  <div className="text-3xl font-bold text-[var(--accent-lime)] tabular-nums mt-0.5">
                    {liveCalc.calories_target} <span className="text-sm font-normal">{t("سعرة", "kcal")}</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="calora-surface p-2.5">
                    <div className="text-[10px] text-sky-400">{t("بروتين", "Protein")}</div>
                    <div className="text-sm font-bold tabular-nums">{liveCalc.protein_g}g</div>
                  </div>
                  <div className="calora-surface p-2.5">
                    <div className="text-[10px] text-amber-400">{t("كارب", "Carbs")}</div>
                    <div className="text-sm font-bold tabular-nums">{liveCalc.carbs_g}g</div>
                  </div>
                  <div className="calora-surface p-2.5">
                    <div className="text-[10px] text-rose-400">{t("دهون", "Fat")}</div>
                    <div className="text-sm font-bold tabular-nums">{liveCalc.fat_g}g</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs calora-surface px-3 py-2.5">
                  <span className="text-emerald-400">{t("الألياف:", "Fiber:")} {liveCalc.fiber_g}g</span>
                  <span className="text-sky-400 flex items-center gap-1">
                    <Droplets className="h-3.5 w-3.5" />
                    {(liveCalc.water_ml / 1000).toFixed(2)} {t("لتر ماء", "L Water")}
                  </span>
                </div>
              </>
            )}

            {/* Formula Source & Transparency */}
            <div className="p-3 rounded-xl bg-[var(--bg-surface)] text-[11px] space-y-1.5 text-[var(--text-secondary)]">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-sky-400" />
                <span>{t("طريقة الحساب والمصدر العلمي:", "Formula & Scientific Source:")}</span>
              </div>
              <div>{liveCalc.formula_used}</div>
              <div className="text-[10px] opacity-80">{liveCalc.formula_source}</div>
            </div>

            {/* Safety Notes */}
            <div className="space-y-1.5">
              {liveCalc.safety_notes.map((note, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl text-[11px] border ${
                    liveCalc.guardrail_triggered
                      ? "bg-amber-500/12 border-amber-500/30 text-amber-300"
                      : "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                  }`}
                >
                  {note}
                </div>
              ))}
            </div>

            {savedMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                <span>{savedMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {saving ? t("جاري الحفظ...", "Saving...") : t("اعتماد الأهداف وحفظ الملف", "Save Profile & Targets")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

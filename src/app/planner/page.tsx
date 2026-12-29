"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, Sparkles, RefreshCw, Printer, ShoppingCart, Dumbbell } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import type { OptimizedRecipe } from "@/lib/optimizer/meal-optimizer";

interface PlanDay {
  day_index: number;
  date: string;
  day_name_ar: string;
  is_training_day: boolean;
  target_calories: number;
  total_calories: number;
  total_protein_g: number;
  estimated_cost_sar: number;
  meals: Array<{
    slot: string;
    label_ar: string;
    target_calories: number;
    recipe: OptimizedRecipe | null;
  }>;
}

interface MealPlanData {
  id: string;
  span_type: string;
  start_date: string;
  days: PlanDay[];
  shopping_list: Array<{
    food_id: string;
    name_ar: string;
    total_grams: number;
    estimated_cost_sar: number;
  }>;
}

export default function PlannerPage() {
  const { goal, t } = useApp();
  const [spanType, setSpanType] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [mealsPerDay, setMealsPerDay] = useState(4);
  const [maxCookMin, setMaxCookMin] = useState(20);
  const [calories, setCalories] = useState(goal?.calories_target || 2200);
  const [plan, setPlan] = useState<MealPlanData | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (goal?.calories_target) setCalories(goal.calories_target);
  }, [goal]);

  useEffect(() => {
    fetch("/api/planner")
      .then((r) => r.json())
      .then((d) => {
        if (d.plan) setPlan(d.plan);
      });
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          span_type: spanType,
          meals_per_day: mealsPerDay,
          max_cook_minutes: maxCookMin,
          calories_target: calories,
        }),
      });
      if (res.ok) {
        const out = await res.json();
        setPlan(out.plan);
        setSelectedDayIdx(0);
      }
    } finally {
      setGenerating(false);
    }
  };

  // Swap a single meal in the active day and auto-rebalance day totals
  const handleSwapMeal = async (dayIdx: number, mealIdx: number) => {
    if (!plan) return;
    const day = plan.days[dayIdx];
    const meal = day.meals[mealIdx];
    const res = await fetch("/api/ai/what-to-eat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        use_pantry: true,
        target_calories: meal.target_calories,
        modifiers: { variantOffset: Math.floor(Math.random() * 5) + 1 },
      }),
    });
    if (!res.ok) return;
    const out = await res.json();
    const replacement = out.recipes?.[1] || out.recipes?.[0];
    if (!replacement) return;

    const nextDays = [...plan.days];
    const nextMeals = [...day.meals];
    nextMeals[mealIdx] = { ...meal, recipe: replacement };
    const newTotalCal = Math.round(
      nextMeals.reduce((acc, m) => acc + (m.recipe?.total_calories || 0), 0)
    );
    const newTotalPro = Math.round(
      nextMeals.reduce((acc, m) => acc + (m.recipe?.total_protein_g || 0), 0)
    );
    nextDays[dayIdx] = {
      ...day,
      meals: nextMeals,
      total_calories: newTotalCal,
      total_protein_g: newTotalPro,
    };
    setPlan({ ...plan, days: nextDays });
  };

  const activeDay = plan?.days[selectedDayIdx];
  const weeklyShopCost = (plan?.shopping_list || []).reduce(
    (a, s) => a + s.estimated_cost_sar,
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-[var(--accent-lime)]" />
            <span>{t("مخطط الوجبات الذكي (يومي / أسبوعي / شهري)", "Smart Meal Planner")}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("يراعي أيام التمرين والراحة ووقت الطبخ والميزانية مع تبديل فوري وقائمة مشتريات وتصدير PDF.", "Adapts to training vs rest days, cooking time & budget with instant meal swaps and PDF export.")}
          </p>
        </div>

        <button
          onClick={() => window.print()}
          className="px-3.5 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Printer className="h-4 w-4 text-[var(--accent-lime)]" />
          <span>{t("تصدير الجدول PDF", "Export PDF")}</span>
        </button>
      </div>

      {/* Generator Controls */}
      <div className="calora-card p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="text-[11px] text-[var(--text-secondary)] block mb-1">{t("مدة الخطة", "Plan Span")}</label>
          <select
            value={spanType}
            onChange={(e) => setSpanType(e.target.value as typeof spanType)}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          >
            <option value="daily">{t("يومي (يوم واحد)", "Daily (1 day)")}</option>
            <option value="weekly">{t("أسبوعي (7 أيام)", "Weekly (7 days)")}</option>
            <option value="monthly">{t("ممتد (14 يوماً)", "Extended (14 days)")}</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-[var(--text-secondary)] block mb-1">{t("سعرات اليوم", "Daily Calories")}</label>
          <input
            type="number"
            value={calories}
            onChange={(e) => setCalories(Number(e.target.value))}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
          />
        </div>
        <div>
          <label className="text-[11px] text-[var(--text-secondary)] block mb-1">{t("عدد الوجبات", "Meals/Day")}</label>
          <select
            value={mealsPerDay}
            onChange={(e) => setMealsPerDay(Number(e.target.value))}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          >
            <option value={3}>3 {t("وجبات", "meals")}</option>
            <option value={4}>4 {t("وجبات", "meals")}</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-[var(--text-secondary)] block mb-1">{t("وقت الطبخ المتاح", "Cooking Time")}</label>
          <select
            value={maxCookMin}
            onChange={(e) => setMaxCookMin(Number(e.target.value))}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          >
            <option value={10}>{t("سريع / بدون طبخ (10د)", "Fast / No-Cook (10m)")}</option>
            <option value={20}>{t("متوسط (20 دقيقة)", "Moderate (20m)")}</option>
            <option value={40}>{t("مريح (40 دقيقة)", "Relaxed (40m)")}</option>
          </select>
        </div>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="col-span-2 sm:col-span-1 py-2.5 px-4 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          <span>{generating ? t("جاري التوليد...", "Building...") : t("ولّد الجدول", "Generate Plan")}</span>
        </button>
      </div>

      {!plan ? (
        <div className="calora-card p-10 text-center space-y-3">
          <CalendarDays className="h-10 w-10 mx-auto text-[var(--accent-lime)]" />
          <p className="text-sm font-semibold">{t("لم تنشئ جدولاً غذائياً بعد", "No meal plan generated yet")}</p>
          <button
            onClick={handleGenerate}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
          >
            {t("إنشاء خطتي الأسبوعية الآن", "Generate My Weekly Plan")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Day Selector & Meals */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {plan.days.map((d, idx) => (
                <button
                  key={d.date}
                  onClick={() => setSelectedDayIdx(idx)}
                  className={`px-3.5 py-2 rounded-xl text-xs whitespace-nowrap cursor-pointer border transition ${
                    selectedDayIdx === idx
                      ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] border-transparent font-bold"
                      : "calora-card text-[var(--text-secondary)]"
                  }`}
                >
                  <div>{d.day_name_ar}</div>
                  <div className="text-[10px] opacity-80 tabular-nums">{d.date.slice(5)}</div>
                </button>
              ))}
            </div>

            {activeDay && (
              <div className="space-y-3">
                <div className="calora-card p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{activeDay.day_name_ar} ({activeDay.date})</span>
                    {activeDay.is_training_day && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 text-[10px] font-bold flex items-center gap-1">
                        <Dumbbell className="h-3 w-3" /> {t("يوم تمرين (+6% سعرات)", "Training Day")}
                      </span>
                    )}
                  </div>
                  <div className="tabular-nums flex items-center gap-3">
                    <span><b className="text-[var(--accent-lime)]">{activeDay.total_calories}</b> / {activeDay.target_calories} kcal</span>
                    <span className="text-sky-400">P {activeDay.total_protein_g}g</span>
                    <span className="text-emerald-400">~{activeDay.estimated_cost_sar} {t("ر.س", "SAR")}</span>
                  </div>
                </div>

                {activeDay.meals.map((m, mIdx) => (
                  <div key={m.slot} className="calora-card p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-[var(--accent-lime)]">{m.label_ar}</span>
                        <h3 className="text-sm font-bold">{m.recipe?.title_ar || t("وجبة مخصصة", "Custom Meal")}</h3>
                      </div>
                      <button
                        onClick={() => handleSwapMeal(selectedDayIdx, mIdx)}
                        className="px-3 py-1.5 rounded-lg calora-surface text-[11px] font-semibold flex items-center gap-1 hover:text-[var(--accent-lime)] cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{t("بدّل الوجبة", "Swap")}</span>
                      </button>
                    </div>

                    {m.recipe && (
                      <>
                        <div className="flex flex-wrap gap-3 text-xs tabular-nums">
                          <span className="font-bold">{Math.round(m.recipe.total_calories)} kcal</span>
                          <span className="text-sky-400">P {Math.round(m.recipe.total_protein_g)}g</span>
                          <span className="text-amber-400">C {Math.round(m.recipe.total_carbs_g)}g</span>
                          <span className="text-rose-400">F {Math.round(m.recipe.total_fat_g)}g</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.recipe.ingredients.map((ing) => (
                            <span
                              key={ing.food_id}
                              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                            >
                              {ing.name_ar.split("(")[0].trim()} ({ing.grams}g)
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Weekly Auto Shopping List */}
          <div className="lg:col-span-4 calora-card p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <ShoppingCart className="h-4 w-4 text-[var(--accent-lime)]" />
                <span>{t("مشتريات الخطة", "Plan Shopping List")}</span>
              </h2>
              <span className="text-xs font-bold text-emerald-400 tabular-nums">
                ~{weeklyShopCost.toFixed(0)} {t("ر.س", "SAR")}
              </span>
            </div>
            <div className="space-y-1.5 max-h-96 overflow-y-auto pe-1">
              {plan.shopping_list.map((item) => (
                <div key={item.food_id} className="calora-surface p-2.5 flex items-center justify-between text-xs">
                  <span className="truncate pe-2">{item.name_ar.split("(")[0]}</span>
                  <span className="tabular-nums text-[var(--text-secondary)] shrink-0">
                    {item.total_grams >= 1000
                      ? `${(item.total_grams / 1000).toFixed(1)} كجم`
                      : `${item.total_grams} جم`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

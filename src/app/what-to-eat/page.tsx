"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Sparkles,
  Flame,
  Clock,
  CheckCircle2,
  Bookmark,
  Plus,
  RefreshCw,
  Sliders,
  AlertCircle,
  Refrigerator,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { ReliabilityBadge } from "@/components/ui/ReliabilityBadge";
import type { OptimizedRecipe } from "@/lib/optimizer/meal-optimizer";

interface WhatToEatResponse {
  feasible: boolean;
  reason_ar?: string;
  reason_en?: string;
  closest_suggestion_ar?: string;
  recipes: OptimizedRecipe[];
  excluded_allergen_foods: string[];
  context: {
    target_calories: number;
    target_protein_g: number;
    remaining_today: {
      calories: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
    };
    used_ingredients_count: number;
  };
}

function WhatToEatInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t } = useApp();

  const [prompt, setPrompt] = useState(
    "باقي لي 500 سعرة وعندي صدور دجاج ورز وزبادي وبطاطس، سو لي وجبة تشبعني وبروتينها عالي"
  );
  const [usePantry, setUsePantry] = useState(searchParams.get("pantry") === "1");
  const [deductPantry, setDeductPantry] = useState(searchParams.get("pantry") === "1");
  const [customCalories, setCustomCalories] = useState<string>("");
  const [modifiers, setModifiers] = useState({
    boostProtein: true,
    lowerFat: false,
    higherSatiety: true,
    noOil: false,
    noCook: false,
    lowerCost: false,
    excludedFoodIds: [] as string[],
    lockedWeights: {} as Record<string, number>,
    variantOffset: 0,
  });

  const [result, setResult] = useState<WhatToEatResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const runOptimizer = useCallback(
    async (overrideMods?: typeof modifiers, overrideUsePantry?: boolean) => {
      setLoading(true);
      try {
        const activeMods = overrideMods || modifiers;
        const activePantry = overrideUsePantry !== undefined ? overrideUsePantry : usePantry;
        const res = await fetch("/api/ai/what-to-eat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: activePantry ? "" : prompt,
            use_pantry: activePantry,
            target_calories: customCalories ? Number(customCalories) : undefined,
            modifiers: activeMods,
          }),
        });
        if (res.ok) {
          setResult(await res.json());
        }
      } finally {
        setLoading(false);
      }
    },
    [prompt, usePantry, customCalories, modifiers]
  );

  useEffect(() => {
    runOptimizer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMod = (
    key: "boostProtein" | "lowerFat" | "higherSatiety" | "noOil" | "noCook" | "lowerCost"
  ) => {
    const next = { ...modifiers, [key]: !modifiers[key], lockedWeights: {} };
    setModifiers(next);
    runOptimizer(next);
  };

  const handleSwapOutIngredient = (foodId: string) => {
    const next = {
      ...modifiers,
      excludedFoodIds: [...modifiers.excludedFoodIds, foodId],
      lockedWeights: {},
    };
    setModifiers(next);
    runOptimizer(next);
  };

  const handleAnotherSuggestion = () => {
    const next = {
      ...modifiers,
      variantOffset: modifiers.variantOffset + 1,
      lockedWeights: {},
    };
    setModifiers(next);
    runOptimizer(next);
  };

  // Rebalance all other ingredients automatically when user edits one ingredient's gram weight!
  const handleWeightSliderChange = (foodId: string, newGrams: number) => {
    const next = {
      ...modifiers,
      lockedWeights: { [foodId]: newGrams },
    };
    setModifiers(next);
    runOptimizer(next);
  };

  const handleAddRecipeToDay = async (recipe: OptimizedRecipe) => {
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meal_slot: "dinner",
        source_type: "ai_optimizer",
        title_ar: recipe.title_ar,
        title_en: recipe.title_en,
        cost_sar: recipe.estimated_cost_sar,
        deduct_from_pantry: deductPantry || usePantry,
        ingredients: recipe.ingredients.map((i) => ({
          food_id: i.food_id,
          quantity: i.grams,
          unit_code: "g",
          cooking_state: i.cooking_state,
        })),
      }),
    });
    if (res.ok) {
      setFeedback(
        deductPantry || usePantry
          ? t("تمت إضافة الوجبة ليومك وخصم المكونات من ثلاجتك تلقائياً!", "Added to today & deducted from fridge!")
          : t("تمت إضافة الوجبة ليومك وتحديث السعرات فوراً!", "Added to today's log!")
      );
      setTimeout(() => router.push("/"), 1000);
    }
  };

  const handleSaveRecipe = async (recipe: OptimizedRecipe) => {
    const res = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title_ar: recipe.title_ar,
        title_en: recipe.title_en,
        prep_minutes: recipe.prep_minutes,
        ingredients: recipe.ingredients,
        steps_ar: recipe.steps_ar,
        total_calories: recipe.total_calories,
        total_protein_g: recipe.total_protein_g,
        total_carbs_g: recipe.total_carbs_g,
        total_fat_g: recipe.total_fat_g,
        cost_sar: recipe.estimated_cost_sar,
      }),
    });
    if (res.ok) {
      setFeedback(t("تم حفظ الوصفة في وصفاتك المفضلة!", "Recipe saved!"));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-lime)]">
            <Sparkles className="h-4 w-4" />
            <span>{t("محرك التحسين الرياضي للوجبات (Constraint Optimization)", "Mathematical Constraint Optimizer")}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
            {t("«وش آكل؟» — مساعدك الذكي للوجبات", "What Should I Eat? — AI Meal Engine")}
          </h1>
        </div>

        {result?.context && (
          <div className="calora-surface px-3.5 py-2 flex items-center gap-3 text-xs tabular-nums">
            <div>
              <span className="text-[var(--text-muted)]">{t("متبقي اليوم:", "Left today:")} </span>
              <b className="text-[var(--accent-lime)]">{Math.round(result.context.remaining_today.calories)} kcal</b>
            </div>
            <span className="text-[var(--border-strong)]">|</span>
            <div>
              <span className="text-[var(--text-muted)]">{t("بروتين:", "P:")} </span>
              <b className="text-sky-400">{Math.round(result.context.remaining_today.protein_g)}g</b>
            </div>
          </div>
        )}
      </div>

      {/* Prompt & Fridge Input Card */}
      <div className="calora-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setUsePantry(false);
                runOptimizer(modifiers, false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                !usePantry
                  ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
            >
              {t("اكتب مكوناتك باللهجة السعودية", "Type Ingredients")}
            </button>
            <button
              onClick={() => {
                setUsePantry(true);
                setDeductPantry(true);
                runOptimizer(modifiers, true);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                usePantry
                  ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
            >
              <Refrigerator className="h-3.5 w-3.5" />
              <span>{t("استخدم مكونات ثلاجتي (أولوية لقريب الانتهاء)", "Use My Fridge Stock")}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">{t("سقف السعرات:", "Calorie cap:")}</span>
            <input
              type="number"
              placeholder={String(Math.round(result?.context.target_calories || 500))}
              value={customCalories}
              onChange={(e) => setCustomCalories(e.target.value)}
              className="w-24 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1 text-center tabular-nums"
            />
          </div>
        </div>

        {!usePantry && (
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t("مثال: باقي لي 500 سعرة وعندي صدور دجاج ورز وزبادي وبطاطس، سو لي وجبة تشبعني وبروتينها عالي", "Describe your available ingredients and target calories...")}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-sm outline-none focus:border-[var(--accent-lime)]"
          />
        )}

        {/* Interactive Smart Modifier Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "boostProtein", ar: "زود البروتين", en: "Boost Protein" },
            { key: "lowerFat", ar: "قلل الدهون", en: "Lower Fat" },
            { key: "higherSatiety", ar: "خلها تشبع أكثر", en: "More Satiety" },
            { key: "noOil", ar: "بدون زيت", en: "No Oil" },
            { key: "noCook", ar: "بدون طبخ", en: "No Cook" },
            { key: "lowerCost", ar: "رخص تكلفة الوجبة", en: "Lower Cost" },
          ].map((btn) => {
            const active = modifiers[btn.key as keyof typeof modifiers] as boolean;
            return (
              <button
                key={btn.key}
                onClick={() => toggleMod(btn.key as "boostProtein")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition ${
                  active
                    ? "bg-[var(--accent-lime)]/18 border-[var(--accent-lime)] text-[var(--accent-lime)]"
                    : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {t(btn.ar, btn.en)}
              </button>
            );
          })}

          <button
            onClick={handleAnotherSuggestion}
            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{t("أعطني اقتراحًا آخر", "Another Suggestion")}</span>
          </button>

          {modifiers.excludedFoodIds.length > 0 && (
            <button
              onClick={() => {
                const next = { ...modifiers, excludedFoodIds: [], lockedWeights: {} };
                setModifiers(next);
                runOptimizer(next);
              }}
              className="px-3 py-1.5 rounded-full text-xs bg-rose-500/15 text-rose-300 cursor-pointer"
            >
              {t("استعادة المكونات المستبدلة", "Reset Swaps")} ({modifiers.excludedFoodIds.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={deductPantry}
              onChange={(e) => setDeductPantry(e.target.checked)}
            />
            <span>{t("خصم الكميات من «ثلاجتي» تلقائياً عند الإضافة", "Auto-deduct from My Fridge on log")}</span>
          </label>
          <button
            onClick={() => runOptimizer()}
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>{loading ? t("جاري التحسين الرياضي...", "Optimizing...") : t("ولّد 3 وصفات دقيقة الآن", "Optimize 3 Recipes")}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Feasibility Explanation if constrained */}
      {result && (!result.feasible || result.reason_ar) && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-200 text-xs space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{t(result.reason_ar || "", result.reason_en || "")}</span>
          </div>
          {result.closest_suggestion_ar && <p className="opacity-90">{result.closest_suggestion_ar}</p>}
        </div>
      )}

      {/* 3 Optimized Recipes Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {(result?.recipes || []).map((recipe) => (
          <div key={recipe.id} className="calora-card overflow-hidden flex flex-col justify-between">
            <div>
              {/* Cover Image with Obsidian-Lime Gradient Fallback for Offline/Restricted Networks */}
              <div className="relative h-36 bg-gradient-to-br from-[#172214] via-[#131922] to-[#0B0E14]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={recipe.image_url}
                  alt={recipe.title_ar}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute top-2.5 start-2.5 flex items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-[10px] font-bold">
                    {recipe.badge_ar}
                  </span>
                  <span className="px-2 py-1 rounded-full bg-black/60 text-white text-[10px] flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {recipe.prep_minutes} {t("د", "m")}
                  </span>
                </div>
                <div className="absolute bottom-2.5 inset-x-3 text-white">
                  <h3 className="text-sm font-bold leading-snug">{t(recipe.title_ar, recipe.title_en)}</h3>
                </div>
              </div>

              {/* Totals Strip */}
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                  <div className="p-2 rounded-xl bg-[var(--accent-lime)]/12">
                    <div className="text-[10px] text-[var(--text-muted)]">{t("سعرات", "Kcal")}</div>
                    <div className="text-sm font-bold text-[var(--accent-lime)]">{Math.round(recipe.total_calories)}</div>
                  </div>
                  <div className="calora-surface p-2">
                    <div className="text-[10px] text-sky-400">{t("بروتين", "P")}</div>
                    <div className="text-sm font-bold">{Math.round(recipe.total_protein_g)}g</div>
                  </div>
                  <div className="calora-surface p-2">
                    <div className="text-[10px] text-amber-400">{t("كارب", "C")}</div>
                    <div className="text-sm font-bold">{Math.round(recipe.total_carbs_g)}g</div>
                  </div>
                  <div className="calora-surface p-2">
                    <div className="text-[10px] text-rose-400">{t("دهون", "F")}</div>
                    <div className="text-sm font-bold">{Math.round(recipe.total_fat_g)}g</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-emerald-400 font-semibold flex items-center gap-1 tabular-nums">
                    <Flame className="h-3.5 w-3.5" />
                    {t("متبقي بعدها:", "Left after:")} {Math.max(0, Math.round(recipe.remaining_calories_after))} kcal
                  </span>
                  {recipe.estimated_cost_sar !== null && (
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      ~{recipe.estimated_cost_sar} {t("ر.س", "SAR")}
                    </span>
                  )}
                </div>

                <ReliabilityBadge status={recipe.reliability_status} />

                {/* Ingredients with Live Auto-Rebalancing Sliders & Swap Button */}
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                    <Sliders className="h-3 w-3 text-[var(--accent-lime)]" />
                    <span>{t("المكونات بالجرام (حرّك الوزن لإعادة موازنة البقية تلقائياً):", "Ingredients (drag to auto-rebalance):")}</span>
                  </div>

                  {recipe.ingredients.map((ing) => (
                    <div key={ing.food_id} className="calora-surface p-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{t(ing.name_ar, ing.name_en)}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {ing.weight_state_label_ar} • {Math.round(ing.calories)} kcal • P {Math.round(ing.protein_g)}g
                            {ing.is_expiring_soon && (
                              <span className="ms-1 text-amber-400 font-bold">• {t("أولوية صلاحية", "Use soon")}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-bold tabular-nums text-[var(--accent-lime)]">
                            {ing.grams}g
                          </span>
                          <button
                            onClick={() => handleSwapOutIngredient(ing.food_id)}
                            title={t("استبدل هذا المكون", "Swap out ingredient")}
                            className="p-1 rounded-md hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={Math.min(350, ing.max_available_g ?? 350)}
                        step={5}
                        value={ing.grams}
                        onChange={(e) => handleWeightSliderChange(ing.food_id, Number(e.target.value))}
                        className="w-full h-1.5 accent-lime-400 cursor-pointer"
                      />
                    </div>
                  ))}
                </div>

                {/* Prep Steps */}
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
                  <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                    {t("طريقة التحضير:", "Preparation Steps:")}
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    {(t("ar", "en") === "ar" ? recipe.steps_ar : recipe.steps_en).map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="p-4 pt-0 flex gap-2">
              <button
                onClick={() => handleAddRecipeToDay(recipe)}
                className="flex-1 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{t("أضف إلى يومي", "Add to My Day")}</span>
              </button>
              <button
                onClick={() => handleSaveRecipe(recipe)}
                className="px-3.5 py-2.5 rounded-xl calora-surface text-xs font-semibold hover:bg-[var(--bg-elevated)] flex items-center gap-1 cursor-pointer"
                title={t("احفظ الوصفة", "Save Recipe")}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{t("حفظ", "Save")}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function WhatToEatPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[var(--text-muted)]">...</div>}>
      <WhatToEatInner />
    </Suspense>
  );
}

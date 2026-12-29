"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Sparkles,
  ShoppingBag,
  Droplets,
  Footprints,
  Scale,
  TrendingUp,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  Coffee,
  Sun,
  Moon,
  Cookie,
  MoonStar,
} from "lucide-react";
import { CalorieRing } from "@/components/dashboard/CalorieRing";
import { ReliabilityBadge } from "@/components/ui/ReliabilityBadge";
import { useApp } from "@/components/providers/AppProvider";
import type { MealRecord, MealSlot, NutritionGoal, UserProfile } from "@/types/calora";

interface DashboardResponse {
  date: string;
  profile: UserProfile | null;
  goal: NutritionGoal | null;
  consumed: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    sugars_g: number;
    sodium_mg: number;
    cost_sar: number;
  };
  remaining: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  };
  calories_burned: number;
  water_ml: number;
  steps: number;
  sleep_hours: number | null;
  current_weight_kg: number | null;
  target_weight_kg: number | null;
  goal_progress_pct: number;
  meals: MealRecord[];
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const { authenticated, loading: authLoading, ramadanMode, t } = useApp();
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [quickActivityOpen, setQuickActivityOpen] = useState(false);
  const [actName, setActName] = useState("مشي سريع على الكورنيش");
  const [actDuration, setActDuration] = useState(30);
  const [actCalories, setActCalories] = useState(180);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadDashboard = useCallback(async (date: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?date=${encodeURIComponent(date)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(selectedDate);
  }, [selectedDate, loadDashboard]);

  const handleAddWater = async (ml: number) => {
    const res = await fetch("/api/water", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount_ml: ml, date: selectedDate }),
    });
    if (res.ok) {
      const out = await res.json();
      setData((prev) => (prev ? { ...prev, water_ml: out.total_ml } : prev));
      showToast(t(`تم إضافة ${ml} مل ماء`, `Added ${ml} ml water`));
    }
  };

  const handleAddSteps = async (delta: number) => {
    const next = Math.max(0, (data?.steps ?? 0) + delta);
    const res = await fetch("/api/dashboard", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: selectedDate, steps: next }),
    });
    if (res.ok) {
      setData(await res.json());
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: selectedDate,
        activity_name_ar: actName,
        duration_min: actDuration,
        calories_burned: actCalories,
      }),
    });
    if (res.ok) {
      setQuickActivityOpen(false);
      loadDashboard(selectedDate);
      showToast(t("تم تسجيل النشاط الرياضي", "Activity logged"));
    }
  };

  const handleDeleteMeal = async (mealId: string) => {
    const res = await fetch(`/api/meals?id=${encodeURIComponent(mealId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      loadDashboard(selectedDate);
      showToast(t("تم حذف الوجبة وتحديث السعرات فوراً", "Meal removed & totals updated"));
    }
  };

  const handleCopyYesterday = async () => {
    const yesterday = addDays(selectedDate, -1);
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "copy_day", from_date: yesterday, date: selectedDate }),
    });
    const out = await res.json();
    if (res.ok) {
      loadDashboard(selectedDate);
      showToast(t(`تم نسخ ${out.copied} وجبة من الأمس`, `Copied ${out.copied} meals from yesterday`));
    } else {
      showToast(out.error || t("لا توجد وجبات في الأمس", "No meals logged yesterday"));
    }
  };

  const goal = data?.goal;
  const consumed = data?.consumed ?? {
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
    fiber_g: 0,
    sugars_g: 0,
    sodium_mg: 0,
    cost_sar: 0,
  };
  const remaining = data?.remaining ?? {
    calories: goal?.calories_target ?? 2000,
    protein_g: goal?.protein_g ?? 150,
    carbs_g: goal?.carbs_g ?? 210,
    fat_g: goal?.fat_g ?? 65,
  };

  const mealSlots: Array<{
    key: MealSlot;
    labelAr: string;
    labelEn: string;
    Icon: React.ElementType;
  }> = ramadanMode
    ? [
        { key: "iftar", labelAr: "الإفطار (رمضان)", labelEn: "Iftar", Icon: MoonStar },
        { key: "dinner", labelAr: "العشاء / التراويح", labelEn: "Dinner", Icon: Moon },
        { key: "snack", labelAr: "سناك ليلي", labelEn: "Night Snack", Icon: Cookie },
        { key: "suhoor", labelAr: "السحور", labelEn: "Suhoor", Icon: Sun },
      ]
    : [
        { key: "breakfast", labelAr: "الإفطار", labelEn: "Breakfast", Icon: Coffee },
        { key: "lunch", labelAr: "الغداء", labelEn: "Lunch", Icon: Sun },
        { key: "dinner", labelAr: "العشاء", labelEn: "Dinner", Icon: Moon },
        { key: "snack", labelAr: "الوجبات الخفيفة", labelEn: "Snacks", Icon: Cookie },
      ];

  const macroBars = [
    {
      label: t("البروتين", "Protein"),
      eaten: consumed.protein_g,
      target: goal?.protein_g ?? 150,
      rem: remaining.protein_g,
      color: "var(--macro-protein)",
    },
    {
      label: t("الكربوهيدرات", "Carbs"),
      eaten: consumed.carbs_g,
      target: goal?.carbs_g ?? 210,
      rem: remaining.carbs_g,
      color: "var(--macro-carbs)",
    },
    {
      label: t("الدهون", "Fat"),
      eaten: consumed.fat_g,
      target: goal?.fat_g ?? 65,
      rem: remaining.fat_g,
      color: "var(--macro-fat)",
    },
  ];

  const waterTarget = goal?.water_ml ?? 2600;
  const waterPct = Math.min(100, Math.round(((data?.water_ml ?? 0) / waterTarget) * 100));

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* Personal Account Prompt Banner when browsing in shared demo mode */}
      {!authLoading && !authenticated && (
        <div className="rounded-2xl p-3.5 bg-gradient-to-l from-lime-500/15 via-[var(--bg-card)] to-sky-500/10 border border-[var(--accent-lime)]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
              {t("أنت تتصفح الوضع التجريبي — أنشئ حسابك الشخصي في 30 ثانية", "You're viewing Demo Mode — create your personal account in 30s")}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {t(
                "كل مستخدم يحصل على سجل مستقل لوجباته وأهدافه ووزنه وثلاجته محفوظاً على السحابة.",
                "Every user gets their own private cloud-synced meals, goals, weight, and fridge."
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/auth?mode=register"
              className="px-3.5 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold"
            >
              {t("إنشاء حسابي", "Create Account")}
            </Link>
            <Link
              href="/auth"
              className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold"
            >
              {t("دخول", "Sign In")}
            </Link>
          </div>
        </div>
      )}

      {/* Header + Date Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("أهلاً بك في كالورا", "Welcome back to Calora")}
            {data?.profile?.city ? ` • ${t("جدة", data.profile.city)}` : ""}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
            {data?.profile?.full_name || t("لوحة التحكم الغذائية", "Nutrition Dashboard")}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 calora-surface px-2 py-1.5">
          <button
            onClick={() => setSelectedDate((d) => addDays(d, -1))}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            aria-label="Previous day"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent text-xs font-semibold text-center outline-none tabular-nums"
          />
          <button
            onClick={() => setSelectedDate((d) => addDays(d, 1))}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            aria-label="Next day"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Signature Two Primary Smart Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link
          href="/what-to-eat"
          className="group relative overflow-hidden rounded-2xl p-4 bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] shadow-lg shadow-lime-500/15 transition-transform active:scale-[0.99] flex items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t("مولد الوجبات الذكي", "AI Constraint Optimizer")}</span>
            </div>
            <div className="text-base sm:text-lg font-bold mt-0.5">
              {t("«وش آكل من الموجود عندي؟»", "What can I cook with my ingredients?")}
            </div>
            <p className="text-[11px] opacity-80 mt-0.5">
              {t(
                `يحسب لك 3 وصفات دقيقة ضمن ${Math.max(0, Math.round(remaining.calories))} سعرة متبقية`,
                `Builds 3 exact recipes inside your ${Math.max(0, Math.round(remaining.calories))} kcal left`
              )}
            </p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-black/10 flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/what-to-order"
          className="group rounded-2xl p-4 calora-card hover:border-[var(--accent-lime)]/40 transition-all active:scale-[0.99] flex items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-400">
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>{t("مساعد مطاعم جدة الذكي", "Jeddah Smart Dining")}</span>
            </div>
            <div className="text-base sm:text-lg font-bold mt-0.5">
              {t("«وش أطلب من المطاعم؟»", "What should I order from restaurants?")}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {t(
                "أفضل وجبات مطاعم جدة حسب سعراتك وميزانيتك وتعديلات ذكية",
                "Best Jeddah meals ranked by remaining calories, protein & budget"
              )}
            </p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
            <ShoppingBag className="h-5 w-5" />
          </div>
        </Link>
      </div>

      {/* Main Hero Grid: Calorie Ring + Macros + Quick Trackers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left/Top: Large Interactive Calorie Ring + Macro Progress */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-7 calora-card p-4 sm:p-5 flex flex-col justify-between"
        >
          <CalorieRing
            target={goal?.calories_target ?? 2200}
            consumed={consumed.calories}
            remaining={remaining.calories}
            burned={data?.calories_burned ?? 0}
          />

          {/* Macros Remaining Bars */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-[var(--border-subtle)]">
            {macroBars.map((m) => {
              const pct = m.target > 0 ? Math.min(100, Math.round((m.eaten / m.target) * 100)) : 0;
              return (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[var(--text-primary)]">{m.label}</span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {m.rem >= 0
                        ? `${Math.round(m.rem)}${t("جم", "g")}`
                        : `+${Math.abs(Math.round(m.rem))}`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6 }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: m.color }}
                    />
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                    {Math.round(m.eaten)} / {Math.round(m.target)} {t("جم", "g")}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Secondary Micro Strip (Fiber, Sugar, Sodium, Daily Spend) */}
          <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-[var(--border-subtle)] text-center">
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">{t("الألياف", "Fiber")}</div>
              <div className="text-xs font-semibold tabular-nums text-emerald-400">
                {Math.round(consumed.fiber_g)} / {goal?.fiber_g ?? 30}g
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">{t("السكريات", "Sugar")}</div>
              <div className="text-xs font-semibold tabular-nums">{Math.round(consumed.sugars_g)}g</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">{t("الصوديوم", "Sodium")}</div>
              <div className="text-xs font-semibold tabular-nums">{Math.round(consumed.sodium_mg)}mg</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">{t("الإنفاق", "Spend")}</div>
              <div className="text-xs font-semibold tabular-nums text-[var(--accent-lime)]">
                {consumed.cost_sar.toFixed(1)} {t("ر.س", "SAR")}
              </div>
            </div>
          </div>
        </motion.section>

        {/* Right: Water, Steps, Weight, Progress Toward Goal */}
        <section className="lg:col-span-5 grid grid-cols-2 gap-3">
          {/* Water Card */}
          <div className="calora-card p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("الماء", "Water")}
              </span>
              <Droplets className="h-4 w-4 text-sky-400" />
            </div>
            <div className="my-2">
              <div className="text-xl font-bold tabular-nums">
                {((data?.water_ml ?? 0) / 1000).toFixed(2)}
                <span className="text-xs font-normal text-[var(--text-muted)] ms-1">
                  / {(waterTarget / 1000).toFixed(1)}L
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden mt-2">
                <div className="h-full bg-sky-400 rounded-full transition-all" style={{ width: `${waterPct}%` }} />
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => handleAddWater(250)}
                className="flex-1 py-1.5 rounded-lg bg-sky-500/15 text-sky-400 text-[11px] font-semibold hover:bg-sky-500/25 cursor-pointer"
              >
                +250ml
              </button>
              <button
                onClick={() => handleAddWater(500)}
                className="flex-1 py-1.5 rounded-lg bg-sky-500/15 text-sky-400 text-[11px] font-semibold hover:bg-sky-500/25 cursor-pointer"
              >
                +500ml
              </button>
            </div>
          </div>

          {/* Steps & Activity Card */}
          <div className="calora-card p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("الخطوات", "Steps")}
              </span>
              <Footprints className="h-4 w-4 text-[var(--accent-lime)]" />
            </div>
            <div className="my-2">
              <div className="text-xl font-bold tabular-nums">
                {(data?.steps ?? 0).toLocaleString("en-US")}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {t("الهدف", "Goal")}: {(goal?.steps_target ?? 8000).toLocaleString("en-US")}
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => handleAddSteps(1000)}
                className="flex-1 py-1.5 rounded-lg bg-[var(--bg-surface)] text-[11px] font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                +1K
              </button>
              <button
                onClick={() => setQuickActivityOpen((v) => !v)}
                className="flex-1 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 text-[11px] font-semibold hover:bg-amber-500/25 cursor-pointer"
              >
                +{t("تمرين", "Workout")}
              </button>
            </div>
          </div>

          {/* Current Weight Card */}
          <Link href="/analytics" className="calora-card p-4 flex flex-col justify-between hover:border-[var(--border-strong)] transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("الوزن الحالي", "Current Weight")}
              </span>
              <Scale className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="my-2">
              <div className="text-xl font-bold tabular-nums">
                {data?.current_weight_kg ?? "—"}
                <span className="text-xs font-normal text-[var(--text-muted)] ms-1">
                  {t("كجم", "kg")}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {t("المستهدف", "Target")}: {data?.target_weight_kg ?? "—"} {t("كجم", "kg")}
              </div>
            </div>
            <div className="text-[11px] text-emerald-400 font-medium">
              {t("تسجيل قياس جديد ←", "Log weight →")}
            </div>
          </Link>

          {/* Goal Progress Card */}
          <Link href="/onboarding" className="calora-card p-4 flex flex-col justify-between hover:border-[var(--border-strong)] transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("التقدم للهدف", "Goal Progress")}
              </span>
              <TrendingUp className="h-4 w-4 text-[var(--accent-lime)]" />
            </div>
            <div className="my-2">
              <div className="text-xl font-bold tabular-nums text-[var(--accent-lime)]">
                {data?.goal_progress_pct ?? 0}%
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden mt-2">
                <div
                  className="h-full bg-[var(--accent-lime)] rounded-full"
                  style={{ width: `${data?.goal_progress_pct ?? 0}%` }}
                />
              </div>
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate">
              {goal?.formula_used || "Mifflin-St Jeor"}
            </div>
          </Link>
        </section>
      </div>

      {/* Quick Workout Logger Drawer */}
      {quickActivityOpen && (
        <form onSubmit={handleAddActivity} className="calora-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
              {t("نوع النشاط", "Activity")}
            </label>
            <input
              value={actName}
              onChange={(e) => setActName(e.target.value)}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
              {t("المدة (دقيقة)", "Minutes")}
            </label>
            <input
              type="number"
              value={actDuration}
              onChange={(e) => setActDuration(Number(e.target.value))}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
              {t("السعرات المحروقة", "Burned kcal")}
            </label>
            <input
              type="number"
              value={actCalories}
              onChange={(e) => setActCalories(Number(e.target.value))}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="py-2 px-4 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{t("حفظ النشاط", "Save Activity")}</span>
          </button>
        </form>
      )}

      {/* Daily Meals Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold">
            {t("الوجبات اليومية", "Today's Meals")}
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyYesterday}
              className="px-3 py-1.5 rounded-xl calora-surface text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{t("نسخ الأمس", "Copy Yesterday")}</span>
            </button>
            <Link
              href={`/log?date=${selectedDate}`}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t("إضافة وجبة", "Add Meal")}</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {mealSlots.map((slot) => {
            const SlotIcon = slot.Icon;
            const slotMeals = (data?.meals || []).filter((m) => m.meal_slot === slot.key);
            const slotCalories = Math.round(
              slotMeals.reduce((acc, m) => acc + (m.total_calories || 0), 0)
            );
            const slotProtein = Math.round(
              slotMeals.reduce((acc, m) => acc + (m.total_protein_g || 0), 0)
            );

            return (
              <div key={slot.key} className="calora-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-lime)]">
                      <SlotIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold">{t(slot.labelAr, slot.labelEn)}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {slotCalories} {t("سعرة", "kcal")} • {slotProtein}g {t("بروتين", "P")}
                      </div>
                    </div>
                  </div>

                  <Link
                    href={`/log?slot=${slot.key}&date=${selectedDate}`}
                    className="h-8 w-8 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--accent-lime)] hover:text-[var(--accent-lime-fg)] flex items-center justify-center transition"
                    aria-label={t("إضافة للوجبة", "Add to meal")}
                  >
                    <Plus className="h-4 w-4" />
                  </Link>
                </div>

                {loading ? (
                  <div className="h-12 rounded-xl bg-[var(--bg-surface)] animate-pulse" />
                ) : slotMeals.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)] py-3 text-center rounded-xl border border-dashed border-[var(--border-subtle)]">
                    {t("لم تُسجَّل وجبات بعد", "No meals logged yet")}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {slotMeals.map((meal) => (
                      <div
                        key={meal.id}
                        className="calora-surface p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-semibold truncate">
                            {meal.title_ar}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
                            <span className="font-bold text-[var(--text-primary)]">
                              {meal.total_calories !== null ? `${Math.round(meal.total_calories)} ${t("سعرة", "kcal")}` : t("غير متوفر", "N/A")}
                            </span>
                            <span className="text-sky-400">
                              P {meal.total_protein_g !== null ? `${Math.round(meal.total_protein_g)}g` : "—"}
                            </span>
                            <span className="text-amber-400">
                              C {meal.total_carbs_g !== null ? `${Math.round(meal.total_carbs_g)}g` : "—"}
                            </span>
                            <span className="text-rose-400">
                              F {meal.total_fat_g !== null ? `${Math.round(meal.total_fat_g)}g` : "—"}
                            </span>
                            <ReliabilityBadge status={meal.reliability_status} compact />
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteMeal(meal.id)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          title={t("حذف الوجبة", "Delete meal")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

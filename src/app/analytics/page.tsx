"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  BarChart3,
  Scale,
  Download,
  Printer,
  CheckCircle2,
  ArrowLeftRight,
  Calculator,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { useApp } from "@/components/providers/AppProvider";
import type { FoodRecord } from "@/types/calora";

interface AnalyticsData {
  summary: {
    avg_calories: number;
    avg_protein_g: number;
    avg_fiber_g: number;
    avg_spend_sar: number;
    adherence_pct: number;
    weight_delta_kg: number;
    logged_days: number;
  };
  daily_trend: Array<Record<string, unknown>>;
  weight_trend: Array<{ log_date: string; weight_kg: number; moving_avg_7d: number; waist_cm: number | null }>;
  top_meals: Array<{ title_ar: string; times: number; avg_calories: number }>;
  top_restaurants: Array<{ name_ar: string; visits: number; total_calories: number; total_spend_sar: number }>;
  under_target_nutrients: Array<{ name_ar: string; avg: number; target: number; unit: string }>;
  insights_ar: string[];
  goal_revision_suggestion: { recommended_calories: number; reason_ar: string } | null;
}

export default function AnalyticsPage() {
  const { goal, refreshAuth, t } = useApp();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [tab, setTab] = useState<"progress" | "weight" | "tools">("progress");

  // Weight & Measurements form
  const [weightKg, setWeightKg] = useState(81.2);
  const [waistCm, setWaistCm] = useState("89.5");
  const [bodyFat, setBodyFat] = useState("");
  const [weightNote, setWeightNote] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Tools state: Unit Converter & Product Comparator
  const [convValue, setConvValue] = useState(1);
  const [convFrom, setConvFrom] = useState<"cup_rice" | "tbsp_oil" | "raw_to_cooked_chicken" | "raw_to_cooked_rice">("raw_to_cooked_rice");
  const [compA, setCompA] = useState("food-chicken-breast-grilled");
  const [compB, setCompB] = useState("food-salmon-grilled");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadAnalytics = useCallback(async () => {
    const [aRes, fRes] = await Promise.all([fetch("/api/analytics"), fetch("/api/foods")]);
    if (aRes.ok) setData(await aRes.json());
    if (fRes.ok) {
      const fd = await fRes.json();
      setFoods(fd.foods || []);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleLogWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/weights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weight_kg: weightKg,
        waist_cm: waistCm ? Number(waistCm) : null,
        body_fat_pct: bodyFat ? Number(bodyFat) : null,
        notes: weightNote,
      }),
    });
    if (res.ok) {
      loadAnalytics();
      showToast(t("تم تسجيل الوزن والمقاسات وتحديث المتوسط الأسبوعي!", "Weight logged & moving average updated!"));
    }
  };

  const handleApproveGoalRevision = async (newCal: number) => {
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manual_goal: {
          calories_target: newCal,
          protein_g: goal?.protein_g || 160,
          carbs_g: Math.max(100, Math.round((newCal - (goal?.protein_g || 160) * 4 - (goal?.fat_g || 65) * 9) / 4)),
          fat_g: goal?.fat_g || 65,
        },
      }),
    });
    if (res.ok) {
      await refreshAuth();
      loadAnalytics();
      showToast(t(`تم اعتماد الهدف الجديد (${newCal} سعرة) بموافقتك!`, "New calorie target approved!"));
    }
  };

  const conversionResult = () => {
    switch (convFrom) {
      case "raw_to_cooked_rice":
        return `${convValue} جم أرز نيء ≈ ${Math.round(convValue * 2.8)} جم أرز مطبوخ (نسبة الامتصاص 2.8×)`;
      case "raw_to_cooked_chicken":
        return `${convValue} جم صدر دجاج نيء ≈ ${Math.round(convValue * 0.74)} جم دجاج مشوي (فقد سوائل 26%)`;
      case "cup_rice":
        return `${convValue} كوب أرز مطبوخ ≈ ${Math.round(convValue * 158)} جم (${Math.round(convValue * 205)} سعرة)`;
      case "tbsp_oil":
        return `${convValue} ملعقة كبيرة زيت زيتون ≈ ${(convValue * 13.5).toFixed(1)} جم (${Math.round(convValue * 119)} سعرة)`;
    }
  };

  const foodA = foods.find((f) => f.id === compA);
  const foodB = foods.find((f) => f.id === compB);

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-[var(--accent-lime)]" />
            <span>{t("التحليل الذكي للتقدم والأدوات الغذائية", "Smart Progress Analytics & Tools")}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("اتجاه الوزن الأسبوعي، تحليل الالتزام، الإنفاق الغذائي، ومقارنة المنتجات.", "7-day moving weight trend, adherence, spending in SAR, and food utilities.")}
          </p>
        </div>

        <div className="flex gap-2">
          <a
            href="/api/account?format=csv"
            className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent-lime)]" />
            <span>CSV</span>
          </a>
          <button
            onClick={() => window.print()}
            className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-sky-400" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex gap-1.5">
        {[
          { id: "progress", ar: "التقارير الذكية والرسوم", en: "Smart Reports" },
          { id: "weight", ar: "الوزن والمقاسات", en: "Weight & Body" },
          { id: "tools", ar: "حاسبات ومقارنة المنتجات", en: "Calculators & Compare" },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === item.id
                ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                : "calora-surface text-[var(--text-secondary)]"
            }`}
          >
            {t(item.ar, item.en)}
          </button>
        ))}
      </div>

      {/* TAB 1: SMART PROGRESS ANALYTICS */}
      {tab === "progress" && data && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
            <div className="calora-card p-3.5">
              <div className="text-[11px] text-[var(--text-secondary)]">{t("متوسط السعرات", "Avg Calories")}</div>
              <div className="text-xl font-bold text-[var(--accent-lime)] mt-1">{data.summary.avg_calories}</div>
            </div>
            <div className="calora-card p-3.5">
              <div className="text-[11px] text-[var(--text-secondary)]">{t("متوسط البروتين", "Avg Protein")}</div>
              <div className="text-xl font-bold text-sky-400 mt-1">{data.summary.avg_protein_g}g</div>
            </div>
            <div className="calora-card p-3.5">
              <div className="text-[11px] text-[var(--text-secondary)]">{t("الالتزام بالخطة", "Adherence")}</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">{data.summary.adherence_pct}%</div>
            </div>
            <div className="calora-card p-3.5">
              <div className="text-[11px] text-[var(--text-secondary)]">{t("تغيّر المتوسط الأسبوعي", "Weight Trend")}</div>
              <div className="text-xl font-bold mt-1 inline-block" dir="ltr">
                {data.summary.weight_delta_kg > 0 ? "+" : ""}
                {data.summary.weight_delta_kg} kg
              </div>
            </div>
            <div className="calora-card p-3.5 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-[var(--text-secondary)]">{t("متوسط الإنفاق اليومي", "Avg Daily Spend")}</div>
              <div className="text-xl font-bold text-amber-400 mt-1">
                {data.summary.avg_spend_sar} {t("ر.س", "SAR")}
              </div>
            </div>
          </div>

          {/* Non-Judgmental Actionable Insights + Opt-In Goal Revision */}
          <div className="calora-card p-4 space-y-2.5">
            <div className="text-sm font-bold flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[var(--accent-lime)]" />
              <span>{t("ملاحظات وتوصيات ذكية (دون لوم)", "Actionable Non-Judgmental Insights")}</span>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              {data.insights_ar.map((ins, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{ins}</span>
                </li>
              ))}
            </ul>

            {data.goal_revision_suggestion && (
              <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-amber-200">{data.goal_revision_suggestion.reason_ar}</span>
                <button
                  onClick={() =>
                    handleApproveGoalRevision(data.goal_revision_suggestion!.recommended_calories)
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold cursor-pointer shrink-0"
                >
                  {t("موافق — طبّق التعديل", "Approve & Apply")}
                </button>
              </div>
            )}
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="calora-card p-4 space-y-3">
              <h2 className="text-sm font-bold">{t("تطور الوزن والمتوسط الأسبوعي (7 أيام)", "Weight & 7-Day Moving Average")}</h2>
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.weight_trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="log_date" tick={{ fontSize: 10, fill: "#94A3B8" }} tickFormatter={(v) => String(v).slice(5)} />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10, fill: "#94A3B8" }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#11141A", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="weight_kg" name="الوزن اليومي" stroke="#64748B" strokeWidth={1.5} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="moving_avg_7d" name="المتوسط الأسبوعي" stroke="#A3E635" strokeWidth={3} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="calora-card p-4 space-y-3">
              <h2 className="text-sm font-bold">{t("السعرات اليومية المستهلكة", "Daily Calories Consumed")}</h2>
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily_trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="log_date" tick={{ fontSize: 10, fill: "#94A3B8" }} tickFormatter={(v) => String(v).slice(5)} />
                    <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#11141A", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }}
                    />
                    <Bar dataKey="calories" name="السعرات" fill="#A3E635" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="protein_g" name="البروتين (جم)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Top Meals, Top Restaurants, Deficient Nutrients */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="calora-card p-4 space-y-2.5">
              <h3 className="text-xs font-bold">{t("أكثر الوجبات تكراراً", "Most Frequent Meals")}</h3>
              {data.top_meals.map((m, i) => (
                <div key={i} className="calora-surface p-2.5 flex justify-between text-xs">
                  <span className="truncate pe-2">{m.title_ar}</span>
                  <span className="tabular-nums text-[var(--accent-lime)] font-bold shrink-0">{m.times}×</span>
                </div>
              ))}
            </div>

            <div className="calora-card p-4 space-y-2.5">
              <h3 className="text-xs font-bold">{t("أكثر المطاعم استهلاكاً للسعرات", "Top Restaurants by Calories")}</h3>
              {data.top_restaurants.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-3">{t("لم تُسجل وجبات مطاعم بعد", "No restaurant meals yet")}</div>
              ) : (
                data.top_restaurants.map((r, i) => (
                  <div key={i} className="calora-surface p-2.5 flex justify-between text-xs">
                    <span>{r.name_ar} ({r.visits}×)</span>
                    <span className="tabular-nums font-bold">{r.total_calories} kcal</span>
                  </div>
                ))
              )}
            </div>

            <div className="calora-card p-4 space-y-2.5">
              <h3 className="text-xs font-bold">{t("عناصر أقل من الهدف", "Under-Target Nutrients")}</h3>
              {data.under_target_nutrients.length === 0 ? (
                <div className="text-xs text-emerald-400 py-3">{t("جميع العناصر الأساسية ضمن الهدف الممتاز!", "All tracked nutrients are on target!")}</div>
              ) : (
                data.under_target_nutrients.map((n, i) => (
                  <div key={i} className="calora-surface p-2.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-amber-400">
                      <AlertCircle className="h-3.5 w-3.5" /> {n.name_ar}
                    </span>
                    <span className="tabular-nums">{n.avg} / {n.target} {n.unit}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WEIGHT & BODY MEASUREMENTS */}
      {tab === "weight" && (
        <form onSubmit={handleLogWeight} className="calora-card p-5 space-y-4 max-w-xl">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Scale className="h-5 w-5 text-[var(--accent-lime)]" />
            <span>{t("تسجيل الوزن ومقاسات الجسم", "Log Weight & Body Measurements")}</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الوزن (كجم)", "Weight (kg)")}</label>
              <input
                type="number"
                step="0.1"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value))}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("محيط الخصر (سم)", "Waist (cm)")}</label>
              <input
                type="number"
                step="0.1"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("نسبة الدهون %", "Body Fat %")}</label>
              <input
                type="number"
                step="0.5"
                value={bodyFat}
                onChange={(e) => setBodyFat(e.target.value)}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <input
            value={weightNote}
            onChange={(e) => setWeightNote(e.target.value)}
            placeholder={t("ملاحظة اختيارية (مثل: وزن الصباح بعد النوم)", "Optional note")}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
          >
            {t("حفظ القياس الجديد", "Save Measurement")}
          </button>
        </form>
      )}

      {/* TAB 3: NUTRITION UTILITIES (UNIT CONVERTER & PRODUCT COMPARATOR) */}
      {tab === "tools" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Unit & Raw/Cooked Converter */}
          <div className="calora-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[var(--accent-lime)]" />
              <span>{t("حاسبة تحويل المقادير (نيء ↔ مطبوخ / أكواب ↔ جرام)", "Cooking & Unit Converter")}</span>
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                value={convValue}
                onChange={(e) => setConvValue(Number(e.target.value))}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm tabular-nums"
              />
              <select
                value={convFrom}
                onChange={(e) => setConvFrom(e.target.value as typeof convFrom)}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                <option value="raw_to_cooked_rice">{t("أرز نيء ← مطبوخ (جم)", "Raw → Cooked Rice (g)")}</option>
                <option value="raw_to_cooked_chicken">{t("دجاج نيء ← مشوي (جم)", "Raw → Grilled Chicken (g)")}</option>
                <option value="cup_rice">{t("كوب أرز مطبوخ ← جرام", "Cup Cooked Rice → g")}</option>
                <option value="tbsp_oil">{t("ملعقة كبيرة زيت ← جرام وسعرات", "Tbsp Olive Oil → g/kcal")}</option>
              </select>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--accent-lime)]/12 border border-[var(--accent-lime)]/25 text-xs font-bold text-[var(--accent-lime)]">
              {conversionResult()}
            </div>
          </div>

          {/* Product-to-Product Comparison */}
          <div className="calora-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-sky-400" />
              <span>{t("مقارنة منتجين غذائيين (لكل 100 جرام)", "Compare Two Foods (per 100g)")}</span>
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={compA}
                onChange={(e) => setCompA(e.target.value)}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-2 text-xs"
              >
                {foods.map((f) => (
                  <option key={f.id} value={f.id}>{f.name_ar}</option>
                ))}
              </select>
              <select
                value={compB}
                onChange={(e) => setCompB(e.target.value)}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-2 text-xs"
              >
                {foods.map((f) => (
                  <option key={f.id} value={f.id}>{f.name_ar}</option>
                ))}
              </select>
            </div>
            {foodA && foodB && (
              <div className="grid grid-cols-3 gap-2 text-xs text-center tabular-nums">
                <div className="text-[var(--text-muted)]">{t("العنصر", "Metric")}</div>
                <div className="font-bold truncate">{foodA.name_ar.split("(")[0]}</div>
                <div className="font-bold truncate">{foodB.name_ar.split("(")[0]}</div>

                <div className="calora-surface py-1.5">{t("السعرات", "Kcal")}</div>
                <div className="calora-surface py-1.5 font-bold text-[var(--accent-lime)]">{foodA.calories_per_100 ?? "—"}</div>
                <div className="calora-surface py-1.5 font-bold text-[var(--accent-lime)]">{foodB.calories_per_100 ?? "—"}</div>

                <div className="calora-surface py-1.5">{t("بروتين", "Protein")}</div>
                <div className="calora-surface py-1.5 text-sky-400">{foodA.protein_per_100 ?? "—"}g</div>
                <div className="calora-surface py-1.5 text-sky-400">{foodB.protein_per_100 ?? "—"}g</div>

                <div className="calora-surface py-1.5">{t("دهون", "Fat")}</div>
                <div className="calora-surface py-1.5 text-rose-400">{foodA.fat_per_100 ?? "—"}g</div>
                <div className="calora-surface py-1.5 text-rose-400">{foodB.fat_per_100 ?? "—"}g</div>

                <div className="calora-surface py-1.5">{t("مؤشر الشبع", "Satiety")}</div>
                <div className="calora-surface py-1.5 text-emerald-400">{foodA.satiety_index}×</div>
                <div className="calora-surface py-1.5 text-emerald-400">{foodB.satiety_index}×</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

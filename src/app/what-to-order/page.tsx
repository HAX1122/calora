"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag, Sparkles, ArrowDownRight, CheckCircle2, MapPin, Plus } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { ReliabilityBadge } from "@/components/ui/ReliabilityBadge";
import type { MenuItem, MenuOption } from "@/types/calora";

interface Recommendation {
  item: MenuItem;
  restaurant_name_ar: string;
  restaurant_name_en: string;
  nearest_district_ar: string;
  match_score: number;
  fits_directly: boolean;
  smart_swaps: Array<{
    option: MenuOption;
    new_calories: number;
    new_price_sar: number | null;
    new_protein_g: number | null;
    reason_ar: string;
  }>;
}

export default function WhatToOrderPage() {
  const router = useRouter();
  const { t } = useApp();
  const [prompt, setPrompt] = useState(
    "معي 30 ريال وباقي لي 600 سعرة وأحتاج 40 جرام بروتين وأبي مطعم قريب مني"
  );
  const [maxBudget, setMaxBudget] = useState(35);
  const [maxCal, setMaxCal] = useState(600);
  const [minPro, setMinPro] = useState(35);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const searchOrders = async (useTextPrompt = true) => {
    setLoading(true);
    try {
      const res = await fetch("/api/ai/what-to-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          useTextPrompt
            ? { prompt }
            : { max_budget_sar: maxBudget, max_calories: maxCal, min_protein_g: minPro }
        ),
      });
      if (res.ok) {
        const data = await res.json();
        setRecs(data.recommendations || []);
        if (data.criteria) {
          setMaxBudget(data.criteria.max_budget_sar);
          setMaxCal(data.criteria.max_calories);
          setMinPro(data.criteria.min_protein_g);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    searchOrders(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogOrder = async (
    rec: Recommendation,
    swap?: Recommendation["smart_swaps"][0]
  ) => {
    const cal = swap ? swap.new_calories : rec.item.calories;
    const pro = swap ? swap.new_protein_g : rec.item.protein_g;
    const price = swap ? swap.new_price_sar : rec.item.price_sar;
    const title = swap
      ? `${rec.item.name_ar} — ${rec.restaurant_name_ar} (${swap.option.name_ar})`
      : `${rec.item.name_ar} — ${rec.restaurant_name_ar}`;

    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meal_slot: "lunch",
        source_type: "restaurant",
        restaurant_id: rec.item.restaurant_id,
        menu_item_id: rec.item.id,
        title_ar: title,
        cost_sar: price,
        total_calories: cal,
        total_protein_g: pro,
        total_carbs_g: rec.item.carbs_g,
        total_fat_g: rec.item.fat_g,
        reliability_status: rec.item.reliability_status,
      }),
    });
    if (res.ok) {
      setToast(t("تم تسجيل الطلب في سجل يومك!", "Order logged to today!"));
      setTimeout(() => router.push("/"), 800);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}

      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
          <ShoppingBag className="h-4 w-4" />
          <span>{t("مساعد طلبات المطاعم الذكي — جدة", "Smart Jeddah Restaurant Order Assistant")}</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
          {t("«وش أطلب اليوم؟»", "What Should I Order Today?")}
        </h1>
      </div>

      {/* Query & Sliders Box */}
      <div className="calora-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="flex-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
          />
          <button
            onClick={() => searchOrders(true)}
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>{loading ? t("جاري الترشيح...", "Matching...") : t("رشّح لي أفضل طلب", "Find Best Orders")}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="calora-surface p-3 space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t("الميزانية القصوى", "Max Budget")}</span>
              <b className="tabular-nums text-[var(--accent-lime)]">{maxBudget} {t("ر.س", "SAR")}</b>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={maxBudget}
              onChange={(e) => setMaxBudget(Number(e.target.value))}
              onMouseUp={() => searchOrders(false)}
              className="w-full accent-lime-400"
            />
          </div>
          <div className="calora-surface p-3 space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t("أقصى سعرات", "Max Calories")}</span>
              <b className="tabular-nums text-amber-400">{maxCal} kcal</b>
            </div>
            <input
              type="range"
              min={200}
              max={1200}
              step={25}
              value={maxCal}
              onChange={(e) => setMaxCal(Number(e.target.value))}
              onMouseUp={() => searchOrders(false)}
              className="w-full accent-amber-400"
            />
          </div>
          <div className="calora-surface p-3 space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t("أقل بروتين مطلوب", "Min Protein")}</span>
              <b className="tabular-nums text-sky-400">{minPro}g</b>
            </div>
            <input
              type="range"
              min={10}
              max={70}
              step={5}
              value={minPro}
              onChange={(e) => setMinPro(Number(e.target.value))}
              onMouseUp={() => searchOrders(false)}
              className="w-full accent-sky-400"
            />
          </div>
        </div>
      </div>

      {/* Ranked Matches */}
      <div className="space-y-3">
        {recs.map((rec) => (
          <div key={rec.item.id} className="calora-card p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex gap-3">
                {rec.item.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={rec.item.image_url}
                    alt={rec.item.name_ar}
                    className="h-18 w-18 rounded-xl object-cover shrink-0"
                  />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-sky-400">{rec.restaurant_name_ar}</span>
                    <span className="text-[var(--text-muted)] flex items-center gap-0.5 text-[11px]">
                      <MapPin className="h-3 w-3" /> {rec.nearest_district_ar}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent-lime)]/15 text-[var(--accent-lime)] text-[10px] font-bold">
                      {t("توافق", "Match")} {rec.match_score}%
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold">{t(rec.item.name_ar, rec.item.name_en)}</h3>
                  <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                    <span className="font-bold">{rec.item.calories} kcal</span>
                    <span className="text-sky-400 font-semibold">P {rec.item.protein_g}g</span>
                    <span className="text-amber-400">C {rec.item.carbs_g}g</span>
                    <span className="text-rose-400">F {rec.item.fat_g}g</span>
                    {rec.item.price_sar !== null && (
                      <span className="text-emerald-400 font-bold">{rec.item.price_sar} {t("ر.س", "SAR")}</span>
                    )}
                    <ReliabilityBadge status={rec.item.reliability_status} compact />
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleLogOrder(rec)}
                className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t("سجّل الطلب", "Log Order")}</span>
              </button>
            </div>

            {/* Smart Order Modifications showing Before vs After */}
            {rec.smart_swaps.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                <div className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  <span>{t("تعديلات ذكية مقترحة على الطلب (قبل ← بعد):", "Smart Order Tweaks (Before → After):")}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {rec.smart_swaps.map((sw) => (
                    <div key={sw.option.id} className="calora-surface p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold">{sw.option.name_ar}</div>
                        <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {rec.item.calories} ← <b className="text-[var(--accent-lime)]">{sw.new_calories} kcal</b>
                          {" • "}
                          {sw.reason_ar}
                        </div>
                      </div>
                      <button
                        onClick={() => handleLogOrder(rec, sw)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{t("سجّل بالتعديل", "Log Tweaked")}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

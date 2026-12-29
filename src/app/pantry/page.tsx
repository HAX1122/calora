"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Refrigerator,
  Plus,
  Trash2,
  Sparkles,
  ShoppingCart,
  AlertTriangle,
  Check,
  Barcode,
  Receipt,
  Mic,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import type { FoodRecord } from "@/types/calora";

interface PantryRow {
  id: string;
  food_id: string | null;
  name_ar: string;
  quantity_g: number;
  cooking_state: string;
  expiry_date: string | null;
  days_until_expiry: number | null;
  is_expiring_soon: boolean;
  is_expired: boolean;
  estimated_cost_sar: number | null;
}

interface ShoppingRow {
  id: string;
  title_ar: string;
  quantity_label: string;
  estimated_cost_sar: number | null;
  is_checked: boolean;
}

export default function PantryPage() {
  const { t } = useApp();
  const [pantry, setPantry] = useState<PantryRow[]>([]);
  const [shopping, setShopping] = useState<ShoppingRow[]>([]);
  const [foods, setFoods] = useState<FoodRecord[]>([]);

  // Add Form
  const [selectedFoodId, setSelectedFoodId] = useState("");
  const [customName, setCustomName] = useState("");
  const [qtyG, setQtyG] = useState(500);
  const [expiryDate, setExpiryDate] = useState(
    () => new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
  );
  const [addedVia, setAddedVia] = useState<"manual" | "barcode" | "camera" | "voice" | "receipt">("manual");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadData = useCallback(async () => {
    const [pRes, fRes] = await Promise.all([fetch("/api/pantry"), fetch("/api/foods")]);
    if (pRes.ok) {
      const d = await pRes.json();
      setPantry(d.pantry || []);
      setShopping(d.shopping_list || []);
    }
    if (fRes.ok) {
      const d = await fRes.json();
      setFoods(d.foods || []);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/pantry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        food_id: selectedFoodId || null,
        name_ar: customName || undefined,
        quantity_g: qtyG,
        expiry_date: expiryDate || null,
        added_via: addedVia,
      }),
    });
    if (res.ok) {
      setCustomName("");
      setSelectedFoodId("");
      loadData();
      showToast(t("تمت إضافة المنتج إلى ثلاجتك!", "Added to My Fridge!"));
    }
  };

  const handleGenerateShopping = async () => {
    const res = await fetch("/api/pantry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_shopping_list" }),
    });
    const out = await res.json();
    loadData();
    showToast(
      out.added > 0
        ? t(`تم توليد ${out.added} نواقص في قائمة التسوق تلقائياً`, `Added ${out.added} missing staples`)
        : t("ثلاجتك مكتملة بالمكونات الأساسية حالياً!", "Your fridge already has all essentials!")
    );
  };

  const handleToggleShopping = async (id: string) => {
    await fetch("/api/pantry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_shopping", id }),
    });
    loadData();
  };

  const handleDelete = async (id: string, target: "pantry" | "shopping") => {
    await fetch(`/api/pantry?id=${encodeURIComponent(id)}&target=${target}`, {
      method: "DELETE",
    });
    loadData();
  };

  const totalShopCost = shopping
    .filter((s) => !s.is_checked)
    .reduce((a, s) => a + (s.estimated_cost_sar || 0), 0);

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
            <Refrigerator className="h-6 w-6 text-[var(--accent-lime)]" />
            <span>{t("«ثلاجتي» — المخزون الذكي", "My Smart Fridge")}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {t(
              "تابع كميات منزلك وتواريخ الصلاحية — ويُخصم الاستهلاك تلقائياً عند تحضير أي وجبة.",
              "Track home ingredients & expiry dates — quantities auto-deduct when you cook."
            )}
          </p>
        </div>

        <Link
          href="/what-to-eat?pantry=1"
          className="px-4 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1.5"
        >
          <Sparkles className="h-4 w-4" />
          <span>{t("اقترح وجبة من ثلاجتي الآن", "Cook From My Fridge")}</span>
        </Link>
      </div>

      {/* Add to Fridge Card */}
      <form onSubmit={handleAddItem} className="calora-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold">{t("إضافة منتج إلى الثلاجة", "Add Item to Fridge")}</div>
          <div className="flex gap-1.5 text-[11px]">
            {[
              { id: "manual", icon: Plus, ar: "كتابة" },
              { id: "barcode", icon: Barcode, ar: "باركود" },
              { id: "voice", icon: Mic, ar: "صوت" },
              { id: "receipt", icon: Receipt, ar: "فاتورة" },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => setAddedVia(m.id as typeof addedVia)}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer ${
                    addedVia === m.id
                      ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold"
                      : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{m.ar}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <select
            value={selectedFoodId}
            onChange={(e) => setSelectedFoodId(e.target.value)}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          >
            <option value="">{t("-- اختر من قاعدة البيانات --", "-- Select verified food --")}</option>
            {foods.map((f) => (
              <option key={f.id} value={f.id}>
                {t(f.name_ar, f.name_en)}
              </option>
            ))}
          </select>

          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder={t("أو اكتب اسم المنتج / رقم الباركود", "Or type product name")}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
          />

          <input
            type="number"
            min={10}
            value={qtyG}
            onChange={(e) => setQtyG(Number(e.target.value))}
            placeholder={t("الكمية بالجرام", "Grams")}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
          />

          <div className="flex gap-2">
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="flex-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-2 text-xs tabular-nums"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer shrink-0"
            >
              {t("إضافة", "Add")}
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Pantry Stock List */}
        <div className="lg:col-span-7 space-y-2.5">
          <h2 className="text-sm font-bold">{t("المتوفر حالياً (مرتب حسب قرب انتهاء الصلاحية)", "Current Stock (Sorted by Expiry)")}</h2>
          {pantry.map((item) => (
            <div
              key={item.id}
              className={`calora-card p-3.5 flex items-center justify-between gap-3 ${
                item.is_expiring_soon ? "border-amber-500/40" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm truncate">{item.name_ar}</span>
                  {item.is_expiring_soon && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-bold flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {t(`ينتهي خلال ${item.days_until_expiry} يوم`, `Expires in ${item.days_until_expiry}d`)}
                    </span>
                  )}
                  {item.is_expired && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 text-[10px] font-bold">
                      {t("منتهي الصلاحية", "Expired")}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-1">
                  {t("المتوفر:", "Stock:")} <b className="text-[var(--accent-lime)]">{Math.round(item.quantity_g)} جم</b>
                  {item.expiry_date ? ` • ${t("الانتهاء:", "Exp:")} ${item.expiry_date}` : ""}
                </div>
              </div>
              <button
                onClick={() => handleDelete(item.id, "pantry")}
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Automatic Shopping List */}
        <div className="lg:col-span-5 calora-card p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <ShoppingCart className="h-4 w-4 text-[var(--accent-lime)]" />
              <span>{t("قائمة التسوق التلقائية", "Auto Shopping List")}</span>
            </h2>
            <button
              onClick={handleGenerateShopping}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] text-[11px] font-bold text-[var(--accent-lime)] cursor-pointer"
            >
              {t("توليد النواقص", "Generate Missing")}
            </button>
          </div>

          {shopping.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-6 text-center">
              {t("اضغط «توليد النواقص» لإنشاء قائمة تسوق تلقائية مع التكلفة التقديرية.", "Click Generate Missing to create an auto shopping list.")}
            </div>
          ) : (
            <div className="space-y-2">
              {shopping.map((s) => (
                <div key={s.id} className="calora-surface p-2.5 flex items-center justify-between gap-2 text-xs">
                  <button
                    onClick={() => handleToggleShopping(s.id)}
                    className="flex items-center gap-2 text-start flex-1 cursor-pointer"
                  >
                    <span
                      className={`h-4 w-4 rounded flex items-center justify-center border ${
                        s.is_checked ? "bg-[var(--accent-lime)] border-transparent text-slate-950" : "border-[var(--border-strong)]"
                      }`}
                    >
                      {s.is_checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className={s.is_checked ? "line-through text-[var(--text-muted)]" : "font-medium"}>
                      {s.title_ar}
                    </span>
                  </button>
                  <div className="flex items-center gap-2 tabular-nums">
                    {s.estimated_cost_sar !== null && (
                      <span className="text-[11px] text-emerald-400">~{s.estimated_cost_sar} {t("ر.س", "SAR")}</span>
                    )}
                    <button onClick={() => handleDelete(s.id, "shopping")} className="text-[var(--text-muted)] hover:text-rose-400 cursor-pointer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between text-xs font-bold">
                <span>{t("التكلفة التقديرية للمتبقي:", "Estimated Total:")}</span>
                <span className="text-[var(--accent-lime)] tabular-nums">{totalShopCost.toFixed(1)} {t("ريال", "SAR")}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

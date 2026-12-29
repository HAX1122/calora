"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Search,
  Scale,
  Plus,
  CheckCircle2,
  Navigation,
  Upload,
  SlidersHorizontal,
  X,
  Info,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { ReliabilityBadge } from "@/components/ui/ReliabilityBadge";
import type { MenuItem, Restaurant } from "@/types/calora";

const CATEGORIES = [
  { id: "all", ar: "الكل", en: "All" },
  { id: "healthy", ar: "صحي", en: "Healthy" },
  { id: "broast", ar: "بروست", en: "Broast" },
  { id: "shawarma", ar: "شاورما", en: "Shawarma" },
  { id: "burger", ar: "برجر", en: "Burger" },
  { id: "mandi_kabsa", ar: "مندي وكبسة", en: "Mandi & Kabsa" },
  { id: "local", ar: "محلي", en: "Local" },
  { id: "popular", ar: "شعبي", en: "Popular" },
  { id: "global", ar: "عالمي", en: "Global" },
  { id: "pizza", ar: "بيتزا", en: "Pizza" },
  { id: "asian", ar: "آسيوي", en: "Asian" },
  { id: "cafe", ar: "مقاهي", en: "Cafes" },
  { id: "juice", ar: "عصائر", en: "Juices" },
  { id: "bakery_sweets", ar: "مخابز وحلويات", en: "Bakery" },
  { id: "cloud_kitchen", ar: "مطابخ سحابية", en: "Cloud Kitchen" },
];

const FILTERS = [
  { id: "all", ar: "الكل", en: "All" },
  { id: "fits_remaining", ar: "يناسب سعراتي المتبقية", en: "Fits Remaining" },
  { id: "under_300", ar: "أقل من 300 سعرة", en: "< 300 kcal" },
  { id: "under_500", ar: "أقل من 500 سعرة", en: "< 500 kcal" },
  { id: "highest_protein", ar: "أعلى بروتين", en: "Highest Protein" },
  { id: "lowest_fat", ar: "أقل دهون", en: "Lowest Fat" },
  { id: "lowest_price", ar: "أقل سعر", en: "Lowest Price" },
  { id: "nearest", ar: "أقرب مطعم", en: "Nearest" },
  { id: "best_protein_per_sar", ar: "أفضل بروتين مقابل السعر", en: "Best Protein/SAR" },
  { id: "best_satiety_per_kcal", ar: "أعلى شبع مقابل السعرات", en: "Best Satiety/kcal" },
];

export default function RestaurantsPage() {
  const router = useRouter();
  const { t } = useApp();

  const [category, setCategory] = useState("all");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"restaurants" | "meals" | "map">("restaurants");
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [filteredItems, setFilteredItems] = useState<Array<MenuItem & { distance_km: number | null }>>([]);
  const [remainingCal, setRemainingCal] = useState(0);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);

  // Live Meal Customizer Modal State
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedOptIds, setSelectedOptIds] = useState<string[]>([]);
  const [portionFraction, setPortionFraction] = useState(1);
  const [qtyMultiplier, setQtyMultiplier] = useState(1);

  // Cross-Restaurant Meal Comparison
  const [compareItems, setCompareItems] = useState<MenuItem[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Missing Restaurant / Upload Menu Modal
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [subName, setSubName] = useState("");
  const [subDistrict, setSubDistrict] = useState("الروضة");
  const [subNotes, setSubNotes] = useState("");
  const [subFileName, setSubFileName] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchGuide = useCallback(async () => {
    const params = new URLSearchParams({ category, filter, search });
    if (userCoords) {
      params.set("lat", String(userCoords.lat));
      params.set("lng", String(userCoords.lng));
    }
    const res = await fetch(`/api/restaurants?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setRestaurants(data.restaurants || []);
      setFilteredItems(data.filtered_items || []);
      setRemainingCal(data.remaining_calories || 0);
    }
  }, [category, filter, search, userCoords]);

  useEffect(() => {
    fetchGuide();
  }, [fetchGuide]);

  const requestJeddahLocation = () => {
    if (!navigator.geolocation) {
      showToast(t("المتصفح لا يدعم تحديد الموقع", "Geolocation unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setFilter("nearest");
        showToast(t("تم تفعيل حساب المسافة لمطاعم جدة بعد موافقتك", "Distance enabled after consent"));
      },
      () => {
        // Use Central Jeddah (Tahlia) only if user explicitly triggers fallback
        setUserCoords({ lat: 21.5535, lng: 39.1563 });
        setFilter("nearest");
        showToast(t("تم ضبط الموقع التقريبي على وسط جدة (التحلية)", "Using Central Jeddah (Tahlia) reference"));
      }
    );
  };

  const toggleCompare = (item: MenuItem) => {
    setCompareItems((prev) => {
      if (prev.some((i) => i.id === item.id)) {
        return prev.filter((i) => i.id !== item.id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, item];
    });
  };

  // Compute live customized meal nutrition
  const computeCustomized = () => {
    if (!customizingItem) return null;
    const activeOpts = (customizingItem.options || []).filter((o) =>
      selectedOptIds.includes(o.id)
    );
    const scale = portionFraction * qtyMultiplier;
    const cal =
      customizingItem.calories !== null
        ? Math.max(
            0,
            Math.round(
              (customizingItem.calories + activeOpts.reduce((a, o) => a + o.calories_delta, 0)) *
                scale
            )
          )
        : null;
    const pro =
      customizingItem.protein_g !== null
        ? Math.max(
            0,
            Math.round(
              (customizingItem.protein_g + activeOpts.reduce((a, o) => a + o.protein_delta, 0)) *
                scale *
                10
            ) / 10
          )
        : null;
    const carb =
      customizingItem.carbs_g !== null
        ? Math.max(
            0,
            Math.round(
              (customizingItem.carbs_g + activeOpts.reduce((a, o) => a + o.carbs_delta, 0)) *
                scale *
                10
            ) / 10
          )
        : null;
    const fat =
      customizingItem.fat_g !== null
        ? Math.max(
            0,
            Math.round(
              (customizingItem.fat_g + activeOpts.reduce((a, o) => a + o.fat_delta, 0)) *
                scale *
                10
            ) / 10
          )
        : null;
    const price =
      customizingItem.price_sar !== null
        ? Math.max(
            0,
            Math.round(
              (customizingItem.price_sar + activeOpts.reduce((a, o) => a + o.price_delta_sar, 0)) *
                qtyMultiplier *
                10
            ) / 10
          )
        : null;

    return { cal, pro, carb, fat, price, activeOpts };
  };

  const handleLogCustomizedMeal = async () => {
    if (!customizingItem) return;
    const totals = computeCustomized();
    if (!totals) return;
    const optSummary = totals.activeOpts.map((o) => o.name_ar).join("، ");
    const titleAr = `${customizingItem.name_ar} (${customizingItem.restaurant_name_ar || "جدة"})${
      portionFraction < 1 ? ` — ${Math.round(portionFraction * 100)}%` : ""
    }${optSummary ? ` [${optSummary}]` : ""}`;

    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meal_slot: "lunch",
        source_type: "restaurant",
        restaurant_id: customizingItem.restaurant_id,
        menu_item_id: customizingItem.id,
        title_ar: titleAr,
        cost_sar: totals.price,
        total_calories: totals.cal,
        total_protein_g: totals.pro,
        total_carbs_g: totals.carb,
        total_fat_g: totals.fat,
        reliability_status: customizingItem.reliability_status,
      }),
    });
    if (res.ok) {
      setCustomizingItem(null);
      showToast(t("تم تسجيل وجبة المطعم وتحديث يومك!", "Restaurant meal logged!"));
      setTimeout(() => router.push("/"), 700);
    }
  };

  const handleSubmitMissingRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/restaurants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity_type: subFileName ? "menu_photo" : "restaurant",
        submitted_name: subName,
        district: subDistrict,
        notes: subNotes,
        menu_photo_name: subFileName || null,
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setSubmitModalOpen(false);
      setSubName("");
      setSubNotes("");
      setSubFileName("");
      showToast(out.message_ar);
    }
  };

  const customTotals = computeCustomized();

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-lime)]">
            <MapPin className="h-4 w-4" />
            <span>{t("مدينة جدة • المملكة العربية السعودية", "Jeddah • Saudi Arabia")}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
            {t("دليل مطاعم جدة بالسعرات والماكروز", "Jeddah Restaurants Nutrition Guide")}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={requestJeddahLocation}
            className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-lime)]"
          >
            <Navigation className="h-3.5 w-3.5 text-sky-400" />
            <span>{userCoords ? t("الموقع مفعّل", "Location On") : t("أقرب المطاعم لي", "Find Nearest")}</span>
          </button>
          <button
            onClick={() => setSubmitModalOpen(true)}
            className="px-3 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{t("أضف مطعم / ارفع منيو", "Add Restaurant / Menu")}</span>
          </button>
        </div>
      </div>

      {/* Honest Data Transparency Banner */}
      <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-200 flex items-start gap-2">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-400" />
        <span>
          {t(
            `يعرض الدليل ${restaurants.length} مطعماً و${filteredItems.length} وجبة مراجعة حالياً في جدة مع مصدر وتاريخ تحديث كل قيمة. لا نعرض سعرات وهمية، والتغطية تتوسع يومياً عبر المصادر الرسمية ومساهمات المستخدمين المراجعة.`,
            `Showing ${restaurants.length} Jeddah restaurants and ${filteredItems.length} verified/disclosed menu items with transparent source provenance.`
          )}
        </span>
      </div>

      {/* Search + View Switcher */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute top-3 start-3 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("ابحث باسم المطعم: البيك، بوغا، شاورمر، الطازج، الرومانسية، سيكشن بي...", "Search Jeddah restaurants...")}
            className="w-full rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] ps-9 pe-3 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
          />
        </div>
        <div className="flex gap-1 p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)]">
          {[
            { id: "restaurants", ar: "المطاعم", en: "Restaurants" },
            { id: "meals", ar: "كل الوجبات والفلاتر", en: "All Meals" },
            { id: "map", ar: "خريطة جدة", en: "Jeddah Map" },
          ].map((v) => (
            <button
              key={v.id}
              onClick={() => setViewMode(v.id as typeof viewMode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === v.id
                  ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {t(v.ar, v.en)}
            </button>
          ))}
        </div>
      </div>

      {/* 14 Category Chips */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border cursor-pointer transition ${
              category === c.id
                ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] border-transparent font-bold"
                : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
          >
            {t(c.ar, c.en)}
          </button>
        ))}
      </div>

      {/* 9 Smart Nutrition/Price/Distance Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <SlidersHorizontal className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => {
              setFilter(f.id);
              if (f.id !== "all") setViewMode("meals");
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
              filter === f.id
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                : "calora-surface text-[var(--text-secondary)]"
            }`}
          >
            {t(f.ar, f.en)}
            {f.id === "fits_remaining" ? ` (${Math.round(remainingCal)})` : ""}
          </button>
        ))}
      </div>

      {/* Floating Comparison Bar */}
      {compareItems.length > 0 && (
        <div className="calora-card p-3 border-[var(--accent-lime)]/50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold flex items-center gap-2">
            <Scale className="h-4 w-4 text-[var(--accent-lime)]" />
            <span>{t(`مقارنة ${compareItems.length} وجبات من مطاعم مختلفة`, `Comparing ${compareItems.length} meals`)}</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setCompareOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
            >
              {t("عرض جدول المقارنة", "Compare Side-by-Side")}
            </button>
            <button
              onClick={() => setCompareItems([])}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] text-xs cursor-pointer"
            >
              {t("مسح", "Clear")}
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: RESTAURANTS DIRECTORY CARDS */}
      {viewMode === "restaurants" && !selectedRest && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {restaurants.map((r) => (
            <div
              key={r.id}
              onClick={() => setSelectedRest(r)}
              className="calora-card overflow-hidden hover:border-[var(--accent-lime)]/50 transition cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="relative h-32 bg-[var(--bg-surface)]">
                  {r.cover_image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.cover_image_url} alt={r.name_ar} className="w-full h-full object-cover opacity-80" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="absolute top-2.5 start-2.5">
                    <ReliabilityBadge status={r.reliability_status} compact />
                  </div>
                  {r.distance_km !== null && r.distance_km !== undefined && (
                    <span className="absolute top-2.5 end-2.5 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-semibold">
                      {r.distance_km} {t("كم", "km")}
                    </span>
                  )}
                  <div className="absolute bottom-2.5 inset-x-3 text-white">
                    <h3 className="font-bold text-base leading-tight">{t(r.name_ar, r.name_en)}</h3>
                    <div className="text-[11px] opacity-80">
                      {r.branches?.map((b) => t(b.district_ar, b.district_en)).join(" • ")}
                    </div>
                  </div>
                </div>
                <div className="p-3.5 space-y-2">
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {t(r.description_ar || "", r.description_en || "")}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{r.menu_items?.length || 0} {t("وجبات موثقة/متاحة", "menu items")}</span>
                    <span>{"﷼".repeat(r.price_tier || 1)}</span>
                  </div>
                </div>
              </div>
              <div className="px-3.5 pb-3.5">
                <div className="w-full py-2 rounded-xl bg-[var(--bg-surface)] text-center text-xs font-bold text-[var(--accent-lime)]">
                  {t("استعرض المنيو والسعرات ←", "Explore Menu & Macros →")}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SELECTED RESTAURANT DETAIL VIEW */}
      {selectedRest && (
        <div className="space-y-4">
          <button
            onClick={() => setSelectedRest(null)}
            className="px-3.5 py-1.5 rounded-xl calora-surface text-xs font-semibold cursor-pointer"
          >
            {t("→ العودة لجميع مطاعم جدة", "← Back to all Jeddah restaurants")}
          </button>

          <div className="calora-card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">{t(selectedRest.name_ar, selectedRest.name_en)}</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {t(selectedRest.description_ar || "", selectedRest.description_en || "")}
                </p>
              </div>
              <ReliabilityBadge status={selectedRest.reliability_status} />
            </div>

            <div className="text-[11px] text-[var(--text-muted)]">
              {t("مصدر البيانات:", "Data Source:")} {selectedRest.data_source} • {t("آخر تحقق:", "Last verified:")}{" "}
              {selectedRest.last_verified_at.slice(0, 10)}
            </div>

            {/* Branches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              {(selectedRest.branches || []).map((b) => (
                <div key={b.id} className="calora-surface p-3 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--accent-lime)]" />
                    <span>{t(b.name_ar, b.name_en)}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{t(b.address_ar, b.address_en)}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {b.opening_hours} • {b.phone}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(selectedRest.menu_items || []).map((item) => (
              <div key={item.id} className="calora-card p-4 flex flex-col justify-between gap-3">
                <div className="flex gap-3">
                  {item.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image_url} alt={item.name_ar} className="h-20 w-20 rounded-xl object-cover shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold leading-snug">{t(item.name_ar, item.name_en)}</h3>
                      {item.price_sar !== null && (
                        <span className="text-xs font-bold text-[var(--accent-lime)] shrink-0 tabular-nums">
                          {item.price_sar} {t("ر.س", "SAR")}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {t(item.description_ar || "", item.description_en || "")}
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px] tabular-nums pt-0.5">
                      <span className="font-bold">{item.calories ?? "—"} kcal</span>
                      <span className="text-sky-400">P {item.protein_g ?? "—"}g</span>
                      <span className="text-amber-400">C {item.carbs_g ?? "—"}g</span>
                      <span className="text-rose-400">F {item.fat_g ?? "—"}g</span>
                    </div>
                    <ReliabilityBadge status={item.reliability_status} compact />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setCustomizingItem(item);
                      setSelectedOptIds([]);
                      setPortionFraction(1);
                      setQtyMultiplier(1);
                    }}
                    className="flex-1 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t("تخصيص وتسجيل الوجبة", "Customize & Log")}</span>
                  </button>
                  <button
                    onClick={() => toggleCompare(item)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      compareItems.some((c) => c.id === item.id)
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "calora-surface text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("قارن", "Compare")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 2: FILTERED MEALS ACROSS ALL JEDDAH RESTAURANTS */}
      {viewMode === "meals" && !selectedRest && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredItems.map((item) => (
            <div key={item.id} className="calora-card p-4 flex flex-col justify-between gap-3">
              <div className="flex gap-3">
                {item.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image_url} alt={item.name_ar} className="h-20 w-20 rounded-xl object-cover shrink-0" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] font-semibold text-sky-400">
                    {t(item.restaurant_name_ar || "", item.restaurant_name_en || "")}
                    {item.distance_km !== null ? ` • ${item.distance_km} ${t("كم", "km")}` : ""}
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold leading-snug">{t(item.name_ar, item.name_en)}</h3>
                    {item.price_sar !== null && (
                      <span className="text-xs font-bold text-[var(--accent-lime)] shrink-0 tabular-nums">
                        {item.price_sar} {t("ر.س", "SAR")}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                    <span className="font-bold">{item.calories ?? "—"} kcal</span>
                    <span className="text-sky-400">P {item.protein_g ?? "—"}g</span>
                    <span className="text-amber-400">C {item.carbs_g ?? "—"}g</span>
                    <span className="text-rose-400">F {item.fat_g ?? "—"}g</span>
                    {item.protein_g && item.price_sar && (
                      <span className="text-emerald-400">
                        {(item.protein_g / item.price_sar).toFixed(1)}g/{t("ريال", "SAR")}
                      </span>
                    )}
                  </div>
                  <ReliabilityBadge status={item.reliability_status} compact />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setCustomizingItem(item);
                    setSelectedOptIds([]);
                    setPortionFraction(1);
                    setQtyMultiplier(1);
                  }}
                  className="flex-1 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
                >
                  {t("تخصيص وتسجيل", "Customize & Log")}
                </button>
                <button
                  onClick={() => toggleCompare(item)}
                  className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold cursor-pointer"
                >
                  {compareItems.some((c) => c.id === item.id) ? t("✓ مضاف", "✓ Added") : t("قارن", "Compare")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 3: INTERACTIVE JEDDAH DISTRICTS MAP */}
      {viewMode === "map" && !selectedRest && (
        <div className="calora-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{t("خريطة توزيع مطاعم جدة حسب الأحياء", "Jeddah Neighborhoods Restaurant Map")}</h2>
            <span className="text-[11px] text-[var(--text-muted)]">{t("البحر الأحمر غرباً ← أحياء جدة", "Red Sea Coast • Jeddah")}</span>
          </div>
          <div className="relative h-80 rounded-2xl bg-[#0D141F] border border-[var(--border-subtle)] overflow-hidden">
            {/* Subtle Red Sea Coastline SVG */}
            <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 600 320">
              <path d="M0 0 L130 0 Q150 110 110 210 Q95 270 120 320 L0 320 Z" fill="#0284C7" />
              <line x1="150" y1="0" x2="150" y2="320" stroke="#94A3B8" strokeDasharray="4 4" />
              <line x1="300" y1="0" x2="300" y2="320" stroke="#94A3B8" strokeDasharray="4 4" />
              <line x1="0" y1="160" x2="600" y2="160" stroke="#94A3B8" strokeDasharray="4 4" />
            </svg>
            <div className="absolute top-3 start-4 text-[10px] text-sky-400 font-semibold">
              {t("البحر الأحمر — كورنيش جدة", "Red Sea — Jeddah Corniche")}
            </div>
            {/* Plot real GPS coordinates mapped to Jeddah bounding box (lat 21.50..21.75, lng 39.08..39.20) */}
            {restaurants.map((r) => {
              const b = r.branches?.[0];
              if (!b) return null;
              const topPct = Math.max(10, Math.min(88, ((21.75 - b.lat) / (21.75 - 21.5)) * 85 + 8));
              const leftPct = Math.max(18, Math.min(88, ((b.lng - 39.08) / (39.2 - 39.08)) * 75 + 15));
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedRest(r)}
                  style={{ top: `${topPct}%`, left: `${leftPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-[10px] font-bold shadow-lg hover:scale-110 transition cursor-pointer whitespace-nowrap"
                >
                  {t(r.name_ar, r.name_en)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MEAL CUSTOMIZER MODAL */}
      {customizingItem && customTotals && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
          <div className="calora-card w-full max-w-lg max-h-[88vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">{t(customizingItem.name_ar, customizingItem.name_en)}</h3>
                <div className="text-xs text-[var(--text-secondary)]">
                  {customizingItem.restaurant_name_ar} • {customizingItem.data_source}
                </div>
              </div>
              <button onClick={() => setCustomizingItem(null)} className="p-1.5 rounded-lg bg-[var(--bg-surface)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Totals */}
            <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
              <div className="p-2 rounded-xl bg-[var(--accent-lime)]/15">
                <div className="text-[10px]">{t("سعرات", "Kcal")}</div>
                <div className="text-base font-bold text-[var(--accent-lime)]">{customTotals.cal ?? "—"}</div>
              </div>
              <div className="calora-surface p-2">
                <div className="text-[10px] text-sky-400">P</div>
                <div className="text-sm font-bold">{customTotals.pro ?? "—"}g</div>
              </div>
              <div className="calora-surface p-2">
                <div className="text-[10px] text-amber-400">C</div>
                <div className="text-sm font-bold">{customTotals.carb ?? "—"}g</div>
              </div>
              <div className="calora-surface p-2">
                <div className="text-[10px] text-rose-400">F</div>
                <div className="text-sm font-bold">{customTotals.fat ?? "—"}g</div>
              </div>
              <div className="calora-surface p-2">
                <div className="text-[10px] text-emerald-400">{t("السعر", "SAR")}</div>
                <div className="text-sm font-bold">{customTotals.price ?? "—"}</div>
              </div>
            </div>

            {/* Portion Fraction & Quantity */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[var(--text-secondary)] block mb-1">{t("جزء الوجبة المستهلك", "Portion Eaten")}</label>
                <div className="grid grid-cols-4 gap-1">
                  {[0.25, 0.5, 0.75, 1].map((frac) => (
                    <button
                      key={frac}
                      onClick={() => setPortionFraction(frac)}
                      className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                        portionFraction === frac
                          ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                          : "bg-[var(--bg-surface)]"
                      }`}
                    >
                      {frac === 1 ? "100%" : `${frac * 100}%`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[var(--text-secondary)] block mb-1">{t("العدد / الكمية", "Quantity")}</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={qtyMultiplier}
                  onChange={(e) => setQtyMultiplier(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-1.5 text-center tabular-nums"
                />
              </div>
            </div>

            {/* Customizations: Sauces, Removals, Fries, Drinks, Addons */}
            {(customizingItem.options || []).length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold">{t("تعديلات الوجبة (تُعيد الحساب لحظياً):", "Customizations (Live Recalculation):")}</div>
                {(customizingItem.options || []).map((opt) => {
                  const checked = selectedOptIds.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer ${
                        checked
                          ? "bg-[var(--accent-lime)]/12 border-[var(--accent-lime)]"
                          : "bg-[var(--bg-surface)] border-[var(--border-subtle)]"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedOptIds((prev) =>
                              prev.includes(opt.id) ? prev.filter((x) => x !== opt.id) : [...prev, opt.id]
                            )
                          }
                        />
                        <span>{t(opt.name_ar, opt.name_en)}</span>
                      </div>
                      <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                        {opt.calories_delta > 0 ? `+${opt.calories_delta}` : opt.calories_delta} kcal
                        {opt.price_delta_sar !== 0 ? ` • ${opt.price_delta_sar > 0 ? "+" : ""}${opt.price_delta_sar} SAR` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            <button
              onClick={handleLogCustomizedMeal}
              className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-sm cursor-pointer flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{t("تسجيل الوجبة في يومي الآن", "Log Customized Meal")}</span>
            </button>
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE COMPARISON MODAL */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
          <div className="calora-card w-full max-w-3xl max-h-[85vh] overflow-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">{t("مقارنة وجبات مطاعم جدة", "Jeddah Meals Comparison")}</h3>
              <button onClick={() => setCompareOpen(false)} className="p-1.5 rounded-lg bg-[var(--bg-surface)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 text-start">{t("الوجبة / المطعم", "Meal / Restaurant")}</th>
                    <th className="py-2 text-center">{t("السعرات", "Kcal")}</th>
                    <th className="py-2 text-center text-sky-400">{t("بروتين", "Protein")}</th>
                    <th className="py-2 text-center text-amber-400">{t("كارب", "Carbs")}</th>
                    <th className="py-2 text-center text-rose-400">{t("دهون", "Fat")}</th>
                    <th className="py-2 text-center text-emerald-400">{t("السعر", "SAR")}</th>
                    <th className="py-2 text-center">{t("بروتين/ريال", "P/SAR")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                  {compareItems.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pe-2">
                        <div className="font-bold">{m.name_ar}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{m.restaurant_name_ar}</div>
                      </td>
                      <td className="py-2.5 text-center font-bold text-[var(--accent-lime)]">{m.calories ?? "—"}</td>
                      <td className="py-2.5 text-center">{m.protein_g ?? "—"}g</td>
                      <td className="py-2.5 text-center">{m.carbs_g ?? "—"}g</td>
                      <td className="py-2.5 text-center">{m.fat_g ?? "—"}g</td>
                      <td className="py-2.5 text-center">{m.price_sar ?? "—"}</td>
                      <td className="py-2.5 text-center font-semibold text-emerald-400">
                        {m.protein_g && m.price_sar ? (m.protein_g / m.price_sar).toFixed(2) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBMIT MISSING RESTAURANT / MENU PHOTO MODAL */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
          <form onSubmit={handleSubmitMissingRestaurant} className="calora-card w-full max-w-md p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{t("طلب إضافة مطعم أو رفع صورة منيو", "Submit Restaurant / Menu Photo")}</h3>
              <button type="button" onClick={() => setSubmitModalOpen(false)} className="p-1.5 rounded-lg bg-[var(--bg-surface)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {t("تُراجع جميع المساهمات في لوحة الإدارة للتأكد من صحة السعرات والمصدر قبل اعتمادها.", "All submissions are reviewed by admins for accuracy before publishing.")}
            </p>
            <input
              required
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              placeholder={t("اسم المطعم في جدة", "Restaurant name in Jeddah")}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
            <input
              value={subDistrict}
              onChange={(e) => setSubDistrict(e.target.value)}
              placeholder={t("الحي (مثل: الروضة، السلامة، الشاطئ، أبحر)", "District")}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
            <label className="block p-3 rounded-xl border border-dashed border-[var(--border-strong)] text-center text-xs cursor-pointer">
              <Upload className="h-4 w-4 mx-auto mb-1 text-[var(--accent-lime)]" />
              <span>{subFileName || t("ارفع صورة المنيو أو جدول السعرات (اختياري)", "Upload menu photo (optional)")}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setSubFileName(e.target.files?.[0]?.name || "")}
                className="hidden"
              />
            </label>
            <textarea
              rows={2}
              value={subNotes}
              onChange={(e) => setSubNotes(e.target.value)}
              placeholder={t("ملاحظات أو رابط المنيو الرسمي", "Official menu URL or notes")}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
            >
              {t("إرسال للمراجعة والاعتماد", "Submit for Verification")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

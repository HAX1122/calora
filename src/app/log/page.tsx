"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  Mic,
  MicOff,
  Camera,
  Barcode,
  FileText,
  ChefHat,
  Plus,
  CheckCircle2,
  Database,
  Scale,
  AlertTriangle,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { ReliabilityBadge } from "@/components/ui/ReliabilityBadge";
import {
  calculateFamilyPotServing,
  calculateFoodNutrition,
} from "@/lib/nutrition/calculator";
import type { CookingState, FoodRecord, MealSlot, UnitCode } from "@/types/calora";

const UNITS: Array<{ code: UnitCode; ar: string; en: string }> = [
  { code: "g", ar: "جرام", en: "g" },
  { code: "kg", ar: "كيلو", en: "kg" },
  { code: "ml", ar: "مل", en: "ml" },
  { code: "l", ar: "لتر", en: "L" },
  { code: "piece", ar: "حبة / قطعة", en: "piece" },
  { code: "slice", ar: "شريحة", en: "slice" },
  { code: "cup", ar: "كوب", en: "cup" },
  { code: "tbsp", ar: "ملعقة كبيرة", en: "tbsp" },
  { code: "tsp", ar: "ملعقة صغيرة", en: "tsp" },
  { code: "serving", ar: "حصة", en: "serving" },
  { code: "half_serving", ar: "نصف حصة", en: "half serving" },
  { code: "quarter_serving", ar: "ربع حصة", en: "quarter serving" },
];

function LogMealInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { ramadanMode, t } = useApp();

  const initialSlot = (searchParams.get("slot") as MealSlot) || (ramadanMode ? "iftar" : "lunch");
  const initialDate = searchParams.get("date") || new Date().toISOString().slice(0, 10);

  const [tab, setTab] = useState<"search" | "voice" | "camera" | "barcode" | "ocr" | "family_pot">("search");
  const [mealSlot, setMealSlot] = useState<MealSlot>(initialSlot);
  const [logDate, setLogDate] = useState(initialDate);

  // Food search state
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [usdaResults, setUsdaResults] = useState<Array<Record<string, unknown>>>([]);
  const [selectedFood, setSelectedFood] = useState<FoodRecord | null>(null);
  const [qty, setQty] = useState(150);
  const [unitCode, setUnitCode] = useState<UnitCode>("g");
  const [weighedState, setWeighedState] = useState<CookingState>("as_sold");
  const [weighedWithBone, setWeighedWithBone] = useState(false);
  const [weighedUndrained, setWeighedUndrained] = useState(false);
  const [oilAbsorbedPct, setOilAbsorbedPct] = useState(100);

  // Conversational / Voice state
  const [voiceText, setVoiceText] = useState("أكلت بيضتين وثلاث شرائح توست وشربت كوب حليب");
  const [listening, setListening] = useState(false);
  const [parsedItems, setParsedItems] = useState<Array<Record<string, unknown>>>([]);

  // Camera Vision state
  const [cameraHint, setCameraHint] = useState("180 جرام دجاج مشوي و 150 جرام رز مطبوخ و 100 جرام سلطة");
  const [cameraPreview, setCameraPreview] = useState<string | null>(null);
  const [cameraResult, setCameraResult] = useState<Record<string, unknown> | null>(null);

  // Barcode state
  const [barcodeInput, setBarcodeInput] = useState("6281007043521");
  const [barcodeResult, setBarcodeResult] = useState<FoodRecord | null>(null);
  const [barcodeMsg, setBarcodeMsg] = useState<string | null>(null);

  // OCR Label state
  const [ocrText, setOcrText] = useState("الحصة 100 جرام | السعرات 240 | البروتين 14 جم | الكربوهيدرات 28 جم | الدهون 8 جم | الألياف 4 جم | الصوديوم 310 ملجم");
  const [ocrFoodName, setOcrFoodName] = useState("منتج جديد من الملصق");
  const [ocrExtracted, setOcrExtracted] = useState<Record<string, number | null> | null>(null);

  // Family Pot Splitter state
  const [potItems, setPotItems] = useState<Array<{ food: FoodRecord; grams: number }>>([]);
  const [potCookedWeight, setPotCookedWeight] = useState(1200);
  const [potServingWeight, setPotServingWeight] = useState(300);
  const [potTitle, setPotTitle] = useState("كبسة دجاج منزلية (طبخ عائلي)");

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/foods?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((d) => {
        const list: FoodRecord[] = d.foods || [];
        setFoods(list);
        if (!selectedFood && list.length > 0) {
          setSelectedFood(list[0]);
          setWeighedState(list[0].cooking_state);
          setQty(list[0].default_serving_g);
        }
        if (potItems.length === 0 && list.length >= 2) {
          const ch = list.find((f) => f.id === "food-chicken-breast-raw") || list[0];
          const rc = list.find((f) => f.id === "food-white-rice-raw") || list[1];
          setPotItems([
            { food: ch, grams: 600 },
            { food: rc, grams: 400 },
          ]);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const liveCalc = selectedFood
    ? calculateFoodNutrition(selectedFood, qty || 0, unitCode, {
        weighedState,
        weighedWithBone,
        weighedUndrained,
        oilAbsorptionOverride: oilAbsorbedPct / 100,
      })
    : null;

  const handleSearchUSDA = async () => {
    if (!query.trim()) return;
    setStatusMsg(t("جاري البحث في قاعدة USDA FoodData Central...", "Searching USDA FDC..."));
    const res = await fetch(`/api/foods?q=${encodeURIComponent(query)}&source=usda`);
    const out = await res.json();
    setUsdaResults(out.usda_results || []);
    setStatusMsg(
      out.usda_results?.length
        ? t(`تم العثور على ${out.usda_results.length} نتيجة رسمية من USDA`, `Found ${out.usda_results.length} USDA items`)
        : out.usda_error || t("لم يتم العثور على نتائج", "No USDA matches")
    );
  };

  const handleImportUSDA = async (item: Record<string, unknown>) => {
    const res = await fetch("/api/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });
    if (res.ok) {
      setStatusMsg(t("تم استيراد الصنف وحفظه في قاعدة البيانات!", "Imported into local database!"));
      setQuery("");
    }
  };

  const handleLogSelectedFood = async () => {
    if (!selectedFood) return;
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: logDate,
        meal_slot: mealSlot,
        source_type: "manual",
        ingredients: [
          {
            food_id: selectedFood.id,
            quantity: qty,
            unit_code: unitCode,
            cooking_state: weighedState,
            weighed_with_bone: weighedWithBone,
            weighed_undrained: weighedUndrained,
            oil_absorption_override: oilAbsorbedPct / 100,
          },
        ],
      }),
    });
    if (res.ok) {
      setStatusMsg(t("تم تسجيل الوجبة وتحديث السعرات فوراً!", "Meal logged!"));
      setTimeout(() => router.push("/"), 700);
    }
  };

  // Web Speech API Saudi Arabic Voice Dictation
  const startVoice = () => {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusMsg(t("المتصفح لا يدعم التسجيل الصوتي المباشر — يمكنك الكتابة مباشرة باللهجة السعودية.", "Voice API unsupported — type directly below."));
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    rec.lang = "ar-SA";
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) setVoiceText(transcript);
    };
    rec.start();
  };

  const handleParseVoice = async () => {
    const res = await fetch("/api/ai/parse-meal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "text", text: voiceText }),
    });
    const out = await res.json();
    setParsedItems(out.items || []);
  };

  const handleConfirmParsed = async (itemsToLog: Array<Record<string, unknown>>, sourceType: string) => {
    if (itemsToLog.length === 0) return;
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: logDate,
        meal_slot: mealSlot,
        source_type: sourceType,
        ingredients: itemsToLog.map((i) => ({
          food_id: i.food_id,
          quantity: i.grams,
          unit_code: "g",
          cooking_state: i.cooking_state,
        })),
      }),
    });
    if (res.ok) {
      setStatusMsg(t("تم تأكيد وتسجيل الوجبة بنجاح!", "Confirmed & logged!"));
      setTimeout(() => router.push("/"), 700);
    }
  };

  const handleCameraFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCameraPreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleAnalyzeCamera = async () => {
    const res = await fetch("/api/ai/parse-meal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "camera",
        hint_text: cameraHint,
        image_base64: cameraPreview,
      }),
    });
    setCameraResult(await res.json());
  };

  const handleBarcodeLookup = async () => {
    setBarcodeMsg(t("جاري البحث محلياً وفي Open Food Facts...", "Looking up barcode..."));
    const res = await fetch(`/api/foods?barcode=${encodeURIComponent(barcodeInput)}`);
    const out = await res.json();
    if (out.foods?.length > 0) {
      setBarcodeResult(out.foods[0]);
      setBarcodeMsg(
        out.external_imported
          ? t("تم جلب المنتج من Open Food Facts وحفظه!", "Imported from Open Food Facts!")
          : t("تم العثور على المنتج الموثق في قاعدة البيانات السعودية!", "Found verified Saudi product!")
      );
    } else {
      setBarcodeResult(null);
      setBarcodeMsg(t("لم يُعثر على الباركود — يمكنك تصوير الملصق الغذائي لإضافته.", "Barcode not found — use Nutrition Label OCR."));
    }
  };

  const handleParseOCR = async () => {
    const res = await fetch("/api/ai/parse-meal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "ocr", ocr_text: ocrText }),
    });
    const out = await res.json();
    setOcrExtracted(out.extracted);
  };

  const handleSaveOCRFood = async () => {
    if (!ocrExtracted) return;
    const res = await fetch("/api/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name_ar: ocrFoodName,
        name_en: ocrFoodName,
        calories_per_100: ocrExtracted.calories_per_100,
        protein_per_100: ocrExtracted.protein_per_100,
        carbs_per_100: ocrExtracted.carbs_per_100,
        fat_per_100: ocrExtracted.fat_per_100,
        fiber_per_100: ocrExtracted.fiber_per_100,
        sugars_per_100: ocrExtracted.sugars_per_100,
        sodium_mg_per_100: ocrExtracted.sodium_mg_per_100,
        reliability_status: "official_verified",
        source_reference: "ملصق غذائي رسمي (OCR)",
      }),
    });
    if (res.ok) {
      setStatusMsg(t("تم حفظ المنتج من الملصق الغذائي بنجاح!", "Saved label product!"));
    }
  };

  const familyPotResult =
    potItems.length > 0 && potCookedWeight > 0 && potServingWeight > 0
      ? calculateFamilyPotServing(
          potItems.map((p) => calculateFoodNutrition(p.food, p.grams, "g")),
          potCookedWeight,
          potServingWeight
        )
      : null;

  const handleLogFamilyPot = async () => {
    if (!familyPotResult) return;
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: logDate,
        meal_slot: mealSlot,
        source_type: "recipe",
        title_ar: `${potTitle} (${potServingWeight} جم من القدر)`,
        total_calories: familyPotResult.perServing.calories,
        total_protein_g: familyPotResult.perServing.protein_g,
        total_carbs_g: familyPotResult.perServing.carbs_g,
        total_fat_g: familyPotResult.perServing.fat_g,
        total_fiber_g: familyPotResult.perServing.fiber_g,
        reliability_status: familyPotResult.reliability,
      }),
    });
    if (res.ok) {
      await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title_ar: potTitle,
          total_cooked_weight_g: potCookedWeight,
          total_calories: familyPotResult.wholePot.calories,
          total_protein_g: familyPotResult.wholePot.protein_g,
          total_carbs_g: familyPotResult.wholePot.carbs_g,
          total_fat_g: familyPotResult.wholePot.fat_g,
          is_family_pot: true,
        }),
      });
      setStatusMsg(t("تم تسجيل حصتك من الطبخة العائلية وحفظ الوصفة!", "Family pot serving logged!"));
      setTimeout(() => router.push("/"), 700);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">{t("محرك تسجيل وحساب السعرات الدقيق", "Precision Calorie Logger")}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("حساب برمجي دقيق من مصادر USDA و SFDA و Open Food Facts — القيم المفقودة لا تُحسب صفراً.", "Deterministic math from USDA, SFDA & Open Food Facts — missing values are never zeroed.")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={mealSlot}
            onChange={(e) => setMealSlot(e.target.value as MealSlot)}
            className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold"
          >
            <option value="breakfast">{t("الإفطار", "Breakfast")}</option>
            <option value="lunch">{t("الغداء", "Lunch")}</option>
            <option value="dinner">{t("العشاء", "Dinner")}</option>
            <option value="snack">{t("سناك", "Snack")}</option>
            <option value="iftar">{t("إفطار رمضان", "Iftar")}</option>
            <option value="suhoor">{t("سحور رمضان", "Suhoor")}</option>
          </select>
          <input
            type="date"
            value={logDate}
            onChange={(e) => setLogDate(e.target.value)}
            className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
          />
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Mode Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "search", icon: Search, ar: "بحث وحاسبة الأوزان", en: "Precision Search" },
          { id: "voice", icon: Mic, ar: "بالمحادثة والصوت", en: "Voice / Chat" },
          { id: "camera", icon: Camera, ar: "تصوير الوجبة", en: "Camera AI" },
          { id: "barcode", icon: Barcode, ar: "الباركود", en: "Barcode" },
          { id: "ocr", icon: FileText, ar: "ملصق غذائي OCR", en: "Label OCR" },
          { id: "family_pot", icon: ChefHat, ar: "وصفة عائلية (قدر كامل)", en: "Family Pot" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                tab === item.id
                  ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                  : "calora-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t(item.ar, item.en)}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRECISION SEARCH & UNIT/STATE ENGINE */}
      {tab === "search" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 absolute top-3 start-3 text-[var(--text-muted)]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("ابحث: صدور دجاج، رز بسمتي، لبن المراعي، تمر سكري...", "Search foods in Arabic or English...")}
                  className="w-full rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] ps-9 pe-3 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
                />
              </div>
              <button
                onClick={handleSearchUSDA}
                className="px-3 py-2 rounded-xl calora-surface text-xs font-semibold text-sky-400 flex items-center gap-1.5 cursor-pointer shrink-0"
                title={t("استيراد مباشر من USDA FoodData Central", "Live search USDA FDC")}
              >
                <Database className="h-3.5 w-3.5" />
                <span>USDA</span>
              </button>
            </div>

            {usdaResults.length > 0 && (
              <div className="calora-card p-3 space-y-2 border-sky-500/30">
                <div className="text-xs font-bold text-sky-400">
                  {t("نتائج حية من USDA FoodData Central (اضغط لاستيرادها)", "Live USDA FDC Results")}
                </div>
                {usdaResults.map((u, i) => (
                  <div key={i} className="calora-surface p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{String(u.name_en)}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {String(u.calories_per_100 ?? "—")} kcal • P {String(u.protein_per_100 ?? "—")}g / 100g
                      </div>
                    </div>
                    <button
                      onClick={() => handleImportUSDA(u)}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-300 font-semibold cursor-pointer shrink-0"
                    >
                      {t("استيراد", "Import")}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 max-h-[480px] overflow-y-auto pe-1">
              {foods.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setSelectedFood(f);
                    setWeighedState(f.cooking_state);
                    setQty(f.default_serving_g);
                    setUnitCode("g");
                    setWeighedWithBone(f.has_bone);
                    setWeighedUndrained(false);
                    setOilAbsorbedPct(100);
                  }}
                  className={`w-full text-start p-3 rounded-2xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                    selectedFood?.id === f.id
                      ? "bg-[var(--accent-lime)]/10 border-[var(--accent-lime)]"
                      : "calora-card hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{t(f.name_ar, f.name_en)}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
                      <span>{f.calories_per_100 ?? "—"} {t("سعرة/100جم", "kcal/100g")}</span>
                      <span className="text-sky-400">P {f.protein_per_100 ?? "—"}g</span>
                      <ReliabilityBadge status={f.reliability_status} compact />
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-1 rounded-lg bg-[var(--bg-surface)] text-[var(--text-muted)] shrink-0">
                    {f.category}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Live Precision Calculator Panel */}
          <div className="lg:col-span-6">
            {selectedFood && liveCalc && (
              <div className="calora-card p-4 sm:p-5 space-y-4 sticky top-20">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold">{t(selectedFood.name_ar, selectedFood.name_en)}</h2>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {selectedFood.source_reference || selectedFood.source_name_ar}
                    </div>
                  </div>
                  <ReliabilityBadge status={liveCalc.reliability} />
                </div>

                {/* Quantity & 12 Units */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("الكمية", "Quantity")}</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={qty}
                      onChange={(e) => setQty(Number(e.target.value))}
                      className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("وحدة القياس", "Unit")}</label>
                    <select
                      value={unitCode}
                      onChange={(e) => setUnitCode(e.target.value as UnitCode)}
                      className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
                    >
                      {UNITS.map((u) => (
                        <option key={u.code} value={u.code}>
                          {t(u.ar, u.en)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Cooking State / Bone / Drain / Oil Absorption Controls */}
                <div className="calora-surface p-3 space-y-2.5 text-xs">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5 text-[var(--accent-lime)]" />
                    <span>{t("دقة حالة الوزن (قبل/بعد الطبخ، العظم، التصفية، الزيت)", "Precision Weight Adjustments")}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">{t("حالة الوزن", "Weighed State")}</label>
                      <select
                        value={weighedState}
                        onChange={(e) => setWeighedState(e.target.value as CookingState)}
                        className="w-full rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
                      >
                        <option value="raw">{t("نيء (قبل الطبخ)", "Raw (Uncooked)")}</option>
                        <option value="cooked">{t("مطبوخ (بعد الطبخ)", "Cooked")}</option>
                        <option value="grilled">{t("مشوي", "Grilled")}</option>
                        <option value="fried">{t("مقلي", "Fried")}</option>
                        <option value="baked">{t("مخبوز / بالفرن", "Baked")}</option>
                        <option value="boiled">{t("مسلوق", "Boiled")}</option>
                        <option value="as_sold">{t("جاهز كما يُباع", "As Sold")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                        {t(`الزيت المستهلك فعلياً (${oilAbsorbedPct}%)`, `Oil Absorbed (${oilAbsorbedPct}%)`)}
                      </label>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        step={5}
                        value={oilAbsorbedPct}
                        onChange={(e) => setOilAbsorbedPct(Number(e.target.value))}
                        className="w-full accent-lime-400 mt-1.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={weighedWithBone}
                        onChange={(e) => setWeighedWithBone(e.target.checked)}
                      />
                      <span>{t("موزون بالعظم (حساب الصافي)", "Bone-in weight")}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={weighedUndrained}
                        onChange={(e) => setWeighedUndrained(e.target.checked)}
                      />
                      <span>{t("قبل التصفية (معلّبات)", "Before draining")}</span>
                    </label>
                  </div>
                </div>

                {/* Live Calculated Output */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-3 rounded-xl bg-[var(--accent-lime)]/12 border border-[var(--accent-lime)]/25">
                    <div className="text-[10px] text-[var(--text-secondary)]">{t("السعرات", "Calories")}</div>
                    <div className="text-lg font-bold text-[var(--accent-lime)] tabular-nums">
                      {liveCalc.macros.calories ?? t("غ/م", "N/A")}
                    </div>
                  </div>
                  <div className="calora-surface p-3">
                    <div className="text-[10px] text-sky-400">{t("بروتين", "Protein")}</div>
                    <div className="text-base font-bold tabular-nums">{liveCalc.macros.protein_g ?? "—"}g</div>
                  </div>
                  <div className="calora-surface p-3">
                    <div className="text-[10px] text-amber-400">{t("كارب", "Carbs")}</div>
                    <div className="text-base font-bold tabular-nums">{liveCalc.macros.carbs_g ?? "—"}g</div>
                  </div>
                  <div className="calora-surface p-3">
                    <div className="text-[10px] text-rose-400">{t("دهون", "Fat")}</div>
                    <div className="text-base font-bold tabular-nums">{liveCalc.macros.fat_g ?? "—"}g</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <div className="calora-surface py-1.5">
                    {t("ألياف:", "Fiber:")} {liveCalc.macros.fiber_g ?? t("غير متوفر", "N/A")}
                  </div>
                  <div className="calora-surface py-1.5">
                    {t("سكريات:", "Sugar:")} {liveCalc.macros.sugars_g ?? t("غير متوفر", "N/A")}
                  </div>
                  <div className="calora-surface py-1.5">
                    {t("صوديوم:", "Sodium:")} {liveCalc.macros.sodium_mg ?? t("غير متوفر", "N/A")}
                  </div>
                </div>

                <div className="text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface)] px-3 py-2 rounded-xl">
                  {t("المعادلة:", "Formula:")} {liveCalc.formulaNote}
                </div>

                <button
                  onClick={handleLogSelectedFood}
                  className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t("إضافة إلى يومي الآن", "Add to Today's Log")}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VOICE & SAUDI DIALECT CHAT LOGGER */}
      {tab === "voice" && (
        <div className="calora-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">{t("التسجيل بالمحادثة والصوت (يدعم اللهجة السعودية)", "Voice & Saudi Conversational Logger")}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {t("قل أو اكتب ما أكلته وسنحلل الأصناف والأوزان ونحسبها برمجياً بدقة قبل التأكيد.", "Speak or type naturally in Arabic/Saudi dialect — we parse and verify every macro before logging.")}
              </p>
            </div>
            <button
              onClick={startVoice}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                listening ? "bg-rose-500 text-white animate-pulse" : "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{listening ? t("جاري الاستماع...", "Listening...") : t("تحدث الآن (عربي سعودي)", "Speak Now")}</span>
            </button>
          </div>

          <textarea
            rows={3}
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-sm outline-none focus:border-[var(--accent-lime)]"
          />

          <div className="flex flex-wrap gap-2 text-[11px]">
            {[
              "أكلت بيضتين وثلاث شرائح توست وشربت كوب حليب",
              "سجل لي 180 جرام دجاج مشوي و150 جرام رز مطبوخ",
              "أكلت صحن فول وربع تميس و3 حبات تمر",
            ].map((ex) => (
              <button
                key={ex}
                onClick={() => setVoiceText(ex)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {ex}
              </button>
            ))}
          </div>

          <button
            onClick={handleParseVoice}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
          >
            {t("تحليل الوجبة وعرض السعرات للتأكيد", "Analyze Meal")}
          </button>

          {parsedItems.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="text-xs font-bold text-emerald-400">
                {t("الأصناف المستخرجة (عدّل الأوزان ثم أكّد الإضافة):", "Parsed Items (Review & Confirm):")}
              </div>
              {parsedItems.map((it, idx) => (
                <div key={idx} className="calora-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">{String(it.name_ar)}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {String(it.grams)}g • {String(it.calories)} {t("سعرة", "kcal")} • P {String(it.protein_g)}g • C {String(it.carbs_g)}g • F {String(it.fat_g)}g
                    </div>
                  </div>
                  <ReliabilityBadge status={it.reliability_status as FoodRecord["reliability_status"]} compact />
                </div>
              ))}
              <button
                onClick={() => handleConfirmParsed(parsedItems, "voice")}
                className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-sm cursor-pointer"
              >
                {t("تأكيد وإضافة الأصناف إلى يومي", "Confirm & Add to Daily Log")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CAMERA MEAL RECOGNITION */}
      {tab === "camera" && (
        <div className="calora-card p-5 space-y-4">
          <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {t(
                "تقدير الوزن من صور الوجبات تقريبي دائماً (±15%). للحصول على أدق حساب، يمكنك تعديل أوزان المكونات المستخرجة أدناه قبل الحفظ.",
                "Photo portion estimation is always approximate (±15%). Adjust weights below for highest precision."
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block border-2 border-dashed border-[var(--border-strong)] rounded-2xl p-6 text-center cursor-pointer hover:border-[var(--accent-lime)] transition">
                <Camera className="h-8 w-8 mx-auto text-[var(--accent-lime)] mb-2" />
                <div className="text-sm font-semibold">{t("التقط أو ارفع صورة الوجبة", "Capture or Upload Meal Photo")}</div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">JPG / PNG / WebP</div>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCameraFile}
                  className="hidden"
                />
              </label>

              {cameraPreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cameraPreview} alt="Meal preview" className="w-full h-44 object-cover rounded-2xl" />
              )}

              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">
                  {t("وصف مساعد لمكونات الطبق (اختياري لزيادة الدقة)", "Optional dish hint for better accuracy")}
                </label>
                <input
                  value={cameraHint}
                  onChange={(e) => setCameraHint(e.target.value)}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
                />
              </div>

              <button
                onClick={handleAnalyzeCamera}
                className="w-full py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
              >
                {t("تحليل الطبق وتقدير السعرات", "Analyze Dish")}
              </button>
            </div>

            <div className="space-y-3">
              {cameraResult ? (
                <>
                  <div className="p-4 rounded-2xl bg-[var(--bg-surface)] text-center">
                    <div className="text-xs text-[var(--text-secondary)]">{t("النطاق المتوقع للسعرات", "Estimated Calorie Range")}</div>
                    <div className="text-2xl font-bold text-[var(--accent-lime)] tabular-nums mt-1">
                      {(cameraResult.calorie_range as { min: number; max: number }).min} –{" "}
                      {(cameraResult.calorie_range as { min: number; max: number }).max} {t("سعرة", "kcal")}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {((cameraResult.items as Array<Record<string, unknown>>) || []).map((it, idx) => (
                      <div key={idx} className="calora-surface p-3 flex items-center justify-between text-xs">
                        <span className="font-semibold">{String(it.name_ar)}</span>
                        <span className="tabular-nums text-[var(--text-secondary)]">
                          {String(it.grams)}g • {String(it.calories)} kcal
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() =>
                      handleConfirmParsed(
                        (cameraResult.items as Array<Record<string, unknown>>) || [],
                        "camera"
                      )
                    }
                    className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
                  >
                    {t("تأكيد وإضافة الوجبة ليومي", "Confirm & Log Meal")}
                  </button>
                </>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)] calora-surface p-6 text-center">
                  {t("ستظهر هنا مكونات الطبق المكتشفة ونطاق السعرات المتوقع وأسئلة التحقق.", "Detected ingredients and calorie range will appear here.")}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BARCODE SCANNER (SAUDI PRODUCTS & OPEN FOOD FACTS) */}
      {tab === "barcode" && (
        <div className="calora-card p-5 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Barcode className="h-5 w-5 text-[var(--accent-lime)]" />
            <span>{t("قارئ باركود المنتجات في الأسواق السعودية", "Saudi Market Barcode Lookup")}</span>
          </h2>
          <div className="flex gap-2">
            <input
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="6281007043521"
              className="flex-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2.5 text-sm tabular-nums"
            />
            <button
              onClick={handleBarcodeLookup}
              className="px-5 py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
            >
              {t("فحص الباركود", "Lookup")}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {[
              { code: "6281007043521", label: "زبادي يوناني ندى/المراعي" },
              { code: "6281073112015", label: "حليب بروتين ندى" },
              { code: "6281007002016", label: "لبن المراعي" },
              { code: "6281031110114", label: "توست بر لوزين" },
            ].map((b) => (
              <button
                key={b.code}
                onClick={() => setBarcodeInput(b.code)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer"
              >
                {b.label} ({b.code})
              </button>
            ))}
          </div>

          {barcodeMsg && <div className="text-xs text-sky-400">{barcodeMsg}</div>}
          {barcodeResult && (
            <div className="calora-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm">{barcodeResult.name_ar}</div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-1">
                  {barcodeResult.calories_per_100} kcal / 100{barcodeResult.basis_unit} • P {barcodeResult.protein_per_100}g • C {barcodeResult.carbs_per_100}g • F {barcodeResult.fat_per_100}g
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedFood(barcodeResult);
                  setQty(barcodeResult.default_serving_g);
                  setUnitCode("g");
                  setTab("search");
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
              >
                {t("اختيار وتسجيل", "Select & Log")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: NUTRITION LABEL OCR */}
      {tab === "ocr" && (
        <div className="calora-card p-5 space-y-4">
          <h2 className="text-base font-bold">{t("استخراج القيم من الملصق الغذائي (OCR)", "Nutrition Label OCR Extractor")}</h2>
          <input
            value={ocrFoodName}
            onChange={(e) => setOcrFoodName(e.target.value)}
            placeholder={t("اسم المنتج", "Product name")}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            value={ocrText}
            onChange={(e) => setOcrText(e.target.value)}
            className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-xs"
          />
          <button
            onClick={handleParseOCR}
            className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold cursor-pointer"
          >
            {t("استخراج القيم الغذائية", "Extract Values")}
          </button>

          {ocrExtracted && (
            <div className="calora-surface p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                <div>{t("السعرات:", "Calories:")} <b>{ocrExtracted.calories_per_100 ?? "—"}</b></div>
                <div>{t("البروتين:", "Protein:")} <b>{ocrExtracted.protein_per_100 ?? "—"}g</b></div>
                <div>{t("الكارب:", "Carbs:")} <b>{ocrExtracted.carbs_per_100 ?? "—"}g</b></div>
                <div>{t("الدهون:", "Fat:")} <b>{ocrExtracted.fat_per_100 ?? "—"}g</b></div>
              </div>
              <button
                onClick={handleSaveOCRFood}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
              >
                {t("حفظ المنتج في قاعدة البيانات", "Save Product to Catalog")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: FAMILY POT SPLITTER */}
      {tab === "family_pot" && (
        <div className="calora-card p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold">{t("حاسبة الطبخة العائلية (وزن القدر بعد الطبخ)", "Family Pot Recipe Splitter")}</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t("أدخل مكونات الطبخة كاملة، ثم زن القدر بعد النضج واختر وزن صحنك ليُحسب نصيبك بدقة 100%.", "Weigh the entire cooked pot and your plated serving for exact home-cooking accuracy.")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("اسم الطبخة", "Dish Name")}</label>
              <input
                value={potTitle}
                onChange={(e) => setPotTitle(e.target.value)}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("وزن القدر كاملاً بعد الطبخ (جم)", "Total Cooked Pot (g)")}</label>
              <input
                type="number"
                value={potCookedWeight}
                onChange={(e) => setPotCookedWeight(Number(e.target.value))}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">{t("وزن صحنك / حصتك (جم)", "Your Serving Weight (g)")}</label>
              <input
                type="number"
                value={potServingWeight}
                onChange={(e) => setPotServingWeight(Number(e.target.value))}
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            {potItems.map((item, idx) => (
              <div key={idx} className="calora-surface p-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold">{item.food.name_ar}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={item.grams}
                    onChange={(e) => {
                      const next = [...potItems];
                      next[idx] = { ...next[idx], grams: Number(e.target.value) };
                      setPotItems(next);
                    }}
                    className="w-20 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2 py-1 text-center tabular-nums"
                  />
                  <span>{t("جم", "g")}</span>
                </div>
              </div>
            ))}
          </div>

          {familyPotResult && (
            <div className="p-4 rounded-2xl bg-[var(--accent-lime)]/10 border border-[var(--accent-lime)]/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">{t("سعرات حصتك فقط", "Your Serving Only")} ({potServingWeight}g)</span>
                <span className="text-[var(--text-secondary)]">
                  {t("إجمالي القدر:", "Whole pot:")} {familyPotResult.wholePot.calories} kcal
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                <div><div className="text-[10px]">{t("سعرات", "Kcal")}</div><div className="text-lg font-bold text-[var(--accent-lime)]">{familyPotResult.perServing.calories}</div></div>
                <div><div className="text-[10px] text-sky-400">{t("بروتين", "P")}</div><div className="text-base font-bold">{familyPotResult.perServing.protein_g}g</div></div>
                <div><div className="text-[10px] text-amber-400">{t("كارب", "C")}</div><div className="text-base font-bold">{familyPotResult.perServing.carbs_g}g</div></div>
                <div><div className="text-[10px] text-rose-400">{t("دهون", "F")}</div><div className="text-base font-bold">{familyPotResult.perServing.fat_g}g</div></div>
              </div>
              <button
                onClick={handleLogFamilyPot}
                className="w-full py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer"
              >
                {t("تسجيل حصتي وحفظ الوصفة العائلية", "Log Serving & Save Family Recipe")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function LogMealPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[var(--text-muted)]">...</div>}>
      <LogMealInner />
    </Suspense>
  );
}

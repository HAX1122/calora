/**
 * Real Server-Side External Importers (USDA FoodData Central, Open Food Facts, Google Places API)
 * Strictly enforces:
 * - API keys read ONLY from server environment variables
 * - Missing nutrition fields remain NULL (never coerced to 0)
 * - Google Places ONLY imports venue/branch locations (never assumes menu calories)
 */

export interface ExternalFoodCandidate {
  external_id: string;
  barcode: string | null;
  source_code: "USDA_FDC" | "OPEN_FOOD_FACTS";
  name_ar: string;
  name_en: string;
  brand_en: string | null;
  category: string;
  image_url: string | null;
  calories_per_100: number | null;
  protein_per_100: number | null;
  fat_per_100: number | null;
  saturated_fat_per_100: number | null;
  carbs_per_100: number | null;
  sugars_per_100: number | null;
  fiber_per_100: number | null;
  sodium_mg_per_100: number | null;
  source_reference: string;
  reliability_status: "official_verified" | "estimated";
}

export async function searchUSDAFoods(query: string, limit = 8): Promise<ExternalFoodCandidate[]> {
  const apiKey = process.env.USDA_FDC_API_KEY || "DEMO_KEY";
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(
    apiKey
  )}&query=${encodeURIComponent(query)}&pageSize=${limit}&dataType=Foundation,SR%20Legacy,Branded`;

  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) {
    throw new Error(`USDA FDC API error: ${res.status}`);
  }
  const data = (await res.json()) as {
    foods?: Array<{
      fdcId: number;
      description: string;
      brandOwner?: string;
      foodCategory?: string;
      gtinUpc?: string;
      foodNutrients?: Array<{ nutrientNumber?: string; nutrientName?: string; value?: number }>;
    }>;
  };

  const pickNutrient = (
    nutrients: Array<{ nutrientNumber?: string; nutrientName?: string; value?: number }> | undefined,
    numbers: string[]
  ): number | null => {
    if (!nutrients) return null;
    const found = nutrients.find((n) => n.nutrientNumber && numbers.includes(n.nutrientNumber));
    return found && typeof found.value === "number" ? Math.round(found.value * 10) / 10 : null;
  };

  return (data.foods || []).map((f) => ({
    external_id: String(f.fdcId),
    barcode: f.gtinUpc || null,
    source_code: "USDA_FDC",
    name_ar: f.description,
    name_en: f.description,
    brand_en: f.brandOwner || null,
    category: f.foodCategory || "مستورد USDA",
    image_url: null,
    calories_per_100: pickNutrient(f.foodNutrients, ["208", "957"]),
    protein_per_100: pickNutrient(f.foodNutrients, ["203"]),
    fat_per_100: pickNutrient(f.foodNutrients, ["204"]),
    saturated_fat_per_100: pickNutrient(f.foodNutrients, ["606"]),
    carbs_per_100: pickNutrient(f.foodNutrients, ["205"]),
    sugars_per_100: pickNutrient(f.foodNutrients, ["269", "2000"]),
    fiber_per_100: pickNutrient(f.foodNutrients, ["291"]),
    sodium_mg_per_100: pickNutrient(f.foodNutrients, ["307"]),
    source_reference: `USDA FDC #${f.fdcId}`,
    reliability_status: "official_verified",
  }));
}

export async function lookupOpenFoodFactsBarcode(
  barcode: string
): Promise<ExternalFoodCandidate | null> {
  const cleanBarcode = barcode.replace(/[^0-9]/g, "");
  if (!cleanBarcode) return null;

  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanBarcode)}.json`,
    {
      headers: { "User-Agent": "Calora-KSA-NutritionApp/1.0 (https://calora.sa)" },
      next: { revalidate: 3600 },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    status: number;
    product?: {
      code?: string;
      product_name_ar?: string;
      product_name?: string;
      brands?: string;
      image_front_small_url?: string;
      nutriments?: Record<string, number | undefined>;
    };
  };

  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  const n = p.nutriments || {};

  const numOrNull = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : null;

  return {
    external_id: p.code || cleanBarcode,
    barcode: cleanBarcode,
    source_code: "OPEN_FOOD_FACTS",
    name_ar: p.product_name_ar || p.product_name || `منتج باركود ${cleanBarcode}`,
    name_en: p.product_name || `Barcode Product ${cleanBarcode}`,
    brand_en: p.brands || null,
    category: "منتجات الأسواق",
    image_url: p.image_front_small_url || null,
    calories_per_100: numOrNull(n["energy-kcal_100g"]),
    protein_per_100: numOrNull(n["proteins_100g"]),
    fat_per_100: numOrNull(n["fat_100g"]),
    saturated_fat_per_100: numOrNull(n["saturated-fat_100g"]),
    carbs_per_100: numOrNull(n["carbohydrates_100g"]),
    sugars_per_100: numOrNull(n["sugars_100g"]),
    fiber_per_100: numOrNull(n["fiber_100g"]),
    sodium_mg_per_100:
      typeof n["sodium_100g"] === "number" ? Math.round(n["sodium_100g"] * 1000) : null,
    source_reference: `Open Food Facts (ODbL) #${cleanBarcode}`,
    reliability_status: "estimated",
  };
}

export interface JeddahPlaceCandidate {
  google_place_id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  website_url: string | null;
  phone: string | null;
}

/**
 * Fetches real Jeddah restaurants & branches using Google Places API (New).
 * Explicitly NEVER invents menu items or calorie data (requires separate menu verification).
 */
export async function searchJeddahGooglePlaces(
  query: string
): Promise<{ configured: boolean; places: JeddahPlaceCandidate[]; note: string }> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return {
      configured: false,
      places: [],
      note: "مفتاح GOOGLE_PLACES_API_KEY غير مضاف في متغيرات البيئة على الخادم. أضفه لجلب فروع مطاعم جدة مباشرة من Google Places.",
    };
  }

  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.websiteUri,places.nationalPhoneNumber",
    },
    body: JSON.stringify({
      textQuery: `${query} restaurant Jeddah Saudi Arabia`,
      languageCode: "ar",
      locationBias: {
        circle: {
          center: { latitude: 21.543333, longitude: 39.172779 },
          radius: 25000.0,
        },
      },
      maxResultCount: 15,
    }),
  });

  if (!res.ok) {
    throw new Error(`Google Places API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    places?: Array<{
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
      websiteUri?: string;
      nationalPhoneNumber?: string;
    }>;
  };

  return {
    configured: true,
    places: (data.places || []).map((p) => ({
      google_place_id: p.id,
      name: p.displayName?.text || "مطعم في جدة",
      address: p.formattedAddress || "جدة، المملكة العربية السعودية",
      lat: p.location?.latitude ?? 21.5433,
      lng: p.location?.longitude ?? 39.1728,
      website_url: p.websiteUri || null,
      phone: p.nationalPhoneNumber || null,
    })),
    note: "تم جلب المواقع والفروع فقط من Google Places — القوائم الغذائية والسعرات تتطلب استيراد وتوثيق منفصل.",
  };
}

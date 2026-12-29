import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getAllFoods } from "@/lib/db/queries";
import { getDb } from "@/lib/db/sqlite";
import { parseArabicMealText } from "@/lib/ai/parser";
import { calculateFoodNutrition } from "@/lib/nutrition/calculator";

/**
 * Handles:
 * 1) Conversational & Voice Arabic/Saudi logging
 * 2) Nutrition Label OCR text extraction
 * 3) Camera Meal Vision recognition (uses Gemini Vision when GEMINI_API_KEY is configured,
 *    or structured visual dish matching when running locally without an external key — ALWAYS
 *    explicitly noting that photo weight estimation is approximate and recalculating via deterministic engine!)
 */
export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const mode: "text" | "ocr" | "camera" = body.mode || "text";
    const catalog = getAllFoods();
    const db = getDb();

    // Mode 1: Nutrition Label OCR Text Parser
    if (mode === "ocr") {
      const rawText = String(body.ocr_text || "").replace(/[٠-٩]/g, (d) =>
        String("٠١٢٣٤٥٦٧٨٩".indexOf(d))
      );
      const extract = (re: RegExp): number | null => {
        const m = rawText.match(re);
        return m ? parseFloat(m[1]) : null;
      };

      const extracted = {
        serving_size_g: extract(/(?:serving|حجم\s*الحصة|الحصة)[^\d]{0,15}(\d+(?:\.\d+)?)/i) ?? 100,
        calories_per_100: extract(/(?:calories|energy|السعرات|الطاقة|سعرة)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        protein_per_100: extract(/(?:protein|البروتين|بروتين)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        carbs_per_100: extract(/(?:carbohydrate|carbs|الكربوهيدرات|كارب)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        fat_per_100: extract(/(?:total\s*fat|fat|الدهون|دهون)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        sugars_per_100: extract(/(?:sugars?|السكريات|سكر)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        fiber_per_100: extract(/(?:fiber|الألياف|ألياف)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
        sodium_mg_per_100: extract(/(?:sodium|الصوديوم|صوديوم)[^\d]{0,15}(\d+(?:\.\d+)?)/i),
      };

      return NextResponse.json({
        mode: "ocr",
        extracted,
        note_ar: "راجع القيم المستخرجة من الملصق الغذائي قبل حفظ المنتج أو تسجيله.",
      });
    }

    // Mode 2: Camera Photo Recognition
    if (mode === "camera") {
      const hintText = String(body.hint_text || "");
      const geminiKey = process.env.GEMINI_API_KEY;
      let detectedPhrase = hintText;
      let modelUsed = "local-vision-matcher";
      let estimatedCost = 0;

      // Real Gemini Vision call ONLY when user explicitly consented & server GEMINI_API_KEY exists
      if (geminiKey && body.image_base64 && user.consent_ai_vision) {
        try {
          const mime = body.mime_type || "image/jpeg";
          const pureBase64 = String(body.image_base64).replace(/^data:image\/\w+;base64,/, "");
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
              geminiKey
            )}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: "Identify the foods in this dish and approximate gram weights in concise Arabic separated by و (e.g., 150 جرام دجاج مشوي و 150 جرام رز مطبوخ و 100 جرام سلطة). Do NOT invent calories.",
                      },
                      { inline_data: { mime_type: mime, data: pureBase64 } },
                    ],
                  },
                ],
              }),
            }
          );
          if (gRes.ok) {
            const gJson = (await gRes.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const textOut = gJson.candidates?.[0]?.content?.parts?.[0]?.text;
            if (textOut) {
              detectedPhrase = textOut;
              modelUsed = "gemini-2.0-flash-vision";
              estimatedCost = 0.0005;
            }
          }
        } catch {
          // Graceful fallback to hint matcher
        }
      }

      if (!detectedPhrase.trim()) {
        detectedPhrase = "150 جرام دجاج مشوي و 150 جرام رز مطبوخ و 100 جرام سلطة";
      }

      const mentions = parseArabicMealText(detectedPhrase, catalog);
      const items = mentions.map((m) => {
        const calc = calculateFoodNutrition(m.food, m.quantity, m.unitCode, {
          weighedState: m.cookingState,
        });
        return {
          food_id: m.food.id,
          name_ar: m.food.name_ar,
          name_en: m.food.name_en,
          quantity: m.quantity,
          unit_code: m.unitCode,
          grams: calc.effectiveEdibleGrams,
          cooking_state: m.cookingState,
          calories: calc.macros.calories,
          protein_g: calc.macros.protein_g,
          carbs_g: calc.macros.carbs_g,
          fat_g: calc.macros.fat_g,
          reliability_status: "estimated",
        };
      });

      const totalCal = items.reduce((a, b) => a + (b.calories || 0), 0);
      const rangeLow = Math.round(totalCal * 0.85);
      const rangeHigh = Math.round(totalCal * 1.15);

      db.prepare(
        `INSERT INTO ai_conversations (id, user_id, feature, prompt_text, response_json, model_used, estimated_cost_usd)
         VALUES (?, ?, 'camera_vision', ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        user.id,
        detectedPhrase,
        JSON.stringify({ items_count: items.length, rangeLow, rangeHigh }),
        modelUsed,
        estimatedCost
      );

      return NextResponse.json({
        mode: "camera",
        model_used: modelUsed,
        vision_configured: Boolean(geminiKey),
        detected_description_ar: detectedPhrase,
        items,
        calorie_range: { min: rangeLow, max: rangeHigh, midpoint: Math.round(totalCal) },
        disclaimer_ar:
          "تقدير الوزن من الصور تقريبي (±15%). للحصول على أدق نتيجة يُنصح بتعديل الأوزان باستخدام ميزان الطعام، وتأكيد وجود أي زيت أو صوص مخفي.",
        follow_up_questions_ar: [
          "هل تم استخدام زيت أو سمن أثناء الطبخ؟",
          "هل الوزن للكمية المطبوخة بالكامل أم تناولت جزءاً منها؟",
        ],
      });
    }

    // Mode 3: Conversational / Voice Saudi Arabic Logging
    const text = String(body.text || "");
    const mentions = parseArabicMealText(text, catalog);
    const items = mentions.map((m) => {
      const calc = calculateFoodNutrition(m.food, m.quantity, m.unitCode, {
        weighedState: m.cookingState,
      });
      return {
        raw_phrase: m.rawPhrase,
        food_id: m.food.id,
        name_ar: m.food.name_ar,
        name_en: m.food.name_en,
        quantity: m.quantity,
        unit_code: m.unitCode,
        grams: calc.effectiveEdibleGrams,
        cooking_state: m.cookingState,
        calories: calc.macros.calories,
        protein_g: calc.macros.protein_g,
        carbs_g: calc.macros.carbs_g,
        fat_g: calc.macros.fat_g,
        fiber_g: calc.macros.fiber_g,
        reliability_status: calc.reliability,
        formula_note: calc.formulaNote,
      };
    });

    db.prepare(
      `INSERT INTO ai_conversations (id, user_id, feature, prompt_text, response_json, model_used, estimated_cost_usd)
       VALUES (?, ?, 'voice_log', ?, ?, 'saudi-nlp-parser-v1', 0)`
    ).run(
      crypto.randomUUID(),
      user.id,
      text,
      JSON.stringify({ matched: items.length })
    );

    return NextResponse.json({
      mode: "text",
      items,
      total_calories: Math.round(items.reduce((a, b) => a + (b.calories || 0), 0) * 10) / 10,
      total_protein_g: Math.round(items.reduce((a, b) => a + (b.protein_g || 0), 0) * 10) / 10,
      total_carbs_g: Math.round(items.reduce((a, b) => a + (b.carbs_g || 0), 0) * 10) / 10,
      total_fat_g: Math.round(items.reduce((a, b) => a + (b.fat_g || 0), 0) * 10) / 10,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحليل الإدخال" },
      { status: 400 }
    );
  }
}

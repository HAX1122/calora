import type { CookingState, FoodRecord, UnitCode } from "@/types/calora";

export interface ParsedFoodMention {
  rawPhrase: string;
  food: FoodRecord;
  quantity: number;
  unitCode: UnitCode;
  cookingState: CookingState;
  confidence: number;
}

export interface ParsedRestaurantQuery {
  budgetSar: number | null;
  maxCalories: number | null;
  minProteinG: number | null;
  preferNearest: boolean;
  keywords: string[];
}

interface AliasRule {
  patterns: RegExp[];
  foodId: string;
  defaultUnit: UnitCode;
  defaultQty: number;
  cookingState?: CookingState;
}

const ARABIC_NUMBER_WORDS: Array<{ re: RegExp; val: number }> = [
  { re: /(?:^|\s)(ربع)(?:\s|$)/, val: 0.25 },
  { re: /(?:^|\s)(نص|نصف)(?:\s|$)/, val: 0.5 },
  { re: /(?:^|\s)(واحد|واحدة|حبة|بيضة|كوب|كاس|شريحة|ملعقة)(?:\s|$)/, val: 1 },
  { re: /(?:^|\s)(اثنين|اثنتين|حبتين|بيضتين|كوبين|شريحتين|ملعقتين)(?:\s|$)/, val: 2 },
  { re: /(?:^|\s)(ثلاث|ثلاثة|٣)(?:\s|$)/, val: 3 },
  { re: /(?:^|\s)(أربع|اربع|أربعة|اربعة|٤)(?:\s|$)/, val: 4 },
  { re: /(?:^|\s)(خمس|خمسة|٥)(?:\s|$)/, val: 5 },
  { re: /(?:^|\s)(ست|ستة|٦)(?:\s|$)/, val: 6 },
];

const SAUDI_FOOD_ALIASES: AliasRule[] = [
  {
    patterns: [/بيضتين|بيض|بيضة|egg/i],
    foodId: "food-egg-boiled",
    defaultUnit: "piece",
    defaultQty: 2,
    cookingState: "boiled",
  },
  {
    patterns: [/توست|خبز\s*بر|toast/i],
    foodId: "food-toast-wholewheat",
    defaultUnit: "slice",
    defaultQty: 2,
  },
  {
    patterns: [/حليب\s*بروتين|ندى\s*بروتين/i],
    foodId: "food-nada-protein-milk",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/حليب|milk/i],
    foodId: "food-milk-lowfat",
    defaultUnit: "cup",
    defaultQty: 1,
  },
  {
    patterns: [/لبن|laban/i],
    foodId: "food-laban-almarai",
    defaultUnit: "cup",
    defaultQty: 1,
  },
  {
    patterns: [/دجاج\s*(?:نيء|ني)/i],
    foodId: "food-chicken-breast-raw",
    defaultUnit: "g",
    defaultQty: 150,
    cookingState: "raw",
  },
  {
    patterns: [/بروست|دجاج\s*مقلي|fried\s*chicken/i],
    foodId: "food-chicken-fried-bonein",
    defaultUnit: "piece",
    defaultQty: 2,
    cookingState: "fried",
  },
  {
    patterns: [/صدور\s*دجاج|صدر\s*دجاج|دجاج\s*مشوي|دجاج|chicken/i],
    foodId: "food-chicken-breast-grilled",
    defaultUnit: "g",
    defaultQty: 150,
    cookingState: "grilled",
  },
  {
    patterns: [/رز\s*(?:نيء|ني)|أرز\s*(?:نيء|ني)/i],
    foodId: "food-white-rice-raw",
    defaultUnit: "g",
    defaultQty: 60,
    cookingState: "raw",
  },
  {
    patterns: [/رز|أرز|ارز|كبسة|rice/i],
    foodId: "food-white-rice-cooked",
    defaultUnit: "g",
    defaultQty: 150,
    cookingState: "cooked",
  },
  {
    patterns: [/زبادي\s*يوناني|يوناني|greek\s*yogurt/i],
    foodId: "food-greek-yogurt-lowfat",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/زبادي|روب|yogurt/i],
    foodId: "food-yogurt-regular",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/بطاطا\s*حلوة|sweet\s*potato/i],
    foodId: "food-sweet-potato-baked",
    defaultUnit: "g",
    defaultQty: 150,
    cookingState: "baked",
  },
  {
    patterns: [/بطاطس|بطاطا|potato|fries/i],
    foodId: "food-potato-baked",
    defaultUnit: "g",
    defaultQty: 150,
    cookingState: "baked",
  },
  {
    patterns: [/تمر|تمرات|سكري|عجوة|dates/i],
    foodId: "food-dates-sukkari",
    defaultUnit: "piece",
    defaultQty: 3,
  },
  {
    patterns: [/شوفان|oats/i],
    foodId: "food-oats-rolled",
    defaultUnit: "g",
    defaultQty: 50,
  },
  {
    patterns: [/تونة|تونه|tuna/i],
    foodId: "food-tuna-water-drained",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/سلمون|salmon/i],
    foodId: "food-salmon-grilled",
    defaultUnit: "g",
    defaultQty: 150,
  },
  {
    patterns: [/روبيان|جمبري|shrimp/i],
    foodId: "food-shrimp-grilled",
    defaultUnit: "g",
    defaultQty: 150,
  },
  {
    patterns: [/فول|foul/i],
    foodId: "food-foul-medames",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/تميس|tamees/i],
    foodId: "food-tamees-bread",
    defaultUnit: "quarter_serving",
    defaultQty: 1,
  },
  {
    patterns: [/سلطة|خضار|خيار|طماطم|salad/i],
    foodId: "food-cucumber-tomato-salad",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/موز|موزة|banana/i],
    foodId: "food-banana",
    defaultUnit: "piece",
    defaultQty: 1,
  },
  {
    patterns: [/لحم|ستيك|برجر|beef/i],
    foodId: "food-beef-lean-grilled",
    defaultUnit: "g",
    defaultQty: 150,
  },
  {
    patterns: [/زيت\s*زيتون|زيت|oil/i],
    foodId: "food-olive-oil",
    defaultUnit: "tbsp",
    defaultQty: 1,
  },
  {
    patterns: [/لوز|مكسرات|almonds/i],
    foodId: "food-almonds-raw",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/حمص|hummus/i],
    foodId: "food-hummus",
    defaultUnit: "serving",
    defaultQty: 1,
  },
  {
    patterns: [/قريش|cottage/i],
    foodId: "food-cottage-cheese",
    defaultUnit: "g",
    defaultQty: 100,
  },
  {
    patterns: [/عدس|lentils/i],
    foodId: "food-lentils-cooked",
    defaultUnit: "cup",
    defaultQty: 1,
  },
  {
    patterns: [/أفوكادو|افوكادو|avocado/i],
    foodId: "food-avocado",
    defaultUnit: "half_serving",
    defaultQty: 1,
  },
];

function normalizeArabicDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function detectUnitInClause(clause: string, fallback: UnitCode): UnitCode {
  if (/كيلو|kg/i.test(clause)) return "kg";
  if (/جرام|غرام|جم|\bg\b/i.test(clause)) return "g";
  if (/لتر|\bl\b/i.test(clause)) return "l";
  if (/مل|ml/i.test(clause)) return "ml";
  if (/شريحة|شرائح|شريحتين|slice/i.test(clause)) return "slice";
  if (/كوب|كاس|كأس|كوبين|cup/i.test(clause)) return "cup";
  if (/ملعقة\s*كبيرة|ملاعق\s*كبيرة|tbsp/i.test(clause)) return "tbsp";
  if (/ملعقة\s*صغيرة|tsp/i.test(clause)) return "tsp";
  if (/نص\s*وجبة|نصف\s*وجبة|نصف\s*حصة/i.test(clause)) return "half_serving";
  if (/ربع\s*حصة|ربع\s*تميس/i.test(clause)) return "quarter_serving";
  if (/حبة|حبات|حبتين|بيضتين|بيضة|piece/i.test(clause)) return "piece";
  return fallback;
}

function detectQuantityInClause(clause: string, fallback: number): number {
  const numMatch = clause.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    return parseFloat(numMatch[1]);
  }
  for (const w of ARABIC_NUMBER_WORDS) {
    if (w.re.test(clause)) return w.val;
  }
  return fallback;
}

/**
 * Parses Arabic / Saudi dialect conversational food logging into structured database foods + units.
 * Example: "أكلت بيضتين وثلاث شرائح توست وشربت كوب حليب"
 * Example: "سجل لي 180 جرام دجاج مشوي و150 جرام رز مطبوخ"
 */
export function parseArabicMealText(text: string, catalog: FoodRecord[]): ParsedFoodMention[] {
  const clean = normalizeArabicDigits(text).trim();
  if (!clean) return [];

  const foodById = new Map(catalog.map((f) => [f.id, f]));
  const clauses = clean
    .split(/(?:\s+و(?=[أإآا-ي0-9])|،|,|\+|\n|مع\s+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results: ParsedFoodMention[] = [];
  const seenIds = new Set<string>();

  for (const clause of clauses) {
    let matchedRule: AliasRule | null = null;
    for (const rule of SAUDI_FOOD_ALIASES) {
      if (rule.patterns.some((p) => p.test(clause))) {
        matchedRule = rule;
        break;
      }
    }

    if (matchedRule) {
      const food = foodById.get(matchedRule.foodId);
      if (food && !seenIds.has(food.id)) {
        seenIds.add(food.id);
        const unitCode = detectUnitInClause(clause, matchedRule.defaultUnit);
        const quantity = detectQuantityInClause(clause, matchedRule.defaultQty);
        results.push({
          rawPhrase: clause,
          food,
          quantity,
          unitCode,
          cookingState: matchedRule.cookingState || food.cooking_state,
          confidence: 0.92,
        });
        continue;
      }
    }

    // Fallback: direct substring match against DB Arabic/English names
    const foundDirect = catalog.find(
      (f) =>
        !seenIds.has(f.id) &&
        (clause.includes(f.name_ar.split(" ")[0]) ||
          clause.toLowerCase().includes(f.name_en.split(" ")[0].toLowerCase()))
    );
    if (foundDirect) {
      seenIds.add(foundDirect.id);
      results.push({
        rawPhrase: clause,
        food: foundDirect,
        quantity: detectQuantityInClause(clause, foundDirect.default_serving_g),
        unitCode: detectUnitInClause(clause, "g"),
        cookingState: foundDirect.cooking_state,
        confidence: 0.78,
      });
    }
  }

  return results;
}

/**
 * Parses Saudi restaurant assistant query:
 * Example: "معي 30 ريال وباقي لي 600 سعرة وأحتاج 40 جرام بروتين وأبي مطعم قريب مني"
 */
export function parseRestaurantAssistantQuery(text: string): ParsedRestaurantQuery {
  const clean = normalizeArabicDigits(text);
  const budgetMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:ريال|ر\.س|sar)/i);
  const calMatch = clean.match(/(\d{2,4})\s*(?:سعرة|سعره|سعرات|kcal|cal)/i);
  const proMatch = clean.match(/(\d{1,3})\s*(?:جرام|جم|غ|g)?\s*(?:بروتين|protein)/i);

  const preferNearest = /قريب|أقرب|اقرب|حولي|جدة|nearest|nearby/i.test(clean);

  const keywords: string[] = [];
  const keywordMap: Array<[RegExp, string]> = [
    [/برجر|burger/i, "burger"],
    [/شاورما|shawarma/i, "shawarma"],
    [/بروست|بيك|broast/i, "broast"],
    [/صحي|دايت|سلطة|healthy/i, "healthy"],
    [/مندي|كبسة|مظبي|mandi/i, "mandi_kabsa"],
    [/بيتزا|pizza/i, "pizza"],
    [/قهوة|لاتيه|كافيه|coffee/i, "cafe"],
    [/شعبي|فول|تميس|popular/i, "popular"],
    [/آسيوي|سوشي|asian/i, "asian"],
  ];
  for (const [re, tag] of keywordMap) {
    if (re.test(clean)) keywords.push(tag);
  }

  return {
    budgetSar: budgetMatch ? parseFloat(budgetMatch[1]) : null,
    maxCalories: calMatch ? parseFloat(calMatch[1]) : null,
    minProteinG: proMatch ? parseFloat(proMatch[1]) : null,
    preferNearest,
    keywords,
  };
}

/**
 * Parses calorie request from "وش آكل؟" natural prompt:
 * Example: "باقي لي 500 سعرة وعندي صدور دجاج ورز وزبادي وبطاطس، سو لي وجبة تشبعني وبروتينها عالي"
 */
export function parseWhatToEatPrompt(text: string): {
  calories: number | null;
  protein: number | null;
  boostProtein: boolean;
  higherSatiety: boolean;
  lowerFat: boolean;
  noOil: boolean;
  noCook: boolean;
  lowerCost: boolean;
} {
  const clean = normalizeArabicDigits(text);
  const calMatch = clean.match(/(\d{3,4})\s*(?:سعرة|سعره|سعرات|kcal|cal)/i);
  const proMatch = clean.match(/(\d{2,3})\s*(?:جرام|جم|g)?\s*(?:بروتين|protein)/i);

  return {
    calories: calMatch ? parseFloat(calMatch[1]) : null,
    protein: proMatch ? parseFloat(proMatch[1]) : null,
    boostProtein: /بروتين(?:ها|ه)?\s*(?:عالي|كثير|أعلى)|high\s*protein/i.test(clean),
    higherSatiety: /تشبع|مشبع|شبع|satiety|filling/i.test(clean),
    lowerFat: /قليل\s*الدهون|أقل\s*دهون|بدون\s*دهون|low\s*fat/i.test(clean),
    noOil: /بدون\s*زيت|بلا\s*زيت|no\s*oil/i.test(clean),
    noCook: /بدون\s*طبخ|بلا\s*طبخ|باردة|سريعة|no\s*cook/i.test(clean),
    lowerCost: /رخيص|اقتصادي|ميزانية|budget|cheap/i.test(clean),
  };
}

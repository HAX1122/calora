import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDailyDashboardData, getJeddahRestaurants } from "@/lib/db/queries";
import { getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import type { MenuItem } from "@/types/calora";

export async function GET(req: Request) {
  const user = await getOrDefaultDemoUser();
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") || "all";
  const search = searchParams.get("search") || "";
  const filter = searchParams.get("filter") || "all";
  const userLat = searchParams.get("lat") ? Number(searchParams.get("lat")) : null;
  const userLng = searchParams.get("lng") ? Number(searchParams.get("lng")) : null;

  const restaurants = getJeddahRestaurants({
    category,
    search,
    userLat,
    userLng,
  });

  const today = new Date().toISOString().slice(0, 10);
  const dash = getDailyDashboardData(user.id, today);
  const remainingCalories = Math.max(0, dash.remaining.calories);

  // Flatten all menu items for smart filtering & cross-restaurant comparison
  let allItems: Array<MenuItem & { distance_km: number | null; restaurant_slug: string }> = [];
  for (const r of restaurants) {
    for (const m of r.menu_items || []) {
      allItems.push({
        ...m,
        distance_km: r.distance_km ?? null,
        restaurant_slug: r.slug,
      });
    }
  }

  switch (filter) {
    case "under_300":
      allItems = allItems.filter((m) => m.calories !== null && m.calories <= 300);
      break;
    case "under_500":
      allItems = allItems.filter((m) => m.calories !== null && m.calories <= 500);
      break;
    case "fits_remaining":
      allItems = allItems.filter((m) => m.calories !== null && m.calories <= remainingCalories);
      break;
    case "highest_protein":
      allItems.sort((a, b) => (b.protein_g ?? 0) - (a.protein_g ?? 0));
      break;
    case "lowest_fat":
      allItems.sort((a, b) => (a.fat_g ?? 999) - (b.fat_g ?? 999));
      break;
    case "lowest_price":
      allItems.sort((a, b) => (a.price_sar ?? 999) - (b.price_sar ?? 999));
      break;
    case "nearest":
      allItems.sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
      restaurants.sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
      break;
    case "best_protein_per_sar":
      allItems.sort((a, b) => {
        const ra = a.protein_g && a.price_sar ? a.protein_g / a.price_sar : 0;
        const rb = b.protein_g && b.price_sar ? b.protein_g / b.price_sar : 0;
        return rb - ra;
      });
      break;
    case "best_satiety_per_kcal":
      allItems.sort((a, b) => {
        const sa = a.calories ? (a.satiety_score * 100) / a.calories : 0;
        const sb = b.calories ? (b.satiety_score * 100) / b.calories : 0;
        return sb - sa;
      });
      break;
  }

  return NextResponse.json({
    city: "Jeddah",
    coverage_notice_ar:
      "يعرض الدليل المطاعم والوجبات المتوفرة والمراجعة حتى الآن في جدة، مع توضيح مصدر كل قيمة. يمكنك طلب إضافة مطعم أو رفع صورة المنيو للمراجعة الفورية.",
    remaining_calories: remainingCalories,
    restaurants_count: restaurants.length,
    menu_items_count: allItems.length,
    restaurants,
    filtered_items: allItems,
  });
}

// Submit missing restaurant, menu photo, or nutrition data correction for admin verification
export async function POST(req: Request) {
  try {
    const user = await getOrDefaultDemoUser();
    const body = await req.json();
    const db = getDb();
    const id = crypto.randomUUID();

    db.prepare(
      `INSERT INTO data_corrections (id, user_id, entity_type, entity_id, submitted_name, payload_json, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`
    ).run(
      id,
      user.id,
      body.entity_type || "restaurant",
      body.entity_id ?? null,
      body.submitted_name || "طلب إضافة مطعم في جدة",
      JSON.stringify({
        district: body.district || "جدة",
        category: body.category || "local",
        notes: body.notes || "",
        menu_photo_name: body.menu_photo_name || null,
        menu_text_snippet: body.menu_text_snippet || null,
        suggested_calories: body.suggested_calories ?? null,
      })
    );

    await persistDbSnapshot();
    return NextResponse.json({
      ok: true,
      id,
      message_ar: "تم إرسال مساهمتك بنجاح إلى قائمة المراجعة — سيتم التحقق من البيانات قبل اعتمادها.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إرسال الطلب" },
      { status: 400 }
    );
  }
}

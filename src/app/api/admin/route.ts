import crypto from "node:crypto";
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";
import { searchJeddahGooglePlaces } from "@/lib/importers/external";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return null;
  }
  return user;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json(
      { error: "صلاحية الإدارة مطلوبة — سجل الدخول بحساب المشرف للوصول." },
      { status: 403 }
    );
  }

  const db = getDb();
  const stats = {
    users_count: (db.prepare(`SELECT COUNT(*) as c FROM users`).get() as { c: number }).c,
    foods_count: (db.prepare(`SELECT COUNT(*) as c FROM foods`).get() as { c: number }).c,
    verified_foods_count: (
      db.prepare(`SELECT COUNT(*) as c FROM foods WHERE reliability_status = 'official_verified'`).get() as { c: number }
    ).c,
    restaurants_count: (db.prepare(`SELECT COUNT(*) as c FROM restaurants`).get() as { c: number }).c,
    verified_restaurants_count: (
      db.prepare(`SELECT COUNT(*) as c FROM restaurants WHERE reliability_status = 'official_verified'`).get() as { c: number }
    ).c,
    incomplete_restaurants_count: (
      db.prepare(`SELECT COUNT(*) as c FROM restaurants WHERE has_complete_menu = 0`).get() as { c: number }
    ).c,
    menu_items_count: (db.prepare(`SELECT COUNT(*) as c FROM menu_items`).get() as { c: number }).c,
    verified_menu_items_count: (
      db.prepare(`SELECT COUNT(*) as c FROM menu_items WHERE reliability_status = 'official_verified'`).get() as { c: number }
    ).c,
    pending_corrections: (
      db.prepare(`SELECT COUNT(*) as c FROM data_corrections WHERE status = 'pending'`).get() as { c: number }
    ).c,
    ai_calls_count: (db.prepare(`SELECT COUNT(*) as c FROM ai_conversations`).get() as { c: number }).c,
    ai_total_cost_usd: Number(
      (
        db.prepare(`SELECT COALESCE(SUM(estimated_cost_usd), 0) as s FROM ai_conversations`).get() as {
          s: number;
        }
      ).s.toFixed(5)
    ),
  };

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.created_at, p.full_name, p.city
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id ORDER BY u.created_at DESC LIMIT 50`
    )
    .all();

  const corrections = db
    .prepare(`SELECT * FROM data_corrections ORDER BY created_at DESC LIMIT 50`)
    .all() as Record<string, unknown>[];

  const logs = db
    .prepare(`SELECT * FROM admin_logs ORDER BY created_at DESC LIMIT 40`)
    .all() as Record<string, unknown>[];

  const restaurants = db
    .prepare(
      `SELECT r.*, (SELECT COUNT(*) FROM menu_items mi WHERE mi.restaurant_id = r.id) as items_count,
              (SELECT COUNT(*) FROM restaurant_branches rb WHERE rb.restaurant_id = r.id) as branches_count
       FROM restaurants r ORDER BY r.name_ar ASC`
    )
    .all();

  const brandingRow = db
    .prepare(`SELECT value_json FROM app_settings WHERE key = 'branding'`)
    .get() as { value_json: string } | undefined;

  return NextResponse.json({
    admin: { id: admin.id, email: admin.email },
    stats,
    users,
    restaurants,
    corrections: corrections.map((c) => ({
      ...c,
      payload_json: JSON.parse(String(c.payload_json || "{}")),
    })),
    logs: logs.map((l) => ({
      ...l,
      details_json: JSON.parse(String(l.details_json || "{}")),
    })),
    branding: brandingRow ? JSON.parse(brandingRow.value_json) : {},
    external_keys_status: {
      supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      usda_fdc: Boolean(process.env.USDA_FDC_API_KEY),
      google_places: Boolean(process.env.GOOGLE_PLACES_API_KEY),
      gemini_ai: Boolean(process.env.GEMINI_API_KEY),
    },
  });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "غير مصرح — صلاحية الإدارة مطلوبة" }, { status: 403 });
  }

  const db = getDb();
  const contentType = req.headers.get("content-type") || "";

  // Handle multipart Excel / CSV bulk upload into Staging Review Queue
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const importType = String(formData.get("import_type") || "foods");
    if (!file) {
      return NextResponse.json({ error: "يرجى اختيار ملف Excel أو CSV" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

    const correctionId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO data_corrections (id, user_id, entity_type, submitted_name, payload_json, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`
    ).run(
      correctionId,
      admin.id,
      importType === "menu" ? "menu_item" : "food",
      `استيراد ملف (${file.name}) — ${rows.length} صف للمراجعة`,
      JSON.stringify({ filename: file.name, import_type: importType, preview_rows: rows.slice(0, 25), total_rows: rows.length })
    );

    db.prepare(
      `INSERT INTO admin_logs (id, admin_user_id, action, target_table, target_id, details_json)
       VALUES (?, ?, 'bulk_file_staged', 'data_corrections', ?, ?)`
    ).run(
      crypto.randomUUID(),
      admin.id,
      correctionId,
      JSON.stringify({ filename: file.name, rows: rows.length })
    );

    await persistDbSnapshot();
    return NextResponse.json({ ok: true, staged_id: correctionId, rows_count: rows.length, preview: rows.slice(0, 5) });
  }

  // JSON Admin actions
  const body = await req.json();
  const action = String(body.action || "");

  if (action === "update_role") {
    db.prepare(`UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?`).run(
      body.role,
      body.user_id
    );
    db.prepare(
      `INSERT INTO admin_logs (id, admin_user_id, action, target_table, target_id, details_json) VALUES (?, ?, 'update_user_role', 'users', ?, ?)`
    ).run(crypto.randomUUID(), admin.id, body.user_id, JSON.stringify({ role: body.role }));
    await persistDbSnapshot();
    return NextResponse.json({ ok: true });
  }

  if (action === "create_restaurant") {
    const id = `rest-${crypto.randomUUID().slice(0, 8)}`;
    const slug = (body.name_en || body.name_ar)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || id;

    db.prepare(
      `INSERT INTO restaurants (id, slug, name_ar, name_en, category, description_ar, city, price_tier, data_source, reliability_status, has_complete_menu)
       VALUES (?, ?, ?, ?, ?, ?, 'Jeddah', ?, ?, ?, ?)`
    ).run(
      id,
      `${slug}-${id.slice(-4)}`,
      body.name_ar,
      body.name_en || body.name_ar,
      body.category || "local",
      body.description_ar || "",
      Number(body.price_tier || 2),
      body.data_source || "إدخال الإدارة — موثق",
      body.reliability_status || "official_verified",
      body.has_complete_menu ? 1 : 0
    );

    if (body.district_ar) {
      db.prepare(
        `INSERT INTO restaurant_branches (id, restaurant_id, name_ar, name_en, district_ar, district_en, address_ar, address_en, lat, lng)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        id,
        `${body.name_ar} — ${body.district_ar}`,
        `${body.name_en || body.name_ar} — ${body.district_ar}`,
        body.district_ar,
        body.district_ar,
        `${body.district_ar}، جدة`,
        `${body.district_ar}, Jeddah`,
        Number(body.lat || 21.563),
        Number(body.lng || 39.156)
      );
    }

    db.prepare(
      `INSERT INTO admin_logs (id, admin_user_id, action, target_table, target_id, details_json) VALUES (?, ?, 'create_restaurant', 'restaurants', ?, ?)`
    ).run(crypto.randomUUID(), admin.id, id, JSON.stringify({ name_ar: body.name_ar }));
    await persistDbSnapshot();
    return NextResponse.json({ ok: true, id });
  }

  if (action === "create_menu_item") {
    const id = `mi-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO menu_items (id, restaurant_id, category_ar, category_en, name_ar, name_en, price_sar, calories, protein_g, carbs_g, fat_g, data_source, reliability_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      body.restaurant_id,
      body.category_ar || "وجبات رئيسية",
      body.category_en || "Mains",
      body.name_ar,
      body.name_en || body.name_ar,
      body.price_sar ?? null,
      body.calories ?? null,
      body.protein_g ?? null,
      body.carbs_g ?? null,
      body.fat_g ?? null,
      body.data_source || "قائمة المطعم الرسمية",
      body.reliability_status || "official_verified"
    );
    await persistDbSnapshot();
    return NextResponse.json({ ok: true, id });
  }

  if (action === "review_correction") {
    const status = body.decision === "approve" ? "approved" : "rejected";
    db.prepare(
      `UPDATE data_corrections SET status = ?, reviewer_id = ?, reviewer_notes = ?, reviewed_at = datetime('now') WHERE id = ?`
    ).run(status, admin.id, body.notes || "", body.id);

    db.prepare(
      `INSERT INTO admin_logs (id, admin_user_id, action, target_table, target_id, details_json) VALUES (?, ?, 'review_correction', 'data_corrections', ?, ?)`
    ).run(crypto.randomUUID(), admin.id, body.id, JSON.stringify({ status }));
    await persistDbSnapshot();
    return NextResponse.json({ ok: true, status });
  }

  if (action === "update_branding") {
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES ('branding', ?, datetime('now'))`
    ).run(JSON.stringify(body.branding));
    await persistDbSnapshot();
    return NextResponse.json({ ok: true });
  }

  if (action === "google_places_jeddah_sync") {
    const result = await searchJeddahGooglePlaces(body.query || "healthy restaurant");
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json({ error: "إجراء إداري غير معروف" }, { status: 400 });
}

import { NextResponse } from "next/server";
import { clearSessionCookie, getCurrentUser, getOrDefaultDemoUser } from "@/lib/auth/session";
import { getDb, persistDbSnapshot } from "@/lib/db/sqlite";

export async function GET(req: Request) {
  const user = await getOrDefaultDemoUser();
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "json";

  const meals = db.prepare(`SELECT * FROM meals WHERE user_id = ? ORDER BY logged_at DESC`).all(user.id) as Record<string, unknown>[];
  const weights = db.prepare(`SELECT * FROM weight_logs WHERE user_id = ? ORDER BY log_date DESC`).all(user.id) as Record<string, unknown>[];
  const pantry = db.prepare(`SELECT * FROM pantry WHERE user_id = ?`).all(user.id);
  const profile = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(user.id);
  const goals = db.prepare(`SELECT * FROM nutrition_goals WHERE user_id = ?`).all(user.id);

  if (format === "csv") {
    const header = "date,meal_slot,title,calories,protein_g,carbs_g,fat_g,cost_sar,reliability\n";
    const rows = meals
      .map(
        (m) =>
          `"${String(m.logged_at).slice(0, 10)}","${m.meal_slot}","${String(m.title_ar).replace(/"/g, '""')}",${m.total_calories ?? ""},${m.total_protein_g ?? ""},${m.total_carbs_g ?? ""},${m.total_fat_g ?? ""},${m.cost_sar ?? ""},"${m.reliability_status}"`
      )
      .join("\n");
    return new NextResponse("\uFEFF" + header + rows, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="calora-export-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  return NextResponse.json({
    exported_at: new Date().toISOString(),
    user: { id: user.id, email: user.email, locale: user.locale },
    profile,
    goals,
    meals,
    weights,
    pantry,
  });
}

export async function DELETE() {
  const authed = await getCurrentUser();
  if (!authed) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول بحسابك الشخصي لحذف الحساب نهائياً." },
      { status: 401 }
    );
  }
  if (authed.role === "admin" || authed.email === "demo@calora.sa") {
    return NextResponse.json(
      { error: "لا يمكن حذف حساب النظام التجريبي أو المشرف الرئيسي من الواجهة." },
      { status: 403 }
    );
  }

  const db = getDb();
  db.prepare(`DELETE FROM users WHERE id = ?`).run(authed.id);
  await persistDbSnapshot();
  await clearSessionCookie();
  return NextResponse.json({ ok: true, deleted: true });
}

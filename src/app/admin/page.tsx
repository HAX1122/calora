"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Shield,
  Upload,
  CheckCircle2,
  XCircle,
  Users,
  UtensilsCrossed,
  FileSpreadsheet,
  Activity,
  MapPin,
  Lock,
  Palette,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

interface AdminDashboardResponse {
  admin: { id: string; email: string };
  stats: {
    users_count: number;
    foods_count: number;
    verified_foods_count: number;
    restaurants_count: number;
    verified_restaurants_count: number;
    incomplete_restaurants_count: number;
    menu_items_count: number;
    verified_menu_items_count: number;
    pending_corrections: number;
    ai_calls_count: number;
    ai_total_cost_usd: number;
  };
  users: Array<{ id: string; email: string; role: string; full_name: string | null; created_at: string }>;
  restaurants: Array<{
    id: string;
    name_ar: string;
    category: string;
    reliability_status: string;
    has_complete_menu: number;
    items_count: number;
    branches_count: number;
  }>;
  corrections: Array<{
    id: string;
    entity_type: string;
    submitted_name: string;
    status: string;
    payload_json: Record<string, unknown>;
    created_at: string;
  }>;
  logs: Array<{ id: string; action: string; target_table: string; severity: string; created_at: string }>;
  branding: { appNameAr?: string; primaryColor?: string; announcementAr?: string };
  external_keys_status: { supabase: boolean; usda_fdc: boolean; google_places: boolean; gemini_ai: boolean };
}

export default function AdminPage() {
  const { refreshAuth, t } = useApp();
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [tab, setTab] = useState<"queue" | "restaurants" | "import" | "users" | "settings">("queue");
  const [msg, setMsg] = useState<string | null>(null);

  // Admin inline sign-in form
  const [adminEmail, setAdminEmail] = useState("admin@calora.sa");
  const [adminPassword, setAdminPassword] = useState("CaloraAdmin#2026");

  // Add Restaurant form
  const [restNameAr, setRestNameAr] = useState("");
  const [restNameEn, setRestNameEn] = useState("");
  const [restCat, setRestCat] = useState("healthy");
  const [restDistrict, setRestDistrict] = useState("الروضة");

  // Add Menu Item form
  const [miRestId, setMiRestId] = useState("");
  const [miNameAr, setMiNameAr] = useState("");
  const [miCal, setMiCal] = useState(420);
  const [miPro, setMiPro] = useState(35);
  const [miPrice, setMiPrice] = useState(29);

  // Places Sync
  const [placesQuery, setPlacesQuery] = useState("healthy restaurant");
  const [placesResult, setPlacesResult] = useState<string | null>(null);

  // Branding
  const [brandNotice, setBrandNotice] = useState("");

  const loadAdmin = useCallback(async () => {
    const res = await fetch("/api/admin", { cache: "no-store" });
    if (res.status === 403 || res.status === 401) {
      setUnauthorized(true);
      setData(null);
      return;
    }
    if (res.ok) {
      const json: AdminDashboardResponse = await res.json();
      setUnauthorized(false);
      setData(json);
      if (json.restaurants.length > 0 && !miRestId) setMiRestId(json.restaurants[0].id);
      if (json.branding?.announcementAr) setBrandNotice(json.branding.announcementAr);
    }
  }, [miRestId]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    if (res.ok) {
      await refreshAuth();
      loadAdmin();
    } else {
      setMsg(t("بيانات دخول المشرف غير صحيحة", "Invalid admin credentials"));
    }
  };

  const handleReviewCorrection = async (id: string, decision: "approve" | "reject") => {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review_correction", id, decision }),
    });
    if (res.ok) {
      setMsg(decision === "approve" ? t("تم اعتماد المساهمة بنجاح", "Approved") : t("تم رفض المساهمة", "Rejected"));
      loadAdmin();
    }
  };

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_restaurant",
        name_ar: restNameAr,
        name_en: restNameEn || restNameAr,
        category: restCat,
        district_ar: restDistrict,
      }),
    });
    if (res.ok) {
      setRestNameAr("");
      setRestNameEn("");
      setMsg(t("تم إضافة المطعم والفرع في جدة بنجاح!", "Jeddah restaurant created!"));
      loadAdmin();
    }
  };

  const handleCreateMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_menu_item",
        restaurant_id: miRestId,
        name_ar: miNameAr,
        calories: miCal,
        protein_g: miPro,
        price_sar: miPrice,
      }),
    });
    if (res.ok) {
      setMiNameAr("");
      setMsg(t("تم إضافة الوجبة الموثقة للمنيو!", "Verified menu item added!"));
      loadAdmin();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("import_type", "foods");
    const res = await fetch("/api/admin", { method: "POST", body: fd });
    const out = await res.json();
    if (res.ok) {
      setMsg(t(`تم قراءة ${out.rows_count} صف وإرسالها لقائمة المراجعة قبل النشر!`, `Staged ${out.rows_count} rows for review!`));
      loadAdmin();
    }
  };

  const handleGooglePlacesSync = async () => {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "google_places_jeddah_sync", query: placesQuery }),
    });
    const out = await res.json();
    setPlacesResult(out.note || JSON.stringify(out));
  };

  const handleUpdateRole = async (userId: string, role: string) => {
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_role", user_id: userId, role }),
    });
    loadAdmin();
  };

  const handleSaveBranding = async () => {
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_branding",
        branding: { ...(data?.branding || {}), announcementAr: brandNotice },
      }),
    });
    setMsg(t("تم تحديث إعدادات الهوية والإشعار العام!", "Branding & notice updated!"));
  };

  if (unauthorized) {
    return (
      <div className="max-w-md mx-auto py-10 space-y-4">
        <div className="calora-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-400">
            <Lock className="h-5 w-5" />
            <h1 className="text-lg font-bold">{t("لوحة تحكم الإدارة المحمية", "Protected Admin Console")}</h1>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("هذه اللوحة محمية بصلاحيات الإدارة (RBAC). سجل الدخول بحساب المشرف للمتابعة.", "Admin RBAC required. Sign in with an administrator account.")}
          </p>
          <form onSubmit={handleAdminLogin} className="space-y-3">
            <input
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
            />
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-sm"
            />
            {msg && <div className="text-xs text-rose-400">{msg}</div>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              {t("دخول المشرف", "Admin Sign In")}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="p-8 text-center text-xs text-[var(--text-muted)]">Loading Admin Console...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2 text-amber-400">
            <Shield className="h-6 w-6" />
            <span>{t("لوحة إدارة منصة كالورا", "Calora Admin Control Center")}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">{data.admin.email}</p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[10px]">
          {Object.entries(data.external_keys_status).map(([k, ok]) => (
            <span
              key={k}
              className={`px-2 py-1 rounded-full border ${
                ok ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" : "bg-slate-500/15 border-slate-500/30 text-slate-400"
              }`}
            >
              {k.toUpperCase()}: {ok ? "Active" : "Env Optional"}
            </span>
          ))}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Admin KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 tabular-nums text-xs">
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("المستخدمون", "Users")}</div>
          <div className="text-xl font-bold mt-0.5">{data.stats.users_count}</div>
        </div>
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("أصناف موثقة", "Verified Foods")}</div>
          <div className="text-xl font-bold text-emerald-400 mt-0.5">{data.stats.verified_foods_count}/{data.stats.foods_count}</div>
        </div>
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("مطاعم جدة الموثقة", "Verified Jeddah")}</div>
          <div className="text-xl font-bold text-[var(--accent-lime)] mt-0.5">{data.stats.verified_restaurants_count}/{data.stats.restaurants_count}</div>
        </div>
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("وجبات مطاعم", "Menu Items")}</div>
          <div className="text-xl font-bold text-sky-400 mt-0.5">{data.stats.verified_menu_items_count}/{data.stats.menu_items_count}</div>
        </div>
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("بانتظار المراجعة", "Pending Queue")}</div>
          <div className="text-xl font-bold text-amber-400 mt-0.5">{data.stats.pending_corrections}</div>
        </div>
        <div className="calora-card p-3">
          <div className="text-[var(--text-muted)]">{t("تكلفة AI (USD)", "AI Cost (USD)")}</div>
          <div className="text-xl font-bold mt-0.5">${data.stats.ai_total_cost_usd}</div>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "queue", icon: CheckCircle2, ar: "المراجعة والبلاغات", en: "Review Queue" },
          { id: "restaurants", icon: UtensilsCrossed, ar: "مطاعم جدة والوجبات", en: "Jeddah Restaurants" },
          { id: "import", icon: FileSpreadsheet, ar: "استيراد Excel/CSV & Places", en: "Bulk Import & Places" },
          { id: "users", icon: Users, ar: "المستخدمون والصلاحيات", en: "Users & RBAC" },
          { id: "settings", icon: Palette, ar: "الهوية وسجلات النظام", en: "Branding & Logs" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tab === item.id ? "bg-amber-400 text-slate-950 font-bold" : "calora-surface text-[var(--text-secondary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t(item.ar, item.en)}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CORRECTIONS & STAGING QUEUE */}
      {tab === "queue" && (
        <div className="calora-card p-4 space-y-3">
          <h2 className="text-sm font-bold">{t("قائمة المراجعة قبل النشر (مساهمات المستخدمين + الملفات المستوردة)", "Pre-Publish Review Queue")}</h2>
          {data.corrections.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-6 text-center">{t("لا توجد طلبات مراجعة حالياً", "Queue is empty")}</div>
          ) : (
            data.corrections.map((c) => (
              <div key={c.id} className="calora-surface p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold">{c.submitted_name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {c.entity_type} • {c.status} • {c.created_at.slice(0, 16)}
                  </div>
                </div>
                {c.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleReviewCorrection(c.id, "approve")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> {t("اعتماد", "Approve")}
                    </button>
                    <button
                      onClick={() => handleReviewCorrection(c.id, "reject")}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> {t("رفض", "Reject")}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: JEDDAH RESTAURANTS & MENU ITEMS CRUD */}
      {tab === "restaurants" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleCreateRestaurant} className="calora-card p-4 space-y-3">
            <h3 className="text-sm font-bold">{t("إضافة مطعم جديد في جدة", "Add Jeddah Restaurant")}</h3>
            <input
              required
              value={restNameAr}
              onChange={(e) => setRestNameAr(e.target.value)}
              placeholder={t("اسم المطعم بالعربية", "Restaurant Name (AR)")}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
            <input
              value={restNameEn}
              onChange={(e) => setRestNameEn(e.target.value)}
              placeholder="Restaurant Name (EN)"
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={restCat}
                onChange={(e) => setRestCat(e.target.value)}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                <option value="healthy">صحي</option>
                <option value="burger">برجر</option>
                <option value="broast">بروست</option>
                <option value="shawarma">شاورما</option>
                <option value="mandi_kabsa">مندي وكبسة</option>
                <option value="cafe">مقهى</option>
                <option value="cloud_kitchen">مطبخ سحابي</option>
              </select>
              <input
                value={restDistrict}
                onChange={(e) => setRestDistrict(e.target.value)}
                placeholder={t("الحي في جدة", "Jeddah District")}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer">
              {t("حفظ المطعم", "Save Restaurant")}
            </button>
          </form>

          <form onSubmit={handleCreateMenuItem} className="calora-card p-4 space-y-3">
            <h3 className="text-sm font-bold">{t("إضافة وجبة موثقة إلى منيو مطعم", "Add Verified Menu Item")}</h3>
            <select
              value={miRestId}
              onChange={(e) => setMiRestId(e.target.value)}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            >
              {data.restaurants.map((r) => (
                <option key={r.id} value={r.id}>{r.name_ar} ({r.items_count} وجبة)</option>
              ))}
            </select>
            <input
              required
              value={miNameAr}
              onChange={(e) => setMiNameAr(e.target.value)}
              placeholder={t("اسم الوجبة", "Menu item name")}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" value={miCal} onChange={(e) => setMiCal(Number(e.target.value))} placeholder="Kcal" className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums" />
              <input type="number" value={miPro} onChange={(e) => setMiPro(Number(e.target.value))} placeholder="Protein g" className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums" />
              <input type="number" value={miPrice} onChange={(e) => setMiPrice(Number(e.target.value))} placeholder="SAR" className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer">
              {t("إضافة الوجبة", "Add Menu Item")}
            </button>
          </form>

          <div className="lg:col-span-2 calora-card p-4 space-y-2">
            <h3 className="text-sm font-bold">{t("حالة تغطية مطاعم جدة (المطاعم التي تحتاج استكمال منيو)", "Jeddah Coverage Tracker")}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              {data.restaurants.map((r) => (
                <div key={r.id} className="calora-surface p-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-bold">{r.name_ar}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{r.items_count} وجبات • {r.branches_count} فرع</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] ${r.has_complete_menu ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/15 text-amber-400"}`}>
                    {r.has_complete_menu ? t("مكتمل", "Complete") : t("بحاجة استكمال", "Partial")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BULK EXCEL/CSV UPLOAD + GOOGLE PLACES JEDDAH SYNC */}
      {tab === "import" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="calora-card p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[var(--accent-lime)]" />
              <span>{t("رفع ملفات Excel / CSV للمراجعة قبل النشر", "Bulk Excel/CSV Import (Staging)")}</span>
            </h3>
            <label className="block p-6 border-2 border-dashed border-[var(--border-strong)] rounded-2xl text-center cursor-pointer hover:border-[var(--accent-lime)]">
              <Upload className="h-6 w-6 mx-auto text-[var(--accent-lime)] mb-2" />
              <div className="text-xs font-semibold">{t("اختر ملف .xlsx أو .csv", "Select .xlsx or .csv file")}</div>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="calora-card p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <MapPin className="h-4 w-4 text-sky-400" />
              <span>{t("جلب فروع مطاعم جدة عبر Google Places API", "Sync Jeddah Branches (Google Places)")}</span>
            </h3>
            <div className="flex gap-2">
              <input
                value={placesQuery}
                onChange={(e) => setPlacesQuery(e.target.value)}
                className="flex-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs"
              />
              <button onClick={handleGooglePlacesSync} className="px-4 py-2 rounded-xl bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer">
                {t("جلب الفروع", "Fetch")}
              </button>
            </div>
            {placesResult && <div className="p-3 rounded-xl bg-[var(--bg-surface)] text-xs text-amber-300">{placesResult}</div>}
          </div>
        </div>
      )}

      {/* TAB 4: USERS & RBAC */}
      {tab === "users" && (
        <div className="calora-card p-4 space-y-2.5">
          <h3 className="text-sm font-bold">{t("إدارة المستخدمين والصلاحيات", "Users & Role-Based Access")}</h3>
          {data.users.map((u) => (
            <div key={u.id} className="calora-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">{u.full_name || u.email}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{u.email}</div>
              </div>
              <select
                value={u.role}
                onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
              >
                <option value="user">User</option>
                <option value="moderator">Moderator</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: BRANDING & SYSTEM AUDIT LOGS */}
      {tab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="calora-card p-4 space-y-3">
            <h3 className="text-sm font-bold">{t("تعديل المحتوى والإشعار العام", "Branding & Public Notice")}</h3>
            <textarea
              rows={3}
              value={brandNotice}
              onChange={(e) => setBrandNotice(e.target.value)}
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-xs"
            />
            <button onClick={handleSaveBranding} className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-xs cursor-pointer">
              {t("حفظ الإعدادات", "Save Branding")}
            </button>
          </div>

          <div className="calora-card p-4 space-y-2.5">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-amber-400" />
              <span>{t("سجلات النظام والأخطاء (Admin Audit Logs)", "System & Admin Audit Logs")}</span>
            </h3>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {data.logs.map((l) => (
                <div key={l.id} className="calora-surface p-2 text-[11px] flex justify-between">
                  <span className="font-mono">{l.action} ({l.target_table})</span>
                  <span className="text-[var(--text-muted)]">{l.created_at.slice(0, 16)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

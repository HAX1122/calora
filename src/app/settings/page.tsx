"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Settings,
  ShieldCheck,
  Download,
  Trash2,
  LogOut,
  MoonStar,
  Sun,
  Moon,
  Languages,
  Watch,
  Calculator,
  Smartphone,
  Share2,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

export default function SettingsPage() {
  const router = useRouter();
  const {
    user,
    profile,
    authenticated,
    locale,
    theme,
    ramadanMode,
    setLocale,
    toggleTheme,
    toggleRamadanMode,
    refreshAuth,
    t,
  } = useApp();

  const [consentLocation, setConsentLocation] = useState(Boolean(user?.consent_location));
  const [consentVision, setConsentVision] = useState(Boolean(user?.consent_ai_vision));
  const [consentHealth, setConsentHealth] = useState(Boolean(user?.consent_health_sync));
  const [msg, setMsg] = useState<string | null>(null);

  const saveConsent = async (field: string, val: boolean) => {
    await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: val }),
    });
    await refreshAuth();
    setMsg(t("تم تحديث تفضيلات الخصوصية", "Privacy preferences updated"));
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshAuth();
    router.push("/auth");
  };

  const handleDeleteAccount = async () => {
    if (!confirm(t("هل أنت متأكد من حذف حسابك وجميع بياناتك نهائياً؟", "Permanently delete your account and all data?"))) {
      return;
    }
    const res = await fetch("/api/account", { method: "DELETE" });
    const out = await res.json();
    if (res.ok) {
      await refreshAuth();
      router.push("/auth");
    } else {
      setMsg(out.error || "Error");
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Settings className="h-6 w-6 text-[var(--accent-lime)]" />
          <span>{t("الإعدادات والخصوصية والحساب", "Settings, Privacy & Account")}</span>
        </h1>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Account Card */}
      <div className="calora-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold">{profile?.full_name || "Calora User"}</div>
          <div className="text-xs text-[var(--text-secondary)]">
            {user?.email} • {authenticated ? t("حساب مسجل", "Signed In") : t("جلسة تجريبية", "Demo Session")}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/onboarding"
            className="px-3.5 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1.5"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>{t("تعديل الأهداف والاحتياج", "Edit Goals & Profile")}</span>
          </Link>
          {authenticated ? (
            <button
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t("تسجيل الخروج", "Sign Out")}</span>
            </button>
          ) : (
            <Link
              href="/auth"
              className="px-3.5 py-2 rounded-xl calora-surface text-xs font-semibold"
            >
              {t("تسجيل الدخول / حساب جديد", "Sign In / Register")}
            </Link>
          )}
        </div>
      </div>

      {/* PWA Install & Share with Friends Card */}
      <div className="calora-card p-5 space-y-3 border-[var(--accent-lime)]/25">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-[var(--accent-lime)]" />
          <span>{t("تثبيت كالورا كتطبيق على الجوال ومشاركته", "Install Calora App (PWA) & Share")}</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[var(--text-secondary)]">
          <div className="calora-surface p-3 space-y-1">
            <div className="font-bold text-[var(--text-primary)]">{t("آيفون (Safari):", "iPhone (Safari):")}</div>
            <div>{t("اضغط زر المشاركة (Share) أسفل الشاشة ← اختر «إضافة إلى الشاشة الرئيسية».", "Tap Share icon → Add to Home Screen.")}</div>
          </div>
          <div className="calora-surface p-3 space-y-1">
            <div className="font-bold text-[var(--text-primary)]">{t("أندرويد (Chrome):", "Android (Chrome):")}</div>
            <div>{t("اضغط قائمة النقاط الثلاث ⋮ ← اختر «تثبيت التطبيق / Install App».", "Tap menu ⋮ → Install App.")}</div>
          </div>
        </div>
        <button
          onClick={() => {
            if (typeof navigator !== "undefined" && navigator.clipboard) {
              navigator.clipboard.writeText(window.location.origin);
              setMsg(t("تم نسخ رابط التطبيق — أرسله للشباب الآن!", "App link copied — share it now!"));
            }
          }}
          className="px-4 py-2 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{t("نسخ رابط كالورا للمشاركة", "Copy Calora Link to Share")}</span>
        </button>
      </div>

      {/* Appearance, Language & Ramadan Mode */}
      <div className="calora-card p-5 space-y-3">
        <h2 className="text-sm font-bold">{t("التخصيص واللغة", "Appearance & Language")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            onClick={toggleTheme}
            className="calora-surface p-3 flex items-center justify-between text-xs font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {theme === "dark" ? <Moon className="h-4 w-4 text-[var(--accent-lime)]" /> : <Sun className="h-4 w-4 text-amber-400" />}
              {t("المظهر", "Theme")}
            </span>
            <span className="text-[var(--accent-lime)]">{theme === "dark" ? t("داكن فحمي", "Obsidian Dark") : t("فاتح", "Light")}</span>
          </button>

          <button
            onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
            className="calora-surface p-3 flex items-center justify-between text-xs font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-sky-400" />
              {t("اللغة والاتجاه", "Language")}
            </span>
            <span className="text-sky-400">{locale === "ar" ? "العربية (RTL)" : "English (LTR)"}</span>
          </button>

          <button
            onClick={toggleRamadanMode}
            className="calora-surface p-3 flex items-center justify-between text-xs font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <MoonStar className="h-4 w-4 text-amber-400" />
              {t("وضع شهر رمضان", "Ramadan Mode")}
            </span>
            <span className={ramadanMode ? "text-amber-400" : "text-[var(--text-muted)]"}>
              {ramadanMode ? t("مفعّل", "Active") : t("متوقف", "Off")}
            </span>
          </button>
        </div>
      </div>

      {/* Explicit Privacy Consents */}
      <div className="calora-card p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>{t("الخصوصية والموافقات الصريحة (PDPL)", "Explicit Privacy Consents")}</span>
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">
          {t("لا يشارك كالورا صورك أو معلوماتك الصحية أو موقعك الجغرافي مع أي خدمة خارجية دون موافقتك الصريحة.", "Calora never shares your photos, health metrics, or location with external services without explicit opt-in.")}
        </p>

        <div className="space-y-2 text-xs">
          <label className="calora-surface p-3 flex items-center justify-between cursor-pointer">
            <span>{t("السماح باستخدام الموقع الجغرافي لحساب المسافة لمطاعم جدة", "Allow geolocation for Jeddah restaurant distances")}</span>
            <input
              type="checkbox"
              checked={consentLocation}
              onChange={(e) => {
                setConsentLocation(e.target.checked);
                saveConsent("consent_location", e.target.checked);
              }}
            />
          </label>
          <label className="calora-surface p-3 flex items-center justify-between cursor-pointer">
            <span>{t("السماح بإرسال صور الوجبات لخدمة AI Vision عند الطلب", "Allow sending meal photos to AI Vision when requested")}</span>
            <input
              type="checkbox"
              checked={consentVision}
              onChange={(e) => {
                setConsentVision(e.target.checked);
                saveConsent("consent_ai_vision", e.target.checked);
              }}
            />
          </label>
          <label className="calora-surface p-3 flex items-center justify-between cursor-pointer">
            <span className="flex items-center gap-1.5">
              <Watch className="h-3.5 w-3.5 text-sky-400" />
              {t("تفعيل مزامنة وتصدير تطبيقات الصحة (Apple Health / Health Connect عبر ملفات المزامنة)", "Enable Health Sync export compatibility")}
            </span>
            <input
              type="checkbox"
              checked={consentHealth}
              onChange={(e) => {
                setConsentHealth(e.target.checked);
                saveConsent("consent_health_sync", e.target.checked);
              }}
            />
          </label>
        </div>
      </div>

      {/* Data Export & Account Deletion */}
      <div className="calora-card p-5 space-y-3">
        <h2 className="text-sm font-bold">{t("تصدير البيانات وإدارة الحساب", "Data Portability & Account Deletion")}</h2>
        <div className="flex flex-wrap gap-2.5">
          <a
            href="/api/account?format=json"
            download="calora-my-data.json"
            className="px-4 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent-lime)]" />
            <span>{t("تصدير كامل بياناتي (JSON)", "Export All Data (JSON)")}</span>
          </a>
          <a
            href="/api/account?format=csv"
            className="px-4 py-2 rounded-xl calora-surface text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            <span>{t("تصدير سجل الوجبات (CSV)", "Export Meals (CSV)")}</span>
          </a>
          <button
            onClick={handleDeleteAccount}
            className="px-4 py-2 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t("حذف الحساب نهائياً", "Delete Account Permanently")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

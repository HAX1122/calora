"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  UtensilsCrossed,
  Plus,
  Refrigerator,
  BarChart3,
  Sparkles,
  ShoppingBag,
  CalendarDays,
  Settings,
  Shield,
  Sun,
  Moon,
  Languages,
  WifiOff,
  Menu,
  X,
  UserCheck,
  MoonStar,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    profile,
    authenticated,
    locale,
    theme,
    ramadanMode,
    isOffline,
    setLocale,
    toggleTheme,
    toggleRamadanMode,
    t,
  } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = [
    { href: "/", icon: Home, labelAr: "الرئيسية", labelEn: "Home" },
    { href: "/what-to-eat", icon: Sparkles, labelAr: "وش آكل؟", labelEn: "What to Eat" },
    { href: "/restaurants", icon: UtensilsCrossed, labelAr: "مطاعم جدة", labelEn: "Jeddah Dining" },
    { href: "/what-to-order", icon: ShoppingBag, labelAr: "وش أطلب؟", labelEn: "Smart Order" },
    { href: "/pantry", icon: Refrigerator, labelAr: "ثلاجتي", labelEn: "My Fridge" },
    { href: "/planner", icon: CalendarDays, labelAr: "مخطط الوجبات", labelEn: "Meal Planner" },
    { href: "/analytics", icon: BarChart3, labelAr: "التحليلات والأدوات", labelEn: "Analytics & Tools" },
    { href: "/log", icon: Plus, labelAr: "تسجيل وجبة", labelEn: "Log Food" },
    { href: "/settings", icon: Settings, labelAr: "الإعدادات والملف", labelEn: "Settings" },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-e border-[var(--border-subtle)] bg-[var(--bg-card)] z-30">
        <div className="flex items-center justify-between px-5 py-5 border-b border-[var(--border-subtle)]">
          <Link href="/" className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] flex items-center justify-center font-bold text-lg shadow-lg shadow-lime-500/20">
              C
            </div>
            <div>
              <div className="font-bold text-base tracking-tight leading-none">Calora</div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {t("تغذية دقيقة • جدة", "Precision Nutrition • Jeddah")}
              </div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-semibold shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(item.labelAr, item.labelEn)}</span>
              </Link>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[var(--border-subtle)] space-y-1">
            <Link
              href="/admin"
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive("/admin")
                  ? "bg-amber-400 text-slate-950 font-semibold"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>{t("لوحة الإدارة", "Admin Panel")}</span>
            </Link>
          </div>
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleTheme}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
              title={t("تبديل المظهر", "Toggle theme")}
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === "dark" ? t("فاتح", "Light") : t("داكن", "Dark")}</span>
            </button>
            <button
              onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{locale === "ar" ? "EN" : "عربي"}</span>
            </button>
            <button
              onClick={toggleRamadanMode}
              className={`px-2.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                ramadanMode
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
              title={t("وضع رمضان (إفطار وسحور)", "Ramadan Mode")}
            >
              <MoonStar className="h-3.5 w-3.5" />
            </button>
          </div>

          <Link
            href={authenticated ? "/settings" : "/auth"}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition"
          >
            <div className="h-8 w-8 rounded-full bg-lime-400/15 text-[var(--accent-lime)] flex items-center justify-center text-xs font-bold">
              {(profile?.full_name || "C").slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">
                {profile?.full_name || t("مستخدم كالورا", "Calora User")}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {authenticated ? user?.email : t("وضع تجريبي • سجل حسابك", "Demo Mode • Sign In")}
              </div>
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:ms-64 flex flex-col min-h-screen">
        {/* Top Mobile/Tablet Bar */}
        <header className="sticky top-0 z-20 lg:hidden calora-glass border-b border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="p-2 rounded-xl bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/" className="flex items-center gap-2 min-w-0">
              <span className="h-7 w-7 rounded-lg bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] flex items-center justify-center font-bold text-sm shrink-0">
                C
              </span>
              <span className="font-bold text-sm tracking-tight truncate">Calora</span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            {ramadanMode && (
              <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-400 text-[10px] font-semibold">
                {t("رمضان", "Ramadan")}
              </span>
            )}
            <button
              onClick={toggleTheme}
              aria-label="Theme"
              className="p-2 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              {locale === "ar" ? "EN" : "ع"}
            </button>
            <Link
              href={authenticated ? "/settings" : "/auth"}
              className="p-2 rounded-xl bg-[var(--bg-surface)] text-[var(--accent-lime)]"
              aria-label="Account"
            >
              <UserCheck className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Offline Banner */}
        {isOffline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-300 flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5" />
            <span>
              {t(
                "أنت تعمل الآن دون اتصال — يتم عرض البيانات المحفوظة محلياً وستتم المزامنة عند عودة الاتصال.",
                "You are offline — showing cached data. Changes will sync when reconnected."
              )}
            </span>
          </div>
        )}

        {/* Slide-over Mobile Drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-[var(--bg-card)] h-full p-4 flex flex-col border-e border-[var(--border-subtle)] z-10 overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] flex items-center justify-center font-bold">
                    C
                  </div>
                  <span className="font-bold">Calora</span>
                </div>
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg bg-[var(--bg-surface)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="py-3 space-y-1 flex-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                        isActive(item.href)
                          ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-semibold"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{t(item.labelAr, item.labelEn)}</span>
                    </Link>
                  );
                })}
                <Link
                  href="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-amber-400 hover:bg-[var(--bg-surface)]"
                >
                  <Shield className="h-4 w-4" />
                  <span>{t("لوحة الإدارة", "Admin Panel")}</span>
                </Link>
                <Link
                  href="/onboarding"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{t("حاسبة الاحتياج والأهداف", "Goal Calculator")}</span>
                </Link>
              </div>

              <button
                onClick={() => {
                  toggleRamadanMode();
                  setDrawerOpen(false);
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-500/15 text-amber-400 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <MoonStar className="h-4 w-4" />
                <span>
                  {ramadanMode
                    ? t("إيقاف وضع رمضان", "Disable Ramadan Mode")
                    : t("تفعيل وضع رمضان (إفطار/سحور)", "Enable Ramadan Mode")}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Page Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-4 pb-28 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar with Centered Floating Quick-Add Button */}
      <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden calora-glass border-t border-[var(--border-subtle)] px-2 pb-[env(safe-area-inset-bottom,8px)] pt-1.5">
        <div className="max-w-md mx-auto grid grid-cols-5 items-end">
          <Link
            href="/"
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium ${
              pathname === "/" ? "text-[var(--accent-lime)]" : "text-[var(--text-secondary)]"
            }`}
          >
            <Home className="h-5 w-5" />
            <span>{t("الرئيسية", "Home")}</span>
          </Link>

          <Link
            href="/restaurants"
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium ${
              pathname.startsWith("/restaurants")
                ? "text-[var(--accent-lime)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <UtensilsCrossed className="h-5 w-5" />
            <span>{t("المطاعم", "Jeddah")}</span>
          </Link>

          {/* Centered Elevated Quick-Add Meal Button */}
          <div className="flex flex-col items-center -mt-6">
            <Link
              href="/log"
              aria-label={t("إضافة وجبة سريعة", "Quick add meal")}
              className="h-13 w-13 rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] flex items-center justify-center shadow-lg shadow-lime-500/35 ring-4 ring-[var(--bg-canvas)] active:scale-95 transition-transform"
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </Link>
            <span className="text-[10px] font-semibold text-[var(--text-secondary)] mt-0.5">
              {t("إضافة", "Add")}
            </span>
          </div>

          <Link
            href="/pantry"
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium ${
              pathname.startsWith("/pantry")
                ? "text-[var(--accent-lime)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Refrigerator className="h-5 w-5" />
            <span>{t("ثلاجتي", "Fridge")}</span>
          </Link>

          <Link
            href="/analytics"
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium ${
              pathname.startsWith("/analytics")
                ? "text-[var(--accent-lime)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span>{t("التقدم", "Stats")}</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}

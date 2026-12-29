"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, User, ArrowRight, ShieldCheck } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

function AuthInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuth, t } = useApp();
  const [mode, setMode] = useState<"login" | "register">(
    searchParams.get("mode") === "register" ? "register" : "login"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, full_name: fullName };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) {
        setError(out.error || t("تعذر إتمام العملية", "Authentication failed"));
        return;
      }
      await refreshAuth();
      router.push(mode === "register" ? "/onboarding" : "/");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-6 sm:py-10 space-y-5">
      <div className="text-center space-y-2">
        <div className="h-12 w-12 mx-auto rounded-2xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] flex items-center justify-center font-bold text-xl shadow-lg shadow-lime-500/20">
          C
        </div>
        <h1 className="text-2xl font-bold">
          {mode === "login" ? t("تسجيل الدخول إلى كالورا", "Sign In to Calora") : t("إنشاء حساب جديد", "Create Calora Account")}
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          {t(
            "احفظ سجلاتك الغذائية ومخزون ثلاجتك وأهدافك بشكل آمن ومرتبط بقاعدة البيانات.",
            "Sync your nutrition logs, fridge inventory, and custom goals securely."
          )}
        </p>
      </div>

      <div className="calora-card p-5 space-y-4">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              mode === "login"
                ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {t("تسجيل الدخول", "Sign In")}
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              mode === "register"
                ? "bg-[var(--accent-lime)] text-[var(--accent-lime-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {t("حساب جديد", "Register")}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">
                {t("الاسم الكامل", "Full Name")}
              </label>
              <div className="relative">
                <User className="h-4 w-4 absolute top-3 start-3 text-[var(--text-muted)]" />
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t("مثال: خالد الغامدي", "e.g., Khalid Alghamdi")}
                  className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] ps-9 pe-3 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              {t("البريد الإلكتروني", "Email")}
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 absolute top-3 start-3 text-[var(--text-muted)]" />
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] ps-9 pe-3 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              {t("كلمة المرور", "Password")}
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 absolute top-3 start-3 text-[var(--text-muted)]" />
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] ps-9 pe-3 py-2.5 text-sm outline-none focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[var(--accent-lime)] text-[var(--accent-lime-fg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>
              {busy
                ? t("جاري المعالجة...", "Processing...")
                : mode === "login"
                ? t("دخول", "Sign In")
                : t("إنشاء الحساب وإعداد الاحتياج", "Create Account & Set Goals")}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[11px] text-[var(--text-secondary)]">
          <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t("حسابات جاهزة للتجربة المحلية:", "Local Quick-Fill Accounts:")}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setEmail("demo@calora.sa");
                setPassword("CaloraDemo#2026");
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              {t("حساب مستخدم جدة", "Jeddah Demo User")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setEmail("admin@calora.sa");
                setPassword("CaloraAdmin#2026");
              }}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 cursor-pointer"
            >
              {t("حساب الإدارة (Admin)", "Admin Account")}
            </button>
          </div>
        </div>
      </div>

      <div className="text-center">
        <Link href="/onboarding" className="text-xs text-[var(--accent-lime)] hover:underline">
          {t("أو انتقل مباشرة لحاسبة الاحتياج الغذائي", "Or go directly to the Nutrition Calculator")}
        </Link>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[var(--text-muted)]">...</div>}>
      <AuthInner />
    </Suspense>
  );
}

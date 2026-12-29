"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { Locale, NutritionGoal, ThemeMode, UserProfile, UserSession } from "@/types/calora";

interface AppContextValue {
  user: UserSession | null;
  profile: UserProfile | null;
  goal: NutritionGoal | null;
  authenticated: boolean;
  locale: Locale;
  theme: ThemeMode;
  ramadanMode: boolean;
  isOffline: boolean;
  loading: boolean;
  setLocale: (loc: Locale) => void;
  toggleTheme: () => void;
  toggleRamadanMode: () => void;
  refreshAuth: () => Promise<void>;
  t: (ar: string, en: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [goal, setGoal] = useState<NutritionGoal | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [locale, setLocaleState] = useState<Locale>("ar");
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [ramadanMode, setRamadanMode] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setAuthenticated(Boolean(data.authenticated));
      setUser(data.user || null);
      setProfile(data.profile || null);
      setGoal(data.goal || null);
      if (data.user?.locale) setLocaleState(data.user.locale);
      if (data.user?.theme) setThemeState(data.user.theme);
      if (data.user?.ramadan_mode !== undefined) setRamadanMode(Boolean(data.user.ramadan_mode));
    } catch {
      // keep cached state if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
    // Register PWA Service Worker
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    setIsOffline(!navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshAuth]);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dir = locale === "ar" ? "rtl" : "ltr";
    if (theme === "light") {
      html.classList.add("light");
      html.classList.remove("dark");
    } else {
      html.classList.add("dark");
      html.classList.remove("light");
    }
  }, [locale, theme]);

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: loc }),
    }).catch(() => {});
  };

  const toggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setThemeState(next);
    fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  };

  const toggleRamadanMode = () => {
    const next = !ramadanMode;
    setRamadanMode(next);
    fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ramadan_mode: next }),
    }).catch(() => {});
  };

  const t = useCallback(
    (ar: string, en: string) => (locale === "ar" ? ar : en),
    [locale]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        profile,
        goal,
        authenticated,
        locale,
        theme,
        ramadanMode,
        isOffline,
        loading,
        setLocale,
        toggleTheme,
        toggleRamadanMode,
        refreshAuth,
        t,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { idMessages, type AppMessages, type Locale } from "@/i18n/id";

export type ThemeMode = "dark" | "light";

const THEME_STORAGE_KEY = "swish_wms_theme";
const LOCALE_STORAGE_KEY = "swish_wms_locale";
export const LOCALE_COOKIE_NAME = "swish_locale";

function persistLocaleCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

interface AppPreferencesContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  messages: AppMessages;
}

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(
  null,
);

export function AppPreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [locale, setLocaleState] = useState<Locale>("id");
  const [enDict, setEnDict] = useState<AppMessages | null>(null);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    const initialTheme: ThemeMode = savedTheme === "light" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", initialTheme === "dark");
    setThemeState(initialTheme);

    const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    const initialLocale: Locale = savedLocale === "en" ? "en" : "id";
    document.documentElement.lang = initialLocale;
    persistLocaleCookie(initialLocale);
    setLocaleState(initialLocale);
  }, []);

  useEffect(() => {
    if (locale !== "en" || enDict) {
      return;
    }
    let cancelled = false;
    void import("@/i18n/en").then((mod) => {
      if (!cancelled) {
        setEnDict(mod.enMessages);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [locale, enDict]);

  const setTheme = useCallback((next: ThemeMode) => {
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const setLocale = useCallback((next: Locale) => {
    document.documentElement.lang = next;
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    persistLocaleCookie(next);
    setLocaleState(next);
  }, []);

  const value = useMemo<AppPreferencesContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      locale,
      setLocale,
      messages: locale === "en" && enDict ? enDict : idMessages,
    }),
    [theme, setTheme, toggleTheme, locale, setLocale, enDict],
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    throw new Error(
      "useAppPreferences must be used within AppPreferencesProvider",
    );
  }
  return ctx;
}

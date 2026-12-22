import { useEffect, useState, type ReactNode } from "react";
import { getMessage, LanguageContext, type Language } from "./i18n";
import { configureAppLocale } from "./money";

export function I18nProvider({
  children,
  initialLanguage = "ar",
  initialDir = "rtl",
}: {
  children: ReactNode;
  initialLanguage?: Language;
  initialDir?: "rtl" | "ltr";
}) {
  const [language, setLocale] = useState<Language>(initialLanguage);
  const [dir, setDir] = useState<"rtl" | "ltr">(initialDir);

  useEffect(() => {
    setLocale(initialLanguage);
    setDir(initialDir);
  }, [initialLanguage, initialDir]);

  const setLanguage = (next: Language) => {
    setLocale(next);
    setDir(next === "ar" ? "rtl" : "ltr");
  };

  const toggleLanguage = () => setLanguage(language === "ar" ? "en" : "ar");

  const t = (key: string): string => getMessage(language, key);

  useEffect(() => {
    configureAppLocale(language);
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const value = {
    language,
    setLanguage,
    dir,
    toggleLanguage,
    t,
  };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

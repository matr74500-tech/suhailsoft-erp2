import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { configureAppLocale } from "./money";

export type Language = "ar" | "en";

export const LanguageContext = createContext<{
  language: Language;
  setLanguage: (lang: Language) => void;
  dir: "rtl" | "ltr";
  toggleLanguage: () => void;
}>({
  language: "ar",
  setLanguage: () => {},
  dir: "rtl",
  toggleLanguage: () => {},
});

export function useLanguage() {
  return useContext(LanguageContext);
}

export function I18nProvider({
  children,
  initialLanguage = "ar",
  initialDir = "rtl",
}: {
  children: ReactNode;
  initialLanguage?: Language;
  initialDir?: "rtl" | "ltr";
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [dir, setDir] = useState<"rtl" | "ltr">(initialDir);

  // Keep the shell in sync when the user's saved theme setting arrives (it is
  // loaded asynchronously after auth resolves).
  useEffect(() => {
    setLanguage(initialLanguage);
    setDir(initialDir);
  }, [initialLanguage, initialDir]);

  const toggleLanguage = () => {
    setLanguage(language === "ar" ? "en" : "ar");
    setDir(dir === "rtl" ? "ltr" : "rtl");
  };

  useEffect(() => {
    configureAppLocale(language);
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, dir, toggleLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useDirection = () => {
  const { dir } = useContext(LanguageContext);
  return dir;
};

export const useLanguageState = () => {
  const { language, setLanguage, dir, toggleLanguage } = useContext(LanguageContext);
  return { language, setLanguage, dir, toggleLanguage };
};

const ARABIC_MESSAGES = {
  dashboard: "لوحة التحكم",
  home: "الرئيسية",
  sales: "المبيعات",
  customers: "العملاء",
  accounting: "المحاسبة",
  reports: "التقارير",
  settings: "الإعدادات",
  logout: "تسجيل الخروج",
  login: "تسجيل الدخول",
  search: "بحث",
  noData: "لا توجد بيانات",
  error: "حدث خطأ",
  save: "حفظ",
  cancel: "إلغاء",
  delete: "حذف",
  edit: "تعديل",
  add: "إضافة",
  view: "عرض",
  print: "طباعة",
  export: "تصدير",
  import: "استيراد",
  status: "الحالة",
  date: "التاريخ",
  amount: "المبلغ",
  code: "الكود",
  name: "الاسم",
  arabic: "العربية",
  english: "English",
  arabicLanguage: "اللغة العربية",
  englishLanguage: "English",
  dirLTR: "from left to right",
  dirRTL: "from right to left",
};

const ENGLISH_MESSAGES = {
  dashboard: "Dashboard",
  home: "Home",
  sales: "Sales",
  customers: "Customers",
  accounting: "Accounting",
  reports: "Reports",
  settings: "Settings",
  logout: "Logout",
  login: "Login",
  search: "Search",
  noData: "No data",
  error: "Error",
  save: "Save",
  cancel: "Cancel",
  delete: "Delete",
  edit: "Edit",
  add: "Add",
  view: "View",
  print: "Print",
  export: "Export",
  import: "Import",
  status: "Status",
  date: "Date",
  amount: "Amount",
  code: "Code",
  name: "Name",
  arabic: "Arabic",
  english: "English",
  arabicLanguage: "Arabic Language",
  englishLanguage: "English",
  dirLTR: "left to right",
  dirRTL: "right to left",
};

export const getMessage = (lang: Language, key: string): string => {
  const dict = lang === "ar" ? ARABIC_MESSAGES : ENGLISH_MESSAGES;
  return (dict as Record<string, string>)[key] || key;
};

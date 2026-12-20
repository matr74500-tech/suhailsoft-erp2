import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { configureAppLocale } from "./money";

export type Language = "ar" | "en";

export type MessageDictionary = Record<string, string>;

const ARABIC_MESSAGES: MessageDictionary = {
  // Shell / nav
  appTitle: "نظام المخزون الذكي",
  appSubtitle: "نقاط البيع وإدارة المخزون",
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
  dirLTR: "من اليسار إلى اليمين",
  dirRTL: "من اليمين إلى اليسار",

  // Common UI
  confirm: "تأكيد",
  yes: "نعم",
  no: "لا",
  close: "إغلاق",
  back: "الرجوع",
  next: "التالي",
  previous: "السابق",
  loading: "جارٍ التحميل…",
  saving: "جارٍ الحفظ…",
  submitting: "جارٍ الإرسال…",
  createdAt: "تاريخ الإنشاء",
  updatedAt: "تاريخ التعديل",
  actions: "إجراءات",
  showMore: "عرض المزيد",
  showLess: "عرض أقل",
  enterConfirm: "اكتب «تأكيد» للمتابعة",
  perPage: "عناصر في الصفحة",
  records: "سجلاً",
  recordsLogged: "عملية مسجلة",
  details: "التفاصيل",

  // Money / totals
  total: "الإجمالي",
  subtotal: "المجموع الفرعي",
  discount: "الخصم",
  tax: "الضريبة",
  net: "الصافي",
  received: "المبلغ المستلم",
  change: "الباقي",
  currency: "العملة",
  exchangeRate: "سعر الصرف",

  // Customers / suppliers
  customer: "العميل",
  supplier: "المورد",
  balance: "الرصيد",
  creditLimit: "سقف الائتمان",
  phone: "الهاتف",
  address: "العنوان",

  // Inventory
  product: "المنتج",
  category: "الفئة",
  warehouse: "المستودع",
  unit: "الوحدة",
  stock: "الرصيد",
  price: "السعر",
  cost: "التكلفة",
  barcode: "الباركود",
  sku: "رقم الصنف",
  reorderLevel: "حد إعادة الطلب",
  reorderQty: "كمية إعادة التوريد",
  lowStock: "مخزون منخفض",
  outOfStock: "نفذ المخزون",

  // Sales / purchases
  invoice: "فاتورة",
  invoiceNumber: "رقم الفاتورة",
  customerName: "اسم العميل",
  documentDate: "تاريخ المستند",
  backdated: "تاريخ متأخر",
  backdateReason: "سبب التأريخ الخلفي",
  item: "صنف",
  quantity: "الكمية",
  unitPrice: "سعر الوحدة",
  lineTotal: "إجمالي البند",
  paymentMethod: "طريقة الدفع",
  paymentMethodCash: "نقدي",
  paymentMethodCard: "بطاقة",
  paymentMethodWallet: "محفظة",
  paymentMethodCredit: "آجل",
  draft: "مسودة",
  posted: "مرحّل",
  postedSales: "مبيعات مرحلة",
  returns: "مرتجعات",
  returnsManage: "إدارة المرتجعات والمردودات",
  purchaseOrder: "أمر شراء",
  purchaseOrders: "أوامر الشراء",
  receive: "استلام",
  receivePurchaseOrder: "استلام أمر شراء",

  // Cash
  cash: "الصندوق",
  cashManagement: "إدارة الصندوق",
  closeCash: "إقفال الصندوق",
  openShift: "فتح وردية",
  closeShift: "إقفال وردية",
  countedAmount: "المبلغ المحصى",
  openingAmount: "مبلغ الافتتاح",
  difference: "الفرق",
  expected: "المتوقع",
  actual: "الفعلي",
  shift: "الوردية",
  shifts: "الورديات",

  // Accounting
  journalEntry: "قيد يومي",
  journalEntries: "قيود يومية",
  account: "الحساب",
  accountCode: "كود الحساب",
  accountName: "اسم الحساب",
  debit: "مدين",
  credit: "دائن",
  entryDate: "تاريخ القيد",
  fiscalYear: "السنة المالية",
  fiscalPeriod: "الفترة المالية",
  trialBalance: "ميزان التحقق",
  balanceSheet: "القائمة المالية",
  cashFlow: "تدفق النقدي",
  aging: "أعمار الديون",
  vat: "الضريبة المضافة",
  fxRevaluation: "إعادة تقييم العملة",
  fixedAssets: "الأصول الثابتة",

  // تقارير وكشوفات
  generalLedger: "السجل المحاسبي العام",
  fromDate: "من التاريخ",
  toDate: "إلى التاريخ",
  accountType: "نوع الحساب",
  all: "الجميع",
  description: "الوصف",
  source: "المصدر",
  noMatching: "لا توجد قيود تطابق معايير الفلترة",
  exporting: "جارٍ التصدير…",
  downloadAllCsv: "تنزيل كل النتائج CSV",
  downloadPageCsv: "تنزيل الصفحة CSV",
  of: "من",
  entries: "قيود",
  pageDebit: "إجمالي مدين الصفحة:",
  pageCredit: "إجمالي دائن الصفحة:",

  // قوائم مالية
  assets: "الأصول",
  liabilities: "الالتزامات",
  equity: "حقوق الملكية",
  totalAssets: "إجمالي الأصول",
  totalLiabilities: "إجمالي الالتزامات",
  totalEquity: "إجمالي حقوق الملكية",
  balanced: "متوازن",
  unbalanced: "غير متوازن",
  balanceCheck: "التحقق من التوازن:",
  incomeStatement: "قائمة الدخل",
  revenue: "الإيرادات",
  expenses: "المصروفات",
  totalRevenue: "إجمالي الإيرادات",
  totalExpenses: "إجمالي المصروفات",
  netProfitLoss: "صافي الربح / الخسارة",
  statementType: "النوع",
  inflows: "تدفقات داخلة",
  outflows: "تدفقات خارجة",
  totalLabel: "الإجمالي",

  // System / settings
  branch: "الفرع",
  branches: "الفروع",
  defaultBranch: "الفرع الافتراضي",
  timezone: "التوقيت الزمني",
  dateFormat: "صيغة التاريخ",
  timeFormat: "صيغة الوقت",
  use24h: "نظام 24 ساعة",
  autoDetect: "كشف تلقائي",
  theme: "المظهر",
  language: "اللغة",
  rtlLayout: "اتجاه العرض من اليمين لليسار",
  fontFamily: "نوع الخط",
  fontSize: "حجم الخط",
  avatars: "عرض الصور الشخصية",
  animations: "عرض الحركات",
  maxDiscount: "أعلى خصم مسموح",
  featureFlags: "الميزات",
  visibleColumns: "الأعمدة الظاهرة",
  notifications: "الإشعارات",
  notificationSound: "صوت الإشعارات",
  notificationVibrate: "اهتزاز الإشعارات",
  copyToUser: "نسخ إلى مستخدم آخر",
  allowedTables: "الجداول المسموحة",
  backup: "النسخ الاحتياطي",
  restore: "استعادة",
  backupHistory: "سجل النسخ الاحتياطية",
  cleanup: "تنظيف البيانات",
  purge: "حذف نهائي",
  purgeWarning: "هذا الإجراء يحذف بيانات نهائيًا ولا يمكن التراجع عنه.",
  activityLog: "سجل تحركات النظام",
  user: "مستخدم",
  users: "المستخدمون",
  role: "الدور",
  roles: "الأدوار",
  admin: "مسؤول",
  storekeeper: "مسؤول مخزن",
  cashier: "كاشير",
  username: "اسم المستخدم",
  fullName: "الاسم الكامل",
  password: "كلمة المرور",
  currentPassword: "كلمة المرور الحالية",
  newPassword: "كلمة المرور الجديدة",
  confirmPassword: "تأكيد كلمة المرور",
  permissions: "الصلاحيات",
  rolePermissions: "صلاحيات الدور",
  pageAccess: "وصول إلى الصفحة",
  fieldAccess: "وصول إلى الحقل",
  actionAccess: "تنفيذ الإجراء",
  noPermission: "ليس لديك صلاحية للوصول إلى هذه الشاشة.",
  contactAdmin: "يرجى التواصل مع المسؤول للحصول على الصلاحية.",
  branchSelector: "اختيار الفرع",
  keyboardShortcuts: "اختصارات لوحة المفاتيح",
  offlineData: "بيانات محلية مخزنة على الجهاز",
  wipeLocal: "مسح البيانات المحلية",
  localWipeHint: "سيتم مسح المسودات والبيانات المخزنة خارجًا عند الخروج",

  // Loyalty / AI / assistant
  loyalty: "برنامج الولاء",
  loyaltyPoints: "نقاط الولاء",
  loyaltyTier: "الفئة",
  pointsEarned: "نقاط مكتسبة",
  rewards: "المكافآت",
  assistant: "المساعد الذكي",
  reorderAssistant: "مساعد إعادة التوريد",
  cashAnalysis: "تحليل الصندوق",
  aiAnalysis: "تحليل ذكاء اصطناعي",

  // Notices
  saved: "تم الحفظ بنجاح.",
  deleted: "تم الحذف بنجاح.",
  updated: "تم التحديث بنجاح.",
  postedSuccess: "تم الترحيل بنجاح.",
  errorLoad: "تعذر تحميل البيانات.",
  errorSave: "تعذر الحفظ.",
  errorDelete: "تعذر الحذف.",
  errorNetwork: "تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.",
};

const ENGLISH_MESSAGES: MessageDictionary = {
  // Shell / nav
  appTitle: "Smart Inventory ERP",
  appSubtitle: "Point of Sale & Inventory Management",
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

  // Common UI
  confirm: "Confirm",
  yes: "Yes",
  no: "No",
  close: "Close",
  back: "Back",
  next: "Next",
  previous: "Previous",
  loading: "Loading…",
  saving: "Saving…",
  submitting: "Submitting…",
  createdAt: "Created at",
  updatedAt: "Updated at",
  actions: "Actions",
  showMore: "Show more",
  showLess: "Show less",
  enterConfirm: "Type 'Confirm' to proceed",
  perPage: "Items per page",
  records: "records",
  recordsLogged: "operations logged",
  details: "Details",

  // Money / totals
  total: "Total",
  subtotal: "Subtotal",
  discount: "Discount",
  tax: "Tax",
  net: "Net",
  received: "Amount received",
  change: "Change",
  currency: "Currency",
  exchangeRate: "Exchange rate",

  // Customers / suppliers
  customer: "Customer",
  supplier: "Supplier",
  balance: "Balance",
  creditLimit: "Credit limit",
  phone: "Phone",
  address: "Address",

  // Inventory
  product: "Product",
  category: "Category",
  warehouse: "Warehouse",
  unit: "Unit",
  stock: "Stock",
  price: "Price",
  cost: "Cost",
  barcode: "Barcode",
  sku: "SKU",
  reorderLevel: "Reorder level",
  reorderQty: "Reorder quantity",
  lowStock: "Low stock",
  outOfStock: "Out of stock",

  // Sales / purchases
  invoice: "Invoice",
  invoiceNumber: "Invoice number",
  customerName: "Customer name",
  documentDate: "Document date",
  backdated: "Backdated",
  backdateReason: "Backdate reason",
  item: "Item",
  quantity: "Quantity",
  unitPrice: "Unit price",
  lineTotal: "Line total",
  paymentMethod: "Payment method",
  paymentMethodCash: "Cash",
  paymentMethodCard: "Card",
  paymentMethodWallet: "Wallet",
  paymentMethodCredit: "Credit",
  draft: "Draft",
  posted: "Posted",
  postedSales: "Posted sales",
  returns: "Returns",
  returnsManage: "Manage returns",
  purchaseOrder: "Purchase order",
  purchaseOrders: "Purchase orders",
  receive: "Receive",
  receivePurchaseOrder: "Receive purchase order",

  // Cash
  cash: "Cash",
  cashManagement: "Cash management",
  closeCash: "Close cash",
  openShift: "Open shift",
  closeShift: "Close shift",
  countedAmount: "Counted amount",
  openingAmount: "Opening amount",
  difference: "Difference",
  expected: "Expected",
  actual: "Actual",
  shift: "Shift",
  shifts: "Shifts",

  // Accounting
  journalEntry: "Journal entry",
  journalEntries: "Journal entries",
  account: "Account",
  accountCode: "Account code",
  accountName: "Account name",
  debit: "Debit",
  credit: "Credit",
  entryDate: "Entry date",
  fiscalYear: "Fiscal year",
  fiscalPeriod: "Fiscal period",
  trialBalance: "Trial balance",
  balanceSheet: "Balance sheet",
  cashFlow: "Cash flow",
  aging: "Aging",
  vat: "VAT",
  fxRevaluation: "FX revaluation",
  fixedAssets: "Fixed assets",

  // Reports / ledgers
  generalLedger: "General ledger",
  fromDate: "From date",
  toDate: "To date",
  accountType: "Account type",
  all: "All",
  description: "Description",
  source: "Source",
  noMatching: "No entries match filter criteria",
  exporting: "Exporting…",
  downloadAllCsv: "Download all results CSV",
  downloadPageCsv: "Download page CSV",
  of: "of",
  entries: "entries",
  pageDebit: "Page debit total:",
  pageCredit: "Page credit total:",

  // Financial statements
  assets: "Assets",
  liabilities: "Liabilities",
  equity: "Equity",
  totalAssets: "Total assets",
  totalLiabilities: "Total liabilities",
  totalEquity: "Total equity",
  balanced: "Balanced",
  unbalanced: "Unbalanced",
  balanceCheck: "Balance check:",
  incomeStatement: "Income statement",
  revenue: "Revenue",
  expenses: "Expenses",
  totalRevenue: "Total revenue",
  totalExpenses: "Total expenses",
  netProfitLoss: "Net profit / loss",
  statementType: "Type",
  inflows: "Inflows",
  outflows: "Outflows",
  totalLabel: "Total",

  // System / settings
  branch: "Branch",
  branches: "Branches",
  defaultBranch: "Default branch",
  timezone: "Timezone",
  dateFormat: "Date format",
  timeFormat: "Time format",
  use24h: "24-hour format",
  autoDetect: "Auto-detect",
  theme: "Theme",
  language: "Language",
  rtlLayout: "RTL layout",
  fontFamily: "Font family",
  fontSize: "Font size",
  avatars: "Show avatars",
  animations: "Show animations",
  maxDiscount: "Max discount",
  featureFlags: "Feature flags",
  visibleColumns: "Visible columns",
  notifications: "Notifications",
  notificationSound: "Notification sound",
  notificationVibrate: "Notification vibration",
  copyToUser: "Copy to another user",
  allowedTables: "Allowed tables",
  backup: "Backup",
  restore: "Restore",
  backupHistory: "Backup history",
  cleanup: "Data cleanup",
  purge: "Purge",
  purgeWarning: "This action deletes data permanently and cannot be undone.",
  activityLog: "Activity log",
  user: "User",
  users: "Users",
  role: "Role",
  roles: "Roles",
  admin: "Admin",
  storekeeper: "Storekeeper",
  cashier: "Cashier",
  username: "Username",
  fullName: "Full name",
  password: "Password",
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm password",
  permissions: "Permissions",
  rolePermissions: "Role permissions",
  pageAccess: "Page access",
  fieldAccess: "Field access",
  actionAccess: "Action access",
  noPermission: "You do not have permission to access this screen.",
  contactAdmin: "Please contact the administrator for access.",
  branchSelector: "Select branch",
  keyboardShortcuts: "Keyboard shortcuts",
  offlineData: "Local data stored on device",
  wipeLocal: "Wipe local data",
  localWipeHint: "Drafts and offline data will be wiped on logout.",

  // Loyalty / AI / assistant
  loyalty: "Loyalty program",
  loyaltyPoints: "Loyalty points",
  loyaltyTier: "Tier",
  pointsEarned: "Points earned",
  rewards: "Rewards",
  assistant: "AI assistant",
  reorderAssistant: "Reorder assistant",
  cashAnalysis: "Cash analysis",
  aiAnalysis: "AI analysis",

  // Notices
  saved: "Saved successfully.",
  deleted: "Deleted successfully.",
  updated: "Updated successfully.",
  postedSuccess: "Posted successfully.",
  errorLoad: "Failed to load data.",
  errorSave: "Failed to save.",
  errorDelete: "Failed to delete.",
  errorNetwork: "Failed to connect to the server. Check your internet connection.",
};

export const getMessage = (lang: Language, key: string): string => {
  const dict = lang === "ar" ? ARABIC_MESSAGES : ENGLISH_MESSAGES;
  return dict[key] ?? key;
};

export const LanguageContext = createContext<{
  language: Language;
  setLanguage: (lang: Language) => void;
  dir: "rtl" | "ltr";
  toggleLanguage: () => void;
  t: (key: string) => string;
}>({
  language: "ar",
  setLanguage: () => {},
  dir: "rtl",
  toggleLanguage: () => {},
  t: (key) => key,
});

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useTranslation() {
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

  useEffect(() => {
    setLanguage(initialLanguage);
    setDir(initialDir);
  }, [initialLanguage, initialDir]);

  const toggleLanguage = () => {
    setLanguage(language === "ar" ? "en" : "ar");
    setDir(dir === "rtl" ? "ltr" : "rtl");
  };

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

export const useDirection = () => {
  const { dir } = useContext(LanguageContext);
  return dir;
};

export const useLanguageState = () => {
  const { language, setLanguage, dir, toggleLanguage } = useContext(LanguageContext);
  return { language, setLanguage, dir, toggleLanguage };
};

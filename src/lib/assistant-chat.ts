import { fetchPeriodIncome } from "@/lib/income-summary";
import { addDaysISO, loadSystemTimezoneSetting, todayISO } from "@/lib/dates";
import { normalizeArabic, formatCurrency, formatNumber } from "@/lib/arabic";
import { availableDashboardShortcuts, type DashboardShortcut } from "@/lib/dashboard-shortcuts";
import {
  getCustomerBalances,
  getOverdueCustomers,
  getLowStockItems,
  getStagnantItems,
  getExpiringItems,
  getAssistantSalesTotals,
  getAssistantStockActivity,
} from "@/lib/assistant";

export type ChatAccess = {
  canPage: (page: string) => boolean;
  canField: (field: string) => boolean;
  isAdmin: boolean;
};

const topics = [
  {
    key: "netIncome",
    prompt: "كم صافي الربح هذا الشهر؟",
    match: /صافي الارباح|صافي الربح|كم.*الربح|كم.*الارباح|net (profit|income)/,
    shortcut: "income",
  },
  {
    key: "stockActivity",
    prompt: "أين أراجع حركة الأصناف؟",
    match: /حرك[هة].*(الاصناف|الصنف|المخزون)|حركات المخزون|stock movements/,
    shortcut: "movements",
  },
  {
    key: "paymentsSettings",
    prompt: "كيف أغيّر طرق الدفع؟",
    match: /طرق الدفع|طريقه دفع جديده|وسايل الدفع|payment methods/,
    shortcut: "settings",
    adminOnly: true,
    guide:
      "في الإعدادات العامة افتح تبويب «بيانات المحل». اكتب طريقة دفع واحدة في كل سطر واضغط حفظ. تظهر القائمة المحدّثة في شاشة المبيعات التي تستخدم طرق الدفع العامة.",
  },
  {
    key: "minimumSettings",
    prompt: "كيف أضبط الحد الأدنى للمخزون؟",
    match: /حد ادني|الحد الادني|حد التنبيه|stock minimum/,
    shortcut: "settings",
    guide:
      "في الإعدادات العامة افتح «حد أدنى لكل مستودع». اختر المستودع والصنف، وأدخل الحد ثم اضغط حفظ. احفظ 0 لتعطيل تنبيه هذا الصنف في المستودع المحدد.",
  },
  {
    key: "establishmentSettings",
    prompt: "كيف أعدّل شعار المنشأة؟",
    match: /(?:^|\s)(?:ال)?شعار(?:\s|$)|بيانات المنش[ا]ه|اسم (المحل|المنش[ا]ه)|company profile/,
    shortcut: "page:/settings_establishment",
    guide:
      "افتح «بيانات المنشأة» لتعديل الاسم والشعار وعنوان التواصل. احفظ التعديل ثم افتح معاينة المستند الذي تريد التأكد منه.",
  },
  {
    key: "timezoneSettings",
    prompt: "كيف أضبط توقيت النظام؟",
    match: /توقيت|منطقه زمنيه|تنسيق (التاريخ|الوقت)|timezone/,
    shortcut: "page:/system_timezone",
    guide:
      "من شاشة التوقيت أوقف استخدام توقيت الجهاز إذا أردت اختيار منطقة ثابتة. اختر تنسيق التاريخ والساعة وراجع المعاينة ثم احفظ.",
  },
  {
    key: "invoiceSettings",
    prompt: "أين أضبط إعدادات طباعة الفواتير؟",
    match: /طابعه|طابعات|طباعه الفواتير|اعدادات الطباعه|invoice printing/,
    shortcut: "page:/sales_settings",
    guide:
      "افتح «المبيعات والطباعة» لمراجعة خيارات الفواتير والطابعة. بعد الحفظ، اطبع مستندًا تجريبيًا من شاشة البيع التي تستخدمها لتتأكد من القياس.",
  },
  {
    key: "accessSettings",
    prompt: "كيف أراجع صلاحيات الموظفين؟",
    match: /صلاحيات|صلاحيه الموظف|اضافه مستخدم|employee permissions/,
    shortcut: "page:/users",
    guide:
      "افتح شاشة المستخدمين والصلاحيات. راجع دور الموظف والصفحات والإجراءات وحقول البيانات التي يحتاجها، ثم احفظ واختبر الدخول من حسابه.",
  },
  {
    key: "settingsCenter",
    prompt: "أين أجد إعدادات النظام؟",
    match: /مركز الاعدادات|اعدادات النظام|الاعدادات العامه|system settings/,
    shortcut: "settings",
    guide:
      "يفتح الرابط مركز الإعدادات. اختر المجموعة المناسبة: المنشأة والمخزون، المبيعات والطباعة، المشاركة والإشعارات، واجهة النظام، أو الإدارة. تظهر الأقسام المتاحة لصلاحياتك.",
  },
  {
    key: "whatsappSettings",
    prompt: "كيف أعدّل إشعارات واتساب؟",
    match: /اشعار.*واتساب|اشعارات.*واتساب|قالب.*واتساب|واتساب.*اشعار/,
    shortcut: "whatsapp-notification-settings",
    guide:
      "في إشعارات واتساب، عدّل قالب اعتماد الفاتورة أو أوقفه ثم احفظ. عند الترحيل من البيع السريع أو نقاط البيع يحاول النظام فتح واتساب للعميل الذي لديه رقم مسجل.",
  },
  {
    key: "emailSettings",
    prompt: "أين أعدّل قوالب البريد والرسائل؟",
    match: /قوالب.*(بريد|رسائل)|اشعارات.*(بريد|رسائل)|رسائل نصيه|sms settings/,
    shortcut: "email-sms-notification-settings",
    guide:
      "في إعدادات البريد والرسائل النصية اختر قناة قالب اعتماد الفاتورة وعدّل النص ثم احفظ. تعتمد المشاركة على تطبيقات جهازك وعلى بيانات تواصل العميل.",
  },
  {
    key: "due",
    prompt: "ما الاستحقاقات التي تحتاج مراجعة؟",
    match: /استحقاق|متاخر|overdue/,
    shortcut: "customers",
  },
  {
    key: "customerBalances",
    prompt: "ما أرصدة العملاء؟",
    match: /ارصد[هة] العملاء|رصيد العملاء|مديوني[هة] العملاء|ديون العملاء/,
    shortcut: "customers",
  },
  {
    key: "expiry",
    prompt: "ما الأصناف القريبة من انتهاء الصلاحية؟",
    match: /صلاحي[هة]|انتهاء|تنتهي|expir/,
    shortcut: "inventory",
  },
  {
    key: "stagnant",
    prompt: "ما الأصناف الراكدة؟",
    match: /ركود|راكد|stagnant/,
    shortcut: "inventory",
  },
  {
    key: "shortage",
    prompt: "ما الأصناف الناقصة؟",
    match: /نقص|ناقص|نفاد|ينفد|سينفد|low stock/,
    shortcut: "inventory",
  },
  {
    key: "salesTotal",
    prompt: "كم مبيعات اليوم؟",
    match:
      /مبيعات (اليوم|هذا الاسبوع|الاسبوع)|اجمالي المبيعات|مجموع المبيعات|sales (today|this week)/,
    shortcut: "sales-reports",
  },
  {
    key: "return",
    prompt: "كيف أسجل مرتجع مبيعات؟",
    match: /مرتجع|ارجاع|اﻻرجاع|مردود|return/,
    shortcut: "returns",
    guide:
      "افتح المرتجعات واختر الفاتورة الأصلية. راجع الصنف والكمية ومصيرها في المخزون، ثم اختر طريقة رد المبلغ قبل الترحيل.",
  },
  {
    key: "purchaseOrder",
    prompt: "كيف أنشئ أمر شراء؟",
    match: /امر شراء|اوامر الشراء|purchase order/,
    shortcut: "purchase-orders",
    guide:
      "افتح أوامر الشراء واختر المورد وأضف الأصناف والكميات، ثم راجع الأمر قبل الاعتماد. تسجيل الفاتورة واستلام المخزون لهما مسار منفصل.",
  },
  {
    key: "purchase",
    prompt: "كيف أرحّل فاتورة مشتريات؟",
    match: /مشتريات|فاتوره شراء|شراء|purchase/,
    shortcut: "purchases",
    guide:
      "افتح المشتريات واختر المورد والمستودع. أدخل الوحدات والكميات والتكلفة، وراجع الإجمالي قبل ترحيل الفاتورة التي تحدّث المخزون.",
  },
  {
    key: "cash",
    prompt: "كيف أقفل وردية الصندوق؟",
    match: /صندوق|وردي[هة]|cash/,
    shortcut: "cash",
    guide:
      "افتح الصندوق والإقفال، واختر الوردية المفتوحة. راجع الحركات وأدخل قيمة النقد المعدود لكل عملة. افحص فرق الإقفال ثم أكّد الإقفال إذا كانت لديك الصلاحية.",
  },
  {
    key: "receipt",
    prompt: "كيف أسجل سند قبض؟",
    match: /سند قبض|تحصيل|receipt/,
    shortcut: "receipt",
    guide:
      "افتح سند القبض واختر الجهة والعملة والمبلغ وطريقة الدفع. راجع التفاصيل والمرجع قبل الحفظ.",
  },
  {
    key: "payment",
    prompt: "كيف أسجل سند صرف؟",
    match: /سند صرف|payment voucher/,
    shortcut: "payment",
    guide:
      "افتح سند الصرف واختر الجهة والعملة والمبلغ وطريقة الدفع. راجع التفاصيل والمرجع قبل الحفظ.",
  },
  {
    key: "expenses",
    prompt: "أين أسجل المصروفات؟",
    match: /مصروف|expense/,
    shortcut: "expenses",
    guide:
      "افتح المصروفات العامة وسجل البند والتاريخ والمبلغ وطريقة الدفع. راجع القيد المرتبط من شاشة المحاسبة إذا كانت لديك صلاحيتها.",
  },
  {
    key: "pricing",
    prompt: "كيف أراجع شرائح الأسعار؟",
    match: /سعر|اسعار|تسعير|جمله|price/,
    shortcut: "prices",
    guide:
      "افتح تحديث الأسعار واختر شريحة السعر للصنف. راجع التجزئة ونصف الجملة والجملة وجملة الجملة، وحدّد السعر الخاص حسب الاتفاق. في الفاتورة المفصلة يُحسب سعر العبوة من سعر الشريحة مضروبًا في عدد الوحدات الأساسية.",
  },
  {
    key: "ledger",
    prompt: "أين أراجع دفتر الأستاذ؟",
    match: /دفتر الاستاذ|ledger/,
    shortcut: "ledger",
    guide:
      "افتح دفتر الأستاذ واختر الحساب والفترة. راجع حركات المدين والدائن ومرجع المستند لكل حركة.",
  },
  {
    key: "trial",
    prompt: "أين أجد ميزان المراجعة؟",
    match: /ميزان المراجعه|trial balance/,
    shortcut: "trial",
    guide:
      "افتح ميزان المراجعة وقارن إجمالي المدين والدائن. يمكنك الرجوع إلى دفتر الأستاذ لمراجعة حركة الحساب الذي تريد التحقق منه.",
  },
  {
    key: "income",
    prompt: "أين أجد قائمة الدخل؟",
    match: /قائمه الدخل|ارباح|خساير|income statement/,
    shortcut: "income",
    guide:
      "افتح قائمة الدخل للاطلاع على الإيرادات والمصروفات وصافي النتيجة. راجع الفترة قبل مقارنة أرقام القوائم.",
  },
  {
    key: "journals",
    prompt: "أين أراجع القيود اليومية؟",
    match: /القيود|قيد|محاسب|journal/,
    shortcut: "journal",
    guide:
      "افتح القيود اليومية لمراجعة القيد ومصدره وأطراف المدين والدائن. يُنشئ النظام قيود المستندات المدعومة عند ترحيلها.",
  },
  {
    key: "stocktake",
    prompt: "كيف أراجع الجرد؟",
    match: /جرد|stocktake/,
    shortcut: "stocktake",
    guide:
      "اختر المستودع في شاشة الجرد، وأدخل الكميات المعدودة وقارنها بالأرصدة المسجلة قبل اعتماد الفروقات.",
  },
  {
    key: "transfer",
    prompt: "كيف أحوّل المخزون؟",
    match: /تحويل.*(مخزون|مستودع)|نقل.*مستودع|stock transfer/,
    shortcut: "transfers",
    guide:
      "افتح تحويل المخزون واختر المستودع المصدر والوجهة. حدّد الكمية والوحدة وراجع الرصيد قبل التنفيذ.",
  },
  {
    key: "reorders",
    prompt: "أين أراجع طلبات التوريد؟",
    match: /توريد|reorder/,
    shortcut: "reorders",
    guide:
      "راجع الأصناف الناقصة والطلبات القائمة قبل إنشاء طلب توريد. يمكنك فتح تفاصيل الطلب لتسجيل الاستلام بعد التحقق من الكميات.",
  },
  {
    key: "backup",
    prompt: "أين أجد النسخ الاحتياطي؟",
    match: /نسخ احتياطي|نسخه احتياطيه|backup/,
    shortcut: "backup",
    guide: "افتح شاشة النسخ الاحتياطي للتحقق من النسخ المتاحة. راجع تاريخ النسخة قبل أي استعادة.",
  },
  {
    key: "sales",
    prompt: "كيف أفتح فاتورة مبيعات؟",
    match: /مبيعات|فاتوره بيع|بيع|sales|invoice/,
    shortcut: "invoice",
    guide:
      "افتح الفاتورة المفصلة واختر العميل والمستودع، ثم أضف الصنف والوحدة وشريحة السعر. راجع الإجمالي وطريقة الدفع قبل حفظ المسودة أو الترحيل.",
  },
  {
    key: "customers",
    prompt: "أين أراجع بيانات العملاء؟",
    match: /عميل|عملاء|customer/,
    shortcut: "customers",
    guide: "افتح شاشة العملاء للبحث بالاسم أو الكود، ومراجعة الرصيد والبيانات المسجلة.",
  },
  {
    key: "inventory",
    prompt: "أين أجد الأصناف والمخزون؟",
    match: /مخزون|مستودع|الاصناف|inventory/,
    shortcut: "inventory",
    guide:
      "افتح شاشة الأصناف والمخزون وابحث بالاسم أو الكود أو الباركود. اختر المستودع لعرض الرصيد في موقعه.",
  },
] as const;

export type ChatTopic = (typeof topics)[number]["key"];
export type ChatReply = { text: string; topic?: ChatTopic; destination?: DashboardShortcut };
type Topic = (typeof topics)[number];

function allowedDestination(topic: Topic, access: ChatAccess) {
  return availableDashboardShortcuts(access.canPage, access.isAdmin).find(
    (destination) => destination.id === topic.shortcut,
  );
}

function canAnswer(topic: Topic, access: ChatAccess) {
  if ("adminOnly" in topic && topic.adminOnly && !access.isAdmin) return false;
  if (!allowedDestination(topic, access)) return false;
  if (topic.key === "salesTotal") return access.canPage("sales") && access.canPage("reports");
  if (topic.key === "stockActivity")
    return access.canPage("inventory") && access.canField("quantity");
  if (["shortage", "expiry", "stagnant"].includes(topic.key)) {
    return (
      access.canField("quantity") &&
      access.canField("name") &&
      (topic.key !== "expiry" || access.canField("expiry_date")) &&
      (topic.key !== "shortage" || access.canField("reorder_level"))
    );
  }
  return true;
}

export function assistantSuggestions(access: ChatAccess, category: "work" | "settings" = "work") {
  const keys =
    category === "settings"
      ? [
          "settingsCenter",
          "paymentsSettings",
          "timezoneSettings",
          "minimumSettings",
          "establishmentSettings",
          "invoiceSettings",
          "accessSettings",
        ]
      : [
          "shortage",
          "salesTotal",
          "due",
          "netIncome",
          "stockActivity",
          "purchase",
          "cash",
          "journals",
          "inventory",
          "customers",
        ];
  return keys
    .flatMap((key) => topics.filter((topic) => topic.key === key && canAnswer(topic, access)))
    .slice(0, 6)
    .map((topic) => topic.prompt);
}

const blocked = "هذا الموضوع غير متاح بصلاحياتك الحالية.";
const unavailable = "تعذّر قراءة البيانات الآن. أعد المحاولة أو افتح الشاشة ذات الصلة للتحقق.";

export async function answerAssistantQuestion(
  question: string,
  access: ChatAccess,
  previous?: ChatTopic,
): Promise<ChatReply> {
  const text = normalizeArabic(question)
    .replace(/[؟?!.,،]+$/u, "")
    .trim();
  const open = /^(افتح|اظهر) (الشاشه|الصفحه|الرابط)$/.test(text);
  const weekFollowup = previous === "salesTotal" && /^(و?الاسبوع( الحالي)?|this week)$/.test(text);
  const topic =
    open || weekFollowup
      ? topics.find((item) => item.key === previous)
      : topics.find((item) => item.match.test(text));
  if (!topic)
    return {
      text: "أستطيع عرض ملخصات المبيعات والمخزون والاستحقاقات وشرح خطوات العمل وتوجيهك إلى إعدادات النظام. اختر سؤالًا مقترحًا أو اذكر العملية التي تريدها.",
    };
  if (!canAnswer(topic, access)) return { text: blocked };
  const destination = allowedDestination(topic, access);
  if (!destination) return { text: blocked };
  const reply = (value: string): ChatReply => ({ text: value, topic: topic.key, destination });
  if (open) return reply("يمكنك فتح الشاشة من الرابط أدناه.");
  if ("guide" in topic) return reply(topic.guide);

  try {
    switch (topic.key) {
      case "netIncome": {
        const end = todayISO(await loadSystemTimezoneSetting());
        if (/امس|الماضي|[0-9٠-٩]|السن[هة]|سابق|حسب|لفرع|لصنف/.test(text))
          return reply(
            "اختر الفترة المطلوبة من قائمة الدخل. في المحادثة يمكنني حساب اليوم أو الأسبوع أو الشهر الحالي.",
          );
        const start = /اليوم|today/.test(text)
          ? end
          : /اسبوع|week/.test(text)
            ? addDaysISO(end, -(new Date(end + "T00:00:00Z").getUTCDay() + 6) % 7)
            : end.slice(0, 7) + "-01";
        const { net } = await fetchPeriodIncome(start, end);
        return reply(
          `صافي نتيجة القيود المرحلة: ${formatCurrency(net)}، من ${start} إلى ${end}. المصدر: قائمة الدخل.`,
        );
      }
      case "stockActivity": {
        if (/لصنف معين|حسب|لفرع|لمستودع|الامس|امس|الماضي|[0-9٠-٩]/.test(text))
          return reply("افتح سجل حركات المخزون لاختيار الصنف والمستودع وفترة محددة.");
        const period = /اليوم|today/.test(text)
          ? "day"
          : /الشهر|month/.test(text)
            ? "month"
            : "week";
        const { count, products, inbound, outbound, start, end } =
          await getAssistantStockActivity(period);
        return reply(
          `سُجلت ${count} حركة تخص ${products} صنفًا، منها ${inbound} إضافة و${outbound} إخراج. الفترة ${start} إلى ${end}. المصدر: سجل حركات المخزون؛ تشمل الحركات المتاحة لك.`,
        );
      }
      case "salesTotal": {
        if (/امس|الشهر|السنه|الماضي|امبارح|يومين|yesterday|last week|[0-9٠-٩]/.test(text)) {
          return reply(
            "يتوفر ملخص داخل الدردشة لليوم أو الأسبوع الحالي. للفترات الأخرى افتح تقارير المبيعات.",
          );
        }
        if (/حسب |لصنف|لعميل|لمستودع|لكل |المرتجع|صافي|الربح/.test(text)) {
          return reply(
            "الدردشة تعرض إجمالي الفواتير المرحلة. للتصفية أو مراجعة صافي المبيعات افتح تقارير المبيعات.",
          );
        }
        const period = /اسبوع|week/.test(text) ? "week" : "day";
        const { total, count, start, end } = await getAssistantSalesTotals(period);
        return reply(
          `المبيعات المرحلة: ${formatCurrency(total)} من ${formatNumber(count, { minimumFractionDigits: 0, maximumFractionDigits: 0 })} فاتورة.\nالفترة: ${start === end ? start : `${start} إلى ${end}`}. يعتمد الملخص تاريخ المستند وفلتر الفرع عند توفره، ويعرض إجمالي الفواتير قبل خصم المرتجعات المسجلة منفصلًا.`,
        );
      }
      case "due": {
        const rows = await getOverdueCustomers(true);
        const details = rows
          .slice(0, 3)
          .map((row) => `• ${row.name}: أقدم استحقاق ${row.oldestDueDate}`);
        return reply(
          [
            `توجد ${rows.length} حالة استحقاق للمراجعة.`,
            ...details,
            "قد لا تكون التحصيلات اللاحقة مرتبطة بالفواتير؛ تحقق من كشف العميل لتأكيد المبلغ المتأخر.",
          ].join("\n"),
        );
      }
      case "customerBalances": {
        const rows = await getCustomerBalances(true);
        return reply(
          [
            `يوجد ${rows.length} عميل برصيد موجب. مجموع أرصدتهم: ${formatCurrency(rows.reduce((sum, row) => sum + row.balanceYer, 0))}.`,
            ...rows.slice(0, 3).map((row) => `• ${row.name}: ${formatCurrency(row.balanceYer)}`),
            "الرصيد إجمالي حساب العميل وقد يتضمن مبالغ غير مستحقة بعد.",
          ].join("\n"),
        );
      }
      case "expiry": {
        const rows = await getExpiringItems(30, true);
        return reply(
          [
            `${rows.length} تنبيه صلاحية خلال 30 يومًا.`,
            ...rows
              .slice(0, 5)
              .map(
                (row) =>
                  `• ${row.name} — ${row.warehouseName ?? "المستودع غير محدد"}: ${row.expiryDate}`,
              ),
          ].join("\n"),
        );
      }
      case "stagnant": {
        const rows = await getStagnantItems(90, true);
        return reply(
          [
            `${rows.length} حالة ركود في المستودعات منذ 90 يومًا أو أكثر.`,
            ...rows
              .slice(0, 5)
              .map((row) => `• ${row.name} — ${row.warehouseName}: ${row.daysStagnant} يومًا`),
          ].join("\n"),
        );
      }
      case "shortage": {
        const rows = await getLowStockItems(true);
        return reply(
          [
            `يوجد ${rows.length} تنبيه نقص حسب حدود إعادة الطلب.`,
            ...rows
              .slice(0, 5)
              .map(
                (row) =>
                  `• ${row.name} — ${row.warehouseName}: المتاح ${formatNumber(row.currentQty)}، الحد ${formatNumber(row.reorderLevel)}`,
              ),
            "لا يمكن توقع موعد النفاد من هذه البيانات وحدها.",
          ].join("\n"),
        );
      }
    }
  } catch {
    return reply(unavailable);
  }
}

# فهرس وتصنيف ملفات الترحيلات (بدون حذف أو نقل أي ملف)

> **قاعدة أمان**: لم يتم حذف أو نقل أو تعديل أي ملف SQL أو سياسة RLS أو دالة قاعدة بيانات. جميع الملفات بقيت في مواقعها الأصلية للحفاظ على توافق الاختبارات (مثل `src/test/security-selected-reads.test.ts` الذي يقرأ `drizzle/migrations/0015_...`).
> **القاعدة الحية التي تم فحصها وتطبيق الترحيلات الآمنة عليها**: `lewfrrzbhwhpsuuhtdow.supabase.co` — schema `public`.

---

## ملخص المجلدات الأربع (84 ملف SQL)

| المجلد                             | العدد | الدور والتصنيف                                                                                                             |
| ---------------------------------- | ----: | -------------------------------------------------------------------------------------------------------------------------- |
| `drizzle/migrations/`              |    63 | المرجع الأساسي المتسلسل للمشروع (`0000`–`20261221235600` و`0058`–`0060`). ملف `meta/_journal.json` مسجّل حتى `idx: 33` فقط. |
| `supabase/migrations/`             |     7 | 7 ملفات مطابقة حرفيًا (byte-identical) لنظيراتها في `drizzle/migrations/` (أُرشفت الـ 3 التالفة خارج المجلد).                |
| `db/archived-supabase-migrations/` |     3 | ملفات منفردة تالفة بأخطاء صياغة أُرشفت من `supabase/migrations/` لمنع فشل معاينات Supabase (لا تُنفَّذ).                       |
| `db/migrations/`                   |    10 | ترحيلات المحافظ الإلكترونية، تقسيم الدفعات، محرك المطابقة، مفاتيح التكرار، وتعدد الفروع (`001`–`008` و`20261218_*`).       |
| `db/manual-migrations/`            |     1 | بديل يدوي لتوافق مدفوعات المبيعات (`20261219_sales_payment_compatibility.sql`) — ممنوع تطبيقه بعد `0053`–`0055`.           |

---

## 1) `drizzle/migrations/` — 63 ملفًا

### أ. مسجلة في `drizzle/migrations/meta/_journal.json` (`idx: 0..33` — 34 ملفًا)

- `0000`–`0015`: ترحيلات الاستيراد المجمّعة (الجداول الأساسية، الصلاحيات، المبيعات، المشتريات، الصندوق، المرتجعات، الطباعة، المحاسبة، وعزل القراءة `0015`).
- `0016`–`0033`: تحصين العروض والمشغلات، فصل الدوال الأساسية/الممتدة، السماح بإنشاء المسودات بمعرّف العميل، تقييد قراءة الوحدات، حدود إعادة الطلب، `auto_journal`، `customer_legacy_entries`، `journal_unit_cost`، وحدات المنتجات التلقائية.

### ب. غير مسجلة في `_journal.json` (29 ملفًا — يُنصح بعدم تلفيق بصمات يدوية في السجل)

| الملف                                                 | التصنيف                                 | الحالة الحية المؤكّدة                                                                                                                                           |
| ----------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0034_sales_defaults_auto_add.sql`                    | إعدادات مبيعات افتراضية                 | يحتاج فحص SQL تفصيلي إن لزم                                                                                                                                    |
| `0035_sales_items_line_fields.sql`                    | حقول بنود المبيعات (`bonus_qty`)        | ✅ `bonus_qty`, `line_discount_yer`, `line_tax_yer`, `unit_name` موجودة                                                                                        |
| `0036_sales_items_line_details.sql`                   | تفاصيل بنود المبيعات                    | يحتاج فحص SQL تفصيلي إن لزم                                                                                                                                    |
| `0037_document_numbering_and_backdating.sql`          | ترقيم المستندات والتاريخ اللاحق         | ✅ جدول `document_numbering_settings` موجود                                                                                                                    |
| `0038_batch4_establishment_prints_userprefs_docs.sql` | إعدادات المنشأة والطباعة                | يحتاج فحص SQL تفصيلي إن لزم                                                                                                                                    |
| `0039_extend_save_ui_theme_settings.sql`              | توسيع `save_ui_theme_settings`          | يحتاج فحص SQL تفصيلي إن لزم                                                                                                                                    |
| `0040_account_mappings.sql`                           | ⛔ **خطير — محظور تشغيله**              | يحتوي `DROP TABLE IF EXISTS public.account_mappings;` — الجدول موجود حيًّا (18 صفًا)                                                                              |
| `0041_general_ledger.sql`                             | ⚠️ **محروس — لم يُعَد تشغيله**            | الجدول موجود حيًّا؛ السياسة `manage general ledger` (`ALL / true`) مقتصرة على الدور `service_role` فقط، وسياسة `read general ledger` مقيّدة بـ `pages.accounting` |
| `0042_add_conversion_factor_to_sales_items.sql`       | معامل التحويل `conversion_factor`       | ✅ العمود موجود حيًّا                                                                                                                                            |
| `0050_fix_post_return_return_validation.sql`          | إصلاح تحقق `post_return` (بحارس)        | يحتوي حارس MD5 — لا يُعاد تشغيله دون مقارنة جسم الدالة                                                                                                          |
| `0051_sales_preferences_and_ledger.sql`               | تفضيلات المستودع + RLS دفتر الأستاذ     | ✅ `profiles.sale_warehouse_preference` و`general_ledger` وسياسة `read general ledger` موجودة                                                                  |
| `0052_sales_overpayment_and_price_floor.sql`          | زيادة الدفع والحد الأدنى للسعر          | يحتاج فحص جسم الدالة قبل إعادة التشغيل                                                                                                                         |
| `0053_allow_cash_sale_excess.sql`                     | زيادة دفع المبيعات النقدية              | يحتاج فحص جسم الدالة قبل إعادة التشغيل                                                                                                                         |
| `0054_allow_named_cash_excess.sql`                    | زيادة الدفع النقدي المسمّى               | يحتاج فحص جسم الدالة قبل إعادة التشغيل                                                                                                                         |
| `0055_allow_electronic_and_split_excess.sql`          | زيادة الدفع الإلكتروني/المقسّم           | يحتاج فحص جسم الدالة قبل إعادة التشغيل                                                                                                                         |
| `0056_harden_rls_products_units.sql`                  | ⚠️ **لم يُشغَّل مباشرةً (مطبَّق جزئيًا)**      | طُبِّق جزء `products` فقط لإزالة السياسات المفتوحة؛ واستُبدل جزء `units` بترحيل `0058` للحفاظ على عمل الكاشير وشاشات التشغيل                                       |
| `0057_update_price_floor_to_special_price.sql`        | تحديث الحد الأدنى للسعر الخاص           | يحتاج فحص جسم الدالة قبل إعادة التشغيل                                                                                                                         |
| `0058_harden_units_select_consuming_pages.sql`        | تشديد قراءة `units` لصفحات التشغيل      | ✅ تم تطبيقه وتأكيده حيًّا (`sales, inventory, purchases, returns, stocktake, prices, settings, dashboard, reports`) مع إبقاء سياسات كتابة المديرين كما هي       |
| `0059_revoke_anon_table_grants.sql`                   | سحب صلاحيات `anon` الجدولية             | ✅ تم تطبيقه وتأكيده حيًّا (`0` صلاحيات متبقية لـ `anon` على جداول `public` وتحديث default privileges) دون المساس بسياسات RLS أو `authenticated`/`service_role`  |
| `0060_commercial_readiness_indexes_and_reconcile.sql` | فهارس المفاتيح الأجنبية وإصلاح المطابقة | ✅ تم تطبيقه وتأكيده حيًّا (`0` مفاتيح أجنبية بدون فهرس من أصل `33`، وإصلاح `reconcile_customer_balances` لإدراج سندات الصرف — `0` فروقات عملاء)                 |
| `20261207_fix_triggers_indexes_rls.sql`               | فهارس ومشغلات وسياسات RLS               | يحتاج فحص SQL قبل إعادة التشغيل                                                                                                                                |
| `20261208_add_indexes_rls.sql`                        | فهارس وسياسات RLS إضافية                | يحتاج فحص SQL قبل إعادة التشغيل                                                                                                                                |
| `20261219160000_service_orders.sql`                   | أوامر الخدمة                            | ✅ مطبّق حيًّا                                                                                                                                                    |
| `20261221220000_customer_notification_settings.sql`   | إعدادات إشعارات العملاء                 | ✅ تم تطبيقه وتأكيده حيًّا (`rpc/save_customer_notification_settings` — `401 42501`)                                                                             |
| `20261221231000_notification_preferences.sql`         | تفضيلات إشعارات المستخدمين              | ✅ تم تطبيقه وتأكيده حيًّا (`notification_preferences` و`dashboard_receipt_collections`)                                                                         |
| `20261221232000_loyalty_program.sql`                  | برنامج الولاء والمكافآت                 | ✅ تم تطبيقه وتأكيده حيًّا (`loyalty_program` بوضع `enabled=false`، `loyalty_rewards`، الدوال والمشغلات)                                                         |
| `20261221233000_trial_balance_posted_only.sql`        | قصر ميزان المراجعة على المرحّل فقط       | ✅ تم تطبيقه وتأكيده حيًّا (`v_trial_balance` و`trial_balances` كلاهما يتضمن `FILTER` وممنوحان لـ `authenticated` و`service_role`)                               |
| `20261221235500_atomic_sales_documents.sql`           | ذرية المستندات المرافقة للمبيعات        | ✅ تم تطبيقه وتأكيده حيًّا (`converted_invoice_id`، حقول البنود، `save_companion_sales_document`، `convert_companion_sales_document`)                            |
| `20261221235600_purchase_order_draft_client_id.sql`   | دعم معرّف العميل في مسودة الشراء         | ✅ تم تطبيقه وتأكيده حيًّا (`ON CONFLICT (id) DO NOTHING`)                                                                                                       |

---

## 2) `supabase/migrations/` — 7 ملفات (بالإضافة إلى 3 ملفات مؤرشفة في `db/archived-supabase-migrations/`)

### أ. نسخ مكررة مطابقة حرفيًا لـ `drizzle/migrations/` (7 ملفات — لا تُنفَّذ مرتين)

- `20261219160000_service_orders.sql`
- `20261221220000_customer_notification_settings.sql`
- `20261221231000_notification_preferences.sql`
- `20261221232000_loyalty_program.sql`
- `20261221233000_trial_balance_posted_only.sql`
- `20261221235500_atomic_sales_documents.sql`
- `20261221235600_purchase_order_draft_client_id.sql`

> تم تطبيقها من المرجع المعتمد `drizzle/migrations/`؛ بقيت نسخ `supabase/migrations/` في مكانها دون حذف حفاظًا على سلامة السجل.

### ب. ملفات منفردة نُقلت إلى `db/archived-supabase-migrations/` (3 ملفات — ⛔ لا تُنفَّذ)

| الملف                                                   | السبب                                                                                                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261217155220_post_return_conversion_factor.sql`      | ⛔ يحذر بنفسه من التشغيل المنفرد؛ يدرج `IF EXISTS` قبل `CREATE OR REPLACE FUNCTION` مما يفسد الصياغة.                                                             |
| `20261217164704_journal_unit_cost_triggers.sql`         | ⛔ يحتوي صياغة معطوبة (`\$\$`) ويعرّف `journal_unit_cost(p_product_id, p_unit_name)` بينما الدالة الحية الصحيحة هي `journal_unit_cost(_product, _unit)` من `0031`. |
| `20261218150000_post_return_sale_conversion_factor.sql` | ⛔ يحتوي أخطاء صياغة متعددة (`END $$_;`, `FAFlag: ''fa-tty:vv''`, متغير `prosrc` غير معرّف).                                                                       |

---

## 3) `db/migrations/` — 10 ملفات

| الملف                                   | الحالة الحية | الأدلة المؤكدة                                                                                         |
| --------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------ |
| `001_phase1_electronic_wallets.sql`     | ✅ مطبق      | `wallets_`، `wallets_with_balance`، `rpc/create_wallet_settlement`                                     |
| `002_split_payment_allocations.sql`     | ✅ مطبق      | `payment_allocations` بكل أعمدتها، `rpc/post_sale_with_payments`                                       |
| `003_voucher_electronic_wallets.sql`    | ✅ مطبق      | `vouchers.supplier_id` و`vouchers.wallet_id`                                                           |
| `004_daily_wallet_reconciliation.sql`   | ✅ مطبق      | `rpc/reconcile_wallet_daily`                                                                           |
| `005_voucher_supplier_wallet_ids.sql`   | ✅ مطبق      | `vouchers.supplier_id` و`vouchers.wallet_id` و`save_voucher_draft`                                     |
| `006_offline_split_payment.sql`         | ✅ مطبق      | تم التحقق عبر SQL: الصف `('post_sale_with_payments', true)` موجود في `public.offline_rpc_allowlist`    |
| `007_master_sync.sql`                   | ✅ غير مطلوب | ترحيل تجميعي لـ `001`–`006`؛ جميع أجزائه مطبّقة بالفعل على القاعدة الحالية                              |
| `008_multi_branch_support.sql`          | ✅ تم تطبيقه | جدول `branches` (مع الفرع الافتراضي `MAIN`) و8 أعمدة `branch_id` وفهارسها وRLS مؤكّدة حيًّا               |
| `20261218_01_reconciliation_engine.sql` | ✅ مطبق      | `reconciliation_runs`، `run_reconciliation`، `reconcile_stock_balances`، `reconcile_customer_balances` |
| `20261218_02_idempotency_keys.sql`      | ✅ مطبق      | `sales_invoices.idempotency_key` و`vouchers.idempotency_key`                                           |

---

## 4) `db/manual-migrations/` — ملف واحد

| الملف                                      | التصنيف                | التنبيه                                                                                           |
| ------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------- |
| `20261219_sales_payment_compatibility.sql` | ⛔ بديل يدوي — لا يُطبّق | بديل قديم للترحيلات `0053`–`0055`. لا يُشغَّل على قاعدة طُبقت عليها `0053`–`0055` أو المحافظ المقسمة. |

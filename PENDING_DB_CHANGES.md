# PENDING DATABASE CHANGES

> **مُحدّث بعد التطبيق والتحقق المباشر** على القاعدة الحية `lewfrrzbhwhpsuuhtdow.supabase.co` (`public` schema).
> للتصنيف الكامل لكل ملفات SQL (82 ملفًا دون حذف أي ملف أو دالة)، راجع [`db/MIGRATIONS_INDEX.md`](./db/MIGRATIONS_INDEX.md).

## ✅ الترحيلات المطبّقة والمؤكّدة في القاعدة الحية

تم تطبيق الترحيلات الآمنة التالية (كل ترحيل داخل transaction منفصل) مع تحديث schema cache عبر `NOTIFY pgrst, 'reload schema'`:

| الترحيل                                                                | الحالة  | أبرز العناصر المؤكّدة حيًّا                                                                                                                                               |
| ---------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db/migrations/008_multi_branch_support.sql`                           | ✅ مطبّق | جدول `branches` (مع الفرع الافتراضي `MAIN`)، 8 أعمدة `branch_id`، فهارسها، وسياسات RLS                                                                                 |
| `drizzle/migrations/20261221220000_customer_notification_settings.sql` | ✅ مطبّق | توسيع قيد `share_settings_document_type_check` وإنشاء `save_customer_notification_settings(_channels)`                                                                 |
| `drizzle/migrations/20261221231000_notification_preferences.sql`       | ✅ مطبّق | جدول `notification_preferences` وسياسة RLS ودالة `dashboard_receipt_collections`                                                                                       |
| `drizzle/migrations/20261221232000_loyalty_program.sql`                | ✅ مطبّق | جداول `loyalty_program` (`enabled=false` افتراضيًا)، `loyalty_rewards`، `loyalty_ledger`، `loyalty_draft_rewards` والدوال والمشغلات                                     |
| `drizzle/migrations/20261221233000_trial_balance_posted_only.sql`      | ✅ مطبّق | تحديث `v_trial_balance` وإنشاء `trial_balances` بقيد `FILTER (WHERE je.id IS NOT NULL)` ومنح القراءة لـ `authenticated` و`service_role` فقط                            |
| `drizzle/migrations/20261221235500_atomic_sales_documents.sql`         | ✅ مطبّق | أعمدة `converted_invoice_id` وحقول البنود (`unit_name`, `line_discount_yer`, `note`) ودالتا `save_companion_sales_document` و`convert_companion_sales_document`        |
| `drizzle/migrations/20261221235600_purchase_order_draft_client_id.sql` | ✅ مطبّق | تحديث `save_purchase_order_draft_offline` لقبول معرّف العميل عبر `ON CONFLICT (id) DO NOTHING`                                                                          |
| جزء `products` فقط من `0056_harden_rls_products_units.sql`             | ✅ مطبّق | إزالة `Allow anon insert/update on products` و`Allow authenticated insert/update on products` وتقييد `read products` بصفحات التشغيل؛ بقي ملف `0056` دون تشغيل مباشر    |
| `drizzle/migrations/0058_harden_units_select_consuming_pages.sql`      | ✅ مطبّق | تقييد `units_select` على صفحات التشغيل (`sales, inventory, purchases, returns, stocktake, prices, settings, dashboard, reports`) مع إبقاء سياسات كتابة المديرين كما هي |

### مؤكّدة سابقًا عبر SQL / REST

- `db/migrations/001`–`006` (بما فيها صف `('post_sale_with_payments', true)` في `public.offline_rpc_allowlist`).
- `db/migrations/20261218_01_reconciliation_engine.sql` و`20261218_02_idempotency_keys.sql`.
- `drizzle/migrations/0031` (`journal_unit_cost(_product, _unit)`), `0035`, `0037`, `0042`, `0051`, `20261219160000_service_orders.sql`.
- `src/integrations/supabase/types.ts`: محدَّث بالإضافة فقط ليشمل المحافظ والمطابقة و`branches` وأعمدة `branch_id`.

---

## ✅ حالة RLS بعد التشديد (مُختبَرة عبر `ROLLBACK` دون تعديل بيانات)

- **`public.general_ledger`**: محمي بالفعل؛ السياسة `manage general ledger` (`ALL / true`) مقتصرة على الدور **`service_role`** فقط (وليست مفتوحة لـ `anon` أو `authenticated`)، وسياسة القراءة `read general ledger` مقيّدة بـ `employee_can(..., 'pages', 'accounting')`.
- **`public.products`**: أُغلقت ثغرة الكتابة والقراءة المفتوحة لـ `anon` و`authenticated` مع إبقاء سياسات الكتابة/الحذف المقيدة (`stock managers write/update products` و`admin delete products`).
- **`public.units`**: أُزيل `OR true` من `units_select` وأصبحت متاحة لصفحات التشغيل الفعلية، مع إبقاء سياسات كتابة المديرين (`managers write units_ins/upd/del`) كما هي.
- **نتائج الاختبار**:
  - `anon`: `products=0`، `units=0`، `general_ledger=0`، وكل محاولات `INSERT` مرفوضة بـ `42501`.
  - كاشير عادي (`alafryt616@gmail.com` بدون `settings.manage` أو `accounting`): يرى الوحدات الخمس كاملة (`units=5`) والأصناف (`products=677`, `visible_products=677`) والفواتير (`39`) والمرتجعات (`2`) والمخزون (`2031`)، ويُحجب عنه `general_ledger` (`0`) وكل الكتابات في `products`/`units`.
  - مستخدم مقيّد بصفحة `cash` فقط: `products=0` و`units=0`.

_(ملاحظة جانبية: الصلاحيات الجدولية SQL `GRANT` ما تزال ممنوحة لـ `anon`/`authenticated` على `products`/`units`/`general_ledger`، لكن RLS هي التي تحدّ الوصول فعليًا.)_

---

## ⛔ ملفات محظورة / لم تُنفَّذ مباشرةً

- `drizzle/migrations/0040_account_mappings.sql` (`DROP TABLE public.account_mappings` — الجدول يحتوي 18 صفًا).
- `drizzle/migrations/0041_general_ledger.sql` (مراجعة `employee_permissions` أولًا).
- `drizzle/migrations/0056_harden_rls_products_units.sql` (لم يُشغّل مباشرةً؛ طُبّق جزء `products` فقط، واستُبدل جزء `units` بترحيل `0058`).
- `db/manual-migrations/20261219_sales_payment_compatibility.sql` (يتعارض مع `0053`–`0055`).
- `supabase/migrations/20261217155220_post_return_conversion_factor.sql` (غير صالح للتشغيل المنفرد).
- `supabase/migrations/20261217164704_journal_unit_cost_triggers.sql` (أخطاء صياغة `\$\$` وتوقيع متعارض مع `0031`).
- `supabase/migrations/20261218150000_post_return_sale_conversion_factor.sql` (أخطاء صياغة متعددة).
- `drizzle/migrations/meta/_journal.json`: متوقف عند `idx: 33` (27 ملفًا غير مسجّل فيه — لم يُعدّل يدويًا لتجنّب تلفيق بصمات).

# PENDING DATABASE CHANGES

> **مُحدّث بعد التطبيق والتحقق المباشر** على القاعدة الحية `lewfrrzbhwhpsuuhtdow.supabase.co` (`public` schema).
> للتصنيف الكامل لكل ملفات SQL (84 ملفًا دون حذف أي ملف أو دالة)، راجع [`db/MIGRATIONS_INDEX.md`](./db/MIGRATIONS_INDEX.md).

## ✅ الترحيلات المطبّقة والمؤكّدة في القاعدة الحية

تم تطبيق الترحيلات الآمنة التالية (كل ترحيل داخل transaction منفصل) مع تحديث schema cache عبر `NOTIFY pgrst, 'reload schema'`:

| الترحيل                                                                  | الحالة  | أبرز العناصر المؤكّدة حيًّا                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db/migrations/008_multi_branch_support.sql`                             | ✅ مطبّق | جدول `branches` (مع الفرع الافتراضي `MAIN`)، 8 أعمدة `branch_id`، فهارسها، وسياسات RLS                                                                                                                   |
| `drizzle/migrations/20261221220000_customer_notification_settings.sql`   | ✅ مطبّق | توسيع قيد `share_settings_document_type_check` وإنشاء `save_customer_notification_settings(_channels)`                                                                                                   |
| `drizzle/migrations/20261221231000_notification_preferences.sql`         | ✅ مطبّق | جدول `notification_preferences` وسياسة RLS ودالة `dashboard_receipt_collections`                                                                                                                         |
| `drizzle/migrations/20261221232000_loyalty_program.sql`                  | ✅ مطبّق | جداول `loyalty_program` (`enabled=false` افتراضيًا)، `loyalty_rewards`، `loyalty_ledger`، `loyalty_draft_rewards` والدوال والمشغلات                                                                       |
| `drizzle/migrations/20261221233000_trial_balance_posted_only.sql`        | ✅ مطبّق | تحديث `v_trial_balance` وإنشاء `trial_balances` بقيد `FILTER (WHERE je.id IS NOT NULL)` ومنح القراءة لـ `authenticated` و`service_role` فقط                                                              |
| `drizzle/migrations/20261221235500_atomic_sales_documents.sql`           | ✅ مطبّق | أعمدة `converted_invoice_id` وحقول البنود (`unit_name`, `line_discount_yer`, `note`) ودالتا `save_companion_sales_document` و`convert_companion_sales_document`                                          |
| `drizzle/migrations/20261221235600_purchase_order_draft_client_id.sql`   | ✅ مطبّق | تحديث `save_purchase_order_draft_offline` لقبول معرّف العميل عبر `ON CONFLICT (id) DO NOTHING`                                                                                                            |
| جزء `products` فقط من `0056_harden_rls_products_units.sql`               | ✅ مطبّق | إزالة `Allow anon insert/update on products` و`Allow authenticated insert/update on products` وتقييد `read products` بصفحات التشغيل؛ بقي ملف `0056` دون تشغيل مباشر                                      |
| `drizzle/migrations/0058_harden_units_select_consuming_pages.sql`        | ✅ مطبّق | تقييد `units_select` على صفحات التشغيل (`sales, inventory, purchases, returns, stocktake, prices, settings, dashboard, reports`) مع إبقاء سياسات كتابة المديرين كما هي                                   |
| `drizzle/migrations/0059_revoke_anon_table_grants.sql`                   | ✅ مطبّق | سحب جميع صلاحيات `GRANT` الجدولية والـ sequences عن `anon` في `public` وتحديث `DEFAULT PRIVILEGES` لـ `postgres` دون حذف أي سياسة RLS (بما يحجب فعليًا كتابة/قراءة `anon` على `categories` وباقي الجداول) |
| `drizzle/migrations/0060_commercial_readiness_indexes_and_reconcile.sql` | ✅ مطبّق | إصلاح `reconcile_customer_balances()` لإدراج سندات الصرف `kind='payment'` (`0` فروقات عملاء) وإضافة 33 فهرسًا لجميع المفاتيح الأجنبية غير المفهرسة في `public` (`0` متبقية)                               |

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
- **نتائج الاختبار بعد `0059`**:
  - `anon`: `0` صلاحيات جدولية في `public`؛ محاولات `SELECT` و`INSERT` على `categories` وباقي الجداول مرفوضة بـ `42501`.
  - كاشير عادي (`alafryt616@gmail.com` بدون `settings.manage` أو `accounting`): يرى الوحدات الخمس (`units=5`) والأصناف (`products=677`, `visible_products=677`) والفئات (`4`) والفواتير (`39`) والفروع (`1`)، ويُحجب عنه `general_ledger` (`0`).
  - مستخدم مقيّد بصفحة `cash` فقط: `products=0` و`units=0`.

- **حالة السلامة التجارية الحية (مُتحقَّق منها)**:
  - **0** قيود يومية مرحّلة غير متوازنة، **0** مخزون سالب، **0** أصناف بدون صف مخزون، **0** إخفاقات مزامنة دون إنترنت، **0** جداول بدون RLS، **0** دوال `SECURITY DEFINER` بدون `search_path`.
  - **0** فروقات أرصدة عملاء بعد `0060` (كانت `2` بقيمة `102,000` بسبب إغفال سندات الصرف في دالة المطابقة القديمة).
  - **6** فروقات حركات مخزون ناتجة عن أرصدة افتتاحية أولية أُدخلت بدون صفوف `stock_movements` (4 أصناف في فرع المبيعات بدون أي حركة، وصنفان في المستودع الرئيسي بحركة بيع واحدة لكل منهما). لم تُضَف حركات اصطناعية تلقائيًا انتظارًا لمراجعة المالك.
  - **0** نسخ احتياطية سحابية محفوظة حاليًا في جدول `backups` — يُنصح بأخذ أول نسخة فورًا من `/backup` بعد بدء العمل.
  - **حسابات اختبار `testuser_*`**: تم رصد **19** حسابًا في `auth.users` (منها **7** بصلاحية `admin`) وجميعها تمتلك **0** فواتير و**0** سندات و**0** ورديات و**0** حركات مخزون. لم يتم حذفها تلقائيًا انتظارًا لتأكيد المالك.
  - **الجدولة الليلية للمطابقة (`pg_cron`)**: الامتداد متاح بالإصدار `1.6.4` لكنه غير مفعّل حاليًا؛ يمكن تفعيله من لوحة Supabase ثم تنفيذ الأمر المعلّق في نهاية `0059_revoke_anon_table_grants.sql`.

---

## ⛔ ملفات محظورة / لم تُنفَّذ مباشرةً

- `drizzle/migrations/0040_account_mappings.sql` (`DROP TABLE public.account_mappings` — الجدول يحتوي 18 صفًا).
- `drizzle/migrations/0041_general_ledger.sql` (مراجعة `employee_permissions` أولًا).
- `drizzle/migrations/0056_harden_rls_products_units.sql` (لم يُشغّل مباشرةً؛ طُبّق جزء `products` فقط، واستُبدل جزء `units` بترحيل `0058`).
- `db/manual-migrations/20261219_sales_payment_compatibility.sql` (يتعارض مع `0053`–`0055`).
- `db/archived-supabase-migrations/20261217155220_post_return_conversion_factor.sql` (مؤرشف خارج `supabase/migrations/` — غير صالح للتشغيل المنفرد).
- `db/archived-supabase-migrations/20261217164704_journal_unit_cost_triggers.sql` (مؤرشف خارج `supabase/migrations/` — أخطاء صياغة `\$\$` وتوقيع متعارض مع `0031`).
- `db/archived-supabase-migrations/20261218150000_post_return_sale_conversion_factor.sql` (مؤرشف خارج `supabase/migrations/` — أخطاء صياغة متعددة).
- `drizzle/migrations/meta/_journal.json`: متوقف عند `idx: 33` (27 ملفًا غير مسجّل فيه — لم يُعدّل يدويًا لتجنّب تلفيق بصمات).

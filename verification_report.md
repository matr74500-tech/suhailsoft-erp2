# SAFE_PARTS Verification Report

## ✅ Applied Commands Status

### 1. conversion_factor column on sales_items

```sql
ALTER TABLE public.sales_items ADD COLUMN IF NOT EXISTS conversion_factor numeric CHECK (conversion_factor > 0);
COMMENT ON COLUMN public.sales_items.conversion_factor IS 'Base units per sold unit at posting';
```

**Status**: ✅ **APPLIED**

- Verified: `SELECT column_name FROM information_schema.columns WHERE table_name='sales_items' AND column_name='conversion_factor'` returns `conversion_factor`

### 2. sale_line_snapshots table

```sql
CREATE TABLE IF NOT EXISTS public.sale_line_snapshots (
  line_id uuid PRIMARY KEY REFERENCES public.sales_items(id) ON DELETE CASCADE,
  unit_cost numeric NOT NULL,
  shelf text
);
ALTER TABLE public.sale_line_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sale_line_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT (line_id, shelf) ON public.sale_line_snapshots TO authenticated;
DROP POLICY IF EXISTS sale_shelf_read ON public.sale_line_snapshots;
CREATE POLICY sale_shelf_read ON public.sale_line_snapshots FOR SELECT TO authenticated USING (
  public.employee_can(auth.uid(),'fields','shelf') AND
  public.employee_can(auth.uid(),'fields','quantity') AND
  EXISTS (SELECT 1 FROM public.sales_items i WHERE i.id=line_id)
);
```

**Status**: ✅ **APPLIED**

- Verified: `SELECT table_name FROM information_schema.tables WHERE table_name='sale_line_snapshots'` returns `sale_line_snapshots`

### 3. sale_warehouse_preference column on profiles

```sql
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sale_warehouse_preference jsonb;
```

**Status**: ✅ **APPLIED**

- Verified: `SELECT column_name FROM information_schema.columns WHERE table_name='profiles' AND column_name='sale_warehouse_preference'` returns `sale_warehouse_preference`

### 4. general_ledger RLS policy

```sql
ALTER TABLE public.general_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read general ledger" ON public.general_ledger;
CREATE POLICY "read general ledger" ON public.general_ledger FOR SELECT TO authenticated  USING ((select public.employee_can((select auth.uid()), 'pages', 'accounting')));
```

**Status**: ✅ **APPLIED**

- Policy created successfully (DROP POLICY IF EXISTS handled existing policy case)

---

## 📋 PENDING_DB_CHANGES.md Status

Created with sections:

- **SAFE_PARTS** - 4 idempotent changes applied ✅
- **PATCH_POST_RETURN** - Patch logic applied to `post_return` function ✅
- **NOT APPLICABLE** - List of what NOT to do ✅
- **Verification** - Current state of all elements ✅

## 🆕 Recently Applied Changes

### 5. `auto_journal` function

Created from migration `0031_journal_unit_cost_fiscal_auto_supplier_returns.sql`.

**Status**: ✅ **APPLIED**

- Function `public.auto_journal(text,text,uuid,text,date,text,jsonb)` exists
- SECURITY DEFINER, search_path = public
- EXECUTE revoked from public, anon, authenticated

### 6. `ensure_fiscal_period` function

Created from migration `0031_journal_unit_cost_fiscal_auto_supplier_returns.sql`.

**Status**: ✅ **APPLIED**

- Function `public.ensure_fiscal_period(date)` exists
- Creates fiscal years and periods automatically if missing
- EXECUTE revoked from public, anon, authenticated

### 7. `journal_unit_cost` function

Created from migration `0031_journal_unit_cost_fiscal_auto_supplier_returns.sql`.

**Status**: ✅ **APPLIED**

- Function `public.journal_unit_cost(uuid,text)` exists
- Returns numeric unit cost based on product units and product cost

### 8. Service orders tables

Created from migration `20261219160000_service_orders.sql`.

**Status**: ✅ **APPLIED**

Tables:

- `public.service_types` - RLS enabled
- `public.service_orders` - RLS enabled
- `public.service_order_materials` - RLS enabled
- `public.service_order_operations` - RLS enabled

Functions:

- `save_service_type`, `save_service_order`, `list_service_orders`
- `service_wallet_options`, `service_write_journal`, `service_write_cash`, `service_move_stock`

Accounts inserted:

- `4195` - إيراد الأعمال والخدمات (revenue)
- `5195` - التكاليف المباشرة للأعمال والخدمات (expense)
- `2195` - تكاليف أعمال وخدمات مستحقة (liability)

### 9. Project files updated

- `supabase/config.toml` - project_id corrected to `lewfrrzbhwhpsuuhtdow`
- `src/integrations/supabase/types.ts` - added `service_order_operations` table type
- `src/lib/service-orders.ts` - added `ServiceOrderOperation` type export
- `PENDING_DB_CHANGES.md` - added status summary table

## ⚠️ Not Applied (Will Not Execute)

- ❌ `erp-staging.sql` - halted
- ❌ Creating `trg_journal_return` / `trg_journal_supplier_return` - **لن يُنشأ** لأن البدائل `trg_sales_return_journal` و `trg_supplier_return_journal` موجودة بالفعل، وإنشاؤها سيCause ازدواجية في القيود المحاسبية
- ❌ Merging CodeRabbit branch - deferred
- ❌ Modifying `post_sale` - works as is

---

## 📊 Current Database State Summary

| Element                                   | Status        | Action                                           |
| ----------------------------------------- | ------------- | ------------------------------------------------ |
| `conversion_factor` in `sales_items`      | ✅ Added      | idempotent ALTER TABLE                           |
| `sale_line_snapshots` table               | ✅ Created    | With RLS policy                                  |
| `sale_warehouse_preference` in `profiles` | ✅ Added      | jsonb column                                     |
| `general_ledger` RLS policy               | ✅ Created    | employee_can check                               |
| `post_return` patch                       | ✅ Applied    | `v_base_qty` + `v_factor`                        |
| `journal_unit_cost` function              | ✅ Added      | From migration 0031                              |
| `auto_journal` function                   | ✅ Added      | From migration 0031                              |
| `ensure_fiscal_period` function           | ✅ Added      | From migration 0031                              |
| Service orders tables                     | ✅ Created    | From migration 20261219160000                    |
| RLS hardening on products & units         | ✅ Applied    | From migration 0056                              |
| `trg_journal_return` trigger              | ⚠️ Not needed | `trg_sales_return_journal` exists (same role)    |
| `trg_journal_supplier_return` trigger     | ⚠️ Not needed | `trg_supplier_return_journal` exists (same role) |

---

## 🚀 Next Recommended Steps

1. ✅ Test suite passed: `npm test` (376 tests, 53 files)
2. ✅ Build passed: `npm run build`
3. ✅ Lint passed: `npm run lint`
4. ✅ TypeScript check passed: `tsc --noEmit`
5. **Plan separate migration** for `trg_journal_return`, `trg_journal_supplier_return` when ready
6. **Consider merging CodeRabbit branch** after verifying no conflicts with current changes

---

_Report updated: All pending migrations applied and verified on live database_

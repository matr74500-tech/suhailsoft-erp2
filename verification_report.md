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
- **PATCH_POST_RETURN** - Patch logic documented for post_return stock quantity fix
- **NOT APPLICABLE** - List of what NOT to do
- **Verification** - Current state of all elements

## ⚠️ Not Applied (Will Not Execute)

- ❌ `erp-staging.sql` - halted until `journal_unit_cost`, `trg_journal_return`, `trg_journal_supplier_return` created
- ❌ Creating missing functions - separate task
- ❌ Merging CodeRabbit branch - deferred
- ❌ Modifying `post_sale` - works as is

---

## 📊 Current Database State Summary

| Element                                   | Status        | Action                         |
| ----------------------------------------- | ------------- | ------------------------------ |
| `conversion_factor` in `sales_items`      | ✅ Added      | idempotent ALTER TABLE         |
| `sale_line_snapshots` table               | ✅ Created    | With RLS policy                |
| `sale_warehouse_preference` in `profiles` | ✅ Added      | jsonb column                   |
| `general_ledger` RLS policy               | ✅ Created    | employee_can check             |
| `post_return` patch                       | 📝 Documented | Logic in PENDING_DB_CHANGES.md |
| `journal_unit_cost` function              | ❌ Missing    | Task separate                  |
| `trg_journal_return` trigger              | ❌ Missing    | Task separate                  |
| `trg_journal_supplier_return` trigger     | ❌ Missing    | Task separate                  |

---

## 🚀 Next Recommended Steps

1. **Test the return flow manually** to verify stock quantity fix works correctly
2. **Run existing test suite**: `npm test` or `vitest run`
3. **Build check**: `npm run build`
4. **Plan separate migration** for `journal_unit_cost`, `trg_journal_return`, `trg_journal_supplier_return` when ready
5. **Consider merging CodeRabbit branch** after verifying no conflicts with current changes

---

_Report generated: Applied SAFE_PARTS to database successfully_

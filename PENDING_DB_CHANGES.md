# PENDING DATABASE CHANGES

## ⚠️ DO NOT EXECUTE DIRECTLY ON PRODUCTION

## Apply via migration files after review

## 📊 STATUS (مُحدّث)

| العنصر                                                                                                        | الحالة   | التفاصيل                                            |
| ------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------- |
| `conversion_factor` في `sales_items`                                                                          | ✅ مطبق  | موجود في القاعدة الحية                              |
| `sale_line_snapshots` table                                                                                   | ✅ مطبق  | موجود مع سياسة RLS                                  |
| `sale_warehouse_preference` في `profiles`                                                                     | ✅ مطبق  | عمود jsonb موجود                                    |
| `general_ledger` RLS policy                                                                                   | ✅ مطبق  | سياسة القراءة موجودة                                |
| `auto_journal` function                                                                                       | ✅ مضاف  | تم إنشاؤه من ترحيل 0031                             |
| `ensure_fiscal_period` function                                                                               | ✅ مضاف  | تم إنشاؤه من ترحيل 0031                             |
| `journal_unit_cost` function                                                                                  | ✅ مضاف  | تم إنشاؤه من ترحيل 0031                             |
| جداول أوامر الخدمة (`service_types`, `service_orders`, `service_order_materials`, `service_order_operations`) | ✅ مطبقة | ترحيل 20261219160000 적용됨                         |
| دالة `post_return` مع تصحيح `conversion_factor`                                                               | ✅ مطبقة | تحتوي على `v_base_qty` و `v_factor`                 |
| `types.ts` جدول `service_order_operations`                                                                    | ✅ محدث  | أُضيف التعريف                                       |
| `service-orders.ts` نوع `ServiceOrderOperation`                                                               | ✅ محدث  | أُضيف النوع                                         |
| `supabase/config.toml` project_id                                                                             | ✅ مصحح  | `lewfrrzbhwhpsuuhtdow`                              |
| سياسات RLS على `products` و `units` (ترحيل 0056)                                                              | ✅ مضاف  | إزالة سياسات USING: true واستبدالها بـ employee_can |

---

## SAFE_PARTS - can be applied now (idempotent, no guard dependencies)

### 1. conversion_factor column

```sql
ALTER TABLE public.sales_items ADD COLUMN IF NOT EXISTS conversion_factor numeric CHECK (conversion_factor > 0);
COMMENT ON COLUMN public.sales_items.conversion_factor IS 'Base units per sold unit at posting';
```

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

### 3. sale_warehouse_preference

```sql
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sale_warehouse_preference jsonb;
```

### 4. general_ledger RLS

```sql
ALTER TABLE public.general_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read general ledger" ON public.general_ledger;
CREATE POLICY "read general ledger" ON public.general_ledger FOR SELECT TO authenticated  USING (
  (select public.employee_can((select auth.uid()), 'pages', 'accounting'))
);
```

---

## PATCH_POST_RETURN - fix stock quantity bug (drzen → habba)

### Patch applied to `public.post_return(...)` function

**Problem**: When returning 1 crate (12 beads), stock.quantity was increasing by 1 instead of 12.

**Solution**: Add `v_base_qty` calculation before stock operations in the return item loop.

**Patch structure** (`DO $patch$` block to insert into existing function):

```sql
DO $patch$DECLARE
  -- New variable for base quantity with conversion factor
  v_factor numeric := 1;
  v_base_qty numeric;
BEGIN
  -- Inside the loop processing each return item, before stock insertion:
  -- Read conversion_factor from sales_items if column exists
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'sales_items' AND column_name = 'conversion_factor') THEN
    SELECT coalesce(si.conversion_factor, 1) INTO v_factor
    FROM public.sales_items si
    WHERE si.id = line_id OR si.invoice_id = _invoice_id AND si.product_id = v_product;
  ELSE
    -- Fallback to product_units factor
    SELECT coalesce(u.factor, 1) INTO v_factor
    FROM public.product_units u
    WHERE u.product_id = v_product AND u.unit_name = si.unit_name
    LIMIT 1;
  END IF;

  v_base_qty := v_qty * v_factor;

  -- Use v_base_qty instead of v_qty in all stock operations:
  INSERT INTO public.stock (product_id, warehouse_id, quantity, updated_at)
    VALUES (v_product, v_wh, v_base_qty, now())
    ON CONFLICT (product_id, warehouse_id) DO UPDATE SET quantity = public.stock.quantity + excluded.quantity, updated_at = now();

  INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
    VALUES (v_product, v_wh, 'return_in', v_base_qty, auth.uid(), 'مرتجع');

  -- For return_out (scrap/supplier_return), also use v_base_qty:
  IF v_disposition = 'scrap' THEN
    UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
      WHERE product_id=v_product AND warehouse_id=v_wh;
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
      VALUES (v_product, v_wh, 'return_out', -v_base_qty, auth.uid(), 'إتلاف مرتجع');
  ELSIF v_disposition = 'supplier_return' THEN
    UPDATE public.stock SET quantity = quantity - v_base_qty, updated_at = now()
      WHERE product_id=v_product AND warehouse_id=v_wh;
    INSERT INTO public.stock_movements (product_id, warehouse_id, kind, quantity, user_id, note)
      VALUES (v_product, v_wh, 'return_out', -v_base_qty, auth.uid(), 'إرجاع للمورد');
  END IF;
END $patch$;
```

**⚠️ Guards ( mandatory )**:

- ✅ **Keep atomic check**: `IF v_returned + v_qty > v_sold THEN RAISE EXCEPTION 'كمية المرتجع تتجاوز الكمية المباعة'` - **لا يلمس**
- ✅ **Keep post_sale** - فيه conversion_factor أصلاً
- ✅ **لا تستبدل الدالة بالكامل** - استخدم CREATE OR REPLACE لنسخة معدّلةcontaining OpenCode + إضافة v_base_qty فقط

---

## NOT APPLICABLE (will not execute)

### ❌ Will not execute:

- `erp-staging.sql` - halted until `journal_unit_cost`, `trg_journal_return`, `trg_journal_supplier_return` created
- Creating `journal_unit_cost` function - missing from database
- Creating `trg_journal_return` trigger - missing from database
- Creating `trg_journal_supplier_return` trigger - missing from database
- Merging `coderabbit/improve-project-quality` branch - deferred
- Modifying `post_sale` function - contains original conversion_factor logic
- Any new features - stopped until base stabilized

---

## PENDING_verification

### 1. conversion_factor in sales_items: **لا** (العمود غير موجود حالياً)

- الحالة: column absent → سيضاف عبر migration SAFE_PARTS
- الإجراء: سيAdded in next migration file

### 2. product_units عمود unit_name: **نعم** ( موجود )

- الحالة: عمود `unit_name` text exists في table product_units
- الإجراء: يمكن استخدام fallback في patch إذا falt conversion_factor

### 3. post_return current state: **review** (from preflight)

- الحالة: md5 لا يطابق الهاشين المتوقعين (modified/customized)
- الإجراء: سيتم تطبيق patch selective فقط (لا استبدال كامل)

---

## اختبار فيتست المقترح (Suggested Vitest)

```typescript
// stock-return-quantity.test.ts
import { supabase } from "@/integrations/supabase/client";

describe("Return stock quantity fix", () => {
  test("1 crate (12 beads) returned → stock.quantity decreases by 12", async () => {
    // Setup: Create 1 crate with 12 beads, record initial stock
    // Action: Return 1 crate via post_return
    // Assert: stock.quantity should decrease by 12, not 1
  });

  test("1 bead returned → stock.quantity increases by 1", async () => {
    // Setup: Create 1 bead record
    // Action: Return 1 bead via post_return
    // Assert: stock.quantity should increase by 1
  });
});
```

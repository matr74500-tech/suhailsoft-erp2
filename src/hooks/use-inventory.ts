import { loadVisibleProducts } from "@/lib/visible-products";
import { catalogPages } from "@/lib/catalog-pages";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { branchScoped } from "@/lib/branch-scope";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";
import { InventoryContext } from "./inventory-context";
import { toast } from "sonner";
import { peekInventorySnapshot, saveInventorySnapshot } from "@/lib/offline/inventory-cache";
import { mergeSystemUnits } from "@/lib/product-units";

export type Product = Tables<"products">;
export type Warehouse = Tables<"warehouses">;
export type StockRow = Tables<"stock">;
export type Reorder = Tables<"reorder_requests">;
export type Category = Tables<"categories">;
export type Unit = Tables<"units">;
export type CustomField = Tables<"custom_fields">;
export type Settings = Tables<"app_settings">;
export type StockMin = Tables<"stock_minimums">;
export type ShelfStock = Tables<"shelf_stock">;
export type Currency = Tables<"currencies">;
export type ExchangeRate = Tables<"exchange_rates">;

const LIVE_TABLES = [
  "products",
  "stock",
  "reorder_requests",
  "warehouses",
  "categories",
  "units",
  "custom_fields",
  "app_settings",
  "stock_minimums",
  "shelf_stock",
  "currencies",
  "exchange_rates",
];

/** Loads all inventory data and keeps every screen live via realtime. */
export function useInventoryData(active: boolean) {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id;
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [reorders, setReorders] = useState<Reorder[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [fields, setFields] = useState<CustomField[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [minimums, setMinimums] = useState<StockMin[]>([]);
  const [shelfStock, setShelfStock] = useState<ShelfStock[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [cacheError, setCacheError] = useState<string | null>(null);
  const currencyErrorShown = useRef(false);
  const generation = useRef(0);
  const productImports = useRef(0);
  const scheduleRefresh = useRef<(() => void) | undefined>(undefined);

  const loadOnce = useCallback(async () => {
    if (!active || !userId || authLoading) return;
    const requestGeneration = generation.current;
    const isCurrent = () => generation.current === requestGeneration;
    const restoreSnapshot = async () => {
      const { snapshot, error } = await peekInventorySnapshot(userId);
      if (!isCurrent()) return false;
      if (error) setCacheError(error);
      if (!snapshot) return false;
      setCacheError(null);
      setProducts(snapshot.products);
      setWarehouses(snapshot.warehouses);
      setStock(snapshot.stock);
      setReorders(snapshot.reorders);
      setCategories(snapshot.categories);
      setUnits(snapshot.units);
      setFields(snapshot.fields);
      setSettings(snapshot.settings);
      setMinimums(snapshot.minimums);
      setShelfStock(snapshot.shelfStock);
      setCurrencies(snapshot.currencies);
      setExchangeRates(snapshot.exchangeRates);
      setLoading(false);
      return true;
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await restoreSnapshot();
      if (isCurrent()) setLoading(false);
      return;
    }
    const loadRemote = async () =>
      Promise.all([
        loadVisibleProducts(),
        branchScoped((apply) => apply(supabase.from("warehouses").select("*").order("created_at"))),
        catalogPages(
          (start, end) =>
            branchScoped((apply) =>
              apply(
                supabase
                  .from("stock")
                  .select("*", { count: "exact" })
                  .order("product_id")
                  .order("warehouse_id")
                  .range(start, end),
              ),
            ),
          (row) => `${row.product_id}:${row.warehouse_id}`,
        ),
        branchScoped((apply) =>
          apply(
            supabase.from("reorder_requests").select("*").order("created_at", { ascending: false }),
          ),
        ),
        supabase.from("categories").select("*").order("name"),
        supabase.from("units").select("*").order("created_at"),
        supabase.from("custom_fields").select("*").order("created_at"),
        supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("stock_minimums").select("*"),
        catalogPages(
          (start, end) =>
            supabase
              .from("shelf_stock")
              .select("*", { count: "exact" })
              .order("product_id")
              .order("warehouse_id")
              .order("shelf")
              .range(start, end),
          (row) => JSON.stringify([row.product_id, row.warehouse_id, row.shelf]),
        ),
        supabase.from("currencies").select("*").order("code"),
        supabase
          .from("exchange_rates")
          .select("*")
          .order("effective_at", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);
    let queryResults: Awaited<ReturnType<typeof loadRemote>>;
    try {
      queryResults = await loadRemote();
    } catch {
      if (isCurrent() && !(await restoreSnapshot()) && isCurrent()) {
        setLoading(false);
        toast.error("تعذر تحميل المخزون كاملاً. حدّث الصفحة قبل العمل.");
      }
      return;
    }
    if (!isCurrent()) return;
    const [p, w, s, r, c, u, f, st, mn, sh, cur, rates] = queryResults;
    const queryFailed = [p, w, s, r, c, u, f, st, mn, sh, cur, rates].some(
      (result) => result.error,
    );
    if (queryFailed && (await restoreSnapshot())) return;
    if (!isCurrent()) return;
    const currencyError = cur.error ?? rates.error;
    if (currencyError && !currencyErrorShown.current) {
      toast.error(`تعذر تحميل العملات وأسعار الصرف: ${currencyError.message}`);
      currencyErrorShown.current = true;
    } else if (!currencyError) {
      currencyErrorShown.current = false;
    }
    setProducts(p.data);
    setWarehouses(w.data ?? []);
    setStock(s.data ?? []);
    setReorders(r.data ?? []);
    setCategories(c.data ?? []);
    setUnits(u.data ?? []);
    setFields(f.data ?? []);
    setSettings(st.data ?? null);
    setMinimums(mn.data ?? []);
    setShelfStock(sh.data ?? []);
    setCurrencies(cur.data ?? []);
    setExchangeRates(rates.data ?? []);
    setLoading(false);
    if (!queryFailed) {
      await saveInventorySnapshot(userId, {
        products: p.data,
        warehouses: w.data ?? [],
        stock: s.data ?? [],
        reorders: r.data ?? [],
        categories: c.data ?? [],
        units: u.data ?? [],
        fields: f.data ?? [],
        settings: st.data ?? null,
        minimums: mn.data ?? [],
        shelfStock: sh.data ?? [],
        currencies: cur.data ?? [],
        exchangeRates: rates.data ?? [],
        savedAt: Date.now(),
      });
    }
  }, [userId, authLoading, active]);

  // Coalesce bursts of realtime events while retaining one final refresh after a write.
  const load = useMemo(() => {
    let inFlight: Promise<void> | undefined;
    let pending = false;
    return () => {
      if (inFlight) {
        pending = true;
        return inFlight;
      }
      const requestGeneration = generation.current;
      inFlight = (async () => {
        do {
          pending = false;
          await loadOnce();
        } while (pending && generation.current === requestGeneration);
      })().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    };
  }, [loadOnce]);

  const beginProductImport = useCallback(() => {
    const importGeneration = generation.current;
    productImports.current++;
    return () => {
      if (importGeneration !== generation.current) return;
      if (--productImports.current === 0) scheduleRefresh.current?.();
    };
  }, []);

  useEffect(() => {
    if (!active || !userId || authLoading) return;
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const debounced = () => {
      clearTimeout(t);
      t = setTimeout(load, 250);
    };
    scheduleRefresh.current = debounced;
    let channel = supabase.channel(`inventory-${Math.random().toString(36).slice(2)}`);
    for (const table of LIVE_TABLES)
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        if (table !== "products" || productImports.current === 0) debounced();
      });
    for (const table of ["employee_permissions", "user_roles"])
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` },
        debounced,
      );
    let subscribed = false;
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        if (subscribed) debounced();
        subscribed = true;
      }
    });
    const onOnline = () => debounced();
    window.addEventListener("online", onOnline);
    const activeGeneration = generation;
    return () => {
      activeGeneration.current++;
      productImports.current = 0;
      scheduleRefresh.current = undefined;
      window.removeEventListener("online", onOnline);
      clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [load, active, userId, authLoading]);

  const qty = useMemo(() => {
    const m = new Map<string, number>();
    const tot = new Map<string, number>();
    for (const s of stock) {
      m.set(`${s.product_id}:${s.warehouse_id}`, Number(s.quantity));
      tot.set(s.product_id, (tot.get(s.product_id) ?? 0) + Number(s.quantity));
    }
    return (productId: string, warehouseId?: string) =>
      warehouseId ? (m.get(`${productId}:${warehouseId}`) ?? 0) : (tot.get(productId) ?? 0);
  }, [stock]);

  const categoryName = useCallback(
    (id: string | null) => categories.find((c) => c.id === id)?.name ?? "",
    [categories],
  );

  const mergedUnits = useMemo(() => mergeSystemUnits(units) as Unit[], [units]);

  return {
    products,
    warehouses,
    stock,
    reorders,
    categories,
    units: mergedUnits,
    fields,
    settings,
    minimums,
    shelfStock,
    currencies,
    exchangeRates,
    loading,
    cacheError,
    qty,
    categoryName,
    reload: load,
    beginProductImport,
  };
}

/** Consumers share one permission-scoped subscription and dataset per session. */
export function useInventory() {
  const context = useContext(InventoryContext);
  if (!context) throw new Error("useInventory requires InventoryProvider");
  const { activate, inventory } = context;
  useEffect(() => {
    activate();
  }, [activate]);
  return inventory;
}

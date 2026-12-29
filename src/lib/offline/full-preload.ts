import { supabase } from "@/integrations/supabase/client";
import { catalogPages } from "@/lib/catalog-pages";
import { fetchBranches } from "@/lib/branches";
import { pageForPath } from "@/lib/permissions";
import { ADMIN_ONLY } from "@/components/app-navigation";
import { OFFLINE_ENTRY_POINTS, warmOfflineShellsNow } from "@/lib/pwa-register";
import { writeOfflineSnapshot } from "@/lib/offline/page-cache";

export const PRELOAD_VERSION = "v1";
export const OFFLINE_PRELOAD_EVENT = "erp:offline-preload-request";

export interface PreloadStatus {
  version: string;
  completedAt: number;
  routesCount: number;
  shellsCount: number;
  snapshotsCount: number;
}

export interface PreloadProgress {
  phase: "routes" | "shells" | "data";
  label: string;
  done: number;
  total: number;
}

export function preloadStatusKey(userId: string): string {
  return `erp.offline-preload.${PRELOAD_VERSION}.${userId}`;
}

export function readPreloadStatus(userId: string | null | undefined): PreloadStatus | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(preloadStatusKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PreloadStatus>;
    if (parsed.version !== PRELOAD_VERSION || typeof parsed.completedAt !== "number") return null;
    return {
      version: parsed.version,
      completedAt: parsed.completedAt,
      routesCount: Number(parsed.routesCount ?? 0),
      shellsCount: Number(parsed.shellsCount ?? 0),
      snapshotsCount: Number(parsed.snapshotsCount ?? 0),
    };
  } catch {
    return null;
  }
}

export function hasCompletedPreload(userId: string | null | undefined): boolean {
  return readPreloadStatus(userId) !== null;
}

export function markPreloadCompleted(
  userId: string,
  stats: Pick<PreloadStatus, "routesCount" | "shellsCount" | "snapshotsCount">,
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PreloadStatus = {
      version: PRELOAD_VERSION,
      completedAt: Date.now(),
      ...stats,
    };
    localStorage.setItem(preloadStatusKey(userId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors.
  }
}

export function clearPreloadMarker(userId: string | null | undefined): void {
  if (!userId || typeof window === "undefined") return;
  try {
    localStorage.removeItem(preloadStatusKey(userId));
  } catch {
    // Ignore storage errors.
  }
}

/** Filters app paths down to unique route pathnames the signed-in user is permitted to open. */
export function resolvePreloadPaths(
  entryPoints: readonly string[],
  canPage: (key: string) => boolean,
  isAdmin: boolean,
): string[] {
  const unique = new Set<string>();
  for (const rawPath of entryPoints) {
    const pathname = rawPath.split("?")[0] || "/";
    if (pathname === "/login") continue;
    if (pathname.startsWith("/sections/")) {
      unique.add(pathname);
      continue;
    }
    if (ADMIN_ONLY.includes(pathname) && !isAdmin) continue;
    if (!canPage(pageForPath(pathname))) continue;
    unique.add(pathname);
  }
  return [...unique];
}

export function requestOfflinePreload(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OFFLINE_PRELOAD_EVENT));
}

type RouterPreloader = {
  preloadRoute: (opts: { to: string }) => Promise<unknown>;
};

let activePreloadPromise: Promise<PreloadStatus | null> | null = null;

async function preloadSnapshotsForUser(
  userId: string,
  canPage: (key: string) => boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const tasks: Array<() => Promise<boolean>> = [];

  tasks.push(async () => {
    await fetchBranches({ quietIfUnavailable: true });
    return true;
  });

  tasks.push(async () => {
    const { data, error } = await supabase
      .from("app_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return false;
    await writeOfflineSnapshot(userId, "settings-establishment", data);
    return true;
  });

  tasks.push(async () => {
    const { data, error } = await supabase
      .from("ui_theme_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return false;
    await writeOfflineSnapshot(userId, "ui-theme-settings", data);
    return true;
  });

  tasks.push(async () => {
    const { data, error } = await supabase
      .from("system_timezone")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error || !data) return false;
    await writeOfflineSnapshot(userId, "system-timezone", data);
    return true;
  });

  tasks.push(async () => {
    const { data, error } = await supabase
      .from("share_settings")
      .select("*")
      .order("document_type");
    if (error || !data) return false;
    await writeOfflineSnapshot(userId, "share-settings", data);
    return true;
  });

  if (canPage("wallets") || canPage("cash")) {
    tasks.push(async () => {
      const { data, error } = await supabase.from("wallets_with_balance").select("*").order("name");
      if (error || !data) return false;
      const valid = data.filter((w) => Boolean(w.id) && Boolean(w.name) && Boolean(w.account_id));
      await writeOfflineSnapshot(userId, "wallets-list", valid);
      return true;
    });
  }

  if (canPage("accounting") || canPage("account_statements") || canPage("customers")) {
    tasks.push(async () => {
      const { data } = await catalogPages(
        (from, to) =>
          supabase
            .from("customers")
            .select("id,name", { count: "exact" })
            .order("name")
            .order("id")
            .range(from, to),
        (row) => row.id,
      );
      await writeOfflineSnapshot(userId, "accounting-statement-customers", data);
      return true;
    });
  }

  if (canPage("accounting")) {
    tasks.push(async () => {
      const { data, error } = await supabase.from("accounts").select("*").order("code");
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-accounts", data);
      await writeOfflineSnapshot(
        userId,
        "accounting-accounts-lookup",
        data.map((a) => ({ id: a.id, code: a.code, name_ar: a.name_ar, is_group: a.is_group })),
      );
      await writeOfflineSnapshot(
        userId,
        "accounting-posting-accounts",
        data
          .filter((a) => !a.is_group)
          .map((a) => ({
            id: a.id,
            code: a.code,
            name_ar: a.name_ar,
            is_group: a.is_group,
            is_active: a.is_active,
          })),
      );
      return true;
    });

    tasks.push(async () => {
      const { data, error } = await supabase
        .from("journal_entries")
        .select("id,entry_number,entry_date,description,status,total_debit_base,total_credit_base")
        .eq("entry_type", "manual")
        .order("created_at", { ascending: false })
        .limit(15);
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-recent-manual-journals", data);
      return true;
    });

    tasks.push(async () => {
      const [ratesRes, curRes] = await Promise.all([
        supabase.from("exchange_rates").select("*").order("rate_date", { ascending: false }),
        supabase.from("currencies").select("code,name_ar:name"),
      ]);
      if (ratesRes.error && curRes.error) return false;
      await writeOfflineSnapshot(userId, "accounting-exchange-rates", {
        rates: ratesRes.data ?? [],
        currencies: curRes.data ?? [],
      });
      return true;
    });

    tasks.push(async () => {
      const { data, error } = await supabase.from("cost_centers").select("*").order("code");
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-cost-centers", data);
      return true;
    });

    tasks.push(async () => {
      const { data, error } = await supabase.from("projects").select("*").order("code");
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-projects", data);
      return true;
    });

    tasks.push(async () => {
      const [bankRes, cashRes] = await Promise.all([
        supabase
          .from("accounts")
          .select("id,code,name_ar")
          .eq("account_type", "asset")
          .ilike("sub_type", "%bank%"),
        supabase
          .from("accounts")
          .select("id,code,name_ar")
          .eq("account_type", "asset")
          .ilike("sub_type", "%cash%"),
      ]);
      if (bankRes.error && cashRes.error) return false;
      await writeOfflineSnapshot(userId, "accounting-bank-accounts", [
        ...(bankRes.data ?? []),
        ...(cashRes.data ?? []),
      ]);
      return true;
    });

    tasks.push(async () => {
      const { data, error } = await supabase
        .from("reconciliation_runs")
        .select("*")
        .order("run_at", { ascending: false })
        .limit(30);
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-reconciliation-runs", data);
      return true;
    });

    tasks.push(async () => {
      const { data, error } = await supabase
        .from("fiscal_years")
        .select("*")
        .order("start_date", { ascending: false });
      if (error || !data) return false;
      await writeOfflineSnapshot(userId, "accounting-vat-fiscal-years", data);
      await writeOfflineSnapshot(userId, "accounting-bva-years", data);
      return true;
    });
  }

  let saved = 0;
  let done = 0;
  for (let i = 0; i < tasks.length && navigator.onLine; i += 3) {
    const batch = tasks.slice(i, i + 3);
    const results = await Promise.allSettled(batch.map((run) => run()));
    for (const r of results) {
      if (r.status === "fulfilled" && r.value) saved += 1;
    }
    done += batch.length;
    onProgress?.(Math.min(done, tasks.length), tasks.length);
  }
  return saved;
}

/**
 * Preloads all permitted route JS chunks, HTML shells, and core per-user offline data snapshots
 * once on first login (or when explicitly refreshed) so unvisited pages open immediately offline.
 */
export function runFullOfflinePreload(opts: {
  userId: string;
  router: RouterPreloader;
  canPage: (key: string) => boolean;
  isAdmin: boolean;
  force?: boolean;
  onProgress?: (progress: PreloadProgress) => void;
}): Promise<PreloadStatus | null> {
  if (typeof window === "undefined" || !opts.userId || !navigator.onLine) {
    return Promise.resolve(null);
  }
  if (!opts.force && hasCompletedPreload(opts.userId)) {
    return Promise.resolve(readPreloadStatus(opts.userId));
  }
  if (activePreloadPromise) return activePreloadPromise;

  activePreloadPromise = (async () => {
    const routePaths = resolvePreloadPaths(OFFLINE_ENTRY_POINTS, opts.canPage, opts.isAdmin);
    let routesLoaded = 0;

    // Phase 1: Preload all permitted route JS modules into browser memory & SW cache.
    for (let i = 0; i < routePaths.length && navigator.onLine; i += 4) {
      const batch = routePaths.slice(i, i + 4);
      const results = await Promise.allSettled(batch.map((to) => opts.router.preloadRoute({ to })));
      routesLoaded += results.filter((r) => r.status === "fulfilled").length;
      opts.onProgress?.({
        phase: "routes",
        label: "جارٍ تحميل شاشات التطبيق للعمل دون اتصال…",
        done: Math.min(i + batch.length, routePaths.length),
        total: routePaths.length,
      });
    }

    if (!navigator.onLine) return null;

    // Phase 2: Warm HTML navigation shells inside the shared Workbox cache bucket.
    const shellResult = await warmOfflineShellsNow({
      force: Boolean(opts.force),
      onProgress: (done, total) => {
        opts.onProgress?.({
          phase: "shells",
          label: "جارٍ حفظ الصفحات للفتح السريع دون إنترنت…",
          done,
          total,
        });
      },
    });

    if (!navigator.onLine) return null;

    // Phase 3: Warm per-user offline data snapshots (permission-scoped).
    const snapshotsCount = await preloadSnapshotsForUser(opts.userId, opts.canPage, (done, total) =>
      opts.onProgress?.({
        phase: "data",
        label: "جارٍ حفظ البيانات الأساسية للعمل دون اتصال…",
        done,
        total,
      }),
    );

    if (!navigator.onLine) return null;

    const status: PreloadStatus = {
      version: PRELOAD_VERSION,
      completedAt: Date.now(),
      routesCount: routesLoaded,
      shellsCount: shellResult.cached,
      snapshotsCount,
    };
    markPreloadCompleted(opts.userId, status);
    return status;
  })().finally(() => {
    activePreloadPromise = null;
  });

  return activePreloadPromise;
}

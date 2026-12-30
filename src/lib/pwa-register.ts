const APP_SW_PATH = "/sw.js";
// Fetch fresh bytes instead of reusing any truncated script from a prior deployment.
const APP_SW_URL = `${APP_SW_PATH}?v=2`;
const PROJECT_ID = "6a184124-d197-4ae0-96e1-bcbd6404ef7e";
export const OFFLINE_SHELL_CACHE = "erp-page-shells-v1";

export const OFFLINE_ENTRY_POINTS = [
  "/",
  "/dashboard",
  "/inventory",
  "/admin/inventory",
  "/sales",
  "/sales?view=pos",
  "/sales?view=invoice",
  "/sales/quick?view=pos",
  "/sales/pos?view=pos",
  "/sales/pos",
  "/sales/quick",
  "/sales/invoice?view=invoice",
  "/sales/invoice?view=pos",
  "/sales/invoice",
  "/sales/returns",
  "/sales/orders",
  "/sales/quotations",
  "/sales/delivery",
  "/sales/customers",
  "/sales/reports",
  "/sales/services",
  "/purchases",
  "/purchase_orders",
  "/stocktake",
  "/transfers",
  "/movements",
  "/reorders",
  "/alerts",
  "/notifications",
  "/customers",
  "/suppliers",
  "/supplier-returns",
  "/returns",
  "/catalog",
  "/prices",
  "/labels",
  "/barcode_labels",
  "/cash",
  "/expenses",
  "/wallets",
  "/sales_reps",
  "/loyalty",
  "/branches",
  "/reports",
  "/account_statements",
  "/documents_review",
  "/activity_log",
  "/profile",
  "/home_shortcuts",
  "/settings",
  "/settings_sales",
  "/settings_establishment",
  "/settings/email-sms-notifications",
  "/settings/whatsapp-notifications",
  "/settings/sync-center",
  "/sales_settings",
  "/scanner_settings",
  "/share_settings",
  "/system_timezone",
  "/ui_theme",
  "/assistant",
  "/backup",
  "/cleanup",
  "/users",
  "/sections/sales",
  "/sections/purchases",
  "/sections/inventory",
  "/sections/finance",
  "/sections/accounting",
  "/sections/reports",
  "/sections/settings",
  "/accounting",
  "/accounting/dashboard",
  "/accounting/accounts",
  "/accounting/journal-entry",
  "/accounting/recurring-journals",
  "/accounting/general-ledger",
  "/accounting/trial-balance",
  "/accounting/income-statement",
  "/accounting/balance-sheet",
  "/accounting/cash-flow",
  "/accounting/aging",
  "/accounting/customer-statement",
  "/accounting/bank-reconciliation",
  "/accounting/reconciliation",
  "/accounting/exchange-rates",
  "/accounting/fx-revaluation",
  "/accounting/fixed-assets",
  "/accounting/cost-centers",
  "/accounting/projects",
  "/accounting/budgets",
  "/accounting/budget-vs-actual",
  "/accounting/period-locks",
  "/accounting/tax-codes",
  "/accounting/vat-report",
  "/accounting/vat-return",
  "/accounting/audit-log",
];

function isLovablePreview(hostname: string): boolean {
  const previewLabel = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
  const previewDomain = /\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(hostname);
  if (previewDomain && previewLabel.test(hostname.split(".")[0] ?? "")) return true;

  return [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some(
    (suffix) => hostname === `project--${PROJECT_ID}-dev${suffix}`,
  );
}

function shouldRefuseRegistration(): boolean {
  if (!import.meta.env.PROD) return true;
  if (window.self !== window.top) return true;
  const hostname = window.location.hostname.toLowerCase();
  if (isLovablePreview(hostname)) return true;
  if (
    hostname === "lovableproject.com" ||
    hostname.endsWith(".lovableproject.com") ||
    hostname === "lovableproject-dev.com" ||
    hostname.endsWith(".lovableproject-dev.com") ||
    hostname === "beta.lovable.dev" ||
    hostname.endsWith(".beta.lovable.dev")
  ) {
    return true;
  }
  return new URLSearchParams(window.location.search).get("sw") === "off";
}

async function unregisterAppWorkers(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) => {
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (!worker) return false;
        const url = new URL(worker.scriptURL);
        return url.origin === window.location.origin && url.pathname === APP_SW_PATH;
      })
      .map((registration) => registration.unregister()),
  );
}

async function warmOfflineShells(
  cache: Cache,
  options?: { force?: boolean; onProgress?: (done: number, total: number) => void },
): Promise<{ cached: number; total: number }> {
  const paths = [...OFFLINE_ENTRY_POINTS];
  const { pathname, search } = window.location;
  if (
    pathname !== "/login" &&
    !pathname.startsWith("/~oauth") &&
    !new URLSearchParams(search).has("code")
  ) {
    paths.push(pathname + search);
  }
  const uniquePaths = [...new Set(paths)];
  if (!navigator.onLine) return { cached: 0, total: uniquePaths.length };
  let done = 0;
  let cached = 0;
  // Batch in small groups to leave bandwidth for login and live data requests.
  for (let offset = 0; offset < uniquePaths.length && navigator.onLine; offset += 4) {
    const batch = uniquePaths.slice(offset, offset + 4);
    await Promise.allSettled(
      batch.map(async (path) => {
        if (!options?.force && (await cache.match(path))) {
          cached += 1;
          return;
        }
        const response = await fetch(path, { redirect: "error" });
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
          await cache.put(path, response);
          cached += 1;
        }
      }),
    );
    done += batch.length;
    options?.onProgress?.(Math.min(done, uniquePaths.length), uniquePaths.length);
  }
  return { cached, total: uniquePaths.length };
}

/** Warms all public HTML page shells into the shared service-worker cache on demand (e.g. first login). */
export async function warmOfflineShellsNow(options?: {
  force?: boolean;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ cached: number; total: number }> {
  if (typeof window === "undefined" || !("caches" in window) || !navigator.onLine) {
    return { cached: 0, total: OFFLINE_ENTRY_POINTS.length };
  }
  if (shouldRefuseRegistration()) {
    return { cached: 0, total: OFFLINE_ENTRY_POINTS.length };
  }
  try {
    const cache = await caches.open(OFFLINE_SHELL_CACHE);
    return await warmOfflineShells(cache, options);
  } catch {
    return { cached: 0, total: OFFLINE_ENTRY_POINTS.length };
  }
}

async function registerAppWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register(APP_SW_URL, {
    scope: "/",
    updateViaCache: "none",
  });
  const cache = await caches.open(OFFLINE_SHELL_CACHE);
  window.addEventListener("online", () => {
    void warmOfflineShells(cache).catch(() => undefined);
  });
  await warmOfflineShells(cache);
}

/** The app's only service-worker registrar. Preview, development and iframe contexts stay offline-disabled. */
export function registerServiceWorker(): void {
  if (typeof window === "undefined") return;
  const register = () => {
    if (shouldRefuseRegistration()) {
      void unregisterAppWorkers().catch(() => undefined);
      return;
    }
    void registerAppWorker().catch((error) => {
      console.error("Offline support could not be enabled", error);
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

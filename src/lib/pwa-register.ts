const APP_SW_PATH = "/sw.js";
// Fetch fresh bytes instead of reusing any truncated script from a prior deployment.
const APP_SW_URL = `${APP_SW_PATH}?v=2`;
const PROJECT_ID = "6a184124-d197-4ae0-96e1-bcbd6404ef7e";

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

async function registerAppWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.register(APP_SW_URL, {
    scope: "/",
    updateViaCache: "none",
  });
  const runtimeCacheName = `workbox-runtime-${registration.scope}`;
  const cache = await caches.open(runtimeCacheName);
  if (!navigator.onLine) return;
  // Warm the public route shells for the screens needed on a cold offline start.
  const paths = ["/", "/inventory", "/sales/quick?view=pos"];
  const current = window.location.pathname;
  if (current !== "/login" && !current.startsWith("/~oauth")) paths.push(current);
  await Promise.all(
    [...new Set(paths)].map(async (path) => {
      if (await cache.match(path)) return;
      const response = await fetch(path, { redirect: "error" });
      if (response.ok && response.headers.get("content-type")?.includes("text/html"))
        await cache.put(path, response);
    }),
  );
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

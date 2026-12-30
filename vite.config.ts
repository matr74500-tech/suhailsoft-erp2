// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const RGB_COMPAT_TOKENS = new Set([
  "--accent",
  "--accent-foreground",
  "--background",
  "--border",
  "--card",
  "--card-foreground",
  "--danger-soft",
  "--destructive",
  "--destructive-foreground",
  "--foreground",
  "--gold",
  "--gold-foreground",
  "--gold-soft",
  "--hero",
  "--hero-foreground",
  "--hero-muted",
  "--info",
  "--info-soft",
  "--input",
  "--muted",
  "--muted-foreground",
  "--popover",
  "--popover-foreground",
  "--primary",
  "--primary-foreground",
  "--ring",
  "--secondary",
  "--secondary-foreground",
  "--sidebar-border",
  "--sidebar-foreground",
  "--success",
  "--success-foreground",
  "--success-soft",
  "--warning",
  "--warning-foreground",
  "--warning-soft",
]);

const COLOR_MIX_FALLBACK_RE =
  /([^{}@;]+)\{\s*([a-z-]+)\s*:\s*var\((--[a-z0-9-]+)\)\s*;?\s*\}(\s*@supports\s*\(\s*color:\s*color-mix\([^)]*\)\s*\)\s*\{\s*([^{}@;]+)\{\s*([a-z-]+)\s*:\s*color-mix\(\s*in\s+oklab\s*,\s*var\((--[a-z0-9-]+)\)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)\s*;?\s*\}\s*\})/g;

function legacyColorMixCompatPlugin(): Plugin {
  return {
    name: "legacy-color-mix-compat",
    transform(code, id) {
      if (!/\.css(?:\?|$)/.test(id) || /[?&](?:url|raw)\b/.test(id)) return;
      let next = code.replace(
        COLOR_MIX_FALLBACK_RE,
        (match, s1, p1, t1, supportsBlock, s2, p2, t2, pct) => {
          if (p1 !== p2 || t1 !== t2 || !RGB_COMPAT_TOKENS.has(t1)) {
            return match;
          }
          const sel1 = s1.trim();
          const sel2 = s2.trim();
          const alpha = Number((Number(pct) / 100).toFixed(4));
          if (sel1 === sel2) {
            return `${s1}{${p1}:rgba(var(${t1}-rgb),${alpha})}${supportsBlock}`;
          }
          const parts = sel1.split(",").map((part: string) => part.trim());
          if (parts.includes(sel2)) {
            return `${s1}{${p1}:var(${t1})}${sel2}{${p1}:rgba(var(${t1}-rgb),${alpha})}${supportsBlock}`;
          }
          return match;
        },
      );
      next = next.replace(/(--tw-gradient-position:\s*[^;{}]+?)\s+in\s+oklab\b/g, "$1");
      return next === code ? null : { code: next, map: null };
    },
  };
}

const pwaOutDir =
  process.env["LOVABLE_NITRO_PRESET"] === "cloudflare-module"
    ? ".output/public"
    : ".vercel/output/static";

export default defineConfig({
  nitro: {
    preset: "vercel",
  },
  vite: {
    css: {
      transformer: "lightningcss",
      lightningcss: {
        targets: {
          chrome: 95 << 16,
          edge: 95 << 16,
          firefox: 95 << 16,
          safari: 15 << 16,
        },
      },
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      warmup: {
        clientFiles: ["./src/client.tsx", "./src/routes/__root.tsx", "./src/routes/login.tsx"],
      },
    },
    optimizeDeps: {
      entries: ["src/client.tsx", "src/routes/**/*.tsx"],
      include: [
        "@radix-ui/react-accordion",
        "@radix-ui/react-alert-dialog",
        "@radix-ui/react-aspect-ratio",
        "@radix-ui/react-avatar",
        "@radix-ui/react-checkbox",
        "@radix-ui/react-collapsible",
        "@radix-ui/react-context-menu",
        "@radix-ui/react-dialog",
        "@radix-ui/react-dropdown-menu",
        "@radix-ui/react-hover-card",
        "@radix-ui/react-label",
        "@radix-ui/react-menubar",
        "@radix-ui/react-navigation-menu",
        "@radix-ui/react-popover",
        "@radix-ui/react-progress",
        "@radix-ui/react-radio-group",
        "@radix-ui/react-scroll-area",
        "@radix-ui/react-select",
        "@radix-ui/react-separator",
        "@radix-ui/react-slider",
        "@radix-ui/react-slot",
        "@radix-ui/react-switch",
        "@radix-ui/react-tabs",
        "@radix-ui/react-toggle",
        "@radix-ui/react-toggle-group",
        "@radix-ui/react-tooltip",
        "@supabase/supabase-js",
        "@tanstack/react-query",
        "class-variance-authority",
        "clsx",
        "cmdk",
        "date-fns",
        "embla-carousel-react",
        "html2canvas",
        "html5-qrcode",
        "input-otp",
        "jsbarcode",
        "jspdf",
        "lucide-react",
        "react-day-picker",
        "react-hook-form",
        "react-resizable-panels",
        "recharts",
        "sonner",
        "tailwind-merge",
        "vaul",
        "xlsx",
        "zod",
      ],
    },
    plugins: [
      legacyColorMixCompatPlugin(),
      ...VitePWA({
        strategies: "generateSW",
        registerType: "autoUpdate",
        injectRegister: null,
        devOptions: { enabled: false },
        base: "/",
        scope: "/",
        filename: "sw.js",
        outDir: pwaOutDir,
        workbox: {
          inlineWorkboxRuntime: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ["**/*.{js,mjs,css,ico,html,png,svg,webp,woff2,ttf}"],
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: ({ request, url }) =>
                request.mode === "navigate" &&
                url.origin === globalThis.location.origin &&
                !url.pathname.startsWith("/~oauth") &&
                url.pathname !== "/login" &&
                !url.searchParams.has("code"),
              handler: "NetworkFirst",
              options: {
                cacheName: "erp-page-shells-v1",
                networkTimeoutSeconds: 3,
                cacheableResponse: { statuses: [200] },
                precacheFallback: { fallbackURL: "/offline.html" },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === globalThis.location.origin &&
                url.pathname.startsWith("/assets/") &&
                /-[\w-]+\.[a-z0-9]+$/i.test(url.pathname),
              handler: "CacheFirst",
            },
            {
              urlPattern: /^https:\/\/fonts\.(?:gstatic|googleapis)\.com\//,
              handler: "StaleWhileRevalidate",
              options: { cacheName: "google-fonts" },
            },
          ],
        },
        manifest: {
          id: "/",
          lang: "ar",
          dir: "rtl",
          name: "Smart Inventory ERP",
          short_name: "Smart Inv",
          description: "نظام إدارة المخزون ونقاط البيع",
          categories: ["business", "finance", "productivity"],
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "any",
          background_color: "#eef4fb",
          theme_color: "#0057a8",
          icons: [
            { src: "/favicon.ico", sizes: "any", type: "image/x-icon", purpose: "any" },
            { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            {
              src: "/pwa-maskable-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
      }).map((plugin) => ({
        ...plugin,
        // Nitro records each static file's size before its server build. Regenerating
        // sw.js in that build can make the server truncate the newer file.
        applyToEnvironment: (env: { name: string }) => env.name === "client",
      })),
    ],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    client: { entry: "client" },
  },
});

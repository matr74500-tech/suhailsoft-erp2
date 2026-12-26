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
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  vite: {
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    plugins: [
      ...VitePWA({
        strategies: "generateSW",
        registerType: "autoUpdate",
        injectRegister: null,
        devOptions: { enabled: false },
        base: "/",
        scope: "/",
        filename: "sw.js",
        outDir: ".output/public",
        workbox: {
          inlineWorkboxRuntime: true,
          globPatterns: ["**/*.{js,css,ico,html,png,svg,webp,woff2,ttf}"],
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
          background_color: "#f8fafc",
          theme_color: "#0f172a",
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

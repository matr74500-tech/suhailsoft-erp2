import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import "../styles.css";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { InventoryProvider } from "@/hooks/inventory-provider";
import { AuthProvider } from "@/lib/auth";
import { registerServiceWorker } from "@/lib/pwa-register";
import { initOfflineSync } from "@/lib/offline/sync-manager";
import { Toaster } from "@/components/ui/sonner";
import { useUiTheme } from "@/hooks/use-ui-theme";
import { I18nProvider } from "@/lib/i18n-provider";
import { SystemTimezoneBootstrap } from "@/lib/dates";
import { BROWSER_THEME_COLORS, THEME_BOOTSTRAP_SCRIPT } from "@/lib/appearance-prefs";
import { OfflinePreloadManager } from "@/components/OfflinePreloadManager";

function NotFoundComponent() {
  return (
    <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">الصفحة غير موجودة</h2>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">تعذر تحميل الصفحة</h1>
        {error instanceof Error && error.message ? (
          <p dir="ltr" className="mt-3 break-words text-xs text-muted-foreground">
            {error.message}
          </p>
        ) : null}
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            إعادة المحاولة
          </button>
          <a href="/" className="rounded-md border border-input px-4 py-2 text-sm">
            الرئيسية
          </a>
        </div>
      </div>
    </div>
  );
}

const stylesheetHref = import.meta.env.DEV ? `${appCss}?direct` : appCss;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "نظام المخزون الذكي | نقاط البيع وإدارة المخزون" },
      { name: "description", content: "نظام نقاط البيع وإدارة المخزون والجرد والتوريد." },
      { name: "author", content: "نظام المخزون الذكي" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "color-scheme", content: "light dark" },
      {
        name: "theme-color",
        content: BROWSER_THEME_COLORS.light,
        media: "(prefers-color-scheme: light)",
      },
      {
        name: "theme-color",
        content: BROWSER_THEME_COLORS.dark,
        media: "(prefers-color-scheme: dark)",
      },
      { name: "format-detection", content: "telephone=no" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Smart Inv" },
    ],
    links: [
      { rel: "stylesheet", href: stylesheetHref },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ...(import.meta.env.PROD ? [{ rel: "manifest", href: "/manifest.webmanifest" }] : []),
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    registerServiceWorker();
    initOfflineSync();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LocalizedWorkspace>
          <InventoryProvider>
            <SystemTimezoneBootstrap />
            <OfflinePreloadManager />
            <Outlet />
            <Toaster position="top-center" richColors />
          </InventoryProvider>
        </LocalizedWorkspace>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function LocalizedWorkspace({ children }: { children: ReactNode }) {
  const { setting } = useUiTheme();
  const language = setting?.language === "en" ? "en" : "ar";
  return (
    <I18nProvider
      initialLanguage={language}
      initialDir={setting ? (setting.rtl_layout ? "rtl" : "ltr") : "rtl"}
    >
      {children}
    </I18nProvider>
  );
}

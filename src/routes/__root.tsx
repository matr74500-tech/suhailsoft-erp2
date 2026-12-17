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

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { InventoryProvider } from "@/hooks/inventory-provider";
import { AuthProvider } from "@/lib/auth";
import { registerServiceWorker } from "@/lib/pwa-register";
import { Toaster } from "@/components/ui/sonner";
import { useUiTheme } from "@/hooks/use-ui-theme";
import { I18nProvider, useLanguage, getMessage } from "@/lib/i18n";

function NotFoundComponent() {
  const { dir } = useLanguage();
  return (
    <div dir={dir} className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{getMessage(
          "ar",
          "page.notFound"
        )}</h2>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {getMessage("ar", "common.backToHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const { dir } = useLanguage();
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div dir={dir} className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">
          {getMessage("ar", "common.errorLoading")}
        </h1>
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
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {getMessage("ar", "common.tryAgain")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Root() {
  const { dir } = useLanguage();
  const { theme } = useUiTheme();

  useEffect(() => {
    document.documentElement.lang = theme?.language || "ar";
    document.documentElement.dir = theme?.rtl_layout ? "rtl" : "ltr";
  }, [theme]);

  return (
    <QueryClientProvider
      queryClient={{ queries: { refetchInterval: false } }}
    >
      <I18nProvider>
        <html lang={dir === "rtl" ? "ar" : "en"} dir={dir}>
          <HeadContent />
          <Scripts />
          <Outlet />
        </html>
      </I18nProvider>
    </QueryClientProvider>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
  notFoundComponent: NotFoundComponent,
});

export default Root;
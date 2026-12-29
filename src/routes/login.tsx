import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { User, Lock, Loader2, LogIn, Package } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { loginIdentifierToEmail } from "@/lib/arabic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTranslation } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeDensityCustomizer } from "@/components/ThemeDensityCustomizer";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "تسجيل الدخول | نظام المخزون الذكي" },
      {
        name: "description",
        content: "سجّل الدخول باسم المستخدم وكلمة المرور إلى نظام المخزون الذكي.",
      },
      { property: "og:title", content: "تسجيل الدخول | نظام المخزون الذكي" },
      { property: "og:description", content: "الدخول إلى نظام نقاط البيع وإدارة المخزون." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { t, dir } = useTranslation();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session) navigate({ to: "/" });
  }, [session, navigate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const identity = username.trim();
    const isEmail = identity.includes("@");
    const isValidIdentity = isEmail
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity)
      : /^[a-zA-Z0-9._-]{3,}$/.test(identity);
    if (!isValidIdentity) {
      toast.error(t("loginInvalidIdentity"));
      return;
    }
    setBusy(true);
    try {
      const email = isEmail ? identity.toLowerCase() : loginIdentifierToEmail(identity);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === "invalid_credentials") {
          toast.error(t("loginInvalidCredentials"));
        } else {
          toast.error(t("loginFailed") + ": " + error.message);
        }
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? t("loginServiceError") + ": " + error.message
          : t("loginServiceErrorGeneric"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div dir={dir} className="min-h-dvh overflow-x-clip bg-background lg:grid lg:grid-cols-2">
      <aside className="luxury-hero hidden flex-col justify-between p-12 text-hero-foreground lg:flex">
        <div className="flex items-center gap-3 font-display text-xl font-bold">
          <Package className="size-7 text-gold" aria-hidden="true" />
          <span>نظام المخزون الذكي</span>
        </div>

        <div className="max-w-md space-y-6">
          <div className="space-y-3">
            <h2 className="text-3xl font-bold leading-tight text-hero-foreground">
              إدارة متكاملة للمبيعات والمخزون والمحاسبة
            </h2>
            <p className="text-base leading-relaxed text-hero-muted">
              منصة عمل عربية مصمّمة لتسريع نقاط البيع اليومية وضبط الأرصدة بدقة عبر المستودعات
              والفروع.
            </p>
          </div>
          <ul className="space-y-3 border-t border-hero-foreground/15 pt-6 text-sm text-hero-muted">
            <li className="flex items-center gap-3">
              <span className="h-px w-4 shrink-0 bg-gold" aria-hidden="true" />
              <span>نقاط بيع سريعة مع دعم الباركود وتدرّج الأسعار</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="h-px w-4 shrink-0 bg-gold" aria-hidden="true" />
              <span>متابعة المخزون والجرد والتحويلات بين المستودعات</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="h-px w-4 shrink-0 bg-gold" aria-hidden="true" />
              <span>قيود محاسبية آلية وكشوفات حسابات وتقارير مالية</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="h-px w-4 shrink-0 bg-gold" aria-hidden="true" />
              <span>جاهزية للعمل دون اتصال مع مزامنة آمنة للعمليات</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-hero-muted/80">نظام المخزون الذكي</p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-3 sm:px-6 lg:justify-end lg:border-b-0 lg:bg-transparent">
          <div className="flex items-center gap-2.5 font-display font-bold text-primary lg:hidden">
            <Package className="size-6 shrink-0" aria-hidden="true" />
            <span className="truncate">نظام المخزون الذكي</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <LanguageSwitcher />
            <ThemeDensityCustomizer />
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 sm:py-12">
          <form
            onSubmit={submit}
            className="w-full max-w-md space-y-5 rounded-xl border border-border bg-card p-6 shadow-elevated sm:p-8"
          >
            <div className="space-y-1.5 border-b border-border pb-4">
              <h1 className="text-2xl font-bold sm:text-3xl">{t("login")}</h1>
              <p className="text-sm text-muted-foreground">{t("loginDesc")}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="u">{t("usernameOrEmail")}</Label>
              <div className="relative" dir="ltr">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="u"
                  dir="ltr"
                  className="h-11 pl-10 text-left"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="p">{t("password")}</Label>
              <div className="relative" dir="ltr">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="p"
                  type="password"
                  dir="ltr"
                  className="h-11 pl-10 text-left"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
              {t("loginButton")}
            </Button>
          </form>
        </main>
      </div>
    </div>
  );
}

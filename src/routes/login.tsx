import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { User, Lock, Loader2, LogIn, UserPlus, Package } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { loginIdentifierToEmail, usernameToEmail } from "@/lib/arabic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
  const { session } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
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
      toast.error(
        mode === "in"
          ? "أدخل اسم مستخدم صحيحًا أو بريدًا إلكترونيًا صحيحًا"
          : "اسم المستخدم يجب أن يكون 3 أحرف إنجليزية أو أرقام على الأقل",
      );
      return;
    }
    setBusy(true);
    try {
      const email = isEmail
        ? identity.toLowerCase()
        : mode === "in"
          ? loginIdentifierToEmail(identity)
          : usernameToEmail(identity);
      const { error } =
        mode === "in"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
              email,
              password,
              options: {
                data: { username: identity.toLowerCase() },
                emailRedirectTo: window.location.origin,
              },
            });
      if (error) {
        if (mode === "in" && error.code === "invalid_credentials") {
          toast.error("البريد الإلكتروني أو اسم المستخدم أو كلمة المرور غير صحيحة");
        } else {
          toast.error(`تعذر ${mode === "in" ? "تسجيل الدخول" : "إنشاء الحساب"}: ${error.message}`);
        }
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? `تعذر الاتصال بخدمة تسجيل الدخول: ${error.message}`
          : "تعذر الاتصال بخدمة تسجيل الدخول. تحقق من الإنترنت وحاول مجددًا.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div dir="rtl" className="min-h-dvh flex flex-col bg-background">
      <header className="border-b border-border bg-card px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-3 text-primary font-display font-bold">
          <Package className="size-7" aria-hidden="true" />
          <span>نظام المخزون الذكي</span>
        </div>
      </header>
      <div className="flex flex-1 items-center justify-center px-3 py-6 sm:px-6 sm:py-12">
        <form
          onSubmit={submit}
          className="w-full max-w-md space-y-4 rounded-xl border bg-card p-4 shadow-elevated sm:p-6"
        >
          <div className="space-y-1 border-b border-border pb-4">
            <h1 className="text-3xl font-bold">{mode === "in" ? "تسجيل الدخول" : "حساب جديد"}</h1>
            <p className="text-muted-foreground mt-1">أدخل اسم المستخدم وكلمة المرور</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="u">اسم المستخدم أو البريد الإلكتروني</Label>
            <div className="relative">
              <User className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                id="u"
                dir="ltr"
                className="pr-10 h-11 text-right"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="p">كلمة المرور</Label>
            <div className="relative">
              <Lock className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                id="p"
                type="password"
                dir="ltr"
                className="pr-10 h-11 text-right"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "in" ? (
              <LogIn className="size-4" />
            ) : (
              <UserPlus className="size-4" />
            )}
            {mode === "in" ? "دخول" : "إنشاء الحساب"}
          </Button>
          <Button
            variant="link"
            type="button"
            className="w-full"
            onClick={() => setMode(mode === "in" ? "up" : "in")}
          >
            {mode === "in" ? "ليس لديك حساب؟ أنشئ حساباً" : "لديك حساب؟ سجّل الدخول"}
          </Button>
        </form>
      </div>
    </div>
  );
}

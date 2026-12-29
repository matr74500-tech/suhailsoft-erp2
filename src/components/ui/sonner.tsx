import { useEffect, useState } from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ theme, dir, ...props }: ToasterProps) => {
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
  );
  const [resolvedDir, setResolvedDir] = useState<"rtl" | "ltr">(() =>
    typeof document !== "undefined" && document.documentElement.dir === "ltr" ? "ltr" : "rtl",
  );

  useEffect(() => {
    const sync = () => {
      setResolvedTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
      setResolvedDir(document.documentElement.dir === "ltr" ? "ltr" : "rtl");
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "dir"],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <Sonner
      theme={theme ?? resolvedTheme}
      dir={dir ?? resolvedDir}
      offset={{ top: "max(0.75rem, env(safe-area-inset-top))" }}
      mobileOffset={{
        top: "max(0.75rem, env(safe-area-inset-top))",
        left: "0.75rem",
        right: "0.75rem",
      }}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-card group-[.toaster]:text-card-foreground group-[.toaster]:border-border group-[.toaster]:shadow-elevated group-[.toaster]:max-w-full",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

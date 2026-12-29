import { useState } from "react";
import { type Language, useTranslation } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, Globe } from "lucide-react";

export function LanguageSwitcher() {
  const { language, setLanguage, dir, t } = useTranslation();
  const [open, setOpen] = useState(false);

  const options: { value: Language; label: string }[] = [
    { value: "ar", label: t("arabicLanguage") },
    { value: "en", label: t("englishLanguage") },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
          aria-label={t("language")}
          title={`${t("language")}: ${language === "ar" ? t("arabicLanguage") : t("englishLanguage")}`}
        >
          <Globe className="size-[18px]" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-40 p-1.5" dir={dir}>
        <div className="space-y-0.5">
          {options.map((opt) => {
            const active = language === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setLanguage(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors",
                  active
                    ? "bg-secondary font-bold text-primary"
                    : "font-medium text-foreground hover:bg-muted",
                )}
              >
                <span>{opt.label}</span>
                {active && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

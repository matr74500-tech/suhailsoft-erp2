import { type Language, useTranslation } from "@/lib/i18n";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Globe, Monitor } from "lucide-react";

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useTranslation();
  return (
    <Select value={language} onValueChange={(value) => setLanguage(value as Language)}>
      <SelectTrigger
        className="h-8 w-auto shrink-0 rounded-md border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-none sm:w-28"
        aria-label={t("language")}
      >
        <Globe className="size-3.5 shrink-0 text-muted-foreground" />
        <SelectValue placeholder={language === "ar" ? t("arabicLanguage") : t("englishLanguage")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ar">
          <Monitor className="size-4 shrink-0 me-2" />
          {t("arabicLanguage")}
        </SelectItem>
        <SelectItem value="en">
          <Monitor className="size-4 shrink-0 me-2" />
          {t("englishLanguage")}
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

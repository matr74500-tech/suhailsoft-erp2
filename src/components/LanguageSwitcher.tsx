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
      <SelectTrigger className="w-auto shrink-0 rounded-lg sm:w-32" aria-label={t("language")}>
        <Globe className="size-4 shrink-0" />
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

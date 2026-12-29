import { useRef, useState, type ChangeEvent } from "react";
import { Contact, FileUp, Search } from "lucide-react";
import { toast } from "sonner";
import {
  isContactPickerSupported,
  parseVCardContacts,
  pickPhoneContact,
  type PhoneContact,
} from "@/lib/contacts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ContactPickerButtonProps {
  onPick: (contact: PhoneContact) => void;
  label?: string;
  size?: "sm" | "icon";
  disabled?: boolean;
  className?: string;
  title?: string;
}

/**
 * زر اختيار رقم هاتف من جهات اتصال الجهاز مباشرة:
 * - يستخدم Contact Picker API على أندرويد كروم/إيدج.
 * - يوفر بديلاً عملياً عبر استيراد ملف جهات اتصال (.vcf) على الكمبيوتر و iOS.
 */
export function ContactPickerButton({
  onPick,
  label = "جهات الاتصال",
  size = "sm",
  disabled = false,
  className,
  title = "إدخال الرقم من جهات اتصال الجهاز",
}: ContactPickerButtonProps) {
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [vcardList, setVcardList] = useState<PhoneContact[]>([]);
  const [search, setSearch] = useState("");

  const handleClick = async () => {
    if (isContactPickerSupported()) {
      const picked = await pickPhoneContact();
      if (!picked) {
        return;
      }
      onPick(picked);
      toast.success("تم استيراد بيانات جهة الاتصال");
      return;
    }
    setVcardList([]);
    setSearch("");
    setFallbackOpen(true);
  };

  const handleVcfChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseVCardContacts(text);
      if (parsed.length === 0) {
        toast.error("لم يتم العثور على أرقام هواتف صالحة داخل الملف");
        return;
      }
      if (parsed.length === 1) {
        onPick(parsed[0]!);
        setFallbackOpen(false);
        toast.success("تم استيراد الرقم من ملف جهة الاتصال");
        return;
      }
      setVcardList(parsed);
    } catch {
      toast.error("تعذر قراءة ملف جهات الاتصال (.vcf)");
    }
  };

  const filteredContacts = search.trim()
    ? vcardList.filter((c) => {
        const q = search.trim().toLowerCase();
        return (
          c.phone.toLowerCase().includes(q) || (c.name ? c.name.toLowerCase().includes(q) : false)
        );
      })
    : vcardList;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        disabled={disabled}
        onClick={() => void handleClick()}
        title={title}
        aria-label={title}
        className={className ?? (size === "sm" ? "h-7 px-2 text-xs gap-1 shrink-0" : "shrink-0")}
      >
        <Contact className="size-3.5" />
        {size !== "icon" && <span>{label}</span>}
      </Button>

      <input
        ref={vcfInputRef}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        className="hidden"
        onChange={(e) => void handleVcfChange(e)}
      />

      <Dialog open={fallbackOpen} onOpenChange={setFallbackOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Contact className="size-4 text-primary" />
              استيراد رقم من جهات الاتصال
            </DialogTitle>
            <DialogDescription>
              هذا المتصفح لا يدعم فتح دفتر الهاتف مباشرةً؛ الاختيار المباشر متاح على أندرويد (Chrome
              أو Edge). يمكنك الآن استيراد جهة اتصال عبر ملف vCard (.vcf) من جهازك.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={() => vcfInputRef.current?.click()}
            >
              <FileUp className="size-4 text-primary" />
              اختيار ملف جهات اتصال (.vcf) من الجهاز
            </Button>

            {vcardList.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="size-4 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو الرقم…"
                    className="ps-8 h-9 text-sm"
                  />
                </div>
                <div className="max-h-60 overflow-y-auto rounded-lg border divide-y">
                  {filteredContacts.length === 0 ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      لا توجد نتائج مطابقة
                    </p>
                  ) : (
                    filteredContacts.map((contact, idx) => (
                      <button
                        key={`${contact.phone}-${idx}`}
                        type="button"
                        onClick={() => {
                          onPick(contact);
                          setFallbackOpen(false);
                          toast.success("تم اختيار رقم جهة الاتصال");
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start hover:bg-muted/60 transition-colors"
                      >
                        <span className="text-sm font-medium truncate">
                          {contact.name || "جهة اتصال"}
                        </span>
                        <span
                          className="font-mono text-xs text-muted-foreground shrink-0"
                          dir="ltr"
                        >
                          {contact.phone}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PhoneCall,
  Calendar,
  CheckCircle2,
  Clock,
  Send,
  Plus,
  Trash2,
  MessageSquare,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

export type CallOutcome = "promise_to_pay" | "call_back" | "no_answer" | "disputed" | "settled";

export interface CustomerCollectionNote {
  id: string;
  customerId: string;
  createdAt: string;
  callOutcome: CallOutcome;
  promisedAmount?: number | undefined;
  promisedDate?: string | undefined;
  note: string;
}

const STORAGE_KEY = "erp_customer_collection_notes_v1";

function loadAllNotes(): CustomerCollectionNote[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomerCollectionNote[]) : [];
  } catch {
    return [];
  }
}

function saveAllNotes(notes: CustomerCollectionNote[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    /* ignore storage quota errors */
  }
}

interface CustomerCollectionLogProps {
  customerId: string;
  customerName: string;
  customerPhone?: string | null;
  customerBalance?: number;
}

export function CustomerCollectionLog({
  customerId,
  customerName,
  customerPhone,
  customerBalance = 0,
}: CustomerCollectionLogProps) {
  const [notes, setNotes] = useState<CustomerCollectionNote[]>([]);
  const [isOpenForm, setIsOpenForm] = useState(false);
  const [outcome, setOutcome] = useState<CallOutcome>("promise_to_pay");
  const [promisedAmount, setPromisedAmount] = useState(
    customerBalance > 0 ? String(customerBalance) : "",
  );
  const [promisedDate, setPromisedDate] = useState("");
  const [noteText, setNoteText] = useState("");

  // Load notes for current customer
  useEffect(() => {
    const all = loadAllNotes();
    setNotes(all.filter((n) => n.customerId === customerId));
  }, [customerId]);

  const handleAddNote = () => {
    if (!noteText.trim() && outcome !== "promise_to_pay") {
      toast.error("يرجى كتابة ملاحظة أو تفاصيل الاتصال");
      return;
    }

    const newNote: CustomerCollectionNote = {
      id: crypto.randomUUID(),
      customerId,
      createdAt: new Date().toISOString(),
      callOutcome: outcome,
      promisedAmount: promisedAmount ? Number(promisedAmount) : undefined,
      promisedDate: promisedDate.trim() || undefined,
      note: noteText.trim(),
    };

    const all = loadAllNotes();
    const updated = [newNote, ...all];
    saveAllNotes(updated);
    setNotes(updated.filter((n) => n.customerId === customerId));

    toast.success("تم تسجيل متابعة التحصيل بنجاح");
    setNoteText("");
    setIsOpenForm(false);
  };

  const handleDeleteNote = (noteId: string) => {
    const all = loadAllNotes().filter((n) => n.id !== noteId);
    saveAllNotes(all);
    setNotes(all.filter((n) => n.customerId === customerId));
    toast.success("تم حذف المتابعة");
  };

  const getOutcomeBadge = (o: CallOutcome) => {
    switch (o) {
      case "promise_to_pay":
        return (
          <Badge className="bg-success text-success-foreground text-[10px] gap-1">
            <CheckCircle2 className="size-3" /> وعد بالسداد
          </Badge>
        );
      case "call_back":
        return (
          <Badge className="bg-info text-info-foreground text-[10px] gap-1">
            <Clock className="size-3" /> إعادة اتصال
          </Badge>
        );
      case "no_answer":
        return (
          <Badge variant="secondary" className="text-[10px] gap-1">
            <PhoneCall className="size-3" /> لم يرد
          </Badge>
        );
      case "disputed":
        return (
          <Badge variant="destructive" className="text-[10px] gap-1">
            <AlertCircle className="size-3" /> مراجعة حساب
          </Badge>
        );
      case "settled":
        return (
          <Badge className="bg-primary text-primary-foreground text-[10px] gap-1">
            <CheckCircle2 className="size-3" /> تم السداد
          </Badge>
        );
    }
  };

  const buildWhatsAppReminderUrl = (note?: CustomerCollectionNote) => {
    const cleanPhone = (customerPhone || "").replace(/[^0-9]/g, "");
    const dateStr = note?.promisedDate || "في أقرب وقت";
    const amtStr = note?.promisedAmount
      ? formatMoney(note.promisedAmount)
      : formatMoney(customerBalance);

    const message = [
      `السلام عليكم ورحمة الله، الأخ/الأخت ${customerName} المحترم.`,
      `نود تذكيركم بلطف برصيد الحساب المستحق وقدره: *${amtStr}*.`,
      note?.promisedDate ? `وفقاً لتواصلنا بخصوص موعد السداد بتاريخ: *${dateStr}*.` : "",
      `شاكرين ومقدرين حسن تعاونكم الدائم معنا.`,
      `— إدارة الحسابات والتحصيل`,
    ]
      .filter(Boolean)
      .join("\n");

    return cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-bold text-foreground">
          <PhoneCall className="size-4 text-primary" />
          <span>سجل متابعة التحصيل والوعود</span>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
            {notes.length}
          </Badge>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsOpenForm((prev) => !prev)}
          className="h-7 text-[11px] gap-1"
        >
          <Plus className="size-3" />
          {isOpenForm ? "إلغاء" : "تسجيل متابعة"}
        </Button>
      </div>

      {/* Form for recording a new follow-up */}
      {isOpenForm && (
        <div className="space-y-2.5 rounded-lg border border-primary/25 bg-muted/30 p-2.5 transition-all">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px] mb-1 block">نتيجة الاتصال / المتابعة</Label>
              <Select value={outcome} onValueChange={(v) => setOutcome(v as CallOutcome)}>
                <SelectTrigger className="h-7 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="promise_to_pay">وعد بالسداد</SelectItem>
                  <SelectItem value="call_back">طلب معاودة الاتصال</SelectItem>
                  <SelectItem value="no_answer">لم يرد على الاتصال</SelectItem>
                  <SelectItem value="disputed">مراجعة فاتورة أو اعتراض</SelectItem>
                  <SelectItem value="settled">تمت التسوية أو السداد</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] mb-1 block">تاريخ السداد الموعود</Label>
              <Input
                type="date"
                value={promisedDate}
                onChange={(e) => setPromisedDate(e.target.value)}
                className="h-7 text-xs bg-background"
              />
            </div>
          </div>

          <div>
            <Label className="text-[11px] mb-1 block">المبلغ الموعود بسداده</Label>
            <Input
              type="number"
              placeholder={String(customerBalance || 0)}
              value={promisedAmount}
              onChange={(e) => setPromisedAmount(e.target.value)}
              className="h-7 text-xs bg-background"
            />
          </div>

          <div>
            <Label className="text-[11px] mb-1 block">ملاحظات المكالمة / الترتيبات</Label>
            <Textarea
              rows={2}
              placeholder="مثال: تم التحدث مع العميل وأكد تحويل المبلغ عبر الحساب البنكي الأحد القادم…"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              className="text-xs bg-background resize-none"
            />
          </div>

          <div className="flex justify-end gap-1.5 pt-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setIsOpenForm(false)}
              className="h-7 text-xs"
            >
              إلغاء
            </Button>
            <Button size="sm" onClick={handleAddNote} className="h-7 text-xs gap-1">
              <CheckCircle2 className="size-3" />
              حفظ المتابعة
            </Button>
          </div>
        </div>
      )}

      {/* Quick WhatsApp Reminder Action */}
      {customerBalance > 0 && (
        <div className="flex items-center justify-between rounded-lg bg-[#25D366]/10 border border-[#25D366]/20 p-2 text-[11px]">
          <span className="text-foreground">
            تذكير سريع بمبلغ <strong>{formatMoney(customerBalance)}</strong>
          </span>
          <Button
            asChild
            size="sm"
            className="h-6 text-[10px] bg-[#25D366] hover:bg-[#20ba59] text-white gap-1 px-2"
          >
            <a href={buildWhatsAppReminderUrl(notes[0])} target="_blank" rel="noopener noreferrer">
              <Send className="size-2.5" />
              تذكير واتساب
            </a>
          </Button>
        </div>
      )}

      {/* List of past follow-ups */}
      {notes.length === 0 ? (
        <div className="text-center py-4 text-muted-foreground text-[11px]">
          لا توجد سجلات متابعة مسجلة لهذا العميل حتى الآن.
        </div>
      ) : (
        <div className="max-h-52 overflow-y-auto space-y-2 divide-y divide-border pt-1">
          {notes.map((item) => (
            <div key={item.id} className="pt-2 first:pt-0 space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {getOutcomeBadge(item.callOutcome)}
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {new Date(item.createdAt).toLocaleDateString("ar")}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDeleteNote(item.id)}
                  className="size-5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>

              {item.promisedAmount && item.promisedAmount > 0 ? (
                <div className="text-[11px] font-medium text-foreground">
                  مبلغ موعود:{" "}
                  <span className="text-primary font-bold">{formatMoney(item.promisedAmount)}</span>
                  {item.promisedDate && (
                    <span className="text-muted-foreground ms-2">
                      بتاريخ: <strong className="text-foreground">{item.promisedDate}</strong>
                    </span>
                  )}
                </div>
              ) : null}

              {item.note && (
                <p className="text-[11px] text-muted-foreground leading-relaxed">{item.note}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

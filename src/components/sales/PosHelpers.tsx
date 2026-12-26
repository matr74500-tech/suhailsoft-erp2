import { useState } from "react";
import { CheckCircle2, Loader2, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/money";
import type { SalesCustomer as Customer, useSalesCustomers } from "@/hooks/use-sales-customers";

export function CustomerSelector({
  onSelect,
  onCreate,
  lookup,
}: {
  onSelect: (c: Customer) => void;
  onCreate?: (() => void) | undefined;
  lookup: ReturnType<typeof useSalesCustomers>;
}) {
  const { customers, loading, offline, missingOffline } = lookup;
  const [search, setSearch] = useState("");

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone?.includes(search) ||
      c.code?.toString().includes(search),
  );

  return (
    <div className="space-y-2">
      <Input
        placeholder="بحث عميل..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-2"
      />
      {loading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {filtered.map((c) => (
            <Button
              key={c.id}
              variant="outline"
              className="w-full justify-start gap-3 text-start"
              onClick={() => onSelect(c)}
            >
              <div className="flex-1 text-start">
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {c.phone || "بدون هاتف"} • رصيد: {formatMoney(c.balance_yer ?? 0)}
                </div>
              </div>
            </Button>
          ))}
          {offline && (
            <p className="text-sm text-muted-foreground">
              {missingOffline
                ? "افتح شاشة المبيعات مع اتصال لحفظ قائمة العملاء."
                : "الأرصدة من آخر تحديث على هذا الجهاز."}
            </p>
          )}
        </div>
      )}
      {onCreate && (
        <Button variant="outline" className="w-full" onClick={onCreate}>
          <UserPlus className="h-4 w-4" /> عميل جديد
        </Button>
      )}
    </div>
  );
}

export function CalculatorPad({
  value,
  onChange,
  onEnter,
}: {
  value: number;
  onChange: (v: number) => void;
  onEnter: () => void;
}) {
  const keys = [
    "7",
    "8",
    "9",
    "⌫",
    "4",
    "5",
    "6",
    "C",
    "1",
    "2",
    "3",
    "00",
    "0",
    ".",
    "=",
    "Enter",
  ];
  return (
    <div className="grid grid-cols-4 gap-2 p-2">
      <div className="col-span-4">
        <Input
          value={value.toFixed(2)}
          readOnly
          dir="ltr"
          className="text-end text-2xl font-bold tabular-nums"
        />
      </div>
      {keys.map((k) => (
        <Button
          key={k}
          className="h-14 text-xl tabular-nums"
          variant={["⌫", "C", "=", "Enter"].includes(k) ? "outline" : "default"}
          onClick={() => {
            if (k === "⌫") onChange(Math.floor(value * 10) / 100);
            else if (k === "C") onChange(0);
            else if (k === "=" || k === "Enter") onEnter();
            else if (k === "00") onChange(value * 100);
            else if (k === ".") {
              /* handled by input */
            } else onChange(value * 10 + Number(k));
          }}
        >
          {k === "⌫" && <X className="h-5 w-5" />}
          {k === "C" && <span>C</span>}
          {k === "=" && <CheckCircle2 className="h-5 w-5" />}
          {k === "Enter" && <span className="font-bold">↵</span>}
          {!["⌫", "C", "=", "Enter"].includes(k) && k}
        </Button>
      ))}
    </div>
  );
}

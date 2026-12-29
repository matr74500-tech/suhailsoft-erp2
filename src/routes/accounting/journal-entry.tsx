import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft, BookOpen, Copy, Eye, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DocumentAttachmentsPanel } from "@/components/DocumentAttachmentsPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { useDefaultTodayDate } from "@/lib/dates";
import { toast } from "sonner";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

type AccountOption = {
  id: string;
  code: string;
  name_ar: string;
  is_group?: boolean;
  is_active?: boolean;
};

type RecentJournal = Pick<
  Tables<"journal_entries">,
  | "id"
  | "entry_number"
  | "entry_date"
  | "description"
  | "status"
  | "total_debit_base"
  | "total_credit_base"
>;

type InspectedJournalLine = {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description: string | null;
};

export const Route = createFileRoute("/accounting/journal-entry")({
  head: () => ({
    meta: [
      { title: "القيود اليومية | نظام المخزون الذكي" },
      { name: "description", content: "القيود اليومية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "القيود اليومية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "القيود اليومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JournalEntryPage,
});

type Line = { account_id: string; debit: number; credit: number; description: string };

function JournalEntryPage() {
  const { canPage, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canReadAccounting = canPage("accounting");
  const [date, setDate] = useDefaultTodayDate();
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<Line[]>([
    { account_id: "", debit: 0, credit: 0, description: "" },
  ]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [recentEntries, setRecentEntries] = useState<RecentJournal[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [inspectedEntry, setInspectedEntry] = useState<RecentJournal | null>(null);
  const [inspectedLines, setInspectedLines] = useState<InspectedJournalLine[]>([]);
  const [inspectorLoading, setInspectorLoading] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!canReadAccounting) return;
    const cacheKey = "accounting-posting-accounts";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<AccountOption[]>(userId, cacheKey);
      if (cached) setAccounts(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase
        .from("accounts")
        .select("id,code,name_ar,is_group,is_active")
        .eq("is_group", false)
        .order("code");
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setAccounts(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [canReadAccounting, userId]);

  const loadRecent = useCallback(async () => {
    if (!canReadAccounting) return;
    const cacheKey = "accounting-recent-manual-journals";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<RecentJournal[]>(userId, cacheKey);
      if (cached) setRecentEntries(cached);
    };
    setLoadingRecent(true);
    if (isBrowserOffline()) {
      await loadCached();
      setLoadingRecent(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("journal_entries")
        .select("id,entry_number,entry_date,description,status,total_debit_base,total_credit_base")
        .eq("entry_type", "manual")
        .order("created_at", { ascending: false })
        .limit(15);
      setLoadingRecent(false);
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setRecentEntries(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      setLoadingRecent(false);
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [canReadAccounting, userId]);

  useEffect(() => {
    void loadAccounts();
    void loadRecent();
  }, [loadAccounts, loadRecent]);

  useOnlineReload(() => {
    void loadAccounts();
    void loadRecent();
  });

  useEffect(() => {
    if (!inspectedEntry || !canReadAccounting) {
      setInspectedLines([]);
      return;
    }
    let active = true;
    const cacheKey = `accounting-journal-lines:${inspectedEntry.id}`;
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<InspectedJournalLine[]>(userId, cacheKey);
      if (!active || !cached) return;
      setInspectedLines(cached);
    };
    setInspectorLoading(true);
    setInspectedLines([]);
    if (isBrowserOffline()) {
      void loadCached().finally(() => {
        if (active) setInspectorLoading(false);
      });
      return () => {
        active = false;
      };
    }
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("journal_lines")
          .select("id,line_no,account_id,description,debit_base,credit_base,accounts(code,name_ar)")
          .eq("journal_entry_id", inspectedEntry.id)
          .order("line_no");
        if (!active) return;
        setInspectorLoading(false);
        if (error) {
          if (isOfflineNetworkError(error)) await loadCached();
          return;
        }
        const nextLines = (data ?? []).map((line) => {
          const account = line.accounts as unknown as {
            code?: string;
            name_ar?: string;
          } | null;
          return {
            id: line.id,
            accountId: line.account_id,
            accountCode: account?.code ?? "—",
            accountName: account?.name_ar ?? "حساب",
            debit: Number(line.debit_base || 0),
            credit: Number(line.credit_base || 0),
            description: line.description,
          };
        });
        setInspectedLines(nextLines);
        void writeOfflineSnapshot(userId, cacheKey, nextLines);
      } catch (cause) {
        if (!active) return;
        setInspectorLoading(false);
        if (isOfflineNetworkError(cause)) await loadCached();
      }
    })();
    return () => {
      active = false;
    };
  }, [inspectedEntry, canReadAccounting, userId]);

  const totalDebit = lines.reduce((s, l) => s + (l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (l.credit || 0), 0);
  const diff = totalDebit - totalCredit;

  function addLine() {
    setLines([...lines, { account_id: "", debit: 0, credit: 0, description: "" }]);
  }
  function removeLine(i: number) {
    setLines(lines.filter((_, idx) => idx !== i));
  }
  function update(i: number, patch: Partial<Line>) {
    setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  function copyJournalToForm() {
    if (!inspectedEntry || !inspectedLines.length) return;
    setDescription(inspectedEntry.description ? `نسخة: ${inspectedEntry.description}` : "");
    setLines(
      inspectedLines.map((line) => ({
        account_id: line.accountId,
        debit: line.debit,
        credit: line.credit,
        description: line.description ?? "",
      })),
    );
    setInspectedEntry(null);
    toast.success("تم نسخ بنود القيد إلى النموذج");
  }

  async function save(draft: boolean) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage(draft ? "حفظ القيد اليومي" : "ترحيل القيد اليومي"));
      return;
    }
    const { data: fy } = await supabase
      .from("fiscal_years")
      .select("id")
      .eq("is_current", true)
      .single();
    const { data: fp } = await supabase
      .from("fiscal_periods")
      .select("id")
      .eq("fiscal_year_id", fy?.id ?? "")
      .limit(1)
      .single();
    if (!fy || !fp) {
      toast.error("لا توجد سنة أو فترة مالية مفتوحة");
      return;
    }
    const { data: je, error } = await supabase
      .from("journal_entries")
      .insert({
        fiscal_year_id: fy.id,
        fiscal_period_id: fp.id,
        entry_date: date,
        entry_type: "manual",
        description,
        status: draft ? "draft" : "posted",
        currency_code: "YER",
        total_debit_base: totalDebit,
        total_credit_base: totalCredit,
        total_debit_foreign: totalDebit,
        total_credit_foreign: totalCredit,
      })
      .select()
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    await supabase.from("journal_lines").insert(
      lines.map((l, i) => ({
        journal_entry_id: je.id,
        line_no: i + 1,
        account_id: l.account_id,
        debit_base: l.debit,
        credit_base: l.credit,
        debit_foreign: l.debit,
        credit_foreign: l.credit,
        description: l.description,
        currency_code: "YER",
      })),
    );
    toast.success(draft ? "تم حفظ القيد كمسودة" : "تم ترحيل القيد");
    void loadRecent();
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !inspectedEntry) {
        event.preventDefault();
        void save(diff !== 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <AppShell title="القيود اليومية">
      <div className="p-4 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">قيد يومية</h1>
          {canReadAccounting && (
            <Button asChild variant="outline" size="sm">
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "", account_type: "" }}
              >
                دفتر الأستاذ العام
                <ArrowUpLeft className="size-3.5 ms-1" />
              </Link>
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3 shadow-card sm:grid-cols-2">
          <div>
            <Label>التاريخ</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label>الوصف</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[40rem] text-sm [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start [&_td]:px-2 [&_td]:py-1.5">
            <thead>
              <tr className="border-b border-border">
                <th>الحساب</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>بيان</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <select
                      value={l.account_id}
                      onChange={(e) => update(i, { account_id: e.target.value })}
                      className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                    >
                      <option value="">اختر</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} {a.name_ar}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <Input
                      type="number"
                      className="tabular-nums"
                      value={l.debit}
                      onChange={(e) => update(i, { debit: +e.target.value })}
                    />
                  </td>
                  <td>
                    <Input
                      type="number"
                      className="tabular-nums"
                      value={l.credit}
                      onChange={(e) => update(i, { credit: +e.target.value })}
                    />
                  </td>
                  <td>
                    <Input
                      value={l.description}
                      onChange={(e) => update(i, { description: e.target.value })}
                    />
                  </td>
                  <td>
                    <Button variant="destructive" size="sm" onClick={() => removeLine(i)}>
                      ×
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="secondary" onClick={addLine}>
          إضافة سطر
        </Button>
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg border bg-secondary p-3 font-bold tabular-nums text-secondary-foreground">
          <span>إجمالي المدين: {formatMoney(totalDebit)}</span>
          <span>إجمالي الدائن: {formatMoney(totalCredit)}</span>
          <span>الفرق: {formatMoney(diff)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => save(true)}>
            حفظ كمسودة
          </Button>
          <Button onClick={() => save(false)} disabled={diff !== 0}>
            ترحيل القيد
            <kbd className="ms-1.5 hidden rounded border border-primary-foreground/30 px-1 text-[10px] font-mono sm:inline">
              Ctrl+Enter
            </kbd>
          </Button>
        </div>

        {/* Recent Manual Journal Entries with Slide-Over Quick Inspector */}
        {canReadAccounting && (
          <section className="space-y-3 border-t border-border pt-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="size-4 text-primary" />
                <h2 className="text-sm font-bold">آخر القيود اليدوية</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadRecent()}
                disabled={loadingRecent}
              >
                <RotateCcw className="size-3.5 me-1.5" />
                تحديث
              </Button>
            </div>
            <div className="rounded-xl border border-border bg-card shadow-card divide-y divide-border text-sm">
              {loadingRecent && !recentEntries.length ? (
                <div className="p-3">
                  <TableSkeleton rows={3} cols={4} />
                </div>
              ) : !recentEntries.length ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  لا توجد قيود يدوية مسجلة بعد
                </p>
              ) : (
                recentEntries.map((entry) => (
                  <div
                    key={entry.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setInspectedEntry(entry)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setInspectedEntry(entry);
                      }
                    }}
                    className="flex flex-wrap items-center gap-3 p-3 transition-colors hover:bg-muted/40 cursor-pointer"
                  >
                    <span className="font-mono text-xs font-semibold text-primary shrink-0">
                      {entry.entry_number || "مسودة"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{entry.description || "بدون وصف"}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {entry.entry_date}
                      </div>
                    </div>
                    <Badge variant={entry.status === "posted" ? "default" : "secondary"}>
                      {entry.status === "posted" ? "مرحّل" : entry.status}
                    </Badge>
                    <div className="font-mono text-xs font-semibold tabular-nums" dir="ltr">
                      {formatMoney(Number(entry.total_debit_base || 0))}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={`معاينة قيد ${entry.entry_number || entry.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectedEntry(entry);
                      }}
                    >
                      <Eye className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </div>

      {/* Slide-Over Manual Journal Quick Inspector */}
      <Sheet
        open={Boolean(inspectedEntry)}
        onOpenChange={(open) => !open && setInspectedEntry(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <BookOpen className="size-4 text-primary" />
              <span>قيد يومي {inspectedEntry?.entry_number || "مسودة"}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedEntry?.entry_date} · {inspectedEntry?.description || "بدون وصف"}
            </SheetDescription>
          </SheetHeader>
          {inspectedEntry && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-xs text-muted-foreground">إجمالي المدين</div>
                  <div className="text-base font-bold text-success tabular-nums">
                    {formatMoney(Number(inspectedEntry.total_debit_base || 0))}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">إجمالي الدائن</div>
                  <div className="text-base font-bold text-destructive tabular-nums">
                    {formatMoney(Number(inspectedEntry.total_credit_base || 0))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold">سطور القيد</h4>
                {inspectorLoading ? (
                  <TableSkeleton rows={3} cols={3} />
                ) : inspectedLines.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    لا توجد سطور مسجلة لهذا القيد
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الحساب</th>
                          <th className="text-end">مدين</th>
                          <th className="text-end">دائن</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {inspectedLines.map((line) => (
                          <tr key={line.id}>
                            <td>
                              <span className="font-mono text-muted-foreground me-1">
                                {line.accountCode}
                              </span>
                              <span className="font-medium">{line.accountName}</span>
                              {line.description && (
                                <div className="text-[11px] text-muted-foreground">
                                  {line.description}
                                </div>
                              )}
                            </td>
                            <td className="text-end tabular-nums text-success">
                              {line.debit > 0 ? formatMoney(line.debit) : "—"}
                            </td>
                            <td className="text-end tabular-nums text-destructive">
                              {line.credit > 0 ? formatMoney(line.credit) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={!inspectedLines.length}
                  onClick={copyJournalToForm}
                >
                  <Copy className="size-3.5 me-1.5" />
                  تكرار القيد في النموذج
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link
                    to="/accounting/general-ledger"
                    search={{ page: 1, from: "", to: "", account: "", account_type: "" }}
                  >
                    دفتر الأستاذ
                    <ArrowUpLeft className="size-3.5 ms-1" />
                  </Link>
                </Button>
              </div>

              <DocumentAttachmentsPanel
                entityType="journal_entry"
                entityId={inspectedEntry.id}
                compact
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

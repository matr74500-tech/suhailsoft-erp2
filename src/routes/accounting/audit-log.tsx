import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { formatSystemDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/accounting/audit-log")({
  head: () => ({
    meta: [
      { title: "سجل التدقيق المحاسبي | نظام المخزون الذكي" },
      {
        name: "description",
        content: "سجل التدقيق المحاسبي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "سجل التدقيق المحاسبي | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "سجل التدقيق المحاسبي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuditLogPage,
});

function AuditLogPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [rows, setRows] = useState<Tables<"audit_log">[]>([]);
  const [table, setTable] = useState("");
  const [recordId, setRecordId] = useState("");

  const loadRows = useCallback(async () => {
    const cacheKey = `accounting-audit-log:${table}:${recordId}`;
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"audit_log">[]>(userId, cacheKey);
      if (cached) setRows(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      let q = supabase
        .from("audit_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (table) q = q.eq("table_name", table);
      if (recordId) q = q.eq("record_id", recordId);
      const { data, error } = await q;
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setRows(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [table, recordId, userId]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  useOnlineReload(() => {
    void loadRows();
  });

  return (
    <AppShell title={t("auditLog")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("auditLog")}</h1>
        <div className="flex flex-wrap gap-2">
          <div>
            <Label>{t("table")}</Label>
            <Input
              value={table}
              onChange={(e) => setTable(e.target.value)}
              placeholder={t("table")}
            />
          </div>
          <div>
            <Label>{t("recordId")}</Label>
            <Input
              value={recordId}
              onChange={(e) => setRecordId(e.target.value)}
              placeholder={t("recordId")}
            />
          </div>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border text-sm">
            <thead>
              <tr>
                <th>{t("createdAt")}</th>
                <th>{t("user")}</th>
                <th>{t("action")}</th>
                <th>{t("table")}</th>
                <th>{t("record")}</th>
                <th>{t("oldData")}</th>
                <th>{t("newData")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{formatSystemDate(r.created_at, null, "datetime")}</td>
                  <td>{r.actor_id}</td>
                  <td>{r.action}</td>
                  <td>{r.table_name}</td>
                  <td>{r.record_id}</td>
                  <td>
                    <pre className="max-w-xs overflow-auto">
                      {JSON.stringify(r.old_data, null, 2)}
                    </pre>
                  </td>
                  <td>
                    <pre className="max-w-xs overflow-auto">
                      {JSON.stringify(r.new_data, null, 2)}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

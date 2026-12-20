import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { formatSystemDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";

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
  const [rows, setRows] = useState<Tables<"audit_log">[]>([]);
  const [table, setTable] = useState("");
  const [recordId, setRecordId] = useState("");

  useEffect(() => {
    let q = supabase
      .from("audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (table) q = q.eq("table_name", table);
    if (recordId) q = q.eq("record_id", recordId);
    q.then(({ data }) => setRows(data ?? []));
  }, [table, recordId]);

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

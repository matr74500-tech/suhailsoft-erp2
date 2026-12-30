import { FileText, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  buildUnifiedStatementHtml,
  buildUnifiedStatementWhatsAppText,
  type StatementSummaryInput,
} from "@/lib/phase4-ops";
import { buildWhatsAppUrl } from "@/lib/share";

interface QuickStatementActionsProps {
  statement: StatementSummaryInput;
  phone?: string | null | undefined;
  compact?: boolean;
}

function printStatementViaIframe(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);
  const cleanup = () => {
    setTimeout(() => iframe.remove(), 800);
  };
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}

export function QuickStatementActions({
  statement,
  phone,
  compact = true,
}: QuickStatementActionsProps) {
  const handlePrint = () => {
    printStatementViaIframe(buildUnifiedStatementHtml(statement));
  };

  const handleWhatsApp = () => {
    const text = buildUnifiedStatementWhatsAppText(statement);
    const url = buildWhatsAppUrl(text, phone ?? undefined);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div className="inline-flex items-center gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handlePrint}
        title="طباعة / تصدير PDF لكشف الحساب"
        className={compact ? "h-7 gap-1 px-2 text-xs" : "h-8 gap-1.5 text-xs"}
      >
        <FileText className="size-3.5" />
        <span>كشف PDF</span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleWhatsApp}
        title="مشاركة كشف الحساب عبر واتساب"
        className={
          compact
            ? "h-7 gap-1 border-success/40 px-2 text-xs text-success hover:bg-success/10"
            : "h-8 gap-1.5 border-success/40 text-xs text-success hover:bg-success/10"
        }
      >
        <MessageSquare className="size-3.5" />
        <span>واتساب</span>
      </Button>
    </div>
  );
}

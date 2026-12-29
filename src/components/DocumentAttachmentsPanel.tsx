import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import {
  Camera,
  CheckCircle2,
  Download,
  HardDrive,
  ImagePlus,
  Loader2,
  Paperclip,
  Trash2,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/use-auth";
import {
  addDocumentAttachmentFromFile,
  createPendingAttachmentFromFile,
  ENTITY_TYPE_LABELS,
  listDocumentAttachments,
  removeDocumentAttachment,
  type AttachmentEntityType,
  type DocumentAttachment,
  type PendingAttachment,
} from "@/lib/document-attachments";
import { extractClipboardImages, formatFileSize } from "@/lib/image-uploader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type BaseProps = {
  entityType: AttachmentEntityType;
  title?: string;
  compact?: boolean;
  readOnly?: boolean;
  className?: string;
};

type PersistedProps = BaseProps & {
  entityId: string;
  pending?: never;
  onPendingChange?: never;
};

type PendingProps = BaseProps & {
  entityId?: null | undefined;
  pending: PendingAttachment[];
  onPendingChange: (next: PendingAttachment[]) => void;
};

export type DocumentAttachmentsPanelProps = PersistedProps | PendingProps;

/**
 * لوحة مرفقات الصور الموحّدة للفواتير والسندات والمصروفات والمشتريات والقيود:
 * تدعم اختيار الصور من الجهاز، التصوير المباشر بالكاميرا، السحب والإفلات، واللصق (Ctrl+V)،
 * مع حفظ فوري يعمل دون اتصال ومزامنة تلقائية عند توفر جدول المرفقات على الخادم.
 */
export function DocumentAttachmentsPanel(props: DocumentAttachmentsPanelProps) {
  const { entityType, title, compact = false, readOnly = false, className } = props;
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const isPendingMode = props.pending !== undefined;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<DocumentAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<{
    dataUrl: string;
    fileName: string;
    sizeBytes: number;
  } | null>(null);

  const persistedEntityId = !isPendingMode ? props.entityId : null;

  const loadPersisted = useCallback(async () => {
    if (!userId || !persistedEntityId) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const list = await listDocumentAttachments(userId, entityType, persistedEntityId);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [userId, entityType, persistedEntityId]);

  useEffect(() => {
    if (!isPendingMode) {
      void loadPersisted();
    }
  }, [isPendingMode, loadPersisted]);

  const handleFiles = async (fileList: File[] | FileList | null) => {
    if (readOnly || !fileList) return;
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0) return;

    setBusy(true);
    let added = 0;
    try {
      if (isPendingMode) {
        const nextItems: PendingAttachment[] = [...props.pending];
        for (const file of files) {
          try {
            const prepared = await createPendingAttachmentFromFile(file);
            nextItems.unshift(prepared);
            added += 1;
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "تعذر تجهيز الصورة");
          }
        }
        if (added > 0) {
          props.onPendingChange(nextItems);
          toast.success(
            added === 1 ? "تم إرفاق الصورة (ستُحفظ مع المستند)" : `تم إرفاق ${added} صور`,
          );
        }
      } else {
        if (!userId || !persistedEntityId) {
          toast.error("يرجى تسجيل الدخول لإرفاق الصور");
          return;
        }
        const uploaded: DocumentAttachment[] = [];
        for (const file of files) {
          try {
            const saved = await addDocumentAttachmentFromFile(
              userId,
              entityType,
              persistedEntityId,
              file,
            );
            uploaded.push(saved);
            added += 1;
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "تعذر حفظ الصورة");
          }
        }
        if (uploaded.length > 0) {
          setItems((prev) => [...uploaded, ...prev]);
          toast.success(added === 1 ? "تم حفظ المرفق بنجاح" : `تم حفظ ${added} مرفقات`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (isPendingMode) {
      props.onPendingChange(props.pending.filter((item) => item.id !== id));
      toast.info("تمت إزالة المرفق");
      return;
    }
    const target = items.find((item) => item.id === id);
    if (!target) return;
    await removeDocumentAttachment(target);
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.info("تم حذف المرفق");
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (readOnly || busy) return;
    void handleFiles(event.dataTransfer.files);
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (readOnly || busy) return;
    const pasted = extractClipboardImages(event.clipboardData);
    if (pasted.length > 0) {
      event.preventDefault();
      void handleFiles(pasted);
    }
  };

  const displayList = isPendingMode
    ? props.pending.map((p) => ({
        id: p.id,
        fileName: p.fileName,
        sizeBytes: p.sizeBytes,
        dataUrl: p.dataUrl,
        syncStatus: "local" as const,
      }))
    : items.map((i) => ({
        id: i.id,
        fileName: i.fileName,
        sizeBytes: i.sizeBytes,
        dataUrl: i.dataUrl,
        syncStatus: i.syncStatus,
      }));

  const heading = title ?? `صور ومرفقات ${ENTITY_TYPE_LABELS[entityType]}`;

  return (
    <div
      tabIndex={0}
      onPaste={handlePaste}
      onDragOver={(e) => {
        if (readOnly) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={cn(
        "rounded-lg border border-dashed bg-muted/20 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        dragOver ? "border-primary bg-primary/5" : "border-border",
        compact ? "p-2.5 space-y-2" : "p-3.5 space-y-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Paperclip className="size-3.5 text-primary" />
          <span>{heading}</span>
          {displayList.length > 0 && (
            <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
              ({displayList.length})
            </span>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs gap-1"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              <span>رفع صورة</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs gap-1"
              disabled={busy}
              onClick={() => cameraInputRef.current?.click()}
              title="التقاط صورة بالكاميرا"
            >
              <Camera className="size-3.5" />
              <span className="hidden sm:inline">تصوير</span>
            </Button>
          </div>
        )}
      </div>

      {loading && displayList.length === 0 ? (
        <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          جارٍ تحميل المرفقات…
        </div>
      ) : displayList.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">
          {readOnly
            ? "لا توجد صور مرفقة لهذا المستند."
            : "يمكنك رفع صورة من الجهاز، أو التصوير بالكاميرا، أو سحب الصورة وإفلاتها هنا (أو اللصق بـ Ctrl+V)."}
        </p>
      ) : (
        <div
          className={cn(
            "grid gap-2",
            compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4",
          )}
        >
          {displayList.map((item) => (
            <div
              key={item.id}
              className="group relative overflow-hidden rounded-md border bg-background shadow-xs"
            >
              <button
                type="button"
                onClick={() =>
                  setPreview({
                    dataUrl: item.dataUrl,
                    fileName: item.fileName,
                    sizeBytes: item.sizeBytes,
                  })
                }
                className="block w-full aspect-4/3 bg-muted/40 overflow-hidden"
                title="معاينة الصورة"
              >
                <img
                  src={item.dataUrl}
                  alt={item.fileName}
                  className="size-full object-cover transition-transform group-hover:scale-105"
                />
                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                  <ZoomIn className="size-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
              </button>

              <div className="flex items-center justify-between gap-1 px-1.5 py-1 border-t bg-card text-[10px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium" title={item.fileName}>
                    {item.fileName}
                  </div>
                  <div className="flex items-center gap-1 text-muted-foreground tabular-nums">
                    {item.syncStatus === "synced" ? (
                      <CheckCircle2 className="size-2.5 text-success shrink-0" />
                    ) : (
                      <HardDrive className="size-2.5 text-warning shrink-0" />
                    )}
                    <span>{formatFileSize(item.sizeBytes)}</span>
                  </div>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => void handleRemove(item.id)}
                    className="p-1 text-destructive hover:bg-destructive/10 rounded"
                    aria-label="حذف المرفق"
                    title="حذف المرفق"
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{preview?.fileName}</span>
              {preview && (
                <a
                  href={preview.dataUrl}
                  download={preview.fileName}
                  className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted shrink-0"
                >
                  <Download className="size-3.5" />
                  تنزيل ({formatFileSize(preview.sizeBytes)})
                </a>
              )}
            </DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="max-h-[72vh] overflow-auto rounded-lg border bg-muted/20 flex items-center justify-center p-2">
              <img
                src={preview.dataUrl}
                alt={preview.fileName}
                className="max-h-[68vh] w-auto object-contain rounded"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

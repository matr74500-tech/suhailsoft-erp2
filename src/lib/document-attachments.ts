import { supabase } from "@/integrations/supabase/client";
import { isBrowserOffline } from "@/lib/offline/page-cache";
import {
  MAX_DOCUMENT_IMAGE_BYTES,
  prepareDocumentImage,
  validateImageFile,
} from "@/lib/image-uploader";

export type AttachmentEntityType =
  | "sales_invoice"
  | "purchase_invoice"
  | "sales_return"
  | "voucher"
  | "expense"
  | "journal_entry"
  | "customer"
  | "supplier"
  | "general";

export const ENTITY_TYPE_LABELS: Record<AttachmentEntityType, string> = {
  sales_invoice: "فاتورة مبيعات",
  purchase_invoice: "فاتورة مشتريات",
  sales_return: "مرتجع مبيعات",
  voucher: "سند قبض / صرف",
  expense: "مصروف",
  journal_entry: "قيد محاسبي",
  customer: "عميل",
  supplier: "مورد",
  general: "مستند عام",
};

export interface DocumentAttachment {
  id: string;
  userId: string;
  entityType: AttachmentEntityType;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  storagePath?: string | undefined;
  caption?: string | undefined;
  createdAt: string;
  syncStatus: "local" | "synced";
}

export interface PendingAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  caption?: string | undefined;
  createdAt: string;
}

const DB_NAME = "smart-inventory-attachments";
const DB_VERSION = 1;
const STORE_NAME = "attachments";

let dbPromise: Promise<IDBDatabase | null> | null = null;
// Cache remote table availability per session to avoid repeated 404/PGRST205 calls
let remoteTableAvailable: boolean | null = null;

export function buildAttachmentPath(
  userId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  attachmentId: string,
  mimeType: string,
): string {
  const safeExt =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : mimeType === "image/gif"
          ? "gif"
          : mimeType === "image/svg+xml"
            ? "svg"
            : "jpg";
  const safeEntityId = entityId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "record";
  return `${userId}/${entityType}/${safeEntityId}/${attachmentId}.${safeExt}`;
}

export function validateAttachmentFile(file: File): { ok: true } | { ok: false; error: string } {
  return validateImageFile(file, MAX_DOCUMENT_IMAGE_BYTES);
}

function isMissingRemoteTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    /relation .*document_attachments.* does not exist/i.test(message) ||
    /Could not find the table.*document_attachments/i.test(message) ||
    /bucket not found/i.test(message)
  );
}

function openAttachmentsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("by_entity", ["userId", "entityType", "entityId"], { unique: false });
          store.createIndex("by_user", "userId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbPut(record: DocumentAttachment): Promise<void> {
  const db = await openAttachmentsDb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ المرفق محلياً"));
  });
}

async function idbDelete(id: string): Promise<void> {
  const db = await openAttachmentsDb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر حذف المرفق محلياً"));
  });
}

async function idbListByEntity(
  userId: string,
  entityType: AttachmentEntityType,
  entityId: string,
): Promise<DocumentAttachment[]> {
  const db = await openAttachmentsDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const index = tx.objectStore(STORE_NAME).index("by_entity");
    const request = index.getAll([userId, entityType, entityId]);
    request.onsuccess = () => {
      const rows = (request.result as DocumentAttachment[]) ?? [];
      resolve(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };
    request.onerror = () => resolve([]);
  });
}

export async function clearUserAttachments(userId: string): Promise<void> {
  const db = await openAttachmentsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const index = store.index("by_user");
    const req = index.getAllKeys(userId);
    req.onsuccess = () => {
      for (const key of req.result ?? []) {
        store.delete(key);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Prepares a File into a compressed PendingAttachment before a parent record is saved.
 */
export async function createPendingAttachmentFromFile(
  file: File,
  caption?: string,
): Promise<PendingAttachment> {
  const prepared = await prepareDocumentImage(file);
  return {
    id: crypto.randomUUID(),
    fileName: prepared.fileName,
    mimeType: prepared.mimeType,
    sizeBytes: prepared.sizeBytes,
    dataUrl: prepared.dataUrl,
    ...(caption?.trim() ? { caption: caption.trim() } : {}),
    createdAt: new Date().toISOString(),
  };
}

async function tryUploadRemote(record: DocumentAttachment): Promise<boolean> {
  if (isBrowserOffline() || remoteTableAvailable === false) return false;
  try {
    const storagePath = buildAttachmentPath(
      record.userId,
      record.entityType,
      record.entityId,
      record.id,
      record.mimeType,
    );

    const response = await fetch(record.dataUrl);
    const blob = await response.blob();
    let uploadedPath: string | null = null;
    const { error: storageError } = await supabase.storage
      .from("document-attachments")
      .upload(storagePath, blob, { upsert: true, contentType: record.mimeType });

    if (!storageError) {
      uploadedPath = storagePath;
    } else if (isMissingRemoteTableError(storageError)) {
      remoteTableAvailable = false;
      return false;
    }

    const dbClient = supabase as unknown as {
      from: (table: string) => {
        upsert: (payload: Record<string, unknown>) => Promise<{ error: unknown }>;
      };
    };

    const { error: dbError } = await dbClient.from("document_attachments").upsert({
      id: record.id,
      entity_type: record.entityType,
      entity_id: record.entityId,
      file_name: record.fileName,
      mime_type: record.mimeType,
      size_bytes: record.sizeBytes,
      storage_path: uploadedPath,
      data_url: uploadedPath ? null : record.dataUrl,
      caption: record.caption ?? null,
      uploaded_by: record.userId,
      created_at: record.createdAt,
    });

    if (dbError) {
      if (isMissingRemoteTableError(dbError)) {
        remoteTableAvailable = false;
      }
      return false;
    }

    remoteTableAvailable = true;
    await idbPut({
      ...record,
      storagePath: uploadedPath ?? undefined,
      syncStatus: "synced",
    });
    return true;
  } catch {
    return false;
  }
}

export async function savePendingAttachments(
  userId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  pending: PendingAttachment[],
): Promise<DocumentAttachment[]> {
  if (!userId || !entityId || pending.length === 0) return [];
  const saved: DocumentAttachment[] = [];
  for (const item of pending) {
    const record: DocumentAttachment = {
      id: item.id,
      userId,
      entityType,
      entityId,
      fileName: item.fileName,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      dataUrl: item.dataUrl,
      ...(item.caption ? { caption: item.caption } : {}),
      createdAt: item.createdAt,
      syncStatus: "local",
    };
    await idbPut(record);
    const synced = await tryUploadRemote(record);
    saved.push(synced ? { ...record, syncStatus: "synced" } : record);
  }
  return saved;
}

export async function addDocumentAttachmentFromFile(
  userId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  file: File,
  caption?: string,
): Promise<DocumentAttachment> {
  const pending = await createPendingAttachmentFromFile(file, caption);
  const [saved] = await savePendingAttachments(userId, entityType, entityId, [pending]);
  if (!saved) throw new Error("تعذر حفظ المرفق");
  return saved;
}

export async function listDocumentAttachments(
  userId: string,
  entityType: AttachmentEntityType,
  entityId: string,
): Promise<DocumentAttachment[]> {
  if (!userId || !entityId) return [];
  const localRows = await idbListByEntity(userId, entityType, entityId);

  // Sync any local-only records opportunistically when online
  if (!isBrowserOffline() && remoteTableAvailable !== false) {
    for (const row of localRows) {
      if (row.syncStatus === "local") {
        const synced = await tryUploadRemote(row);
        if (synced) row.syncStatus = "synced";
      }
    }

    // Fetch remote rows if the table exists
    try {
      const dbClient = supabase as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            eq: (
              col: string,
              val: string,
            ) => {
              eq: (
                col2: string,
                val2: string,
              ) => {
                order: (
                  col3: string,
                  opts: { ascending: boolean },
                ) => Promise<{ data: Array<Record<string, unknown>> | null; error: unknown }>;
              };
            };
          };
        };
      };

      const { data, error } = await dbClient
        .from("document_attachments")
        .select("*")
        .eq("entity_type", entityType)
        .eq("entity_id", entityId)
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingRemoteTableError(error)) {
          remoteTableAvailable = false;
        }
        return localRows;
      }

      remoteTableAvailable = true;
      const byId = new Map<string, DocumentAttachment>(localRows.map((r) => [r.id, r]));

      for (const remote of data ?? []) {
        const id = String(remote["id"] ?? "");
        if (!id || byId.has(id)) continue;
        const storagePath =
          typeof remote["storage_path"] === "string" ? remote["storage_path"] : undefined;
        let dataUrl = typeof remote["data_url"] === "string" ? remote["data_url"] : "";
        if (!dataUrl && storagePath) {
          const { data: signed } = await supabase.storage
            .from("document-attachments")
            .createSignedUrl(storagePath, 3600);
          if (signed?.signedUrl) dataUrl = signed.signedUrl;
        }
        if (!dataUrl) continue;
        byId.set(id, {
          id,
          userId: String(remote["uploaded_by"] ?? userId),
          entityType,
          entityId,
          fileName: String(remote["file_name"] ?? "مرفق"),
          mimeType: String(remote["mime_type"] ?? "image/jpeg"),
          sizeBytes: Number(remote["size_bytes"] ?? 0),
          dataUrl,
          storagePath,
          caption: typeof remote["caption"] === "string" ? remote["caption"] : undefined,
          createdAt: String(remote["created_at"] ?? new Date().toISOString()),
          syncStatus: "synced",
        });
      }

      return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      return localRows;
    }
  }

  return localRows;
}

export async function removeDocumentAttachment(attachment: DocumentAttachment): Promise<void> {
  await idbDelete(attachment.id);
  if (isBrowserOffline() || remoteTableAvailable === false) return;
  try {
    if (attachment.storagePath) {
      await supabase.storage.from("document-attachments").remove([attachment.storagePath]);
    }
    const dbClient = supabase as unknown as {
      from: (table: string) => {
        delete: () => {
          eq: (col: string, val: string) => Promise<{ error: unknown }>;
        };
      };
    };
    const { error } = await dbClient.from("document_attachments").delete().eq("id", attachment.id);
    if (error && isMissingRemoteTableError(error)) {
      remoteTableAvailable = false;
    }
  } catch {
    // Already deleted locally
  }
}

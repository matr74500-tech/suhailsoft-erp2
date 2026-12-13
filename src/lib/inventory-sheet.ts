import { withImportTimeout } from "./inventory-import";

export function readInventorySheet(file: File): Promise<Record<string, unknown>[]> {
  return withImportTimeout((signal) => {
    const worker = new Worker(new URL("./inventory-sheet.worker.ts", import.meta.url), {
      type: "module",
    });
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        signal.removeEventListener("abort", cleanup);
        worker.terminate();
      };
      signal.addEventListener("abort", cleanup, { once: true });
      const fail = () => {
        cleanup();
        reject(new Error("تعذّر تشغيل قارئ الملفات. حدّث الصفحة وحاول مرة أخرى."));
      };
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = (
        event: MessageEvent<{ rows: Record<string, unknown>[] } | { error: string }>,
      ) => {
        cleanup();
        if ("error" in event.data) reject(new Error(event.data.error));
        else resolve(event.data.rows);
      };
      try {
        worker.postMessage(file);
      } catch {
        fail();
      }
    });
  }, "انتهت مهلة قراءة الملف قبل بدء الحفظ. جرّب ملفًا أصغر أو أعد تحميل الصفحة.");
}

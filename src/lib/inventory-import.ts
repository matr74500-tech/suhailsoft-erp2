export type ImportRow<T> = { rowNumber: number; values: T; productId?: string | undefined };
export type ImportProgress = { added: number; updated: number; total: number };
type WriteResult = { error: { message: string } | null; count?: number | null };
const INSERT_BATCH_SIZE = 100;
import { errorMessage } from "./utils";

export async function withImportTimeout<T>(
  operation: (signal: AbortSignal) => PromiseLike<T>,
  message: string,
  timeoutMs = 30_000,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(message));
        controller.abort();
      }, timeoutMs);
    });
    return await Promise.race([timeout, operation(controller.signal)]);
  } finally {
    clearTimeout(timer);
  }
}

export function matchesImportValue(current: unknown, incoming: unknown): boolean {
  // PostgREST may serialize numeric columns as numbers or numeric strings.
  if (typeof incoming === "number" && typeof current === "string" && current.trim())
    return Number(current) === incoming;
  return current === incoming;
}

export async function writeInventoryImport<T>(
  rows: ImportRow<T>[],
  io: {
    insert: (values: T[], signal: AbortSignal) => PromiseLike<WriteResult>;
    update: (id: string, values: T, signal: AbortSignal) => PromiseLike<WriteResult>;
    onProgress: (progress: ImportProgress) => void;
  },
  timeoutMs = 30_000,
): Promise<ImportProgress> {
  const progress = { added: 0, updated: 0, total: rows.length };
  io.onProgress({ ...progress });

  for (let cursor = 0; cursor < rows.length;) {
    const first = rows[cursor]!;
    const batch = [first];
    cursor++;
    while (
      !first.productId &&
      batch.length < INSERT_BATCH_SIZE &&
      cursor < rows.length &&
      !rows[cursor]!.productId
    ) {
      batch.push(rows[cursor++]!);
    }
    const range =
      first.rowNumber === batch.at(-1)!.rowNumber
        ? String(first.rowNumber)
        : `${first.rowNumber}–${batch.at(-1)!.rowNumber}`;
    try {
      const result = await withImportTimeout(
        (signal) =>
          first.productId
            ? io.update(first.productId, first.values, signal)
            : io.insert(
                batch.map(({ values }) => values),
                signal,
              ),
        "لم يصل تأكيد الحفظ في الوقت المحدد. تحقق من الأصناف المحفوظة قبل إعادة المحاولة.",
        timeoutMs,
      );
      if (result.error) throw new Error(result.error.message);
      if (first.productId && result.count === 0)
        throw new Error("لم يُحدَّث الصنف. تحقق من صلاحيات التعديل.");
      if (first.productId) progress.updated++;
      else progress.added += batch.length;
      io.onProgress({ ...progress });
    } catch (error) {
      const detail = errorMessage(error);
      throw new Error(
        `توقف الاستيراد عند صف Excel ${range}. تم تأكيد إضافة ${progress.added} وتحديث ${progress.updated} صنف. ${detail}`,
      );
    }
  }
  return progress;
}

/**
 * Utilities for client-side image validation, optimization, and resizing
 * for store branding logos, product images, and document attachments
 * (invoices, vouchers, expenses, purchases, and journal entries).
 */

export const MAX_LOGO_FILE_BYTES = 8 * 1024 * 1024; // 8MB input limit
export const MAX_DOCUMENT_IMAGE_BYTES = 12 * 1024 * 1024; // 12MB input limit for camera photos
export const DEFAULT_LOGO_MAX_DIMENSION = 512; // 512px keeps base64 compact while sharp on print
export const DEFAULT_DOCUMENT_IMAGE_MAX_DIMENSION = 1400; // crisp enough for reading printed invoices/receipts

export function isDataImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(url.trim());
}

export function isLocalPublicImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith("/") && /\.(png|jpe?g|webp|svg|gif|ico)$/i.test(trimmed);
}

export function isRemoteHttpImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 بايت";
  if (bytes < 1024) return `${Math.round(bytes)} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} م.ب`;
}

export function validateImageFile(
  file: File,
  maxBytes = MAX_LOGO_FILE_BYTES,
): { ok: true } | { ok: false; error: string } {
  if (!file) {
    return { ok: false, error: "لم يتم اختيار أي ملف" };
  }
  const hasImageMime = file.type.startsWith("image/");
  const hasImageExtension = /\.(png|jpe?g|webp|gif|svg|bmp|heic|heif)$/i.test(file.name);
  if (!hasImageMime && !hasImageExtension) {
    return {
      ok: false,
      error: "نوع الملف غير مدعوم؛ يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP أو SVG)",
    };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `حجم الصورة كبير جداً؛ الحد الأقصى المسموح به هو ${limitMb} ميجابايت`,
    };
  }
  return { ok: true };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Extracts image files from a clipboard paste event (e.g., Ctrl+V screenshots).
 */
export function extractClipboardImages(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const files: File[] = [];
  for (const item of Array.from(clipboardData.items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files;
}

/**
 * Resizes an image on the client via an HTML5 canvas to keep the resulting
 * base64 data URL compact, fast, and light enough for database storage and offline PWA.
 */
export async function resizeImageToDataUrl(
  file: File,
  maxDimension = DEFAULT_LOGO_MAX_DIMENSION,
  options?: {
    maxBytes?: number;
    outputMime?: "image/png" | "image/jpeg" | "image/webp";
    quality?: number;
  },
): Promise<string> {
  const maxBytes = options?.maxBytes ?? MAX_LOGO_FILE_BYTES;
  const check = validateImageFile(file, maxBytes);
  if (!check.ok) {
    throw new Error(check.error);
  }

  // SVG images are vector-based; return data URL directly without rasterization
  if (file.type === "image/svg+xml") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("تعذر قراءة ملف SVG"));
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(file);
    });
  }

  // In non-browser / test environments without Image / Canvas, fallback to raw reader
  if (typeof Image === "undefined" || typeof document === "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("تعذر تحميل أبعاد الصورة"));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        const forceCompress = Boolean(options?.outputMime);
        if (!forceCompress && width <= maxDimension && height <= maxDimension) {
          resolve(rawDataUrl);
          return;
        }

        const ratio = Math.min(1, maxDimension / Math.max(width, height));
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        const targetMime = options?.outputMime ?? "image/png";
        const quality = options?.quality ?? (targetMime === "image/png" ? 0.92 : 0.82);

        if (targetMime === "image/jpeg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
        } else {
          ctx.clearRect(0, 0, width, height);
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, width, height);

        resolve(canvas.toDataURL(targetMime, quality));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Optimizes invoice, receipt, voucher, or expense photos for crisp text readability
 * while shrinking heavy phone camera photos (e.g. 5MB -> ~150-250KB).
 */
export async function prepareDocumentImage(
  file: File,
  maxDimension = DEFAULT_DOCUMENT_IMAGE_MAX_DIMENSION,
): Promise<{
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}> {
  const isSvg = file.type === "image/svg+xml";
  const outputMime = isSvg ? "image/png" : "image/jpeg";
  const dataUrl = await resizeImageToDataUrl(
    file,
    maxDimension,
    isSvg
      ? { maxBytes: MAX_DOCUMENT_IMAGE_BYTES }
      : { maxBytes: MAX_DOCUMENT_IMAGE_BYTES, outputMime, quality: 0.82 },
  );
  const actualMime = isSvg ? "image/svg+xml" : outputMime;
  const cleanName = file.name?.trim() || `attachment-${Date.now()}.jpg`;
  return {
    dataUrl,
    mimeType: actualMime,
    sizeBytes: estimateDataUrlBytes(dataUrl),
    fileName: cleanName,
  };
}

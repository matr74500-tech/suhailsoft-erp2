/**
 * Utilities for client-side image validation, optimization, and resizing
 * for store branding logos and document headers.
 */

export const MAX_LOGO_FILE_BYTES = 8 * 1024 * 1024; // 8MB input limit
export const DEFAULT_LOGO_MAX_DIMENSION = 512; // 512px keeps base64 under 80KB while ultra-sharp on print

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

export function validateImageFile(file: File): { ok: true } | { ok: false; error: string } {
  if (!file) {
    return { ok: false, error: "لم يتم اختيار أي ملف" };
  }
  if (!file.type.startsWith("image/")) {
    return {
      ok: false,
      error: "نوع الملف غير مدعوم؛ يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP أو SVG)",
    };
  }
  if (file.size > MAX_LOGO_FILE_BYTES) {
    return {
      ok: false,
      error: "حجم الصورة كبير جداً؛ الحد الأقصى المسموح به هو 8 ميجابايت",
    };
  }
  return { ok: true };
}

/**
 * Resizes an image on the client via an HTML5 canvas to keep the resulting
 * base64 data URL compact, fast, and light enough for database storage and offline PWA.
 */
export async function resizeImageToDataUrl(
  file: File,
  maxDimension = DEFAULT_LOGO_MAX_DIMENSION,
): Promise<string> {
  const check = validateImageFile(file);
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

        if (width <= maxDimension && height <= maxDimension) {
          // If already compact enough, keep original PNG/JPEG data
          resolve(rawDataUrl);
          return;
        }

        const ratio = Math.min(maxDimension / width, maxDimension / height);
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

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to PNG to preserve transparency
        resolve(canvas.toDataURL("image/png", 0.92));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

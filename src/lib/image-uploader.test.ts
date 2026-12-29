import { describe, expect, it } from "vitest";
import {
  estimateDataUrlBytes,
  formatFileSize,
  isDataImageUrl,
  validateImageFile,
} from "./image-uploader";

describe("image-uploader helpers", () => {
  it("formats file sizes in Arabic units", () => {
    expect(formatFileSize(0)).toBe("0 بايت");
    expect(formatFileSize(512)).toBe("512 بايت");
    expect(formatFileSize(2048)).toBe("2.0 ك.ب");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.00 م.ب");
  });

  it("validates image mime types and extensions", () => {
    const png = new File(["abc"], "logo.png", { type: "image/png" });
    const heicByExt = new File(["abc"], "photo.heic", { type: "" });
    const pdf = new File(["abc"], "doc.pdf", { type: "application/pdf" });
    expect(validateImageFile(png).ok).toBe(true);
    expect(validateImageFile(heicByExt).ok).toBe(true);
    expect(validateImageFile(pdf).ok).toBe(false);
  });

  it("rejects files larger than limit", () => {
    const big = new File(["a"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 20 * 1024 * 1024 });
    expect(validateImageFile(big, 8 * 1024 * 1024).ok).toBe(false);
  });

  it("estimates base64 data URL size and detects valid image URLs", () => {
    const url = "data:image/png;base64,AAAA";
    expect(isDataImageUrl(url)).toBe(true);
    expect(estimateDataUrlBytes(url)).toBe(3);
  });
});

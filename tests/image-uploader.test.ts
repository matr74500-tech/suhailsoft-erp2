import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isDataImageUrl,
  isLocalPublicImageUrl,
  isRemoteHttpImageUrl,
  validateImageFile,
} from "../src/lib/image-uploader.ts";

describe("image-uploader helpers", () => {
  it("detects data image URLs correctly", () => {
    assert.equal(isDataImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="), true);
    assert.equal(isDataImageUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="), true);
    assert.equal(isDataImageUrl("data:image/webp;base64,UklGR==="), true);
    assert.equal(isDataImageUrl("https://example.com/logo.png"), false);
    assert.equal(isDataImageUrl("/sample-store-logo.png"), false);
    assert.equal(isDataImageUrl(""), false);
    assert.equal(isDataImageUrl(null), false);
  });

  it("detects local public image paths correctly", () => {
    assert.equal(isLocalPublicImageUrl("/sample-store-logo.png"), true);
    assert.equal(isLocalPublicImageUrl("/logo.jpg"), true);
    assert.equal(isLocalPublicImageUrl("/icons/logo.svg"), true);
    assert.equal(isLocalPublicImageUrl("https://example.com/logo.png"), false);
    assert.equal(isLocalPublicImageUrl("logo.png"), false);
  });

  it("detects remote HTTP/HTTPS image URLs correctly", () => {
    assert.equal(isRemoteHttpImageUrl("https://example.com/logo.png"), true);
    assert.equal(isRemoteHttpImageUrl("http://cdn.store.com/img.jpg"), true);
    assert.equal(isRemoteHttpImageUrl("/logo.png"), false);
    assert.equal(isRemoteHttpImageUrl("data:image/png;base64,abc"), false);
  });

  it("validates file types and size bounds", () => {
    const validFile = new File(["dummy"], "logo.png", { type: "image/png" });
    assert.deepEqual(validateImageFile(validFile), { ok: true });

    const pdfFile = new File(["dummy"], "doc.pdf", { type: "application/pdf" });
    const pdfCheck = validateImageFile(pdfFile);
    assert.equal(pdfCheck.ok, false);
    if (!pdfCheck.ok) {
      assert.match(pdfCheck.error, /غير مدعوم/);
    }

    const hugeBuffer = new Uint8Array(10 * 1024 * 1024);
    const hugeFile = new File([hugeBuffer], "huge.png", { type: "image/png" });
    const hugeCheck = validateImageFile(hugeFile);
    assert.equal(hugeCheck.ok, false);
    if (!hugeCheck.ok) {
      assert.match(hugeCheck.error, /كبير جداً/);
    }
  });
});

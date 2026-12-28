import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FONT_KEY,
  UI_FONT_PRESETS,
  DOCUMENT_FONT_PRESETS,
  normalizeUiFontKey,
  normalizeDocumentFontKey,
  resolveUiFontStacks,
  resolveDocumentFontStacks,
  resolveCanvasInvoiceFonts,
  buildPrintFontHeadHtml,
} from "../src/lib/typography.ts";

describe("typography registry", () => {
  it("normalizes legacy Tahoma DB default to IBM Plex Sans Arabic while preserving explicit choices", () => {
    assert.equal(normalizeUiFontKey(undefined), DEFAULT_FONT_KEY);
    assert.equal(normalizeUiFontKey(null), DEFAULT_FONT_KEY);
    assert.equal(normalizeUiFontKey(""), DEFAULT_FONT_KEY);
    assert.equal(normalizeUiFontKey("Tahoma"), DEFAULT_FONT_KEY);
    assert.equal(normalizeUiFontKey("UnknownFont"), DEFAULT_FONT_KEY);

    assert.equal(normalizeUiFontKey("Cairo"), "Cairo");
    assert.equal(normalizeUiFontKey("Tajawal"), "Tajawal");
    assert.equal(normalizeUiFontKey("Readex Pro"), "Readex Pro");
    assert.equal(normalizeUiFontKey("TahomaClassic"), "TahomaClassic");
    assert.equal(normalizeUiFontKey("Arial"), "Arial");
  });

  it("provides separate document presets including formal Amiri without leaking them into UI presets", () => {
    assert.equal(
      UI_FONT_PRESETS.some((p) => p.value === "Amiri"),
      false,
    );
    assert.equal(
      DOCUMENT_FONT_PRESETS.some((p) => p.value === "Amiri"),
      true,
    );
    assert.equal(normalizeDocumentFontKey("Amiri"), "Amiri");
    assert.equal(normalizeDocumentFontKey("Tahoma"), DEFAULT_FONT_KEY);
  });

  it("resolves paired Arabic display, sans, and monospace stacks", () => {
    const uiDefault = resolveUiFontStacks("Tahoma");
    assert.match(uiDefault.sans, /IBM Plex Sans Arabic/);
    assert.match(uiDefault.display, /Cairo/);
    assert.match(uiDefault.mono, /IBM Plex Mono/);

    const docFormal = resolveDocumentFontStacks("Amiri");
    assert.match(docFormal.sans, /Amiri/);
    assert.match(docFormal.mono, /IBM Plex Mono/);
  });

  it("generates canvas invoice font definitions and print font head HTML", () => {
    const canvasFonts = resolveCanvasInvoiceFonts();
    assert.match(canvasFonts.body, /IBM Plex Sans Arabic/);
    assert.match(canvasFonts.title, /Cairo/);
    assert.match(canvasFonts.mono, /IBM Plex Mono/);

    const head = buildPrintFontHeadHtml();
    assert.match(head, /fonts\.googleapis\.com/);
    assert.match(head, /IBM\+Plex\+Sans\+Arabic/);
    assert.match(head, /IBM\+Plex\+Mono/);
  });
});

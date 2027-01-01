import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BARCODE_LABEL_SETTING,
  buildSaveBarcodeLabelSettingsPayload,
  normalizeBarcodeLabelSetting,
  resolveBarcodeLabelPrice,
} from "./barcode-label-settings";

test("buildSaveBarcodeLabelSettingsPayload sends null category/custom price when price_source is none", () => {
  const payload = buildSaveBarcodeLabelSettingsPayload({
    ...DEFAULT_BARCODE_LABEL_SETTING,
    shop_name: "متجر النور",
    phone: " 777123456 ",
    price_source: "none",
    price_category: null,
    custom_price: null,
    printer_type: null,
  });

  assert.equal(payload._price_source, "none");
  assert.equal(payload._price_category, null);
  assert.equal(payload._custom_price, null);
  assert.equal(payload._printer_type, null);
  assert.equal(payload._phone, "777123456");
});

test("buildSaveBarcodeLabelSettingsPayload strips stale category/price when switching to none and handles empty phone", () => {
  const payload = buildSaveBarcodeLabelSettingsPayload({
    ...DEFAULT_BARCODE_LABEL_SETTING,
    price_source: "none",
    price_category: "price_wholesale",
    custom_price: 250,
    printer_type: "",
    phone: "   ",
  });

  assert.equal(payload._price_source, "none");
  assert.equal(payload._price_category, null);
  assert.equal(payload._custom_price, null);
  assert.equal(payload._printer_type, null);
  assert.equal(payload._phone, "");
});

test("buildSaveBarcodeLabelSettingsPayload preserves valid category, manual price, and printer type", () => {
  const payload = buildSaveBarcodeLabelSettingsPayload({
    ...DEFAULT_BARCODE_LABEL_SETTING,
    price_source: "manual",
    price_category: "price_special",
    custom_price: 1200,
    printer_type: "thermal",
    phone: "01-234567",
  });

  assert.equal(payload._price_source, "manual");
  assert.equal(payload._price_category, "price_special");
  assert.equal(payload._custom_price, 1200);
  assert.equal(payload._printer_type, "thermal");
  assert.equal(payload._phone, "01-234567");
});

test("buildSaveBarcodeLabelSettingsPayload validates dimensions and labels per page", () => {
  assert.throws(
    () =>
      buildSaveBarcodeLabelSettingsPayload({
        ...DEFAULT_BARCODE_LABEL_SETTING,
        label_width_mm: 0,
      }),
    /عرض الملصق/,
  );

  assert.throws(
    () =>
      buildSaveBarcodeLabelSettingsPayload({
        ...DEFAULT_BARCODE_LABEL_SETTING,
        labels_per_page: 101,
      }),
    /عدد الملصقات/,
  );
});

test("resolveBarcodeLabelPrice respects none, manual, and category sources", () => {
  const prices = { price: 500, price_wholesale: 400, fallbackPrice: 500 };

  assert.equal(
    resolveBarcodeLabelPrice(
      { price_source: "none", price_category: "price", custom_price: 100 },
      prices,
    ),
    null,
  );
  assert.equal(
    resolveBarcodeLabelPrice(
      { price_source: "manual", price_category: "price", custom_price: 950 },
      prices,
    ),
    950,
  );
  assert.equal(
    resolveBarcodeLabelPrice(
      { price_source: "category", price_category: "price_wholesale", custom_price: null },
      prices,
    ),
    400,
  );
});

test("normalizeBarcodeLabelSetting applies defaults for missing fields", () => {
  const normalized = normalizeBarcodeLabelSetting({ shop_name: "محلي", price_source: "none" });
  assert.equal(normalized.shop_name, "محلي");
  assert.equal(normalized.phone, "");
  assert.equal(normalized.price_source, "none");
  assert.equal(normalized.label_width_mm, 50);
});

import { describe, expect, it } from "vitest";
import { normalizePickedPhone, parseVCardContacts } from "./contacts";

describe("normalizePickedPhone", () => {
  it("strips spaces, dashes, parentheses, and hidden bidi characters", () => {
    expect(normalizePickedPhone("\u200E+967 (777) 123-456\u200F")).toBe("+967777123456");
    expect(normalizePickedPhone("77 12 34 567")).toBe("771234567");
  });

  it("converts Arabic-Indic digits to ASCII digits", () => {
    expect(normalizePickedPhone("٧٧٧ ١٢٣ ٤٥٦")).toBe("777123456");
  });

  it("returns empty string when input contains no digits", () => {
    expect(normalizePickedPhone("بدون رقم")).toBe("");
  });
});

describe("parseVCardContacts", () => {
  it("parses multiple vCard contacts with Arabic FN and multiple TEL entries", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:أحمد محمد",
      "TEL;TYPE=CELL:+967 777-111-222",
      "TEL;TYPE=WORK:711 333 444",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:2.1",
      "N:علي;سالم;;;",
      "TEL:00967733555666",
      "END:VCARD",
    ].join("\r\n");

    expect(parseVCardContacts(vcf)).toEqual([
      { phone: "+967777111222", name: "أحمد محمد" },
      { phone: "711333444", name: "أحمد محمد" },
      { phone: "00967733555666", name: "سالم علي" },
    ]);
  });

  it("decodes quoted-printable UTF-8 names and unfolded lines", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:2.1",
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=AE=D8=A7=D9=84=D8=AF",
      "TEL;CELL:770",
      " 123456",
      "END:VCARD",
    ].join("\n");

    expect(parseVCardContacts(vcf)).toEqual([{ phone: "770123456", name: "خالد" }]);
  });

  it("returns empty array for blank input", () => {
    expect(parseVCardContacts("")).toEqual([]);
  });
});

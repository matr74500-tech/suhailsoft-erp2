type PickedContact = { name?: string[]; tel?: string[] };
type ContactPickerApi = {
  select(properties: string[], options?: { multiple?: boolean }): Promise<PickedContact[]>;
};

function getContactPicker(): ContactPickerApi | null {
  if (typeof navigator === "undefined") return null;
  const contacts = (navigator as { contacts?: Partial<ContactPickerApi> }).contacts;
  return contacts && typeof contacts.select === "function" ? (contacts as ContactPickerApi) : null;
}

export function isContactPickerSupported(): boolean {
  return getContactPicker() !== null;
}

export type PhoneContact = { phone: string; name?: string };

/**
 * ينظّف رقم الهاتف المستورد من جهات الاتصال:
 * يزيل علامات الاتجاه المخفية والفراغات والشرطات والأقواس مع الإبقاء على علامة + في البداية والأرقام.
 */
export function normalizePickedPhone(raw: string): string {
  const cleaned = raw
    // Strip Unicode bidi/zero-width formatting characters
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    // Convert Arabic-Indic / Eastern Arabic digits to ASCII digits
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return "";
  return hasPlus ? `+${digits}` : digits;
}

/** يجلب جهة اتصال واحدة بها رقم هاتف من دفتر هاتف الجهاز (Contact Picker API). */
export async function pickPhoneContact(): Promise<PhoneContact | null> {
  const picker = getContactPicker();
  if (!picker) return null;
  try {
    const [picked] = await picker.select(["name", "tel"], { multiple: false });
    const rawPhone = picked?.tel?.[0]?.trim() ?? "";
    const phone = normalizePickedPhone(rawPhone);
    if (!phone) return null;
    const name = picked?.name?.[0]?.trim();
    return { phone, ...(name ? { name } : {}) };
  } catch {
    return null;
  }
}

function decodeQuotedPrintableUtf8(value: string): string {
  const bytes: number[] = [];
  const softUnwrapped = value.replace(/=\r?\n/g, "");
  for (let i = 0; i < softUnwrapped.length; i++) {
    const ch = softUnwrapped[i];
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(softUnwrapped.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(softUnwrapped.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(softUnwrapped.charCodeAt(i));
    }
  }
  try {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  } catch {
    return value;
  }
}

function decodeVCardValue(params: string, rawValue: string): string {
  const isQP = /ENCODING=QUOTED-PRINTABLE/i.test(params);
  const decoded = isQP ? decodeQuotedPrintableUtf8(rawValue) : rawValue;
  return decoded
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

/**
 * يقرأ جهات الاتصال من نص ملف vCard (.vcf) للعمل على الأجهزة/المتصفحات
 * التي لا تدعم واجهة Contact Picker المباشرة (مثل الكمبيوتر أو iOS).
 */
export function parseVCardContacts(vcfText: string): PhoneContact[] {
  if (!vcfText.trim()) return [];
  // Unfold folded lines per RFC 6350/2426 (CRLF/LF followed by space or tab)
  const unfolded = vcfText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "");

  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const results: PhoneContact[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const body = card.split(/END:VCARD/i)[0] ?? card;
    const lines = body.split("\n");
    let fullName = "";
    let structuredName = "";
    const phones: string[] = [];

    for (const line of lines) {
      const colonIdx = line.indexOf(":");
      if (colonIdx <= 0) continue;
      const keyPart = line.slice(0, colonIdx).trim();
      const rawValue = line.slice(colonIdx + 1).trim();
      if (!rawValue) continue;

      const semiIdx = keyPart.indexOf(";");
      const fieldName = (semiIdx >= 0 ? keyPart.slice(0, semiIdx) : keyPart)
        .replace(/^item\d+\./i, "")
        .toUpperCase();
      const params = semiIdx >= 0 ? keyPart.slice(semiIdx + 1) : "";

      if (fieldName === "FN") {
        fullName = decodeVCardValue(params, rawValue);
      } else if (fieldName === "N" && !structuredName) {
        const parts = rawValue
          .split(";")
          .map((part) => decodeVCardValue(params, part))
          .filter(Boolean);
        if (parts.length > 0) {
          structuredName = parts.reverse().join(" ").trim();
        }
      } else if (fieldName === "TEL") {
        const cleaned = normalizePickedPhone(decodeVCardValue(params, rawValue));
        if (cleaned && !phones.includes(cleaned)) {
          phones.push(cleaned);
        }
      }
    }

    const name = (fullName || structuredName).trim();
    for (const phone of phones) {
      const key = `${phone}|${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({ phone, ...(name ? { name } : {}) });
    }
  }

  return results;
}

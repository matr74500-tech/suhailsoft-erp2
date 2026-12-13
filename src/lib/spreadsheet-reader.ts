import * as XLSX from "xlsx";

export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const bytes = await file.arrayBuffer();
  let csv: string | undefined;
  if (/\.csv$/i.test(file.name)) {
    try {
      csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      // Keep the existing SheetJS handling for non-UTF-8 files.
    }
  }
  const wb = csv === undefined ? XLSX.read(bytes) : XLSX.read(csv, { type: "string" });
  const sheet = wb.Sheets[wb.SheetNames[0] ?? ""];
  return sheet ? XLSX.utils.sheet_to_json(sheet, { defval: "" }) : [];
}

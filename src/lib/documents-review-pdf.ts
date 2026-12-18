import { loadArabicPdfFont } from "@/lib/invoice-pdf";

export type ReviewPdfColumn = { key: string; label: string };

/** Export the displayed page as readable RTL records, with continuation pages as needed. */
export async function createDocumentsReviewPdf(
  title: string,
  columns: ReviewPdfColumn[],
  rows: Record<string, unknown>[],
): Promise<Blob> {
  const [{ jsPDF }, font] = await Promise.all([import("jspdf"), loadArabicPdfFont()]);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.addFileToVFS("DejaVuSans.ttf", font);
  doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
  doc.setFont("DejaVu");
  let y = 16;
  const heading = () => {
    doc.setFontSize(14);
    doc.text(title, 195, y, { align: "right" });
    y += 9;
    doc.setFontSize(10);
  };
  heading();
  const line = (value: string) => {
    for (const part of doc.splitTextToSize(value, 175) as string[]) {
      if (y > 280) {
        doc.addPage();
        y = 16;
        heading();
      }
      doc.text(part, 195, y, { align: "right" });
      y += 6;
    }
  };
  if (!rows.length) line("لا توجد مستندات في الصفحة الحالية");
  rows.forEach((row, index) => {
    line(`المستند ${index + 1}`);
    for (const column of columns) {
      const value = row[column.key];
      line(`${column.label}: ${value == null || value === "" ? "—" : String(value)}`);
    }
    y += 4;
  });
  return doc.output("blob");
}

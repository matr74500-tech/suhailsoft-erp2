import { readSheet } from "./spreadsheet-reader";

self.addEventListener("message", async (event: MessageEvent<File>) => {
  try {
    const rows = await readSheet(event.data);
    self.postMessage({ rows });
  } catch {
    self.postMessage({ error: "تعذّرت قراءة الملف. تأكد من أنه ملف Excel أو CSV صالح." });
  }
});

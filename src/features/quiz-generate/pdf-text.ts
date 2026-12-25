import { QUIZ_GENERATE_MATERIAL_MAX } from "../../../shared/quiz-generate.ts";

/**
 * Reads the words of a PDF in the browser. Images, drawings and layout stay
 * behind: only text is sent, which keeps each generation to a fraction of a
 * cent. Loaded on demand, the reader is large.
 */
export async function pdfText(
  file: File,
): Promise<{ text: string; pages: number; tooLong: boolean }> {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = pdf.numPages;
  let text = "";
  let tooLong = false;
  try {
    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const items = (await page.getTextContent()).items;
      const line = items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (line) text += (text ? "\n\n" : "") + line;
      // A document over the limit is refused whole, never half read.
      if (text.length > QUIZ_GENERATE_MATERIAL_MAX) {
        tooLong = true;
        break;
      }
    }
  } finally {
    await pdf.destroy();
  }
  return {
    text,
    pages,
    tooLong,
  };
}

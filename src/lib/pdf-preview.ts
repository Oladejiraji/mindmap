/*
 * A PDF's first page as an image, and its page count, drawn in the
 * browser with pdf.js when the PDF is added. The card shows the image, so
 * pdf.js (about 1MB) loads only here, never when a canvas opens.
 */

/** How wide the preview is drawn: twice the card's width, for sharp screens. */
const PREVIEW_WIDTH = 560;

export type PdfPreview = { image: Blob; pageCount: number; width: number; height: number };

/** The PDF's page-one image and page count; null if it can't be read (the card falls back to an icon). */
export async function renderPdfPreview(file: File): Promise<PdfPreview | null> {
  let worker: Worker | undefined;
  try {
    const pdfjs = await import("pdfjs-dist");
    worker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    const task = pdfjs.getDocument({ data: await file.arrayBuffer(), worker: pdfjs.PDFWorker.create({ port: worker }) });
    try {
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: PREVIEW_WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
      if (!image) return null;
      return { image, pageCount: doc.numPages, width: canvas.width, height: canvas.height };
    } finally {
      await task.destroy();
    }
  } catch (err) {
    console.warn("Couldn't draw a PDF preview:", err);
    return null;
  } finally {
    worker?.terminate();
  }
}

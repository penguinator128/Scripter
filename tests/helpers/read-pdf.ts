import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

interface PdfPage {
  width: number;
  height: number;
  /** Every piece of text, with where it sits in points from the top left. */
  texts: { text: string; x: number; y: number }[];
  /** The rows from top to bottom, with their pieces joined from left to right. */
  rows: string[];
}

/** Reads a PDF back with a different library from the one that made it. */
export async function readPdf(contents: Uint8Array): Promise<{ title: unknown; pages: PdfPage[] }> {
  const pdf = await getDocument({ data: new Uint8Array(contents), verbosity: 0 }).promise;
  const pages: PdfPage[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const texts = items.flatMap((item) =>
      'str' in item && item.str.trim()
        ? [{ text: item.str, x: item.transform[4] as number, y: height - (item.transform[5] as number) }]
        : [],
    );
    const byRow = Map.groupBy(texts, ({ y }) => Math.round(y));
    const rows = [...byRow].sort(([a], [b]) => a - b);
    pages.push({
      width,
      height,
      texts,
      rows: rows.map(([, row]) => row.sort((a, b) => a.x - b.x).map(({ text }) => text).join(' ')),
    });
  }
  const { info } = await pdf.getMetadata();
  return { title: (info as { Title?: unknown }).Title, pages };
}

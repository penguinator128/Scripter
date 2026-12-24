import type { PDFDocumentProxy } from 'pdfjs-dist';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { readPages } from '../../shared/convert/pages';
import { type ReadScript, readParagraphs } from '../../shared/convert/read-lines';
import { readPage } from './page-text';

/** Fewer letters than this on a page, on average, and it's only pictures. */
const fewestLetters = 20;

/** Whether there are words in a PDF. One that's been scanned is only pictures of pages. */
export async function hasWords(pdf: PDFDocumentProxy): Promise<boolean> {
  let letters = 0;
  for (let number = 1; number <= pdf.numPages; number++) {
    const { items } = await (await pdf.getPage(number)).getTextContent();
    for (const item of items) if ('str' in item) letters += item.str.trim().length;
    if (letters > Math.min(400, pdf.numPages * fewestLetters)) return true;
  }
  return letters > pdf.numPages * fewestLetters;
}

/** Works out what every line of a PDF is. Null when it's been stopped part of the way through. */
export async function readPdf(
  pdf: PDFDocumentProxy,
  onPage: (page: number) => void = () => {},
  isStopped: () => boolean = () => false,
): Promise<ReadScript | null> {
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    if (isStopped()) return null;
    onPage(number);
    const page = await pdf.getPage(number);
    pages.push(await readPage(page, OPS));
    page.cleanup();
  }
  const { paragraphs, title } = readPages(pages);
  const { width, height } = pages[0]!;
  return readParagraphs(paragraphs, title, height / width > 1.35 ? 'a4' : 'letter');
}

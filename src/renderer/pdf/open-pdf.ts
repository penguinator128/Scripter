import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import ReaderWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import type { ReadScript } from '../../shared/convert/read-lines';
import { readPdf } from './read-pdf';

// Everything here is only loaded once there's a PDF to open.

/** Things a few PDFs need, which are only loaded if one asks: old kinds of scanned picture, and symbol fonts. */
const extras: Record<string, () => Promise<{ default: string }>> = {
  'openjpeg.wasm': () => import('../../../node_modules/pdfjs-dist/wasm/openjpeg.wasm?url&inline'),
  'jbig2.wasm': () => import('../../../node_modules/pdfjs-dist/wasm/jbig2.wasm?url&inline'),
  'FoxitSymbol.pfb': () => import('../../../node_modules/pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url&inline'),
  'FoxitDingbats.pfb': () => import('../../../node_modules/pdfjs-dist/standard_fonts/FoxitDingbats.pfb?url&inline'),
};

class Extras {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const load = extras[filename];
    if (!load) throw new Error(`${filename} isn't in the app.`);
    const { default: address } = await load();
    return Uint8Array.from(atob(address.slice(address.indexOf(',') + 1)), (letter) => letter.charCodeAt(0));
  }
}

let worker: PDFWorker | undefined;

/** Opens a PDF without changing it. Close it with `loadingTask.destroy()`. */
export function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  worker ??= new PDFWorker({ port: new ReaderWorker() } as object);
  return getDocument({
    // What it's given is used up, so it gets a copy.
    data: bytes.slice(),
    worker,
    BinaryDataFactory: Extras,
    // These only have to be there. The files themselves come from Extras.
    standardFontDataUrl: 'inside/',
    wasmUrl: 'inside/',
    useWorkerFetch: false,
    useSystemFonts: true,
    disableWorkerRendering: true,
    // Says which words are bold.
    fontExtraProperties: true,
    verbosity: 0,
  }).promise;
}

/** Reads a PDF as a script, and closes it again. */
export async function readPdfFile(bytes: Uint8Array): Promise<ReadScript> {
  const pdf = await openPdf(bytes);
  try {
    return (await readPdf(pdf))!;
  } finally {
    void pdf.loadingTask.destroy();
  }
}

/** What's wrong with a PDF that didn't open. */
export function whyNot(error: unknown, name: string): string {
  return (error as Error | null)?.name === 'PasswordException'
    ? `“${name}” has a password. Open it in another app, save a copy without the password, then import that.`
    : `“${name}” couldn’t be opened. The file may be damaged, or not really a PDF.`;
}

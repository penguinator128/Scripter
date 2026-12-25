import { useEffect, useState } from 'react';
import { productName } from '../../../package.json';
import type { ExportFile } from '../../shared/bridge';
import { formatCount } from '../../shared/count';
import { pictureSize } from '../../shared/picture-size';
import { isWebsite } from '../../shared/platform';
import type { PrintTools } from '../../shared/print/printer';
import type { Sheets } from '../../shared/print/sheet';
import { isMark, type Stamp, type Watermark } from '../../shared/script/watermark';
import { type App, savedText } from '../app';
import { pictureBytes } from '../pictures';
import type { Session } from '../session';

/** What a list needs to be laid out: its font, and the pictures in it. */
export interface LoadedTools extends PrintTools {
  /** Characters the font hasn't got, such as emoji. */
  missingFrom: (text: string) => string[];
}

let loading: Promise<LoadedTools> | null = null;

/** Only loaded when something's about to be printed, because fonts are big. */
const load = () =>
  (loading ??= Promise.all([import('./fonts'), import('./measure')]).then(([{ fontFiles }, { measureWith }]) => ({
    ...measureWith(fontFiles()),
    sizeOf: (name) => {
      const bytes = pictureBytes(name);
      return bytes ? pictureSize(bytes) : null;
    },
  })));

/** Null for the moment it takes to load them. */
export function usePrintTools(): LoadedTools | null {
  const [tools, setTools] = useState<LoadedTools | null>(null);
  useEffect(() => {
    let isOpen = true;
    void load().then((loaded) => isOpen && setTools(loaded));
    return () => {
      isOpen = false;
    };
  }, []);
  return tools;
}

/** Makes a PDF of some finished pages for each of these watermarks. Null is one without any. */
export async function pdfsOf(sheets: Sheets, details: { title: string; author?: string }, designs: (Watermark | null)[]): Promise<Uint8Array[]> {
  const [{ makePdfs }, { fontFiles }, { drawMark }] = await Promise.all([import('./pdf'), import('./fonts'), import('./mark')]);
  const stamps = await Promise.all(designs.map(async (design) => (isMark(design) ? { design, mark: (await drawMark(design)).mark } : null)));
  return makePdfs(sheets, { author: '', ...details, app: productName }, fontFiles(), pictureBytes, stamps);
}

const noStamp = { stamp: null as Stamp | null, missing: [] as string[] };

/** A watermark, drawn and ready for the preview. While you're changing it, the last one stays until the next is ready. */
export function useStamp(design: Watermark | null): typeof noStamp {
  const [drawn, setDrawn] = useState(noStamp);
  useEffect(() => {
    let isCurrent = true;
    if (!isMark(design)) return setDrawn(noStamp);
    void import('./mark')
      .then(({ drawMark }) => drawMark(design))
      .then(({ mark, missing }) => isCurrent && setDrawn({ stamp: { mark, design }, missing }));
    return () => {
      isCurrent = false;
    };
  }, [design]);
  return drawn;
}

/** What each kind of file is called when it's more than one, or when something goes wrong. */
const kinds = { pdf: 'PDF', csv: 'spreadsheet' } as const;

/** Saves an export where you choose, and closes its window. Says so if anything goes wrong. */
export function useSaving({ app, session, onClose }: { app: App; session: Session; onClose: () => void }) {
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (format: keyof typeof kinds, make: () => Promise<ExportFile[]> | ExportFile[]) => {
    setIsSaving(true);
    setProblem(null);
    try {
      const files = await make();
      const [only, ...others] = files;
      const result =
        others.length > 0
          ? await window.bridge.saveExports(files, app.exportName(session), format, session.film)
          : await window.bridge.saveExport(only!.contents, only!.name, format, session.film);
      if (result?.kind === 'saved') {
        // The website puts them all in one file.
        const isFolder = others.length > 0 && !isWebsite;
        app.say(isFolder ? `Saved ${formatCount(files.length, kinds[format])} in “${result.name}”` : savedText(result.name));
        onClose();
      } else if (result?.kind === 'problem') setProblem(result.message);
    } catch {
      setProblem(`That ${kinds[format]} couldn’t be made. Your film is fine, and nothing in it has changed.`);
    } finally {
      setIsSaving(false);
    }
  };
  return { isSaving, problem, save };
}

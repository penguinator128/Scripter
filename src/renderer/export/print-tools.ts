import { useEffect, useState } from 'react';
import { productName } from '../../../package.json';
import { pictureSize } from '../../shared/picture-size';
import type { PrintTools } from '../../shared/print/paperwork';
import type { Sheets } from '../../shared/script/sheets';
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

/** Makes a PDF of some finished pages. */
export async function pdfOf(sheets: Sheets, details: { title: string; author?: string }): Promise<Uint8Array> {
  const [{ makePdf }, { fontFiles }] = await Promise.all([import('./pdf'), import('./fonts')]);
  return makePdf(sheets, { author: '', ...details, app: productName }, fontFiles(), pictureBytes);
}

/** Saves an export where you choose, and closes its window. Says so if anything goes wrong. */
export function useSaving({ app, session, onClose }: { app: App; session: Session; onClose: () => void }) {
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (make: () => Promise<Uint8Array> | Uint8Array, name: string, format: 'pdf' | 'csv') => {
    setIsSaving(true);
    setProblem(null);
    try {
      const result = await window.bridge.saveExport(await make(), name, format, session.film);
      if (result?.kind === 'saved') {
        app.say(savedText(result.name));
        onClose();
      } else if (result?.kind === 'problem') setProblem(result.message);
    } catch {
      setProblem(`That ${format === 'pdf' ? 'PDF' : 'spreadsheet'} couldn’t be made. Your film is fine, and nothing in it has changed.`);
    } finally {
      setIsSaving(false);
    }
  };
  return { isSaving, problem, save };
}

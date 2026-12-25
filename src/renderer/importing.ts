import { type ImportFile, readImport } from '../shared/convert';
import { type ReadScript, scriptFrom } from '../shared/convert/read-lines';
import type { Reading } from '../shared/film/film';
import type { App } from './app';
import { Store } from './store';

/** Where something you bring in goes: a film of its own, another script in this one, or something to read beside it. */
export type ImportPlace = 'film' | 'script' | 'reference';

/** Something you've brought in, and where you'd like it. */
export interface Brought {
  name: string;
  what: Reading;
  where: ImportPlace;
  /** With no film open, the one it's for. Null makes a new one. */
  film?: string | null;
  /** Whether you've asked to read it now. */
  isToRead?: boolean;
  /** For rough notes, the lines with a gap above them. Cleanup can sort them. */
  spaced?: ReadonlySet<string>;
}

/** A script that's been worked out from how it looks, ready for you to check. */
export interface ToCheck {
  name: string;
  read: ReadScript;
  /** How many pages it had, if it came as pages. */
  pages: number | null;
  place: ImportPlace;
  /** Null means you changed your mind. */
  answer: (made: Brought | null) => void;
}

function refuse(app: App, text: string): null {
  app.dialog.set({ kind: 'message', title: "That script wasn't imported", text });
  return null;
}

/**
 * Asks for a file from another app, then only asks more when there's a choice. The file itself is
 * never changed. Null means there's nothing to bring in.
 */
export async function chooseImport(app: App, place?: ImportPlace): Promise<Brought | null> {
  const file = await window.bridge.readImport();
  if (file.kind === 'cancelled') return null;
  if (file.kind === 'problem') return refuse(app, file.message);
  if (file.ending === 'pdf') return choosePdf(app, file, place);
  const found = readImport(file);
  if (typeof found === 'string') return refuse(app, found);
  const { name } = file;
  if (found.kind === 'check') {
    if (place === 'reference') return { name, where: place, what: { kind: 'script', doc: scriptFrom(found.read) } };
    return check(app, { name, read: found.read, pages: null, place });
  }
  const where = place && app.session.value ? place : await askWhere(app, name);
  return where && { name, where, what: { kind: 'script', doc: found.doc }, ...(found.kind === 'notes' && { spaced: found.spaced }) };
}

async function askWhere(app: App, name: string): Promise<ImportPlace | null> {
  if (!app.session.value) return 'film';
  const answer = await app.ask({
    title: `Where should “${name}” go?`,
    text: 'It can be a film of its own, a script to read beside yours, or another script in this film.',
    choices: [['cancel', 'Cancel'], ['reference', 'As a Reference'], ['script', 'In This Film'], ['film', 'As a New Film']],
    onCancel: 'cancel',
  });
  return answer === 'cancel' ? null : (answer as ImportPlace);
}

/** A PDF's real pages can be kept to read, or it can be turned into a script. */
async function choosePdf(app: App, { name, bytes }: ImportFile, place?: ImportPlace): Promise<Brought | null> {
  const { openPdf, whyNot } = await import('./pdf/open-pdf');
  const { hasWords } = await import('./pdf/read-pdf');
  let isReadable: boolean;
  try {
    const { pdf, close } = await openPdf(bytes);
    isReadable = await hasWords(pdf).finally(close);
  } catch (error) {
    return refuse(app, whyNot(error, name));
  }
  if (place !== 'reference') {
    const reading: [string, string] = ['reference', 'Open for Reference'];
    const answer = await app.ask(
      isReadable
        ? {
            title: `What’s “${name}” for?`,
            text: 'Its real pages can be kept to read beside your script, or it can be turned into a script you can change.',
            choices: [['cancel', 'Cancel'], reading, ['script', 'Turn into a Script']],
            onCancel: 'cancel',
          }
        : {
            title: `“${name}” is only pictures of pages`,
            text: 'It’s probably been scanned, so there are no words in it to turn into a script. You can still open the pages and read them beside yours.',
            choices: [['cancel', 'Cancel'], reading],
            onCancel: 'cancel',
          },
    );
    if (answer === 'cancel') return null;
    if (answer === 'script') return turnIntoScript(app, name, bytes, place);
  }
  const brought: Brought = { name, where: 'reference', what: { kind: 'pdf', bytes }, isToRead: place !== 'reference' };
  const films = app.home.value?.films ?? [];
  if (app.session.value || films.length === 0) return brought;
  const film = await app.choose({
    title: `Which film is “${name}” for?`,
    label: 'It’s kept with the film, ready to read beside your script.',
    choices: [['', 'A new film'], ...films.map((one): [string, string] => [one.key, one.name])],
    button: 'Open',
  });
  return film === null ? null : { ...brought, film: film || null };
}

/** Works out what every line of a PDF is, then shows you before anything's made. */
export async function turnIntoScript(app: App, name: string, bytes: Uint8Array, place?: ImportPlace): Promise<Brought | null> {
  const { openPdf, whyNot } = await import('./pdf/open-pdf');
  const { hasWords, readPdf } = await import('./pdf/read-pdf');
  const page = new Store(0);
  let isStopped = false;
  let progress: ReturnType<typeof setTimeout> | undefined;
  let read: ReadScript | null;
  let pages: number;
  let close = () => {};
  try {
    const opened = await openPdf(bytes);
    const { pdf } = opened;
    ({ close } = opened);
    pages = pdf.numPages;
    // A short one is done before you'd see this.
    progress = setTimeout(() => {
      app.dialog.set({ kind: 'progress', title: `Reading “${name}”`, page, pages, onClose: () => (isStopped = true) });
    }, 300);
    if (!(await hasWords(pdf))) return refuse(app, `“${name}” is only pictures of pages, so there are no words in it to turn into a script.`);
    read = await readPdf(pdf, (now) => page.set(now), () => isStopped);
  } catch (error) {
    return refuse(app, whyNot(error, name));
  } finally {
    close();
    clearTimeout(progress);
    if (app.dialog.value?.kind === 'progress') app.dialog.set(null);
  }
  return read && check(app, { name, read, pages, place });
}

/** Shows what was worked out, line by line, to change anything that isn't right. */
async function check(app: App, { place, ...found }: Omit<ToCheck, 'answer' | 'place'> & { place?: ImportPlace }): Promise<Brought | null> {
  const usual = app.session.value ? (place ?? 'script') : 'film';
  const made = await new Promise<Brought | null>((answer) => app.dialog.set({ kind: 'check-import', ...found, place: usual, answer }));
  app.dialog.set(null);
  return made;
}

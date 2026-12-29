import type { Node } from 'prosemirror-model';
import { newId } from '../id';
import { filmSettings, type FilmSettings, newScript, readScript, type Revision, schema, settingsOf } from '../script/schema';
import { hasTitlePage } from '../script/title-page';
import { emptyDetails, hasDetails } from './details';
import { filmPart, indexPart, type Parts, readJson, scriptPart, writeJson } from './parts';

export const fileFormat = 'scripter-project';

/**
 * When the format changes, add 1 to this number and a step in file.ts, so older projects always open.
 *   1: Scripter 0.1    2: credits on the title page (0.2)    3: a film with several scripts (0.3)
 */
export const fileVersion = 3;

/** One script in a film. The words are kept separately, so a list of scripts is quick to read. */
export interface ScriptEntry {
  /** Never changes, even when it's renamed. */
  id: string;
  name: string;
  isPinned: boolean;
  /** Counted the last time it was saved, so they can be shown without opening it. 0 means not yet. */
  pages: number;
  scenes: number;
  words: number;
  revisions: Revision[];
  createdAt: number;
  editedAt: number;
  /** Where you were writing, to carry on from there. */
  place: { line: string; offset: number } | null;
  /** The node board you had open, by its ID. */
  board: string;
}

/** A script just as it was when a revision was finished, so you can always go back and read it. */
export interface Version {
  id: string;
  script: string;
  /** The revision it was the end of. Null means the draft before any revisions. */
  revision: string | null;
  savedAt: number;
}

/** Something from outside the film, kept in it to read beside your own script. */
export interface Reference {
  id: string;
  /** A script made from another app's file, or a PDF with its pages just as they are. */
  kind: 'script' | 'pdf';
  name: string;
  addedAt: number;
}

/** What there is to read. */
export type Reading = { kind: 'script'; doc: Node } | { kind: 'pdf'; bytes: Uint8Array };

/** Something to read beside your script. */
export type Sight =
  | { kind: 'script'; id: string }
  | { kind: 'version'; id: string }
  | { kind: 'reference'; id: string }
  /** A script in another film. */
  | { kind: 'other'; film: string; id: string };

/** Everything about a film apart from what you've written in it. */
export interface FilmIndex {
  /** Never changes, even when the file is renamed or moved. Backups are filed under it. */
  id: string;
  /** Its title exactly as you typed it, because a file's name can't have everything a title can. */
  title: string;
  scripts: ScriptEntry[];
  /** The script that was open last. */
  open: string;
  versions: Version[];
  references: Reference[];
  /** What was open beside the script: nothing, one thing or two. */
  beside: Sight[];
  editedAt: number;
  /** New each time something in the film changes, so two copies can be compared without reading them. */
  revision: string;
}

export function newScriptEntry(name: string, id = newId()): ScriptEntry {
  const now = Date.now();
  return {
    id, name, isPinned: false, pages: 0, scenes: 0, words: 0, revisions: [], createdAt: now, editedAt: now, place: null, board: '',
  };
}

export function newFilm(script = newScriptEntry('Script 1')): FilmIndex {
  return {
    id: newId(),
    title: '',
    scripts: [script],
    open: script.id,
    versions: [],
    references: [],
    beside: [],
    editedAt: Date.now(),
    revision: newId(),
  };
}

export const writeIndex = (index: FilmIndex): Uint8Array =>
  writeJson({ format: fileFormat, version: fileVersion, ...index });

/** Reads the list of what's in a film. Anything that isn't there gets its usual value. */
export function readIndex(parts: Parts): FilmIndex {
  const { format: _format, version: _version, ...saved } = readJson(parts[indexPart]!) as Partial<FilmIndex> &
    Record<'format' | 'version', unknown>;
  const scripts = (saved.scripts ?? []).map((entry) => ({ ...newScriptEntry('', ''), ...entry }));
  const open = scripts.some(({ id }) => id === saved.open) ? saved.open! : scripts[0]!.id;
  const references = (saved.references ?? []).map((one) => ({ ...one, kind: one.kind ?? 'script' }));
  return { ...newFilm(), editedAt: 0, revision: '', ...saved, scripts, references, open };
}

/** The same film with an ID of its own, so it never shares backups with the one it came from, or gets in its way. */
export const separateFilm = (parts: Parts, title?: string): Parts => {
  const index = readIndex(parts);
  return { ...parts, [indexPart]: writeIndex({ ...index, id: newId(), title: title ?? index.title }) };
};

/** The settings that belong to the whole film. */
export function readFilmSettings(parts: Parts): FilmSettings {
  const saved = parts[filmPart] ? (readJson(parts[filmPart]) as Partial<FilmSettings>) : {};
  const usual = settingsOf(newScript());
  const settings = Object.fromEntries(filmSettings.map((name) => [name, saved[name] ?? usual[name]])) as FilmSettings;
  return { ...settings, details: { ...emptyDetails, ...settings.details } };
}

export const filmSettingsOf = (doc: Node): FilmSettings =>
  Object.fromEntries(filmSettings.map((name) => [name, doc.attrs[name]])) as FilmSettings;

/** A script with its film's own settings, so both can be changed, and undone, in one place. */
export const withFilmSettings = (doc: Node, settings: FilmSettings): Node =>
  schema.nodes.doc.create({ ...doc.attrs, ...settings }, doc.content);

const isFilled = (value: unknown) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

/** Whether there's anything in a film's script, or written about the film, that you'd miss. How it's set up doesn't count. */
export function hasAnything(doc: Node): boolean {
  const { details, titlePage, revisions, labelNames, shotList, boards, items, people, personFields, relationships, places } = settingsOf(doc);
  const first = doc.child(0);
  return (
    doc.textContent.trim() !== '' || doc.childCount > 1 || first.isAtom || Object.values(first.attrs.scene ?? {}).some(isFilled) ||
    hasDetails(details) || hasTitlePage(titlePage) || Object.keys(labelNames).length > 0 ||
    [revisions, shotList.rows, items, people, personFields, relationships, places].some(isFilled) ||
    // A board starts with a node for every scene, so those don't say anything.
    boards.length > 1 || boards.some(({ nodes, links, frames }) => nodes.some(({ kind }) => kind !== 'scene') || isFilled(links) || isFilled(frames))
  );
}

/** A new film with one script in it. Its pictures are added separately. */
export function filmWith(doc: Node, index = newFilm()): Parts {
  const { text, film } = writeScript(doc);
  const encode = (words: string) => new TextEncoder().encode(words);
  return { [indexPart]: writeIndex(index), [filmPart]: encode(film), [scriptPart(index.open)]: encode(text) };
}

/** One of the scripts in a film, by the name of its part. */
export const readPart = (parts: Parts, name: string): Node => readScript(readJson(parts[name]!));

export const scriptIn = (parts: Parts, id: string): Node =>
  withFilmSettings(readPart(parts, scriptPart(id)), readFilmSettings(parts));

const written = new WeakMap<object, string>();

function writeOnce(value: unknown, write = JSON.stringify as (value: unknown) => string): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  let text = written.get(value);
  if (text === undefined) written.set(value, (text = write(value)));
  return text;
}

const isForFilm = (name: string) => (filmSettings as readonly string[]).includes(name);

/**
 * A script as text to save, with its film's settings apart. Each line and setting is turned into
 * text once and remembered until it changes, so saving a long script while you type stays quick.
 */
export function writeScript(doc: Node): { text: string; settings: string; film: string } {
  const write = (belongs: (name: string) => boolean) =>
    Object.entries(doc.attrs)
      .filter(([name]) => belongs(name))
      .map(([name, value]) => `${JSON.stringify(name)}:${writeOnce(value)}`)
      .join(',');
  const settings = write((name) => !isForFilm(name));
  const lines = doc.content.content.map((line) => writeOnce(line, () => JSON.stringify(line.toJSON())));
  const text = `{"type":"doc","attrs":{${settings}},"content":[${lines.join(',')}]}`;
  return { text, settings, film: `{${write(isForFilm)}}` };
}

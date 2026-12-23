import { type Node, Schema } from 'prosemirror-model';
import type { ElementType } from './elements';

export const labelColours = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'] as const;
export type LabelColour = (typeof labelColours)[number];

export const statuses = ['Idea', 'Draft', 'Revised', 'Final'] as const;
export type Status = (typeof statuses)[number];

/** What you've written about a scene. It's kept with the scene's heading, so it moves with it. */
export interface SceneInfo {
  synopsis: string;
  notes: string;
  label: LabelColour | null;
  status: Status | null;
}

export const emptySceneInfo: SceneInfo = { synopsis: '', notes: '', label: null, status: null };

export interface TitlePage {
  title: string;
  credit: string;
  author: string;
  source: string;
  contact: string;
  date: string;
}

export const emptyTitlePage: TitlePage = {
  title: '',
  credit: '',
  author: '',
  source: '',
  contact: '',
  date: '',
};

/** The first words on a locked page. */
export interface LockedPage {
  id: string;
  offset: number;
  label: string;
}

export type Paper = 'a4' | 'letter';

/** Settings that belong to the script itself, so they're saved with it and can be undone. */
export interface ScriptSettings {
  titlePage: TitlePage;
  paper: Paper;
  /** Whether notes are printed. This moves page breaks, so the editor and the PDF share it. */
  printNotes: boolean;
  sceneNumbers: boolean;
  /** Printed at the top and bottom of every page. */
  header: string;
  footer: string;
  /** Where each page started when the pages were locked, or null while they're free to move. */
  lockedPages: LockedPage[] | null;
  /** Your own names for the label colours. */
  labelNames: Partial<Record<LabelColour, string>>;
}

export interface LineAttributes {
  /** Never changes, so other parts of the project can always find this line. */
  id: string;
  type: ElementType;
  /** The V.O. marker on a Character line. */
  vo: boolean;
  scene: SceneInfo | null;
}

export const schema = new Schema({
  nodes: {
    doc: {
      content: 'block+',
      attrs: {
        titlePage: { default: emptyTitlePage },
        paper: { default: 'a4', validate: 'string' },
        printNotes: { default: false, validate: 'boolean' },
        sceneNumbers: { default: true, validate: 'boolean' },
        header: { default: '', validate: 'string' },
        footer: { default: '', validate: 'string' },
        lockedPages: { default: null },
        labelNames: { default: {} },
      },
    },
    line: {
      group: 'block',
      content: 'inline*',
      attrs: {
        id: { default: '', validate: 'string' },
        type: { default: 'action', validate: 'string' },
        vo: { default: false, validate: 'boolean' },
        scene: { default: null },
      },
      // Keeps the element type when a whole line is pasted.
      defining: true,
      parseDOM: [
        {
          tag: 'p[data-type]',
          getAttrs: (element) => ({
            id: element.dataset.id ?? '',
            type: element.dataset.type,
            vo: element.dataset.vo === 'true',
            scene: element.dataset.scene ? JSON.parse(element.dataset.scene) : null,
          }),
        },
        ...['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre'].map((tag) => ({ tag })),
      ],
      toDOM: (node) => [
        'p',
        {
          class: 'line',
          'data-type': node.attrs.type,
          'data-id': node.attrs.id,
          ...(node.attrs.vo && { 'data-vo': 'true' }),
          ...(node.attrs.scene && { 'data-scene': JSON.stringify(node.attrs.scene) }),
        },
        0,
      ],
    },
    /** Two people speaking at once, side by side. */
    dual: {
      group: 'block',
      content: 'dualSide dualSide',
      isolating: true,
      parseDOM: [{ tag: 'div[data-dual]' }],
      toDOM: () => ['div', { class: 'dual', 'data-dual': '' }, 0],
    },
    dualSide: {
      content: 'line+',
      isolating: true,
      parseDOM: [{ tag: 'div[data-dual-side]' }],
      toDOM: () => ['div', { class: 'dual-side', 'data-dual-side': '' }, 0],
    },
    /** An omitted scene. Everything in it is kept here, ready to restore. */
    omitted: {
      group: 'block',
      atom: true,
      attrs: { id: { default: '', validate: 'string' }, lines: { default: [] } },
      parseDOM: [
        {
          tag: 'div[data-omitted]',
          getAttrs: (element) => ({
            id: element.dataset.id ?? '',
            lines: JSON.parse(element.dataset.omitted!),
          }),
        },
      ],
      toDOM: (node) => [
        'div',
        {
          class: 'omitted',
          'data-id': node.attrs.id,
          'data-omitted': JSON.stringify(node.attrs.lines),
        },
        'OMITTED',
      ],
    },
    text: { group: 'inline' },
    lineBreak: {
      group: 'inline',
      inline: true,
      selectable: false,
      leafText: () => '\n',
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br'],
    },
  },
  marks: {
    bold: {
      parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight=bold' }],
      toDOM: () => ['strong', 0],
    },
    italic: {
      parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
      toDOM: () => ['em', 0],
    },
    underline: {
      parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
      toDOM: () => ['u', 0],
    },
  },
});

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join('');
}

export function newLine(type: ElementType, text = '', attributes: Partial<LineAttributes> = {}): Node {
  return schema.nodes.line.create(
    { id: newId(), type, ...attributes },
    text ? schema.text(text) : null,
  );
}

export function newScript(): Node {
  return schema.nodes.doc.create(null, [newLine('scene')]);
}

/** Reads saved script data, and refuses anything damaged instead of loading part of it. */
export function readScript(json: unknown): Node {
  const doc = schema.nodeFromJSON(json);
  doc.check();
  return doc;
}

export function settingsOf(doc: Node): ScriptSettings {
  return doc.attrs as ScriptSettings;
}

export function lineOf(node: Node): LineAttributes {
  return node.attrs as LineAttributes;
}

/** The text of a line, with a line break counted as one character. */
export function textOf(node: Node): string {
  return node.textContent;
}

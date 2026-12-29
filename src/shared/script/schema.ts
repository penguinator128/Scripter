import { type Node, Schema } from 'prosemirror-model';
import { emptyDetails, type FilmDetails } from '../film/details';
import { type Item, type ItemCategory, startingCategories } from '../film/items';
import type { Person, PersonField, Place, Relationship } from '../film/people';
import { newId } from '../id';
import type { ElementType } from './elements';
import { type Board, firstBoards } from './board';
import type { Plan, Storyline } from './plan';
import { emptyShotList, type ShotList, usualFrame } from './shot-list';
import type { Sticky } from './stickies';
import { emptyTitlePage, type TitlePage } from './title-page';
import { readMark, type Watermark } from './watermark';

export { newId };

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
  /** Your own short tags, such as Flashback. */
  tags: string[];
  /** The storylines it's part of, by ID. */
  storylines: string[];
}

export const emptySceneInfo: SceneInfo = { synopsis: '', notes: '', label: null, status: null, tags: [], storylines: [] };

/** The colours each new version of a script is printed on, in their usual order. */
export const revisionColours = [
  'white', 'blue', 'pink', 'yellow', 'green', 'goldenrod', 'buff', 'salmon', 'cherry',
] as const;
export type RevisionColour = (typeof revisionColours)[number];

export interface Revision {
  id: string;
  name: string;
  colour: RevisionColour;
  /** Written the way you want it printed. */
  date: string;
}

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
  /** Whether scene headings and subheaders are bold. Scripts are printed both ways. */
  boldHeadings: boolean;
  /** Printed at the top and bottom of every script page. Never on the title page. */
  header: string;
  footer: string;
  /** Pale words or a logo behind the script. */
  watermark: Watermark | null;
  /** Everybody who gets a copy of their own, with their name on it. */
  copyNames: string[];
  revisions: Revision[];
  /** Whether anything you change is marked with the newest revision. */
  markChanges: boolean;
  /** Whether pages with changes are printed in the revision's colour. */
  colourPages: boolean;
  shotList: ShotList;
  boards: Board[];
  /** Your beats and acts, in the order of the story. */
  plan: Plan;
  storylines: Storyline[];
  /** Your notes in the space beside the script. */
  stickies: Sticky[];
  /** Where each page started when the pages were locked, or null while they're free to move. */
  lockedPages: LockedPage[] | null;
  /** Your own names for the label colours. */
  labelNames: Partial<Record<LabelColour, string>>;
  /** What you've written about the film. */
  details: FilmDetails;
  /** Things you've told the checks to leave alone. */
  ignored: string[];
  /** Everything the film needs, such as props and costumes. */
  items: Item[];
  itemCategories: ItemCategory[];
  /** The shape of the picture, such as 16:9. */
  frameShape: string;
  /** What you've written about the characters, the boxes you've added for them, and how they're connected. */
  people: Person[];
  personFields: PersonField[];
  relationships: Relationship[];
  /** What you've written about the places in your headings. */
  places: Place[];
}

/**
 * The settings that belong to the whole film. They're with whichever script is open, so Undo covers
 * them, but they're saved once, so every script in the film shares them.
 */
export const filmSettings = [
  'details', 'ignored', 'items', 'itemCategories', 'frameShape', 'people', 'personFields', 'relationships', 'places',
] as const satisfies (keyof ScriptSettings)[];
export type FilmSettings = Pick<ScriptSettings, (typeof filmSettings)[number]>;

export interface LineAttributes {
  /** Never changes, so other parts of the project can always find this line. */
  id: string;
  type: ElementType;
  /** The V.O. marker on a Character line. */
  vo: boolean;
  scene: SceneInfo | null;
  /** The revision this line last changed in. */
  revision: string | null;
  /** What this was before Cleanup sorted it. Lines from the same row share an ID. */
  original: { id: string; text: string } | null;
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
        boldHeadings: { default: true, validate: 'boolean' },
        header: { default: '', validate: 'string' },
        footer: { default: '', validate: 'string' },
        watermark: { default: null },
        copyNames: { default: [] },
        revisions: { default: [] },
        markChanges: { default: false, validate: 'boolean' },
        colourPages: { default: true, validate: 'boolean' },
        shotList: { default: emptyShotList },
        boards: { default: firstBoards },
        plan: { default: [] },
        storylines: { default: [] },
        stickies: { default: [] },
        lockedPages: { default: null },
        labelNames: { default: {} },
        details: { default: emptyDetails },
        ignored: { default: [] },
        items: { default: [] },
        itemCategories: { default: startingCategories },
        frameShape: { default: usualFrame, validate: 'string' },
        people: { default: [] },
        personFields: { default: [] },
        relationships: { default: [] },
        places: { default: [] },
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
        revision: { default: null, validate: 'string|null' },
        original: { default: null },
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
            revision: element.dataset.revision ?? null,
            original: element.dataset.original ? JSON.parse(element.dataset.original) : null,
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
          ...(node.attrs.revision && { 'data-revision': node.attrs.revision }),
          ...(node.attrs.original && { 'data-original': JSON.stringify(node.attrs.original) }),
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
    /** Words that say what one of the film's elements is. What you type after them isn't part of it. */
    item: {
      attrs: { id: { validate: 'string' } },
      inclusive: false,
      parseDOM: [{ tag: 'span[data-item]', getAttrs: (element) => ({ id: element.dataset.item }) }],
      toDOM: (mark) => ['span', { 'data-item': mark.attrs.id }, 0],
    },
    /**
     * Words that happen at the same time as a shot. The same words can go with several, and what you
     * type at the end of them happens then too.
     */
    shot: {
      attrs: { id: { validate: 'string' } },
      excludes: '',
      parseDOM: [{ tag: 'span[data-shot]', getAttrs: (element) => ({ id: element.dataset.shot }) }],
      toDOM: (mark) => ['span', { 'data-shot': mark.attrs.id }, 0],
    },
    /**
     * How some words in a speech are said, such as (getting quieter). It's kept with the words, and
     * drawn tiny above or below them. One can be inside another, so the tone can change partway.
     */
    tone: {
      attrs: {
        id: { validate: 'string' },
        above: { default: '', validate: 'string' },
        below: { default: '', validate: 'string' },
      },
      excludes: '',
      parseDOM: [
        {
          tag: 'span[data-tone]',
          getAttrs: ({ dataset }) => ({ id: dataset.tone, above: dataset.above ?? '', below: dataset.below ?? '' }),
        },
      ],
      toDOM: ({ attrs: { id, above, below } }) => ['span', { 'data-tone': id, 'data-above': above, 'data-below': below }, 0],
    },
    /** Words you've coloured in. They're one colour at a time, and what you type after them isn't coloured. */
    highlight: {
      attrs: { colour: { validate: 'string' } },
      inclusive: false,
      parseDOM: [{ tag: 'mark[data-colour]', getAttrs: (element) => ({ colour: element.dataset.colour }) }],
      toDOM: (mark) => ['mark', { 'data-colour': mark.attrs.colour }, 0],
    },
    /** What an arrow from a sticky note points at, so it stays on the same words. */
    arrow: {
      attrs: { id: { validate: 'string' } },
      excludes: '',
      inclusive: false,
      parseDOM: [{ tag: 'span[data-arrow]', getAttrs: (element) => ({ id: element.dataset.arrow }) }],
      toDOM: (mark) => ['span', { 'data-arrow': mark.attrs.id }, 0],
    },
  },
});

export function newLine(type: ElementType, text = '', attributes: Partial<LineAttributes> = {}): Node {
  return schema.nodes.line.create(
    { id: newId(), type, ...attributes },
    text ? schema.text(text) : null,
  );
}

export function newScript(settings: Partial<ScriptSettings> = {}): Node {
  return schema.nodes.doc.create(settings, [newLine('scene')]);
}

/** Reads saved script data, and refuses anything damaged instead of loading part of it. */
export function readScript(json: unknown): Node {
  const doc = schema.nodeFromJSON(json);
  doc.check();
  // Before 0.3, a watermark was only some words.
  const { watermark } = doc.attrs;
  return typeof watermark === 'string' ? doc.type.create({ ...doc.attrs, watermark: readMark(watermark) }, doc.content) : doc;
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

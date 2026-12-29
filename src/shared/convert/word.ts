import { unzipSync } from 'fflate';
import type { ElementType } from '../script/elements';
import type { Paper } from '../script/schema';
import { type Run, rowsIn } from './inline';
import { isName, type Paragraph } from './read-lines';
import type { TitleRow } from './title-rows';
import { childNamed, childrenNamed, type Element, readXml } from './xml';

// Word documents are a zip of XML files. Everything's measured in twentieths of a point, so a letter of a
// script, which is a tenth of an inch wide, is 144 across.
const letter = 144;

/** The names screenwriting templates give their styles. */
const styleTypes: [ElementType, RegExp][] = [
  ['scene', /^(?:scene ?heading|scene|slug ?line|slug|sp ?head(?:ing)?|script ?heading)$/i],
  ['parenthetical', /^(?:parenthetical|parentheses|wryly|direction)$/i],
  ['character', /^(?:character(?: ?name)?|cue|speaker|name)$/i],
  ['dialogue', /^(?:dialogue|dialog|speech)$/i],
  ['transition', /^(?:transition|cut)$/i],
  ['shot', /^(?:shot|camera)$/i],
  ['action', /^(?:action|scene ?description|description|direction ?text)$/i],
];

interface Look {
  left: number;
  first: number;
  align: string;
  before: number;
  after: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  caps: boolean;
}

const plainLook: Look = { left: 0, first: 0, align: '', before: 0, after: 0, bold: false, italic: false, underline: false, caps: false };

/** Word turns things on by naming them, unless it says 0. */
const isOn = (element: Element | undefined, before: boolean) => (element ? !/^(?:0|false|off|none)$/.test(element.attributes['w:val'] ?? '') : before);

/** What a style, or one paragraph, changes from the look it's based on. */
function lookOf(look: Look, paragraph: Element | undefined, words: Element | undefined): Look {
  const indent = childNamed(paragraph, 'w:ind')?.attributes ?? {};
  const spacing = childNamed(paragraph, 'w:spacing')?.attributes ?? {};
  const number = (value: string | undefined, before: number) => (value === undefined || Number.isNaN(Number(value)) ? before : Number(value));
  return {
    left: number(indent['w:left'] ?? indent['w:start'], look.left),
    first: number(indent['w:firstLine'], indent['w:hanging'] === undefined ? look.first : -Number(indent['w:hanging'])),
    align: childNamed(paragraph, 'w:jc')?.attributes['w:val'] ?? look.align,
    before: number(spacing['w:before'], look.before),
    after: number(spacing['w:after'], look.after),
    ...wordLook(look, words),
  };
}

const wordLook = (look: Look, words: Element | undefined) => ({
  bold: isOn(childNamed(words, 'w:b'), look.bold),
  italic: isOn(childNamed(words, 'w:i'), look.italic),
  underline: isOn(childNamed(words, 'w:u'), look.underline),
  caps: isOn(childNamed(words, 'w:caps'), look.caps),
});

/** Words that were taken out while changes were tracked, and things that aren't part of the writing. */
const skipped = new Set(['w:del', 'w:moveFrom', 'w:pPr', 'w:rPr', 'w:instrText', 'w:drawing', 'w:pict', 'mc:Fallback', 'w:footnoteReference', 'w:commentReference']);

export interface WordRead {
  paragraphs: Paragraph[];
  title: TitleRow[];
  /** Whether anything in it says which lines are which. Without that, it's read like notes. */
  hasLayout: boolean;
  /** The size of its paper, if it says. */
  paper: Paper | null;
}

/** Reads a .docx file. Null means it isn't one. */
export function readWord(bytes: Uint8Array): WordRead | null {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: ({ name }) => /^word\/(?:document|styles)\.xml$/.test(name) });
  } catch {
    return null;
  }
  const read = (name: string) => (files[name] ? readXml(new TextDecoder().decode(files[name])) : null);
  const body = childNamed(read('word/document.xml') ?? undefined, 'w:body');
  if (!body) return null;

  const sheet = read('word/styles.xml') ?? undefined;
  const styles = new Map(childrenNamed(sheet, 'w:style').map((style) => [style.attributes['w:styleId'] ?? '', style]));
  const defaults = childNamed(sheet, 'w:docDefaults');
  const start = lookOf(plainLook, childNamed(childNamed(defaults, 'w:pPrDefault'), 'w:pPr'), childNamed(childNamed(defaults, 'w:rPrDefault'), 'w:rPr'));
  const usual = childrenNamed(sheet, 'w:style').find(({ attributes }) => attributes['w:type'] === 'paragraph' && attributes['w:default'] === '1');
  const looks = new Map<string, Look>();
  const lookOfStyle = (id: string, depth = 0): Look => {
    const known = looks.get(id);
    const style = styles.get(id);
    if (known) return known;
    if (!style || depth > 20) return start;
    const parent = childNamed(style, 'w:basedOn')?.attributes['w:val'];
    const look = lookOf(parent ? lookOfStyle(parent, depth + 1) : start, childNamed(style, 'w:pPr'), childNamed(style, 'w:rPr'));
    looks.set(id, look);
    return look;
  };

  const paragraphs: Paragraph[] = [];
  let isAfterGap = true;
  let isNewPage = true;
  let page = 0;
  let after = 0;

  const addParagraph = (element: Element, half: Paragraph['half'] = null) => {
    const properties = childNamed(element, 'w:pPr');
    const styleId = childNamed(properties, 'w:pStyle')?.attributes['w:val'] ?? usual?.attributes['w:styleId'] ?? '';
    const style = childNamed(styles.get(styleId), 'w:name')?.attributes['w:val'] ?? styleId;
    const look = lookOf(lookOfStyle(styleId), properties, undefined);
    const runs: Run[] = [];
    if (childNamed(properties, 'w:pageBreakBefore')) [page, isNewPage] = [page + 1, true];
    let endsPage = false;
    const add = (text: string, { bold, italic, underline }: Omit<Run, 'text'>) => {
      const last = runs.at(-1);
      if (last && last.bold === bold && last.italic === italic && last.underline === underline) last.text += text;
      else runs.push({ text, bold, italic, underline });
    };
    const walk = (part: Element, words: Omit<Run, 'text'> & { caps: boolean }) => {
      for (const child of part.children) {
        if (typeof child === 'string' || skipped.has(child.name)) continue;
        const say = (text: string) => add(words.caps ? text.toUpperCase() : text, words);
        if (child.name === 'w:t') say(child.children.filter((one) => typeof one === 'string').join(''));
        else if (child.name === 'w:tab') say('\t');
        else if (child.name === 'w:noBreakHyphen') say('-');
        else if (child.name === 'w:br' || child.name === 'w:cr') {
          if (child.attributes['w:type'] === 'page') endsPage = true;
          else say('\n');
        } else if (child.name === 'w:r') {
          const properties = childNamed(child, 'w:rPr');
          const styled = childNamed(properties, 'w:rStyle')?.attributes['w:val'];
          const base = styled && styles.has(styled) ? wordLook({ ...look, ...words }, childNamed(styles.get(styled), 'w:rPr')) : words;
          walk(child, wordLook({ ...look, ...base }, properties));
        } else walk(child, words);
      }
    };
    const { bold, italic, underline, caps } = look;
    walk(element, { bold, italic, underline, caps });

    // Spaces and tabs at the start are only there to push it across.
    const text = runs.map((run) => run.text).join('');
    const lead = /^[ \t\u00a0]*/.exec(text)![0];
    const inset = Array.from(lead).reduce((width, one) => (one === '\t' ? (Math.floor(width / 5) + 1) * 5 : width + 1), 0);
    let cut = lead.length;
    for (const run of runs) {
      const from = Math.min(cut, run.text.length);
      run.text = run.text.slice(from).replace(/\u00a0/g, ' ');
      cut -= from;
    }
    const kept = runs.filter((run) => run.text);
    const last = kept.at(-1);
    if (last) last.text = last.text.trimEnd();
    if (kept.every((run) => !run.text.trim())) {
      isAfterGap = true;
      if (endsPage) [page, isNewPage] = [page + 1, true];
      return;
    }
    const words = kept.map((run) => run.text).join('');
    const paragraph = {
      runs: kept,
      text: words,
      page,
      indent: (look.left + look.first) / letter + inset,
      isCentred: look.align === 'center',
      isRight: look.align === 'right' || look.align === 'end',
      isAfterGap: isAfterGap || Math.max(after, look.before) >= 100,
      startsPage: false,
      endsPage: false,
      isFull: false,
      number: '',
      label: null,
      isBoxed: false,
      isSmall: false,
      half,
      kind: styleTypes.find(([, name]) => name.test(style))?.[0] ?? null,
      style,
    };
    if (isNewPage) paragraph.isAfterGap = true;
    // A name can be on the same paragraph as what's said, with only a new row between them.
    const rows = paragraph.kind ? [] : rowsIn(kept);
    const isSpeech = rows.length > 1 && isName(rows[0]!.map((run) => run.text).join(''));
    if (!isSpeech) paragraphs.push(paragraph);
    else {
      rows.forEach((runs, index) => {
        const text = runs.map((run) => run.text).join('');
        if (text.trim()) paragraphs.push({ ...paragraph, runs, text, isAfterGap: index === 0 && paragraph.isAfterGap });
      });
    }
    [isAfterGap, isNewPage, after] = [false, false, look.after];
    if (endsPage) [page, isNewPage] = [page + 1, true];
  };

  const readBlocks = (part: Element, half: Paragraph['half'] = null) => {
    for (const child of part.children) {
      if (typeof child === 'string' || skipped.has(child.name)) continue;
      if (child.name === 'w:p') addParagraph(child, half);
      else if (child.name === 'w:tr') {
        const cells = childrenNamed(child, 'w:tc');
        // Two speeches in a table are two people talking at once.
        const isDual = cells.length === 2 && cells.every((cell) => isName(textIn(childrenNamed(cell, 'w:p')[0])) && childrenNamed(cell, 'w:p').length > 1);
        cells.forEach((cell, index) => {
          isAfterGap = true;
          readBlocks(cell, isDual ? (index === 0 ? 'left' : 'right') : half);
        });
        isAfterGap = true;
      } else readBlocks(child, half);
    }
  };
  readBlocks(body);

  let half: Paragraph['half'] = null;
  for (const paragraph of paragraphs) {
    if (paragraph.half && !paragraph.kind) {
      paragraph.style = '';
      paragraph.kind = paragraph.half !== half ? 'character' : /^\(.*\)$/.test(paragraph.text) ? 'parenthetical' : 'dialogue';
    }
    half = paragraph.half;
  }

  const title = takeTitle(paragraphs);
  // Cues that are only in the middle of the row still sit further in than anything else.
  for (const paragraph of paragraphs) if (paragraph.isCentred && paragraph.indent < 3) paragraph.indent = isName(paragraph.text) ? 18 : 10;
  for (const paragraph of paragraphs) if (paragraph.isRight) paragraph.indent = Math.max(paragraph.indent, 35);
  // The action isn't always right at the margin.
  const indents = paragraphs.filter(({ isCentred, isRight }) => !isCentred && !isRight).map(({ indent }) => indent);
  const headings = paragraphs.filter(({ text, isCentred }) => !isCentred && /^\s*(?:INT|EXT|EST|I\/E)\b/.test(text)).map(({ indent }) => indent);
  const edge = Math.min(...(headings.length > 0 ? headings : indents), Infinity);
  if (Number.isFinite(edge)) for (const paragraph of paragraphs) paragraph.indent -= paragraph.isCentred || paragraph.isRight ? 0 : edge;

  const styled = paragraphs.filter(({ kind }) => kind !== null).length;
  const setIn = paragraphs.filter(({ text, indent }) => indent >= 8 && isName(text)).length;
  const size = childNamed(childrenNamed(body, 'w:sectPr').at(-1), 'w:pgSz')?.attributes;
  const paper = size ? (Number(size['w:h']) / Number(size['w:w']) > 1.35 ? 'a4' : 'letter') : null;
  return { paragraphs, title, hasLayout: styled >= Math.max(2, paragraphs.length * 0.2) || setIn >= 2, paper };
}

const textIn = (element: Element | undefined): string =>
  (element?.children ?? []).map((child) => (typeof child === 'string' ? child : child.name === 'w:pPr' ? '' : textIn(child))).join('').trim();

/** Takes off a first page with nothing but a title and names on it. */
function takeTitle(paragraphs: Paragraph[]): TitleRow[] {
  const end = paragraphs.findIndex(({ page }) => page !== paragraphs[0]!.page);
  if (end < 1 || end > 20) return [];
  const first = paragraphs.slice(0, end);
  const isTitle =
    first.every(({ text, kind }) => !/^\s*(?:INT|EXT|EST|I\/E)\b/.test(text) && kind !== 'scene' && kind !== 'dialogue') &&
    (first.some(({ text }) => /\bby\b/i.test(text)) || first.filter(({ isCentred }) => isCentred).length >= end / 2);
  if (!isTitle) return [];
  paragraphs.splice(0, end);
  return first.flatMap(({ text, isCentred, isRight, indent }) =>
    text.split('\n').map((row): TitleRow => ({
      text: row.replace(/\s+/g, ' ').trim(),
      side: isCentred || (indent >= 10 && indent < 35) ? 'Center' : isRight || indent >= 35 ? 'Right' : 'Left',
    })),
  );
}

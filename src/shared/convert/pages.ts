import { headingPrefix } from '../script/scenes';
import { addWords, type Run } from './inline';
import { isCapitals, isName, type Paragraph, transitionWords } from './read-lines';
import type { TitleRow } from './title-rows';

// Turns the words on a page back into paragraphs. A PDF only says where each piece of text goes, so this
// puts the rows back together, and leaves out what only belongs to the page, such as its number.

/** Some words on a page, in points from its top left corner. */
export interface PageText {
  text: string;
  x: number;
  /** The line its letters stand on. */
  y: number;
  width: number;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Written at an angle, the way watermarks are. */
  isTurned?: boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageOfText {
  width: number;
  height: number;
  texts: PageText[];
  /** Boxes drawn around words. */
  boxes: Box[];
}

/** Script letters are a tenth of an inch wide, so that's what everything's measured in. */
const letter = 7.2;

/** Words with nothing but ordinary spaces between them. */
interface Cell {
  x: number;
  right: number;
  text: string;
  runs: Run[];
}

interface Row {
  page: number;
  y: number;
  size: number;
  pieces: PageText[];
  cells: Cell[];
  number: string;
  label: Paragraph['label'];
  isBoxed: boolean;
}

const wordsOf = ({ cells }: Row) => cells.map(({ text }) => text).join('   ');

/** Cuts text that has a wide gap inside it, such as SAM          LEE. */
function piecesOf(text: PageText): PageText[] {
  const words = text.text.replace(/[\u00a0\u2000-\u200a\t]/g, ' ').replace(/[\u00ad\u200b]/g, '');
  const each = text.width / words.length;
  return Array.from(words.matchAll(/\S+(?: {1,2}\S+)*/g), ({ 0: part, index }) => ({
    ...text,
    text: part,
    x: text.x + index * each,
    width: part.length * each,
  }));
}

const isSameStyle = (one: Run, other: Omit<PageText, 'text'>) =>
  one.bold === other.bold && one.italic === other.italic && one.underline === other.underline;

function cellsIn(pieces: PageText[]): Cell[] {
  const cells: Cell[] = [];
  for (const piece of pieces) {
    const { bold, italic, underline } = piece;
    const cell = cells.at(-1);
    const gap = cell ? piece.x - cell.right : Infinity;
    if (!cell || gap > letter * 2.6 * Math.max(1, piece.size / 12)) {
      cells.push({ x: piece.x, right: piece.x + piece.width, text: piece.text, runs: [{ text: piece.text, bold, italic, underline }] });
      continue;
    }
    const each = piece.width / piece.text.length;
    const spaces = gap > piece.size * 0.15 ? ' '.repeat(Math.min(2, Math.max(1, Math.round(gap / each)))) : '';
    const last = cell.runs.at(-1)!;
    if (isSameStyle(last, piece)) last.text += spaces + piece.text;
    else {
      // The space goes with whichever words are plain.
      const isPlain = !last.bold && !last.italic && !last.underline;
      if (isPlain) last.text += spaces;
      cell.runs.push({ text: (isPlain ? '' : spaces) + piece.text, bold, italic, underline });
    }
    cell.text += spaces + piece.text;
    cell.right = Math.max(cell.right, piece.x + piece.width);
  }
  return cells;
}

function rowsOn({ texts, boxes }: PageOfText, page: number): Row[] {
  const rows: PageText[][] = [];
  const upright = texts.filter(({ isTurned }) => !isTurned).flatMap(piecesOf);
  for (const piece of upright.sort((one, other) => one.y - other.y || one.x - other.x)) {
    const row = rows.at(-1);
    if (row && piece.y - row[0]!.y <= Math.min(piece.size, row[0]!.size) * 0.35) row.push(piece);
    else rows.push([piece]);
  }
  return rows.map((row) => {
    const pieces: PageText[] = [];
    for (const piece of row.sort((one, other) => one.x - other.x)) {
      // Some apps make words bold by printing them twice.
      const twin = pieces.find(({ text, x }) => text === piece.text && Math.abs(x - piece.x) < 1.5);
      if (twin) twin.bold = true;
      else pieces.push({ ...piece });
    }
    const { x, y } = pieces[0]!;
    const isBoxed = boxes.some((box) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
    return { page, y, size: Math.max(...pieces.map(({ size }) => size)), pieces, cells: cellsIn(pieces), number: '', label: null, isBoxed };
  });
}

/** Whichever value there's most of, give or take a little. */
function usual(values: number[], step: number): number | null {
  const counts = new Map<number, number>();
  for (const value of values) {
    const near = Math.round(value / step);
    counts.set(near, (counts.get(near) ?? 0) + 1);
  }
  let best: number | null = null;
  let most = 0;
  for (const near of counts.keys()) {
    // Half of a step either way shouldn't split what belongs together.
    const count = (counts.get(near) ?? 0) + ((counts.get(near - 1) ?? 0) + (counts.get(near + 1) ?? 0)) / 2;
    if (count > most) [best, most] = [near, count];
  }
  if (best === null) return null;
  const near = values.filter((value) => Math.abs(value - best! * step) <= step).sort((one, other) => one - other);
  return near[Math.floor(near.length / 2)]!;
}

const pageNumber = /^(?:page\s*)?[(–-]?\s*\d{1,4}[A-Z]{0,2}\s*[.)–-]?(?:\s*(?:of|\/)\s*\d+)?$/i;
const sceneNumber = /^[A-Z]{0,2}\d{1,4}[A-Z]{0,3}\.?$/;
const numberedHeading = /^([A-Z]{0,2}\d{1,4}[A-Z]{0,3})\.?\s+(?=(?:INT|EXT|EST|I\/E)\b)/;
/** Whether these words start a scene, with its number in front of them or not. */
const startsScene = (text: string) => headingPrefix.test(text) || numberedHeading.test(text);
const carriesOn = /^\(?(?:CONTINUED|CONT['’]?D)\s*:?\)?:?(?:\s*\(\d+\))?$/i;
const saysMore = /^\(?MORE\)?$/i;
const labels: Record<string, Paragraph['label']> = { '[SFX]': 'audio', '[TEXT]': 'text', '[NOTE]': 'note' };

/** Leaves out page numbers, and anything at the top or bottom that's on page after page. */
function withoutRunners(pages: Row[][], sizes: PageOfText[]): Row[][] {
  const nameOf = (row: Row) => wordsOf(row).replace(/\d+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const isAtEdge = ({ page, y }: Row) => y < sizes[page]!.height * 0.092 || y > sizes[page]!.height * 0.92;
  const seenOn = new Map<string, Set<number>>();
  const places = new Map<string, Set<number>>();
  const note = (map: Map<string, Set<number>>, key: string, page: number) => map.set(key, (map.get(key) ?? new Set()).add(page));
  for (const row of pages.flat()) {
    if (isAtEdge(row)) note(seenOn, nameOf(row), row.page);
    note(places, `${nameOf(row)}|${Math.round(row.y / 3)}`, row.page);
  }
  // A number by itself at the very top or bottom counts up with the pages.
  const steps = new Map<number, number>();
  const stepOf = (row: Row) => (pageNumber.test(wordsOf(row).trim()) ? Number(/\d+/.exec(wordsOf(row))![0]) - row.page : null);
  const isEnd = (row: Row) => row === pages[row.page]![0] || row === pages[row.page]!.at(-1);
  for (const row of pages.flatMap((rows) => (rows.length > 1 ? [rows[0]!, rows.at(-1)!] : []))) {
    const step = stepOf(row);
    if (step !== null) steps.set(step, (steps.get(step) ?? 0) + 1);
  }
  const isRunner = (row: Row) => {
    const words = wordsOf(row).trim();
    const step = isEnd(row) ? stepOf(row) : null;
    if (step !== null && steps.get(step)! > 1) return true;
    if (isAtEdge(row)) {
      const isNumbered = row.cells.some(({ text }) => pageNumber.test(text)) && !row.cells.some(({ text }) => startsScene(text));
      if (pageNumber.test(words) || isNumbered || seenOn.get(nameOf(row))!.size > 1) return true;
    }
    const pagesWithIt = places.get(`${nameOf(row)}|${Math.round(row.y / 3)}`)!.size;
    return nameOf(row) !== '' && pagesWithIt >= 4 && pagesWithIt >= pages.length * 0.6;
  };
  return pages.map((rows, page) =>
    rows
      .filter((row) => !isRunner(row))
      .map((row, index) => {
        // A page number can share the first row.
        const last = row.cells.at(-1)!;
        const isNumber = index === 0 && row.cells.length > 1 && /^\d{1,4}\.$/.test(last.text) && last.x > sizes[page]!.width * 0.75;
        const isForScene = startsScene(row.cells.at(-2)?.text ?? '') || row.cells[0]!.text === last.text;
        return isNumber && !isForScene ? { ...row, cells: row.cells.slice(0, -1) } : row;
      }),
  );
}

/** Takes scene numbers and revision stars off a row, and the labels Scripter prints. */
function readMargins(row: Row, width: number): Row {
  let cells = row.cells.filter(({ text, x }) => !(/^\*+$/.test(text) && (x > width * 0.8 || x < width * 0.12)));
  let { number, label } = row;
  const [first, second] = cells;
  const last = cells.at(-1);
  if (first && second && sceneNumber.test(first.text) && (headingPrefix.test(second.text) || last!.text === first.text)) {
    number = first.text.replace(/\.$/, '');
    cells = cells.slice(1);
    if (cells.length > 1 && last!.text.replace(/\.$/, '') === number) cells = cells.slice(0, -1);
  } else if (second && headingPrefix.test(first!.text) && sceneNumber.test(last!.text)) {
    number = last!.text.replace(/\.$/, '');
    cells = cells.slice(0, -1);
  } else if (first && numberedHeading.test(first.text)) {
    const [whole, found] = numberedHeading.exec(first.text)!;
    number = found!;
    const each = (first.right - first.x) / first.text.length;
    const pieces = row.pieces.flatMap((piece) => {
      const skipped = Math.max(0, Math.ceil((first.x + whole.length * each - piece.x) / each - 0.5));
      return piece.text.length > skipped ? [{ ...piece, text: piece.text.slice(skipped), x: piece.x + skipped * each, width: piece.width - skipped * each }] : [];
    });
    cells = cellsIn(pieces);
    const end = cells.at(-1)!;
    if (cells.length > 1 && end.text.replace(/\.$/, '') === number) cells = cells.slice(0, -1);
  }
  if (cells.length > 1 && labels[cells[0]!.text]) {
    label = labels[cells[0]!.text]!;
    cells = cells.slice(1);
  }
  return { ...row, cells, number, label };
}

/** One row of words. Any wide gaps are kept as a few spaces. */
function wholeCell(cells: Cell[]): Cell {
  const [first, ...others] = cells;
  if (others.length === 0) return first!;
  const runs = [...first!.runs.map((run) => ({ ...run }))];
  for (const cell of others) runs.push({ ...cell.runs[0]!, text: `   ${cell.runs[0]!.text}` }, ...cell.runs.slice(1));
  return { x: first!.x, right: others.at(-1)!.right, text: cells.map(({ text }) => text).join('   '), runs };
}

export interface PagesRead {
  paragraphs: Paragraph[];
  /** What's on the title page, if there is one. */
  title: TitleRow[];
}

/** Puts the paragraphs back together from where everything sits on each page. */
export function readPages(sizes: PageOfText[]): PagesRead {
  const all = sizes.map(rowsOn);
  const size = usual(all.flat().flatMap(({ pieces }) => pieces.flatMap((piece) => Array<number>(Math.ceil(piece.text.length / 10)).fill(piece.size))), 0.5) ?? 12;
  // Large words that are on more than one page are a watermark, whichever way up they are.
  const large = new Map<string, number>();
  for (const row of all.flat()) if (row.size > size * 1.9) large.set(wordsOf(row), (large.get(wordsOf(row)) ?? 0) + 1);
  const pages = withoutRunners(all.map((rows) => rows.filter((row) => !((large.get(wordsOf(row)) ?? 0) > 1))), sizes);

  const title = isTitlePage(pages, sizes) ? titleRows(pages.shift()!, sizes[0]!) : [];
  const rows = pages
    .flatMap((page) => page.map((row) => readMargins(row, sizes[row.page]!.width)).filter(({ cells }) => cells.length > 0))
    .filter((row, index, all) => {
      const isEdge = all[index - 1]?.page !== row.page || all[index + 1]?.page !== row.page;
      return !(isEdge && carriesOn.test(wordsOf(row)));
    });
  const spacing = spacingOf(rows, size);
  const isAfterGap = (index: number) => {
    const [before, row] = [rows[index - 1], rows[index]!];
    return before?.page !== row.page || row.y - before.y > spacing * 1.4;
  };

  // The left edge is wherever scene headings start.
  const headingStarts = rows.filter(({ cells, number }) => number || (headingPrefix.test(cells[0]!.text) && isCapitals(cells[0]!.text)));
  const starts = rows.map(({ cells }) => cells[0]!.x);
  const common = [...new Set(starts.map((x) => Math.round(x / 3)))].filter(
    (near) => starts.filter((x) => Math.abs(x / 3 - near) <= 1).length >= Math.max(2, starts.length * 0.05),
  );
  const edge = usual(headingStarts.map(({ cells }) => cells[0]!.x), 2) ?? (common.length > 0 ? Math.min(...common) * 3 : Math.min(...starts));
  const indentOf = (x: number) => (x - edge) / letter;

  /** How far rows that start in the same place reach, so it's clear when one was cut short on purpose. */
  const reaches = new Map<number, number>();
  const reachOf = (x: number): number => {
    const near = Math.round(indentOf(x) * 4);
    let reach = reaches.get(near);
    if (reach === undefined) {
      const rights = rows
        .filter(({ cells }) => Math.abs(cells[0]!.x - x) < letter * 0.6)
        .map(({ cells }) => cells.at(-1)!.right)
        .sort((one, other) => one - other);
      reaches.set(near, (reach = rights[Math.ceil((rights.length - 1) * 0.97)]!));
    }
    return reach;
  };
  /** Whether the first word of the next row would have had room on the end of this one. */
  const hasRoom = (cell: Cell, next: Cell, reach: number): boolean => {
    const each = (next.right - next.x) / next.text.length;
    const word = /^\S*?(?:(?<=[\p{L}\p{N}])-|(?=\s|$))/u.exec(next.text)![0].length;
    return cell.right + (word + 1) * each < reach - letter;
  };

  // Some scripts have everything at the left edge, names included.
  const looksNamed = (index: number) => {
    const [row, next] = [rows[index]!, rows[index + 1]];
    if (!next || row.cells.length > 1 || !isName(row.cells[0]!.text) || !isAfterGap(index) || isAfterGap(index + 1)) return false;
    return !isCapitals(next.cells[0]!.text);
  };
  const named = rows.flatMap((_row, index) => (looksNamed(index) ? [indentOf(rows[index]!.cells[0]!.x)] : []));
  const isFlat = named.length > 1 && !named.some((indent) => indent >= 8);

  const paragraphs: Paragraph[] = [];
  let cells: Cell[] = [];
  const lowest = Math.max(...rows.map(({ y, page }) => y / sizes[page]!.height));

  const finish = () => {
    const paragraph = paragraphs.at(-1);
    if (cells.length === 0 || !paragraph) return;
    // Speeches can be narrower than the action and still start in the same place.
    const own = Math.max(...cells.map(({ right }) => right));
    const isEven = cells.length > 2 && cells.every((cell, index) => index === 0 || !hasRoom(cells[index - 1]!, cell, own));
    const reach = isEven ? own : reachOf(cells[0]!.x);
    paragraph.runs = cells.reduce<Run[]>(
      (runs, cell, index) => (index === 0 ? cell.runs : addWords(runs, cell.runs, hasRoom(cells[index - 1]!, cell, reach))),
      [],
    );
    paragraph.text = paragraph.runs.map(({ text }) => text).join('');
    cells = [];
  };

  /** Two people talking at once, side by side. Returns the row after them. */
  const readDual = (start: number): number => {
    let end = start + 1;
    while (rows[end] && !isAfterGap(end) && !rows[end]!.number) end++;
    const both = rows.slice(start, end);
    // The names are as far apart as the two columns are, so anything over halfway belongs to the second one.
    const [one, other] = both[0]!.cells;
    const starts = both.flatMap(({ cells }) => cells.map(({ x }) => x));
    const halfway = Math.min(...starts) + (other!.x - one!.x) / 2;
    const middle = Math.min(...starts.filter((x) => x > halfway)) - letter;
    for (const half of ['left', 'right'] as const) {
      const lines = both.flatMap(({ pieces, y }) => {
        const cells = cellsIn(pieces.filter(({ x, text }) => !/^\*+$/.test(text) && (half === 'left' ? x < middle : x >= middle)));
        return cells.length > 0 ? [{ y, cell: wholeCell(cells) }] : [];
      });
      const reach = Math.max(...lines.map(({ cell }) => cell.right));
      let isOpen = false;
      lines.forEach(({ cell }, index) => {
        const isDirection = isOpen || /^\(/.test(cell.text);
        const kind = index === 0 ? 'character' : isDirection ? 'parenthetical' : 'dialogue';
        const last = paragraphs.at(-1);
        const isSame = index > 0 && last?.kind === kind && (kind === 'dialogue' || isOpen);
        if (isSame) {
          last!.runs = addWords(last!.runs, cell.runs, kind === 'dialogue' && hasRoom(lines[index - 1]!.cell, cell, reach));
          last!.text = last!.runs.map(({ text }) => text).join('');
        } else paragraphs.push({ ...plainParagraph(cell, both[0]!), kind, half, isAfterGap: index === 0 && half === 'left' });
        isOpen = isDirection && !/\)\s*$/.test(cell.text);
      });
    }
    return end;
  };
  const plainParagraph = (cell: Cell, row: Row): Paragraph => {
    const { width, height } = sizes[row.page]!;
    const middle = (cell.x + cell.right) / 2;
    return {
      runs: cell.runs,
      text: cell.text,
      page: row.page,
      indent: indentOf(cell.x),
      isCentred: Math.min(Math.abs(middle - width / 2), Math.abs(middle - (edge + width - 72) / 2)) < letter * 1.2,
      isRight: cell.x > width * 0.55 && cell.right > width * 0.78,
      isAfterGap: false,
      startsPage: false,
      isFull: false,
      endsPage: row.y / height > lowest - (spacing * 3) / height,
      number: row.number,
      label: row.label,
      isBoxed: row.isBoxed,
      isSmall: row.size < size * 0.75,
      half: null,
      kind: null,
      style: '',
    };
  };

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]!;
    const [left, right] = row.cells;
    const isPair = row.cells.length === 2 && isName(left!.text) && isName(right!.text) && !row.label;
    if (isPair && isAfterGap(index) && rows[index + 1] && !isAfterGap(index + 1)) {
      finish();
      index = readDual(index) - 1;
      continue;
    }
    const cell = wholeCell(row.cells);
    const last = paragraphs.at(-1);
    if (last && cells.length > 0 && belongs(last, cells, row, cell, index)) {
      cells.push(cell);
      last.endsPage = plainParagraph(cell, row).endsPage;
      continue;
    }
    finish();
    const before = rows[index - 1];
    paragraphs.push({ ...plainParagraph(cell, row), isAfterGap: isAfterGap(index), startsPage: before?.page !== row.page });
    cells = [cell];
  }
  finish();

  /** Whether a row carries on with the paragraph above it. */
  function belongs(last: Paragraph, cells: Cell[], row: Row, cell: Cell, index: number): boolean {
    const [first, before] = [cells[0]!, cells.at(-1)!];
    if (isAfterGap(index) || row.number || (row.label && row.label !== last.label) || row.size < size * 0.75 || last.isSmall) return false;
    const text = cells.map(({ text }) => text).join(' ');
    const isInset = last.indent > 3 || isFlat;
    // A direction can be on a few rows, and the later ones start a little further in.
    if (isInset && text.startsWith('(') && indentOf(cell.x) - last.indent < 3 && indentOf(cell.x) - last.indent > -1.5) {
      return !/\)\s*$/.test(text);
    }
    if (isInset && /^\(.*\)$/.test(cell.text) && !last.isBoxed) return false;
    const isInLine =
      Math.abs(cell.x - first.x) < letter * 1.5 ||
      Math.abs(cell.x + cell.right - before.x - before.right) < letter * 1.5 ||
      (last.isRight && Math.abs(cell.right - before.right) < letter);
    if (!isInLine) return false;
    if (cells.length === 1 && (isInset || isFlat) && !last.label && looksNamed(index - 1)) return false;
    if (headingPrefix.test(text) && isCapitals(text)) return isCapitals(cell.text) && !hasRoom(before, cell, reachOf(first.x));
    if (transitionWords.test(text) || (cells.length === 1 && saysMore.test(text))) return false;
    return !saysMore.test(cell.text);
  }

  // A speech or some action can carry on over the page.
  paragraphs.forEach((paragraph, index) => {
    const next = paragraphs[index + 1];
    if (!next?.startsPage || next.half || paragraph.half) return;
    const last = rows.findLast(({ page }) => page === paragraph.page)!;
    const first = rows.find(({ page }) => page === next.page)!;
    const cell = wholeCell(last.cells);
    paragraph.isFull = !hasRoom(cell, wholeCell(first.cells), reachOf(cell.x));
  });
  const kept: Paragraph[] = [];
  let isMore = false;
  for (const paragraph of paragraphs) {
    const saysSo = saysMore.test(paragraph.text) && paragraph.text.startsWith('(');
    if (!saysSo) kept.push({ ...paragraph, isAfterMore: isMore && paragraph.startsPage });
    isMore = saysSo;
  }
  return { paragraphs: kept, title };
}

/** How far apart two rows are with nothing between them. */
function spacingOf(rows: Row[], size: number): number {
  const steps = rows
    .flatMap((row, index) => (rows[index - 1]?.page === row.page ? [row.y - rows[index - 1]!.y] : []))
    .filter((step) => step > size * 0.9 && step < size * 3)
    .sort((one, other) => one - other);
  const single = steps.filter((step) => step < size * 1.35);
  if (single.length > steps.length * 0.03) return single[Math.floor(single.length / 2)]!;
  // With the rows further apart than that, it's the closest they often are.
  const often = Math.max(1, Math.floor(steps.length * 0.1));
  const close = steps.find((step, index) => (steps[index + often] ?? Infinity) - step < size * 0.1) ?? steps[0] ?? size;
  // A few rows that are all far apart have gaps between them. A whole script like that is double-spaced.
  return close > size * 1.8 && steps.length < 30 ? size : close;
}

/** A page at the start with only a few words on it, and no scenes. */
function isTitlePage(pages: Row[][], sizes: PageOfText[]): boolean {
  const [first, ...others] = pages;
  if (!first || first.length === 0 || first.length > 30 || others.every((rows) => rows.length === 0)) return false;
  const texts = first.map(wordsOf);
  if (texts.some((text) => headingPrefix.test(text) || /^FADE IN\b/i.test(text))) return false;
  const { width, height } = sizes[0]!;
  const middles = first.filter(({ cells }) => Math.abs((cells[0]!.x + cells.at(-1)!.right) / 2 - width / 2) < width * 0.06);
  return first[0]!.y > height * 0.12 && (texts.some((text) => /\bby\b/i.test(text)) || middles.length >= first.length / 3);
}

function titleRows(rows: Row[], { width }: PageOfText): TitleRow[] {
  const found: (TitleRow & { y: number; size: number })[] = [];
  for (const { cells, y, size } of rows) {
    for (const { x, right, text } of cells) {
      const isMiddle = Math.abs((x + right) / 2 - width / 2) < width * 0.06;
      found.push({ text: text.replace(/\s+/g, ' '), side: isMiddle ? 'Center' : x < width * 0.45 ? 'Left' : 'Right', y, size });
    }
  }
  // A long title is on a few rows.
  const middle = found.filter(({ side }) => side === 'Center');
  const [title, ...others] = middle;
  let last = title;
  for (const row of others) {
    if (!last || row.y - last.y > row.size * 1.6 || Math.abs(row.size - title!.size) > 1 || isCapitals(row.text) !== isCapitals(title!.text)) break;
    if (/\bby\b/i.test(row.text)) break;
    title!.text += ` ${row.text}`;
    found.splice(found.indexOf(row), 1);
    last = row;
  }
  return found.map(({ text, side }) => ({ text, side }));
}

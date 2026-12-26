/** Words to show, some of them bold. */
export type Words = { text: string; isBold: boolean }[];

/** Release notes, ready to lay out. There's never any HTML in them. */
export type NoteBlock =
  | { kind: 'heading'; words: Words }
  | { kind: 'paragraph'; words: Words }
  | { kind: 'list'; isNumbered: boolean; items: { words: Words; inside: NoteBlock[] }[] };

/** What's new in one version, as it was written for the Releases page. */
export interface VersionNotes {
  version: string;
  text: string;
}

/** Parts that only help you download it in the first place. */
const leftOut = /^(which file to download|download|the first time you open it|what[’']s been tested)$/i;

/** These go without saying, because it's all under "What's new" already. */
const goesWithoutSaying = /^what[’']s (new|in it)$/i;

const heading = /^(#{1,6})\s+(.*?)\s*#*$/;
const point = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const nothingToRead = /^\s*(\||<|!\[|([-*_]\s*){3,}$)/;

/** Links become their words, and only bold is kept. Apostrophes are curly, like everywhere else in the app. */
function readWords(text: string): Words {
  const plain = text
    .replace(/<[^>]*>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(?<=\p{L})'/gu, '’');
  const words = plain.split(/\*\*(.+?)\*\*/).map((part, index) => ({ text: part.replace(/(^|\W)[*_](\S.*?)[*_](?=\W|$)/g, '$1$2'), isBold: index % 2 === 1 }));
  return words.filter(({ text }) => text);
}

const nameOf = (words: Words) => words.map(({ text }) => text).join('').trim();

/** Turns release notes into plain blocks: headings, paragraphs and lists. Tables, pictures and code are left out. */
export function readNotes(markdown: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  /** The list being read, and any lists inside its last point, with how far in each one is. */
  let lists: { depth: number; list: NoteBlock & { kind: 'list' } }[] = [];
  let isInCode = false;
  let isLeftOut = false;
  let isNewParagraph = true;
  for (const line of markdown.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      isInCode = !isInCode;
      continue;
    }
    if (isInCode) continue;
    const isHeading = heading.exec(line);
    if (isHeading) {
      const words = readWords(isHeading[2]!);
      const name = nameOf(words);
      isLeftOut = leftOut.test(name);
      lists = [];
      if (name && !isLeftOut && !goesWithoutSaying.test(name)) blocks.push({ kind: 'heading', words });
      isNewParagraph = true;
      continue;
    }
    if (isLeftOut) continue;
    if (!line.trim()) {
      isNewParagraph = true;
      continue;
    }
    const found = point.exec(line);
    if (found && !nothingToRead.test(line)) {
      const depth = found[1]!.length;
      while (lists.length > 0 && lists.at(-1)!.depth > depth) lists.pop();
      const last = lists.at(-1);
      const item = { words: readWords(found[3]!), inside: [] };
      if (last && depth < last.depth + 2) last.list.items.push(item);
      else {
        const list = { kind: 'list' as const, isNumbered: found[2] !== undefined, items: [item] };
        (last ? last.list.items.at(-1)!.inside : blocks).push(list);
        lists.push({ depth, list });
      }
      isNewParagraph = false;
      continue;
    }
    if (nothingToRead.test(line)) continue;
    // The rest of a point that goes on to another line, or of a paragraph.
    const before = lists.at(-1)?.list.items.at(-1) ?? blocks.at(-1);
    const goesOn = !isNewParagraph && before && 'words' in before && (!('kind' in before) || before.kind === 'paragraph');
    if (goesOn) before.words.push({ text: ' ', isBold: false }, ...readWords(line.trim()));
    else {
      lists = [];
      blocks.push({ kind: 'paragraph', words: readWords(line.trim()) });
    }
    isNewParagraph = false;
  }
  // A heading with nothing under it has nothing to say.
  return blocks.filter((block, index) => block.kind !== 'heading' || (blocks[index + 1] && blocks[index + 1]!.kind !== 'heading'));
}

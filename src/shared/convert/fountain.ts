import type { Node } from 'prosemirror-model';
import { creditLines, readCredit } from '../script/credits';
import { voiceoverMark } from '../script/elements';
import { headingPrefix, listScenes } from '../script/scenes';
import { emptySceneInfo, lineOf, newId, schema, settingsOf, textOf } from '../script/schema';
import { emptyTitlePage, type TitlePage } from '../script/title-page';
import { cueFrom, lineFrom, plainRun, printedRunsOf, type Run, textOfRuns, trimRuns } from './inline';

// Fountain is plain text that other screenwriting apps can read. See https://fountain.io/syntax

const cueText = /^[^a-z]*\p{Lu}[^a-z]*(?:\s*\([^)]*\))*\s*\^?$/u;
const transitionText = /^[^a-z]*TO:$/;
const fadeIn = /^FADE IN[:.]?$/i;
const forced = /^[.!@>~=#]/;

function write(runs: Run[]): string {
  return runs
    .map(({ text, bold, italic, underline }) => {
      const escaped = text.replace(/[\\*_]|\[\[|\/\*/g, '\\$&');
      // Fountain only reads a style when it touches a word, so spaces go outside it.
      const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(escaped)!;
      if (!words) return escaped;
      const stars = (bold ? '**' : '') + (italic ? '*' : '');
      const line = underline ? '_' : '';
      // A style can't carry over to the next row, so each row gets its own.
      const styled = words.split('\n').map((row) => (row ? line + stars + row + stars + line : row));
      return before + styled.join('\n') + after;
    })
    .join('');
}

export function toFountain(doc: Node): string {
  const { titlePage, sceneNumbers } = settingsOf(doc);
  const blocks: string[] = [];
  const numbers = new Map(listScenes(doc).map((scene) => [scene.id, scene]));

  const addLine = (line: Node, isSecond = false) => {
    const { id, type, vo } = lineOf(line);
    const runs = printedRunsOf(line);
    const text = write(runs);
    const words = textOfRuns(runs).trim();
    if (!words) return;
    const follow = (part: string) => {
      blocks[blocks.length - 1] += `\n${part}`;
    };
    switch (type) {
      case 'scene': {
        const scene = numbers.get(id);
        const start = headingPrefix.test(words) && !words.startsWith('.') ? '' : '.';
        const number = sceneNumbers && scene ? ` #${scene.number}#` : '';
        blocks.push(start + text.replaceAll('\n', ' ') + number);
        if (scene?.info.synopsis) blocks.push(scene.info.synopsis.split('\n').map((row) => `= ${row}`).join('\n'));
        return;
      }
      case 'character': {
        const cue = text.replaceAll('\n', ' ') + (vo ? voiceoverMark : '');
        blocks.push((cueText.test(cue) && !headingPrefix.test(cue) && !transitionText.test(cue) ? '' : '@') + cue + (isSecond ? ' ^' : ''));
        return;
      }
      case 'parenthetical':
        return follow(text.replaceAll('\n', ' '));
      case 'dialogue':
        // Two spaces keep an empty row inside a speech.
        return follow(text.replace(/\n(?=\n|$)/g, '\n  '));
      case 'transition':
        blocks.push(transitionText.test(words) ? text : `> ${text}`);
        return;
      case 'note':
        blocks.push(`[[${textOfRuns(runs).replaceAll(']]', '] ]')}]]`);
        return;
      case 'subheader':
        blocks.push(`**${write(runs.map((run) => ({ ...run, bold: false })))}**`);
        return;
      case 'quote':
        blocks.push(
          write(runs.map((run) => ({ ...run, italic: true })))
            .split('\n')
            .map((row) => `> ${row} <`)
            .join('\n'),
        );
        return;
      default: {
        const isPlain =
          type === 'fade' ||
          (!forced.test(words) && !headingPrefix.test(words) && !cueText.test(words) && !transitionText.test(words));
        blocks.push((isPlain ? '' : '!') + text);
      }
    }
  };

  doc.forEach((node) => {
    if (node.type.name === 'line') addLine(node);
    else if (node.type.name === 'dual') {
      node.forEach((side, _offset, index) => side.forEach((line) => addLine(line, index === 1)));
    } else {
      const lines = (node.attrs.lines as unknown[]).map((line) => schema.nodeFromJSON(line));
      const words = lines.map((line) => textOf(line)).join('\n\n').replaceAll('*/', '* /');
      blocks.push(`/* OMITTED\n\n${words}\n*/`);
    }
  });
  const front = titleKeys(titlePage);
  return `${front ? `${front}\n\n` : ''}${blocks.join('\n\n')}\n`;
}

function titleKeys(page: TitlePage): string {
  const [first, ...others] = creditLines(page.credits);
  const split = first && /^(.* by) (.*)$/.exec(first.automatic);
  const keys: [string, string][] = [
    ['Title', page.title],
    ['Credit', split ? split[1]! : ''],
    ['Author', split ? split[2]! : (first?.automatic ?? '')],
    ['Crew', others.map(({ automatic }) => automatic).join('\n')],
    ['Source', page.source],
    ['Notes', page.draftNote],
    ['Draft date', page.date],
    ['Contact', page.contact],
    ['Copyright', page.copyright],
  ];
  return keys
    .filter(([, value]) => value.trim())
    .map(([key, value]) => {
      const rows = value.trim().split('\n');
      return rows.length === 1 ? `${key}: ${rows[0]}` : `${key}:\n${rows.map((row) => `    ${row}`).join('\n')}`;
    })
    .join('\n');
}

/** Reads **bold**, *italic* and _underline_. */
function read(text: string): Run[] {
  const runs: Run[] = [];
  const add = (part: string, style: Omit<Run, 'text'>) => {
    if (!part) return;
    const last = runs.at(-1);
    if (last && last.bold === style.bold && last.italic === style.italic && last.underline === style.underline) {
      last.text += part;
    } else runs.push({ text: part, ...style });
  };
  const parse = (part: string, style: Omit<Run, 'text'>) => {
    let plain = '';
    let index = 0;
    while (index < part.length) {
      if (part[index] === '\\' && /[*_\\[/]/.test(part[index + 1] ?? '')) {
        plain += part[index + 1];
        index += 2;
        continue;
      }
      const mark = /^(\*\*\*|\*\*|\*|_)(?=\S)/.exec(part.slice(index))?.[1];
      const end = mark ? closing(part, index + mark.length, mark) : -1;
      if (!mark || end < 0) {
        plain += part[index++];
        continue;
      }
      add(plain, style);
      plain = '';
      parse(part.slice(index + mark.length, end), {
        bold: style.bold || mark.startsWith('**'),
        italic: style.italic || mark === '*' || mark === '***',
        underline: style.underline || mark === '_',
      });
      index = end + mark.length;
    }
    add(plain, style);
  };
  parse(text, { bold: false, italic: false, underline: false });
  return runs;
}

/** Where a style ends: on the same row, straight after a word. */
function closing(text: string, from: number, mark: string): number {
  for (let index = from + 1; index < text.length; index++) {
    if (text[index] === '\n') return -1;
    if (text[index] === '\\') {
      index++;
      continue;
    }
    if (!text.startsWith(mark, index) || /\s/.test(text[index - 1]!)) continue;
    // A single star shouldn't end at the first half of a double one.
    if (mark === '*' && text[index + 1] === '*' && text[index + 2] !== '*') {
      index++;
      continue;
    }
    if (mark === '**' && text[index + 2] === '*') continue;
    return index;
  }
  return -1;
}

export function fromFountain(source: string): Node {
  let text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const { page, rest } = readTitlePage(text);
  text = rest.replace(/(^|[^\\])\/\*[\s\S]*?\*\//g, '$1');

  const nodes: Node[] = [];
  const rows = text.split('\n');
  let hasNumbers = false;
  const isBlank = (index: number) => rows[index] === undefined || rows[index] === '';
  const isEmpty = (index: number) => !rows[index]?.trim();
  const add = (line: Node) => void nodes.push(line);

  for (let index = 0; index < rows.length; index++) {
    if (isEmpty(index)) continue;
    let row = rows[index]!;
    const trimmed = row.trim();
    const isAfterGap = index === 0 || isEmpty(index - 1);
    const isBeforeGap = isEmpty(index + 1);

    // Notes can run over several rows, but not over an empty one.
    if (/^\[\[/.test(trimmed)) {
      let note = trimmed;
      while (!note.includes(']]') && !isBlank(index + 1)) note += `\n${rows[++index]}`;
      const end = note.indexOf(']]');
      add(lineFrom('note', [plainRun((end < 0 ? note.slice(2) : note.slice(2, end)).trim())]));
      const after = end < 0 ? '' : note.slice(end + 2).trim();
      if (!after) continue;
      row = after;
    }
    if (/^={3,}$/.test(trimmed) || /^#/.test(trimmed)) continue;
    if (/^=/.test(trimmed)) {
      const heading = nodes.at(-1);
      if (heading?.type.name === 'line' && lineOf(heading).type === 'scene') {
        const info = lineOf(heading).scene ?? emptySceneInfo;
        const synopsis = [info.synopsis, trimmed.slice(1).trim()].filter(Boolean).join('\n');
        nodes[nodes.length - 1] = heading.type.create({ ...heading.attrs, scene: { ...info, synopsis } }, heading.content);
      }
      continue;
    }

    const isForcedHeading = /^\.[^.]/.test(trimmed);
    if (isForcedHeading || (isAfterGap && headingPrefix.test(trimmed) && !trimmed.startsWith('!'))) {
      const [, heading, number] = /^(.*?)\s*(#[^#]+#)?$/.exec(isForcedHeading ? trimmed.slice(1) : trimmed)!;
      if (number) hasNumbers = true;
      add(lineFrom('scene', read(heading!)));
      continue;
    }
    const centred = /^>\s*(.*?)\s*<$/;
    if (centred.test(trimmed)) {
      const quote = [centred.exec(trimmed)![1]!];
      while (centred.test(rows[index + 1]?.trim() ?? '')) quote.push(centred.exec(rows[++index]!.trim())![1]!);
      const runs = read(quote.join('\n'));
      const isQuote = runs.every(({ italic, text }) => italic || !text.trim());
      add(lineFrom(isQuote ? 'quote' : 'action', isQuote ? runs.map((run) => ({ ...run, italic: false })) : runs));
      continue;
    }
    if (/^>/.test(trimmed)) {
      add(lineFrom('transition', read(trimmed.slice(1).trim())));
      continue;
    }
    if (isAfterGap && fadeIn.test(trimmed)) {
      add(lineFrom('fade', read(trimmed)));
      continue;
    }
    if (isAfterGap && isBeforeGap && transitionText.test(trimmed)) {
      add(lineFrom('transition', read(trimmed)));
      continue;
    }
    const isForcedCue = trimmed.startsWith('@');
    if (isForcedCue || (isAfterGap && !isBeforeGap && !trimmed.startsWith('!') && cueText.test(trimmed))) {
      const isSecond = /\^$/.test(trimmed);
      const name = trimmed.replace(/^@/, '').replace(/\s*\^$/, '');
      const speech = [cueFrom(read(name))];
      let said: string[] = [];
      const finish = () => {
        if (said.length > 0) speech.push(lineFrom('dialogue', read(said.join('\n').trim())));
        said = [];
      };
      while (!isBlank(index + 1)) {
        const next = rows[++index]!.trim();
        if (/^\(.*\)$/.test(next)) {
          finish();
          speech.push(lineFrom('parenthetical', read(next)));
        } else said.push(next);
      }
      finish();
      if (!isSecond || !pairWithPrevious(nodes, speech)) nodes.push(...speech);
      continue;
    }

    const isForced = /^!/.test(trimmed);
    const action = [isForced ? trimmed.slice(1) : row.trimEnd()];
    while (!isEmpty(index + 1) && !/^\s*(\[\[|>|!|\.[^.])/.test(rows[index + 1]!)) action.push(rows[++index]!.trimEnd());
    const runs = read(action.join('\n'));
    const words = textOfRuns(runs);
    const isBold = runs.every(({ bold, text }) => bold || !text.trim());
    if (isBold && words === words.toUpperCase() && !words.includes('\n')) {
      add(lineFrom('subheader', runs.map((run) => ({ ...run, bold: false }))));
    } else if (/^INTERCUT\b[^a-z]*$/.test(words)) add(lineFrom('intercut', runs));
    else add(lineFrom('action', trimRuns(runs, words.length - words.trimStart().length, 0)));
  }
  return schema.nodes.doc.create({ titlePage: page, sceneNumbers: hasNumbers }, nodes.length ? nodes : [lineFrom('scene', [])]);
}

/** Puts a speech beside the one before it, as dual dialogue. */
export function pairWithPrevious(nodes: Node[], right: Node[]): boolean {
  let start = nodes.length - 1;
  const typeAt = (index: number) => (nodes[index]?.type.name === 'line' ? lineOf(nodes[index]!).type : null);
  while (typeAt(start) === 'dialogue' || typeAt(start) === 'parenthetical') start--;
  if (typeAt(start) !== 'character') return false;
  const left = nodes.splice(start);
  const { dual, dualSide } = schema.nodes;
  nodes.push(dual.create(null, [dualSide.create(null, left), dualSide.create(null, right)]));
  return true;
}

function readTitlePage(text: string): { page: TitlePage; rest: string } {
  const none = { page: emptyTitlePage, rest: text };
  const start = text.replace(/^\n+/, '');
  if (!/^(title|credit|authors?|source|notes|draft date|date|contact|copyright|crew):/i.test(start)) return none;
  const end = start.search(/\n[ ]*\n/);
  const head = end < 0 ? start : start.slice(0, end);
  const keys: Record<string, string> = {};
  let key = '';
  for (const row of head.split('\n')) {
    const match = /^(\S[^:]*):\s*(.*)$/.exec(row);
    if (match && !/^\s/.test(row)) {
      key = match[1]!.toLowerCase();
      keys[key] = match[2]!;
    } else if (key) keys[key] = [keys[key], row.trim()].filter(Boolean).join('\n');
  }
  return { page: titlePageFrom(keys), rest: end < 0 ? '' : start.slice(end) };
}

export function titlePageFrom(keys: Record<string, string>): TitlePage {
  const plain = (name: string) => textOfRuns(read(keys[name] ?? '')).trim();
  const crew = plain('crew')
    .split('\n')
    .flatMap((line) => {
      const match = /^(.*?) by (.*)$/i.exec(line);
      return match ? readCredit(match[1]!, match[2]!, newId) : readCredit('', line, newId);
    });
  return {
    ...emptyTitlePage,
    title: plain('title'),
    credits: [...readCredit(plain('credit'), plain('author') || plain('authors'), newId), ...crew],
    source: plain('source'),
    draftNote: plain('notes'),
    date: plain('draft date') || plain('date'),
    contact: plain('contact'),
    copyright: plain('copyright'),
  };
}

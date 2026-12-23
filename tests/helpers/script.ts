import type { Node } from 'prosemirror-model';
import type { ElementType } from '../../src/shared/script/elements';
import type { Layout } from '../../src/shared/script/layout';
import { newId, newLine, schema, type ScriptSettings } from '../../src/shared/script/schema';

export type TestLine = [ElementType | 'voiceover', string] | { left: TestLine[]; right: TestLine[] };

export function script(lines: TestLine[], settings: Partial<ScriptSettings> = {}): Node {
  return schema.nodes.doc.create(settings, lines.map(toNode));
}

function toNode(line: TestLine): Node {
  if (!Array.isArray(line)) {
    const side = (lines: TestLine[]) => schema.nodes.dualSide.create(null, lines.map(toNode));
    return schema.nodes.dual.create(null, [side(line.left), side(line.right)]);
  }
  const [type, text] = line;
  if (type === 'voiceover') return newLine('character', text, { vo: true });
  if (!text.includes('\n')) return newLine(type, text);
  const parts = text.split('\n').flatMap((part, index) => [
    ...(index > 0 ? [schema.nodes.lineBreak.create()] : []),
    ...(part ? [schema.text(part)] : []),
  ]);
  return schema.nodes.line.create({ id: newId(), type }, parts);
}

/** A page as plain text, the way it would look if you typed it on a typewriter. */
export function pageText(layout: Layout, page: number): string[] {
  const lines: string[] = [];
  for (const { y, column, spans, box } of layout.rowsOn(page)) {
    if (box) continue;
    const text = spans.map((span) => span.text).join('');
    lines[y] = (lines[y] ?? '').padEnd(column) + text;
  }
  return Array.from(lines, (line) => line ?? '');
}

export function lineTexts(doc: Node): [string, string][] {
  const lines: [string, string][] = [];
  doc.descendants((node) => {
    if (node.type.name === 'line') lines.push([node.attrs.type, node.textContent]);
    if (node.type.name === 'omitted') lines.push(['omitted', '']);
  });
  return lines;
}

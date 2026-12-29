import type { Node } from 'prosemirror-model';
import { Transform } from 'prosemirror-transform';
import { eachLine } from './scenes';
import { schema } from './schema';

export interface WordChange {
  from: number;
  to: number;
  text: string;
}

/**
 * Changes some of the words in any line that needs it, such as a name everywhere it's used. Lines
 * inside omitted scenes are changed too, so they still match when they come back.
 */
export function changeWords(tr: Transform, find: (line: Node) => WordChange[]): void {
  const { doc } = tr;
  const start = tr.steps.length;
  const now = (pos: number) => tr.mapping.slice(start).map(pos);
  eachLine(doc, (line, pos) => {
    for (const { from, to, text } of find(line)) {
      const marks = doc.resolve(pos + 1 + from + (to > from ? 1 : 0)).marks();
      const [first, last] = [now(pos + 1 + from), now(pos + 1 + to)];
      if (text) tr.replaceWith(first, last, schema.text(text, marks));
      else tr.delete(first, last);
    }
  });
  doc.forEach((node, pos) => {
    if (node.type.name !== 'omitted') return;
    const inside = new Transform(schema.nodes.doc.create(null, (node.attrs.lines as unknown[]).map((line) => schema.nodeFromJSON(line))));
    changeWords(inside, find);
    if (inside.docChanged) tr.setNodeAttribute(now(pos), 'lines', inside.doc.content.toJSON());
  });
}

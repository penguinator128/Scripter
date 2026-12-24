import type { Node } from 'prosemirror-model';

/** Some words in one line that something's attached to, counted from the start of the line. */
export interface MarkedWords {
  /** What's attached to them. */
  id: string;
  from: number;
  to: number;
  text: string;
}

/**
 * Finds the words in a line that have one kind of mark, whatever's bold inside them. They're
 * remembered until the line changes, so typing in a long script stays quick.
 */
export function markedWords(mark: 'shot' | 'arrow'): (line: Node) => MarkedWords[] {
  const known = new WeakMap<Node, MarkedWords[]>();
  return (line) => {
    const before = known.get(line);
    if (before) return before;
    const found: MarkedWords[] = [];
    line.forEach((node, from) => {
      const [to, text] = [from + node.nodeSize, node.text ?? '\n'];
      for (const { type, attrs } of node.marks) {
        if (type.name !== mark) continue;
        const id = attrs.id as string;
        const last = found.findLast((one) => one.id === id);
        if (last?.to === from) Object.assign(last, { to, text: last.text + text });
        else found.push({ id, from, to, text });
      }
    });
    known.set(line, found);
    return found;
  };
}

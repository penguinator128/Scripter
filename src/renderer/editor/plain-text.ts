import type { Fragment, Node } from 'prosemirror-model';
import { cueText } from '../../shared/script/scenes';
import { lineOf } from '../../shared/script/schema';

/** What another app gets when you copy from a script: one line of text for each line. */
export function plainText(content: Fragment): string {
  const lines: string[] = [];
  const add = (node: Node) => {
    if (node.type.name === 'line') lines.push(lineOf(node).vo ? cueText(node) : node.textContent);
    else if (node.isText || node.type.name === 'lineBreak') {
      lines.push((lines.pop() ?? '') + node.textContent);
    } else node.forEach(add);
  };
  content.forEach(add);
  return lines.join('\n');
}

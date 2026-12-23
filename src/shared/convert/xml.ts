/** The small part of XML that Final Draft files use. */
export interface Element {
  name: string;
  attributes: Record<string, string>;
  children: (Element | string)[];
}

const entities: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function unescape(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return entities[name] ?? whole;
    const code = name[1]!.toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

export const escape = (text: string): string =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);

const piece = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;

/** Reads XML. Returns null when it isn't XML, or it stops part of the way through. */
export function readXml(text: string): Element | null {
  const root: Element = { name: '', attributes: {}, children: [] };
  const open = [root];
  for (const [, cdata, closing, name, attributes, isEmpty, words] of text.matchAll(piece)) {
    const parent = open.at(-1)!;
    if (cdata !== undefined) parent.children.push(cdata);
    else if (words !== undefined) parent.children.push(unescape(words));
    else if (closing) {
      if (open.length < 2 || parent.name !== name) return null;
      open.pop();
    } else if (name) {
      const element: Element = { name, attributes: {}, children: [] };
      for (const [, key, double, single] of attributes!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        element.attributes[key!] = unescape(double ?? single ?? '');
      }
      parent.children.push(element);
      if (!isEmpty) open.push(element);
    }
  }
  const first = root.children.find((child) => typeof child !== 'string');
  return open.length === 1 && first ? first : null;
}

export const childrenNamed = (element: Element | undefined, name: string): Element[] =>
  (element?.children ?? []).filter((child): child is Element => typeof child !== 'string' && child.name === name);
export const childNamed = (element: Element | undefined, name: string) => childrenNamed(element, name)[0];
export const wordsIn = (element: Element | undefined): string =>
  (element?.children ?? []).map((child) => (typeof child === 'string' ? child : wordsIn(child))).join('');

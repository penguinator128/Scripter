import { strToU8, zipSync } from 'fflate';
import { escape } from '../../src/shared/convert/xml';

interface Made {
  /** Its style, by name. */
  style?: string;
  /** How far in it starts, in letters. */
  left?: number;
  align?: 'center' | 'right';
  before?: number;
  pageBreak?: boolean;
}

/** A paragraph the way Word writes one. *Stars* are bold, _lines_ are underlined and ~waves~ are struck out by tracked changes. */
export function paragraph(text: string, { style, left, align, before, pageBreak }: Made = {}): string {
  const runs = Array.from(text.matchAll(/\*[^*]+\*|_[^_]+_|~[^~]+~|[^*_~]+/g), ([part]) => {
    const inside = /^([*_~]).+\1$/s.test(part) ? part.slice(1, -1) : part;
    const look = part.startsWith('*') ? '<w:rPr><w:b/></w:rPr>' : part.startsWith('_') ? '<w:rPr><w:u w:val="single"/></w:rPr>' : '';
    const words = inside
      .split(/(\t|\n)/)
      .map((one) => (one === '\t' ? '<w:tab/>' : one === '\n' ? '<w:br/>' : one ? `<w:t xml:space="preserve">${escape(one)}</w:t>` : ''))
      .join('');
    if (part.startsWith('~')) return `<w:del w:id="1" w:author="A"><w:r><w:delText>${escape(inside)}</w:delText></w:r></w:del>`;
    return `<w:r>${look}${words}</w:r>`;
  }).join('');
  const properties = [
    style ? `<w:pStyle w:val="${style.replace(/\s/g, '')}"/>` : '',
    before ? `<w:spacing w:before="${before}"/>` : '',
    left ? `<w:ind w:left="${left * 144}"/>` : '',
    align ? `<w:jc w:val="${align}"/>` : '',
  ].join('');
  const end = pageBreak ? '<w:r><w:br w:type="page"/></w:r>' : '';
  return `<w:p w14:paraId="1A2B3C4D">${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${runs}${end}</w:p>`;
}

export const table = (...cells: string[][]) =>
  `<w:tbl><w:tblPr/><w:tr>${cells.map((cell) => `<w:tc><w:tcPr/>${cell.join('')}</w:tc>`).join('')}</w:tr></w:tbl>`;

const styleXml = (name: string, look: string) =>
  `<w:style w:type="paragraph" w:styleId="${name.replace(/\s/g, '')}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${look}</w:style>`;

/** A .docx file with these paragraphs in it. */
export function makeWord(body: string[], { height = 16838 } = {}): Uint8Array {
  const start = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const names = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"';
  const styles = [
    '<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>',
    styleXml('Scene Heading', '<w:pPr><w:spacing w:before="480"/></w:pPr><w:rPr><w:b/><w:caps/></w:rPr>'),
    styleXml('Action', '<w:pPr><w:spacing w:before="240"/></w:pPr>'),
    styleXml('Character', '<w:pPr><w:spacing w:before="240"/><w:ind w:left="2520"/></w:pPr><w:rPr><w:caps/></w:rPr>'),
    styleXml('Dialogue', '<w:pPr><w:ind w:left="1440" w:right="2160"/></w:pPr>'),
    styleXml('Parenthetical', '<w:pPr><w:ind w:left="2160"/></w:pPr>'),
    styleXml('Transition', '<w:pPr><w:jc w:val="right"/></w:pPr>'),
  ];
  return zipSync({
    '[Content_Types].xml': strToU8(`${start}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
    'word/document.xml': strToU8(`${start}<w:document ${names}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="${height}"/></w:sectPr></w:body></w:document>`),
    'word/styles.xml': strToU8(`${start}<w:styles ${names}>${styles.join('')}</w:styles>`),
  });
}

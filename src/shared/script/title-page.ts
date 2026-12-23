import { type Credit, creditLines, type CreditOverride, readCredit } from './credits';

/** A picture of the title, drawn in one of your fonts or uploaded as a logo. */
export interface Art {
  /** A PNG, written as a data: address so it's saved inside the project. */
  data: string;
  /** In points. */
  width: number;
  height: number;
}

export interface TitleFont {
  family: string;
  size: number;
  bold: boolean;
  italic: boolean;
}

export interface TitlePage {
  title: string;
  /** Plain Courier capitals, the title in one of your own fonts, or a logo. */
  style: 'plain' | 'font' | 'logo';
  font: TitleFont;
  /** Drawn when you choose the font, so it looks the same on a computer without it. */
  styled: Art | null;
  logo: Art | null;
  credits: Credit[];
  overrides: CreditOverride[];
  /** Puts the names on a row of their own, under "Written by". */
  isStacked: boolean;
  /** Any other line under the credits. */
  source: string;
  contact: string;
  date: string;
  draftNote: string;
  copyright: string;
}

export const emptyTitlePage: TitlePage = {
  title: '',
  style: 'plain',
  font: { family: '', size: 48, bold: false, italic: false },
  styled: null,
  logo: null,
  credits: [],
  overrides: [],
  isStacked: false,
  source: '',
  contact: '',
  date: '',
  draftNote: '',
  copyright: '',
};

export const artOf = ({ style, styled, logo, title }: TitlePage): Art | null =>
  style === 'logo' ? logo : style === 'font' && title.trim() ? styled : null;

export const creditLinesOf = ({ credits, overrides, isStacked }: TitlePage) =>
  creditLines(credits, overrides, isStacked);

export function hasTitlePage(titlePage: TitlePage): boolean {
  const { title, source, contact, date, draftNote, copyright } = titlePage;
  return (
    [title, source, contact, date, draftNote, copyright].some((text) => text.trim()) ||
    artOf(titlePage) !== null ||
    creditLinesOf(titlePage).length > 0
  );
}

/** Title pages used to have one box for the credit and one for the author. Every word is kept. */
export function upgradeTitlePage(old: Record<string, string>, makeId: () => string): TitlePage {
  const text = (name: string) => old[name] ?? '';
  const [credit, author] = [text('credit').trim(), text('author').trim()];
  const credits = readCredit(credit, author, makeId);
  const lines = creditLines(credits);
  const before = [credit, author].filter(Boolean).join('\n');
  const isSame = lines.length === 1 && lines[0]!.automatic === before.replaceAll('\n', ' ');
  return {
    ...emptyTitlePage,
    title: text('title'),
    credits,
    isStacked: credits.length > 0,
    // If the new wording would be different, yours is kept.
    overrides: lines.length === 1 && !isSame ? [{ automatic: lines[0]!.automatic, text: before }] : [],
    source: [credits.length === 0 ? credit : '', text('source')].filter(Boolean).join('\n'),
    contact: text('contact'),
    date: text('date'),
  };
}

import { readCredit } from '../script/credits';
import { newId } from '../script/schema';
import { emptyTitlePage, type TitlePage } from '../script/title-page';

export interface TitleRow {
  text: string;
  side: 'Left' | 'Center' | 'Right';
}

/** Title pages in other files are free-form, so each part is recognised by where it sits. */
export function readTitleRows(rows: TitleRow[]): TitlePage {
  const on = (side: TitleRow['side']) => rows.filter((row) => row.side === side && row.text).map(({ text }) => text);
  const page: TitlePage = { ...emptyTitlePage, contact: on('Left').join('\n'), date: on('Right').join('\n') };
  const middle = on('Center');
  if (middle.length === 0) return page;
  page.title = middle.shift()!;
  const others: string[] = [];
  while (middle.length > 0) {
    const row = middle.shift()!;
    const sameRow = /^((?:written|directed|produced|edited|filmed|screenplay|story|cinematography|music|sound)\b.*?) by (.+)$/i.exec(row);
    if (sameRow) page.credits = [...page.credits, ...readCredit(sameRow[1]!, sameRow[2]!, newId)];
    else if (/\bby:?$/i.test(row) && middle.length > 0) {
      page.credits = [...page.credits, ...readCredit(row, middle.shift()!, newId)];
    } else if (/©|copyright/i.test(row)) page.copyright = row;
    else others.push(row);
  }
  page.source = others.join('\n');
  return page;
}

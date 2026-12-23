import type { Node } from 'prosemirror-model';
import { creditLines, readCredit } from '../script/credits';
import { type ElementType, voiceoverMark } from '../script/elements';
import { listScenes } from '../script/scenes';
import { emptySceneInfo, lineOf, newId, schema, settingsOf } from '../script/schema';
import { emptyTitlePage, type TitlePage } from '../script/title-page';
import { pairWithPrevious } from './fountain';
import { cueFrom, lineFrom, plainRun, printedRunsOf, type Run, textOfRuns } from './inline';
import { childNamed, childrenNamed, type Element, escape, readXml, wordsIn } from './xml';

// Final Draft's .fdx files are XML, with one Paragraph for each line of the script.

const fdxTypes: Record<ElementType, string> = {
  scene: 'Scene Heading',
  action: 'Action',
  character: 'Character',
  parenthetical: 'Parenthetical',
  dialogue: 'Dialogue',
  transition: 'Transition',
  shot: 'Shot',
  general: 'General',
  // Final Draft has no element of its own for these, so they become the closest one.
  fade: 'Action',
  subheader: 'Shot',
  intercut: 'Action',
  audio: 'Action',
  text: 'Action',
  quote: 'Action',
  note: 'Action',
};

function textXml(runs: Run[]): string {
  return runs
    .map(({ text, bold, italic, underline }) => {
      const style = [bold && 'Bold', italic && 'Italic', underline && 'Underline'].filter(Boolean).join('+');
      return `<Text${style ? ` Style="${style}"` : ''}>${escape(text)}</Text>`;
    })
    .join('');
}

export function toFinalDraft(doc: Node): string {
  const scenes = new Map(listScenes(doc).map((scene) => [scene.id, scene]));
  const { sceneNumbers, titlePage, paper } = settingsOf(doc);
  let notes = 0;

  const paragraph = (line: Node): string => {
    const { id, type, vo } = lineOf(line);
    const runs = printedRunsOf(line);
    if (type === 'character' && vo) runs.push(plainRun(voiceoverMark));
    const scene = type === 'scene' ? scenes.get(id) : undefined;
    const number = scene && sceneNumbers ? ` Number="${escape(scene.number)}"` : '';
    if (type === 'note') {
      const words = textXml(runs.map((run) => ({ ...run, underline: false })));
      return `<Paragraph Type="General"><ScriptNote ID="${++notes}"><Paragraph>${words}</Paragraph></ScriptNote></Paragraph>`;
    }
    const isBold = type === 'scene' || type === 'subheader';
    const styled = runs.map((run) => ({ ...run, bold: run.bold || isBold, italic: run.italic || type === 'quote' }));
    const summary = scene?.info.synopsis
      ? `<SceneProperties><Summary>${scene.info.synopsis.split('\n').map((row) => `<Paragraph><Text>${escape(row)}</Text></Paragraph>`).join('')}</Summary></SceneProperties>`
      : '';
    // Italic and centred is the closest thing to a quote in a box, and it's read back as one.
    const side = type === 'quote' ? ' Alignment="Center"' : '';
    return `<Paragraph${side}${number} Type="${fdxTypes[type]}">${summary}${textXml(styled)}</Paragraph>`;
  };

  const body: string[] = [];
  doc.forEach((node) => {
    if (node.type.name === 'line') body.push(paragraph(node));
    else if (node.type.name === 'dual') {
      const lines: string[] = [];
      node.forEach((side) => side.forEach((line) => void lines.push(paragraph(line))));
      body.push(`<Paragraph><DualDialogue>${lines.join('')}</DualDialogue></Paragraph>`);
    } else {
      const scene = scenes.get(node.attrs.id);
      const number = scene && sceneNumbers ? ` Number="${escape(scene.number)}"` : '';
      body.push(`<Paragraph${number} Type="Scene Heading"><Text>OMITTED</Text></Paragraph>`);
    }
  });

  const [width, height] = paper === 'a4' ? ['8.27', '11.69'] : ['8.50', '11.00'];
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
<Content>
${body.join('\n')}
</Content>
<PageLayout BackgroundColor="#FFFFFFFFFFFF" BottomMargin="72" TopMargin="72"><PageSize Height="${height}" Width="${width}"/></PageLayout>
${titlePageXml(titlePage)}
</FinalDraft>
`;
}

function titlePageXml(page: TitlePage): string {
  const rows = (text: string, alignment: string) =>
    text.trim()
      ? text
          .trim()
          .split('\n')
          .map((row) => `<Paragraph Alignment="${alignment}"><Text>${escape(row)}</Text></Paragraph>`)
      : [];
  const gap = '<Paragraph Alignment="Center"><Text></Text></Paragraph>';
  const content = [
    ...rows(page.title.toUpperCase(), 'Center'),
    ...creditLines(page.credits, page.overrides, page.isStacked).flatMap(({ text }) => [gap, ...rows(text, 'Center')]),
    ...(page.source.trim() ? [gap] : []),
    ...rows(page.source, 'Center'),
    gap,
    ...rows([page.draftNote, page.copyright].filter((text) => text.trim()).join('\n'), 'Center'),
    ...rows(page.contact, 'Left'),
    ...rows(page.date, 'Right'),
  ];
  return content.length > 1 ? `<TitlePage><Content>${content.join('\n')}</Content></TitlePage>` : '';
}

/** Reads a Final Draft file. Null means it isn't one. */
export function fromFinalDraft(source: string): Node | null {
  const root = readXml(source.replace(/^\uFEFF/, ''));
  if (root?.name !== 'FinalDraft') return null;
  const nodes: Node[] = [];
  let hasNumbers = false;

  const linesFrom = (paragraph: Element): Node[] => {
    const type = paragraph.attributes.Type ?? 'Action';
    const runs = childrenNamed(paragraph, 'Text').map((text): Run => {
      const style = text.attributes.Style ?? '';
      const words = wordsIn(text).replace(/\r\n?|[\u2028\u2029]/g, '\n');
      return {
        text: style.includes('AllCaps') ? words.toUpperCase() : words,
        bold: style.includes('Bold'),
        italic: style.includes('Italic'),
        underline: style.includes('Underline'),
      };
    });
    if (paragraph.attributes.Number) hasNumbers = true;
    const notes = childrenNamed(paragraph, 'ScriptNote').map((note) => {
      const words = childrenNamed(note, 'Paragraph').map(wordsIn).join('\n').trim();
      return lineFrom('note', [plainRun(words || wordsIn(note).trim())]);
    });
    const line = lineOfType(type, runs, paragraph);
    return textOfRuns(runs).trim() ? [line, ...notes] : notes;
  };

  for (const paragraph of childrenNamed(childNamed(root, 'Content'), 'Paragraph')) {
    const dual = childNamed(paragraph, 'DualDialogue');
    if (!dual) {
      nodes.push(...linesFrom(paragraph));
      continue;
    }
    const lines = childrenNamed(dual, 'Paragraph').flatMap(linesFrom);
    const second = lines.findIndex((line, index) => index > 0 && lineOf(line).type === 'character');
    if (second < 0) nodes.push(...lines);
    else {
      nodes.push(...lines.slice(0, second));
      const right = lines.slice(second);
      if (!pairWithPrevious(nodes, right)) nodes.push(...right);
    }
  }

  const size = childNamed(childNamed(root, 'PageLayout'), 'PageSize');
  const paper = Number(size?.attributes.Height) < 11.5 ? 'letter' : 'a4';
  const titlePage = readTitlePage(childNamed(childNamed(root, 'TitlePage'), 'Content'));
  return schema.nodes.doc.create(
    { titlePage, paper, sceneNumbers: hasNumbers },
    nodes.length > 0 ? nodes : [lineFrom('scene', [])],
  );
}

function lineOfType(type: string, runs: Run[], paragraph: Element): Node {
  const withoutBold = runs.map((run) => ({ ...run, bold: false }));
  const words = textOfRuns(runs).trim();
  switch (type) {
    case 'Scene Heading': {
      const summary = childNamed(childNamed(paragraph, 'SceneProperties'), 'Summary');
      const synopsis = childrenNamed(summary, 'Paragraph').map(wordsIn).join('\n').trim();
      return lineFrom('scene', withoutBold, synopsis ? { scene: { ...emptySceneInfo, synopsis } } : {});
    }
    case 'Character':
      return cueFrom(runs);
    case 'Parenthetical':
      return lineFrom('parenthetical', words.startsWith('(') ? runs : [plainRun('('), ...runs, plainRun(')')]);
    case 'Dialogue':
    case 'Singing':
      return lineFrom('dialogue', runs);
    case 'Transition':
      return lineFrom('transition', runs);
    case 'Shot':
      return lineFrom(runs.every(({ bold, text }) => bold || !text.trim()) ? 'subheader' : 'shot', withoutBold);
    case 'General':
      return lineFrom('general', runs);
    default:
      if (paragraph.attributes.Alignment === 'Center' && runs.every(({ italic, text }) => italic || !text.trim())) {
        return lineFrom('quote', runs.map((run) => ({ ...run, italic: false })));
      }
      if (/^FADE IN[:.]?$/i.test(words)) return lineFrom('fade', runs);
      if (/^INTERCUT\b[^a-z]*$/.test(words)) return lineFrom('intercut', runs);
      return lineFrom('action', runs);
  }
}

/** Title pages there are free-form, so each part is recognised by where it sits. */
function readTitlePage(content: Element | undefined): TitlePage {
  const rows = childrenNamed(content, 'Paragraph').map((paragraph) => ({
    text: wordsIn(paragraph).replace(/\s+/g, ' ').trim(),
    side: paragraph.attributes.Alignment ?? 'Left',
  }));
  const on = (side: string) => rows.filter((row) => row.side === side && row.text).map(({ text }) => text);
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

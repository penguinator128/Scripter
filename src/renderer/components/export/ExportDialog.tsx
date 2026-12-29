import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { unprintable } from '../../../shared/checks/layout';
import { unnamedSpeakers } from '../../../shared/checks/missing';
import { makeCsv } from '../../../shared/print/csv';
import { type Sheet, textsOn } from '../../../shared/print/sheet';
import { papers } from '../../../shared/script/layout';
import { blankMark, copiesFor, goesOn, isMark, placeMark, withName } from '../../../shared/script/watermark';
import type { App } from '../../app';
import {
  amountOf, elementDocuments, elementRows, type ExportChoices, exportParts, type ExportPart, exportSource, partNames, plannedFiles, type Printed,
  printPart,
} from '../../export/contents';
import { type LoadedTools, pdfsOf, usePrintTools, useSaving, useStamp } from '../../export/print-tools';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { usePreviewSwitch } from '../controls';
import { Dialog } from '../Dialog';
import { formatCount } from '../format';
import { Icon, type IconName } from '../Icon';
import { useDraft } from '../passed-on';
import { Segments } from '../people-parts';
import { Preview, type Shown } from './parts';
import { PartOptions } from './PartOptions';
import { WatermarkOptions } from './WatermarkOptions';

const icons: Record<ExportPart, IconName> = {
  script: 'page', shots: 'shots', storyboard: 'storyboard', characters: 'people', locations: 'place', elements: 'elements', board: 'nodes',
  outline: 'outline', notes: 'note',
};

export type ExportTab = 'contents' | 'watermark';

interface Props {
  app: App;
  session: Session;
  /** What you came to export, with its choices open. */
  part?: ExportPart;
  tab?: ExportTab;
  onClose: () => void;
}

/** The one window everything's exported from. What you choose is on the left, and every page of it is on the right. */
export function ExportDialog({ app, session, onClose, ...start }: Props) {
  const { editor } = session;
  const snapshot = useStore(editor.snapshot);
  const { settings, doc } = snapshot;
  const choices = useStore(session.exporting);
  const change = (part: Partial<ExportChoices>) => session.exporting.set({ ...session.exporting.value, ...part });
  const film = app.titleFor(session);
  const board = useStore(session.board);
  const source = useMemo(() => exportSource(film, snapshot, board), [film, snapshot, board]);
  const amounts = useMemo(() => new Map(partNames.map((part) => [part, amountOf(part, source, choices)])), [source, choices]);
  const [tab, setTab] = useState<ExportTab>(start.tab ?? 'contents');
  const [open, setOpen] = useState<ExportPart | null>(start.part ?? choices.parts[0] ?? null);

  const tools = usePrintTools();
  const parts = partNames.filter((part) => choices.parts.includes(part) && amounts.get(part));
  const shown = usePages(parts, source, choices, tools);

  const [watermark, setWatermark] = useDraft(settings.watermark, (watermark) => editor.changeSettings({ watermark }), session);
  const names = copiesFor(settings.copyNames);
  const [person, setPerson] = useState('');
  const seen = names.includes(person) ? person : names[0];
  const design = useMemo(() => (choices.hasCopies && seen ? withName(watermark, seen) : watermark), [watermark, choices.hasCopies, seen]);
  const { stamp, missing: notDrawn } = useStamp(design);

  const sheets = useMemo(() => shown.flatMap(({ printed }) => printed.work?.sheets ?? []), [shown]);
  const files = plannedFiles(shown, choices, source, watermark, choices.hasCopies ? names : []);
  const count = files.reduce((total, { copies }) => total + copies.length, 0);
  const missing = useMemo(() => (tools ? missingFrom(sheets, tools) : []), [sheets, tools]);
  const unnamed = useMemo(() => unnamedSpeakers(doc).length, [doc]);

  const { isSaving, problem, save } = useSaving({ app, session, onClose });
  const latest = useRef({ files, source, choices });
  latest.current = { files, source, choices };
  /** Anything you've only just typed goes in first. */
  const settle = () => {
    flushSync(() => session.finishTyping());
    return latest.current;
  };
  const savePdfs = () => {
    const { files } = settle();
    void save('pdf', async () => {
      const made = [];
      for (const { sheets, title, author, copies } of files) {
        const pdfs = await pdfsOf(sheets, { title, author }, copies.map(({ design }) => design));
        made.push(...copies.map(({ name }, index) => ({ name: app.exportName(session, name), contents: pdfs[index]! })));
      }
      return made;
    });
  };
  const saveSpreadsheet = () => {
    const { source, choices } = settle();
    const contents = new TextEncoder().encode(makeCsv(elementRows(source, choices.elements)));
    void save('csv', () => [{ name: app.exportName(session, elementDocuments[choices.elements.what].name), contents }]);
  };

  const pages = useRef<HTMLDivElement>(null);
  const preview = usePreviewSwitch();
  // Brings what you're setting up into view: the part you've just opened, or the first page with a watermark.
  useEffect(() => {
    const box = pages.current;
    const marked = sheets.findIndex((sheet) => goesOn(design ?? blankMark, sheet));
    const place = tab === 'watermark' ? box?.querySelectorAll('.sheet')[marked] : open && box?.querySelector(`[data-part="${open}"]`);
    if (box && place) box.scrollBy({ top: place.getBoundingClientRect().top - box.getBoundingClientRect().top - 14 });
  }, [tab, open, tools, preview.isPreview]);

  const switchPart = (part: ExportPart, isIn: boolean) => {
    change({ parts: partNames.filter((one) => (one === part ? isIn : choices.parts.includes(one))) });
    setOpen(isIn ? part : open === part ? null : open);
  };

  return (
    <Dialog title="Export" className="wide export" onClose={onClose}>
      <div className={preview.look}>
        <div className="options">
          <Segments label="What to set up" value={tab} choices={{ contents: 'Contents', watermark: 'Watermark' }} onChange={setTab} />
          {tab === 'contents' ? (
            <>
              <ul className="export-parts" aria-label="What to export">
                {partNames.map((part) => {
                  const amount = amounts.get(part);
                  const isIn = parts.includes(part);
                  const isOpen = isIn && open === part;
                  return (
                    <li key={part} className={amount ? undefined : 'none-yet'}>
                      <div className="export-part">
                        <input
                          type="checkbox"
                          aria-label={exportParts[part]}
                          checked={isIn}
                          disabled={!amount}
                          onChange={(event) => switchPart(part, event.target.checked)}
                        />
                        <button aria-expanded={isOpen} disabled={!amount} onClick={() => (isIn ? setOpen(isOpen ? null : part) : switchPart(part, true))}>
                          <Icon name={icons[part]} />
                          {exportParts[part]}
                          <small>{amount || 'Nothing yet'}</small>
                          {amount && <Icon name="collapse" />}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="part-options" role="group" aria-label={`${exportParts[part]} choices`}>
                          <PartOptions
                            part={part}
                            app={app}
                            session={session}
                            source={source}
                            choices={choices}
                            onChange={change}
                            onSpreadsheet={saveSpreadsheet}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="field">
                Paper
                <Segments
                  label="Paper"
                  value={settings.paper}
                  choices={{ a4: 'A4', letter: 'US Letter' }}
                  onChange={(paper) => editor.changeSettings({ paper })}
                />
              </div>
              {parts.length > 1 && (
                <div className="field">
                  Save as
                  <Segments
                    label="Save as"
                    value={choices.isSeparate ? 'separate' : 'together'}
                    choices={{ together: 'One PDF', separate: 'A PDF for Each' }}
                    onChange={(how) => change({ isSeparate: how === 'separate' })}
                  />
                </div>
              )}
            </>
          ) : (
            <WatermarkOptions
              app={app}
              session={session}
              source={source}
              watermark={watermark}
              onChange={setWatermark}
              missing={notDrawn}
              isShrunk={stamp !== null && placeMark(stamp, papers[settings.paper]).scale < 1}
              isSeen={!isMark(design) || sheets.length === 0 || sheets.some((sheet) => goesOn(design, sheet))}
              copies={{
                isOn: choices.hasCopies,
                names: settings.copyNames,
                shown: seen ?? '',
                onSwitch: (hasCopies) => change({ hasCopies }),
                onNames: (copyNames) => editor.changeSettings({ copyNames }),
                onShow: setPerson,
              }}
            />
          )}
        </div>
        {tools && parts.length === 0 ? (
          <div className="preview" role="group" aria-label="Preview">
            <p className="empty">Tick what you’d like to export, and you’ll see it here.</p>
          </div>
        ) : (
          <Preview place={pages} parts={shown} stamp={stamp} />
        )}
        <footer>
          {missing.length > 0 && <p className="warning">These can’t be printed, so they’ll show as empty boxes: {missing.join(' ')}</p>}
          {parts.includes('script') && unnamed > 0 && (
            <p className="warning">
              {formatCount(unnamed, 'speech', 'speeches')} still {unnamed === 1 ? 'needs' : 'need'} a name. The name is left blank for now.
            </p>
          )}
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          {preview.button}
          <span className="quiet">
            {sheets.length > 0 && formatCount(sheets.length, 'page')}
            {count > 1 && ` · ${formatCount(count, 'PDF')}`}
          </span>
          <button onClick={onClose}>Cancel</button>
          <button className="main" disabled={count === 0 || isSaving} onClick={savePdfs}>
            {isSaving ? 'Saving…' : count > 1 ? `Save ${count} PDFs…` : 'Save PDF…'}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

/** Every part's pages. Each one's only made again when something in it has changed. */
function usePages(parts: ExportPart[], source: ReturnType<typeof exportSource>, choices: ExportChoices, tools: LoadedTools | null): Shown[] {
  const made = useRef(new Map<ExportPart, { from: unknown[]; printed: Printed }>()).current;
  const wanted = parts.join();
  return useMemo(() => {
    if (!tools) return [];
    return parts.map((id) => {
      const from = [source, choices[id], tools];
      const before = made.get(id);
      const isSame = before?.from.every((one, index) => one === from[index]);
      const printed = isSame ? before!.printed : printPart(id, source, choices, tools);
      made.set(id, { from, printed });
      return { id, name: exportParts[id], printed };
    });
  }, [wanted, source, tools, ...partNames.map((part) => choices[part])]);
}

/** Characters the fonts haven't got. The script's in Courier Prime, and lists are in Inter. */
function missingFrom(sheets: Sheet[], tools: LoadedTools): string[] {
  const typed = sheets.map((sheet) => ({ ...sheet, texts: sheet.texts.filter(({ font }) => !font) }));
  const listed = sheets.map((sheet) => ({ ...sheet, texts: sheet.texts.filter(({ font }) => font === 'sans') }));
  return [...new Set([...unprintable(textsOn(typed)), ...tools.missingFrom(textsOn(listed))])];
}

import { useMemo, useState } from 'react';
import {
  breakdown, type ItemChoices, type ItemDocument, itemList, itemRows, type ItemSource, notPacked, packingList,
} from '../../shared/print/items';
import { makeCsv } from '../../shared/print/csv';
import { printPaperwork } from '../../shared/print/paperwork';
import { papers } from '../../shared/script/layout';
import { textsOn } from '../../shared/script/sheets';
import { type ItemOrder, itemOrders } from '../../shared/script/tags';
import type { App } from '../app';
import { pdfOf, usePrintTools, useSaving } from '../export/print-tools';
import type { Session } from '../session';
import { useStore } from '../store';
import { Dialog } from './Dialog';
import { PaperSelect, Preview, SceneTicks, Tick } from './export-parts';
import { formatCount } from './format';
import { useItems } from './item-parts';

const documents: Record<ItemDocument, { name: string; hint: string; make: typeof itemList }> = {
  list: { name: 'Element List', hint: 'Everything about each one, in a table.', make: itemList },
  packing: { name: 'Packing Checklist', hint: 'What to bring, with a box to tick beside each thing.', make: packingList },
  breakdown: { name: 'Breakdown Sheets', hint: 'A page for each scene, with everything it needs.', make: breakdown },
};

interface Props {
  app: App;
  session: Session;
  what?: ItemDocument;
  sceneIds?: string[] | null;
  onClose: () => void;
}

/** Prints what the film needs: as a list, something to pack from, or a sheet for each scene. */
export function ExportElementsDialog({ app, session, onClose, ...start }: Props) {
  const { layout } = useStore(session.editor.snapshot);
  const { items, scenes, settings, categories } = useItems(session);
  const tools = usePrintTools();
  const { isSaving, problem, save } = useSaving({ app, session, onClose });

  const [what, setWhat] = useState<ItemDocument>(start.what ?? 'list');
  const [isPart, setIsPart] = useState(Boolean(start.sceneIds));
  const [chosen, setChosen] = useState<string[]>(start.sceneIds ?? []);
  const [order, setOrder] = useState<ItemOrder>(session.itemView.value.order);
  // People aren't packed, so that list starts without them.
  const [without, setWithout] = useState<Record<ItemDocument, string[]>>({ list: [], packing: notPacked, breakdown: [] });
  const [hasPictures, setHasPictures] = useState(true);
  const [hasEmptyBoxes, setHasEmptyBoxes] = useState(false);
  const [paper, setPaper] = useState(settings.paper);

  const film = app.titleFor(session);
  const source: ItemSource = { film, items, scenes, settings, layout };
  const choices: ItemChoices = {
    order,
    sceneIds: isPart ? chosen : null,
    without: without[what],
    hasPictures,
    hasEmptyBoxes,
  };
  const { name, hint, make } = documents[what];
  const filmed = scenes.filter(({ omitted }) => !omitted);
  const work = useMemo(
    () => (tools ? printPaperwork(make(source, choices), papers[paper], tools) : { paper: papers[paper], sheets: [] }),
    [tools, make, paper, film, items, scenes, settings, layout, order, isPart, chosen, without, what, hasPictures, hasEmptyBoxes],
  );
  const rows = useMemo(() => itemRows(what, source, choices), [work]);
  const missing = useMemo(() => tools?.missingFrom(textsOn(work.sheets)) ?? [], [work, tools]);
  const isNothing = what === 'breakdown' ? (isPart ? chosen : filmed).length === 0 : rows.length < 2;
  const instead = isPart && chosen.length === 0 ? 'Choose at least one scene to see it here.' : isNothing ? 'There’s nothing to print here yet.' : null;

  return (
    <Dialog title="Export Elements" className="wide" onClose={onClose}>
      <div className="with-preview">
        <div className="options">
          <fieldset>
            <legend>What to make</legend>
            {(Object.keys(documents) as ItemDocument[]).map((one) => (
              <label key={one} className="tick">
                <input type="radio" name="document" checked={one === what} onChange={() => setWhat(one)} />
                {documents[one].name}
              </label>
            ))}
            <p className="quiet">{hint}</p>
          </fieldset>
          <label>
            For
            <select value={isPart ? 'some' : 'all'} onChange={(event) => setIsPart(event.target.value === 'some')}>
              <option value="all">{what === 'breakdown' ? 'Every scene' : 'The whole film'}</option>
              <option value="some">Chosen scenes</option>
            </select>
          </label>
          {isPart && <SceneTicks scenes={filmed} chosen={chosen} onChange={setChosen} />}
          {what === 'list' && (
            <label>
              Group by
              <select value={order} onChange={(event) => setOrder(event.target.value as ItemOrder)}>
                {Object.entries(itemOrders).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset>
            <legend>Include</legend>
            {what === 'list' && <Tick label="Pictures" isTicked={hasPictures} onChange={setHasPictures} />}
            {what === 'breakdown' && <Tick label="Empty boxes to write in" isTicked={hasEmptyBoxes} onChange={setHasEmptyBoxes} />}
            {[...categories, { id: '', name: 'No Category' }].map(({ id, name }) => (
              <Tick
                key={id}
                label={name}
                isTicked={!without[what].includes(id)}
                onChange={(isIn) => {
                  const now = without[what];
                  setWithout({ ...without, [what]: isIn ? now.filter((one) => one !== id) : [...now, id] });
                }}
              />
            ))}
          </fieldset>
          <PaperSelect value={paper} onChange={setPaper} />
        </div>
        <Preview work={work} instead={instead} />
        <footer>
          {missing.length > 0 && (
            <p className="warning">These can’t be printed in a list, so they’ll show as empty boxes: {missing.join(' ')}</p>
          )}
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          <span className="quiet">{!instead && formatCount(work.sheets.length, 'page')}</span>
          <button onClick={onClose}>Cancel</button>
          <button
            disabled={instead !== null || isSaving}
            data-tip="For Numbers, Excel or Google Sheets"
            onClick={() => void save(() => new TextEncoder().encode(makeCsv(rows)), app.exportName(session, name), 'csv')}
          >
            Save Spreadsheet…
          </button>
          <button
            className="main"
            disabled={instead !== null || isSaving || !tools}
            onClick={() => void save(() => pdfOf(work, { title: `${film} - ${name}` }), app.exportName(session, name), 'pdf')}
          >
            {isSaving ? 'Making It…' : 'Save PDF…'}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

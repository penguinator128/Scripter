import { useMemo } from 'react';
import { leastSticky, type ListedSticky, pointsAt } from '../../../shared/script/stickies';
import { everyRow, rowsOfArrow, selectedWords, setArrowLines } from '../../editor/sticky-commands';
import { changeNote, colourNote, deleteNote, foldNote, pointAtSelection, removeArrowFrom } from '../../stickies';
import { usePart, useStore } from '../../store';
import { tip } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { StickySwatches } from '../sticky-parts';
import { TextBox } from '../TextBox';
import type { PartProps } from './Inspector';
import { Section } from './Section';
import { SizeBoxes } from './SizeBoxes';

export function StickySection({ app, session, note: { sticky, arrows } }: PartProps & { note: ListedSticky }) {
  const { editor } = session;
  const { doc, layout } = useStore(editor.settled);
  const rows = useMemo(() => everyRow(doc, layout), [doc, layout]);
  const { id, text, colour, isDone, isFolded } = sticky;
  const hasSelected = usePart(editor.snapshot, () => selectedWords(editor.state) !== null);
  return (
    <Section app={app} name="sticky" title="Sticky Note">
      <TextBox label="Note" value={text} session={session} onChange={(value) => changeNote(session, id, { text: value })} />
      <fieldset>
        <legend>Colour</legend>
        <div className="sticky-swatches">
          <StickySwatches colour={colour} onChoose={(next) => colourNote(app, session, id, next)} />
        </div>
      </fieldset>
      <h4>Points at</h4>
      {arrows.length === 0 ? (
        <p className="quiet">Nothing yet. Drag from the round handle on the note to a word, or to the side of a line.</p>
      ) : (
        <ul className="arrow-list">
          {arrows.map((one) => {
            const { arrow, place } = one;
            const now = place && rowsOfArrow(rows, doc, arrow.id);
            const count = now && arrow.kind === 'lines' ? now.last - now.first + 1 : 0;
            const setLines = (lines: number) => editor.apply(setArrowLines(editor.state, layout, id, arrow.id, lines));
            return (
              <li key={arrow.id}>
                <div>
                  {place ? (
                    <button className="link" data-tip="Go to these words" onClick={() => app.goToWords(place)}>
                      {pointsAt(one)}
                    </button>
                  ) : (
                    <span className="quiet">{pointsAt(one)}</span>
                  )}
                  <button className="tiny quiet" aria-label="Remove this arrow" data-tip="Remove this arrow" onClick={() => removeArrowFrom(session, id, arrow.id)}>
                    <Icon name="close" />
                  </button>
                </div>
                {now && (
                  <div className="arrow-lines">
                    <button className="tiny" aria-label="One line fewer" data-tip="One line fewer" disabled={count < 2} onClick={() => setLines(count - 1)}>
                      <Icon name="less" />
                    </button>
                    <span>{count === 0 ? 'Only these words' : formatCount(count, 'line')}</span>
                    <button
                      className="tiny"
                      aria-label={count === 0 ? 'Include the whole line' : 'One line more'}
                      disabled={now.first + count >= rows.length}
                      {...tip(count === 0 ? 'Include the whole line' : 'One line more', 'A bracket shows how much it’s about')}
                      onClick={() => setLines(count + 1)}
                    >
                      <Icon name="add" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button disabled={!hasSelected} {...tip(hasSelected ? 'Adds an arrow to it' : 'Select some of the script first')} onClick={() => pointAtSelection(app, session, id)}>
        Point at What’s Selected
      </button>
      <h4>Size</h4>
      <SizeBoxes size={sticky} least={leastSticky} onChange={(part) => changeNote(session, id, part)} />
      <label className="tick">
        <input type="checkbox" checked={isDone} onChange={() => changeNote(session, id, { isDone: !isDone })} />
        Done
      </label>
      <label className="tick">
        <input type="checkbox" checked={isFolded} onChange={() => foldNote(session, sticky)} />
        Folded, so only its first few words show
      </label>
      <button onClick={() => deleteNote(app, session, id)}>Delete Note</button>
    </Section>
  );
}

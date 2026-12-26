import { useMemo } from 'react';
import { draftsOf, firstDraft, sightOf } from '../../shared/film/sights';
import { paperColours } from '../../shared/script/paper-colours';
import { eachLine } from '../../shared/script/scenes';
import { lineOf, newId, type Revision, type RevisionColour, revisionColours, textOf } from '../../shared/script/schema';
import type { App } from '../app';
import { removeRevision } from '../editor/scene-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { Foldaway } from './controls';
import { formatCount, formatDate } from './format';
import { TextBox } from './TextBox';

const nameOf = (colour: string) => colour[0]!.toUpperCase() + colour.slice(1);
/** What a revision's called until you give it a name of your own. */
const usualName = (colour: RevisionColour) => `${nameOf(colour)} Revision`;

/** New versions of the script, each with a colour, and every line that changed in them. */
export function RevisionsPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { doc, settings } = useStore(editor.settled);
  const index = useStore(session.index);
  const { revisions, markChanges, colourPages } = settings;
  // Newest first, with the draft from before any revisions at the end.
  const drafts = draftsOf(index, { ...index.scripts.find(({ id }) => id === session.script)!, revisions });
  const changed = useMemo(() => {
    const lines = new Map<string, { id: string; text: string }[]>();
    eachLine(doc, (line) => {
      const { id, revision } = lineOf(line);
      if (revision) lines.set(revision, [...(lines.get(revision) ?? []), { id, text: textOf(line) }]);
    });
    return lines;
  }, [doc]);

  const last = revisions.at(-1);
  const nextColour: RevisionColour = last
    ? revisionColours[(revisionColours.indexOf(last.colour) + 1) % revisionColours.length]!
    : 'blue';
  const start = () => {
    const revision: Revision = {
      id: newId(),
      name: usualName(nextColour),
      colour: nextColour,
      date: formatDate(new Date()),
    };
    // The draft you've finished is kept as it is, so you can always read it again.
    session.keepVersion(last?.id ?? null);
    editor.changeSettings({ revisions: [...revisions, revision], markChanges: true });
  };
  const change = (id: string, part: Partial<Revision>) =>
    editor.changeSettings({ revisions: revisions.map((one) => (one.id === id ? { ...one, ...part } : one)) });
  const recolour = ({ id, name, colour }: Revision, now: RevisionColour) =>
    change(id, { colour: now, ...(name === usualName(colour) && { name: usualName(now) }) });

  return (
    <div className="details">
      <button onClick={start}>Start a {usualName(nextColour)}</button>
      {revisions.length === 0 ? (
        <p className="quiet">
          Start a revision once a draft has been handed out. From then on, lines you change get a mark, and their
          pages are printed in that colour.
        </p>
      ) : (
        <>
          <label className="tick">
            <input
              type="checkbox"
              checked={markChanges}
              onChange={(event) => editor.changeSettings({ markChanges: event.target.checked })}
            />
            Mark what I change
          </label>
          <label className="tick">
            <input
              type="checkbox"
              checked={colourPages}
              onChange={(event) => editor.changeSettings({ colourPages: event.target.checked })}
            />
            Colour the changed pages in the PDF
          </label>
        </>
      )}
      {revisions.toReversed().map((revision) => {
        const { id, name, colour, date } = revision;
        const lines = changed.get(id) ?? [];
        const at = drafts.findIndex((draft) => draft.revision?.id === id);
        const [older, newer] = [drafts[at + 1], drafts[at]].map((draft) => draft && sightOf(draft));
        return (
          <section key={id} className="revision details">
            <TextBox label="Name" isShort value={name} session={session} onChange={(name) => change(id, { name })} />
            <TextBox label="Date" isShort value={date} session={session} onChange={(date) => change(id, { date })} />
            <label>
              Colour
              <span className="inline">
                <svg className="paper-colour" aria-hidden="true">
                  <rect width="100%" height="100%" fill={paperColours[colour]} />
                </svg>
                <select value={colour} onChange={(event) => recolour(revision, event.target.value as RevisionColour)}>
                  {revisionColours.map((one) => (
                    <option key={one} value={one}>
                      {nameOf(one)}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <Foldaway name={formatCount(lines.length, 'changed line')}>
              <ol className="jump-list">
                {lines.map((line) => (
                  <li key={line.id}>
                    <button data-tip="Go to this line" onClick={() => app.goToLine(line.id)}>
                      {line.text || 'Empty line'}
                    </button>
                  </li>
                ))}
              </ol>
            </Foldaway>
            {older && newer && (
              <button onClick={() => app.compare(older, newer)} data-tip="Shows what’s new, gone or moved, line by line">
                Compare with {drafts[at + 1]!.revision?.name ?? firstDraft}
              </button>
            )}
            <button className="link" onClick={() => editor.apply(removeRevision(editor.state, id))}>
              Remove this revision and its marks
            </button>
          </section>
        );
      })}
    </div>
  );
}

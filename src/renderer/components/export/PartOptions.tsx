import type { Node } from 'prosemirror-model';
import { useMemo } from 'react';
import { boardSizes } from '../../../shared/print/board';
import type { ItemDocument } from '../../../shared/print/items';
import { directions, frameDetails, type FrameDetail } from '../../../shared/print/shots';
import { eachLine, type Scene } from '../../../shared/script/scenes';
import { lineOf } from '../../../shared/script/schema';
import { charactersIn, type NoteChoices, toneStyles } from '../../../shared/script/sheets';
import { itemOrders } from '../../../shared/script/tags';
import { hasTitlePage } from '../../../shared/script/title-page';
import type { App } from '../../app';
import { elementDocuments, type ExportChoices, type ExportPart, type ExportSource, usualColumns } from '../../export/contents';
import type { Session } from '../../session';
import { TextBox } from '../TextBox';
import { Segments } from '../people-parts';
import { Choose, Tick, Ticks } from './parts';

interface Props<Part extends ExportPart = ExportPart> {
  app: App;
  session: Session;
  source: ExportSource;
  choices: ExportChoices[Part];
  onChange: (change: Partial<ExportChoices[Part]>) => void;
}

/** What you can choose about one part of an export. */
export function PartOptions({ part, onSpreadsheet, choices, onChange, ...rest }: Omit<Props, 'choices' | 'onChange'> & {
  part: ExportPart;
  choices: ExportChoices;
  onChange: (change: Partial<ExportChoices>) => void;
  /** Saves the elements as a spreadsheet instead. */
  onSpreadsheet: () => void;
}) {
  const props = <Part extends ExportPart>(part: Part): Props<Part> => ({
    ...rest, choices: choices[part], onChange: (change) => onChange({ [part]: { ...choices[part], ...change } }),
  });
  switch (part) {
    case 'script':
      return <ScriptOptions {...props('script')} />;
    case 'shots':
      return <ShotOptions {...props('shots')} />;
    case 'storyboard':
      return <StoryboardOptions {...props('storyboard')} />;
    case 'characters':
      return <PeopleOptions what="characters" {...props('characters')} />;
    case 'locations':
      return <PeopleOptions what="locations" {...props('locations')} />;
    case 'elements':
      return <ElementOptions {...props('elements')} onSpreadsheet={onSpreadsheet} />;
    case 'board':
      return <BoardOptions {...props('board')} />;
    case 'outline':
      return <OutlineOptions {...props('outline')} />;
    case 'notes':
      return <NotesOptions {...props('notes')} />;
  }
}

/** Whether any line in the script is like this. */
function hasLine(doc: Node, isLike: (line: Node) => boolean): boolean {
  let isThere = false;
  eachLine(doc, (line) => void (isThere ||= isLike(line)));
  return isThere;
}
const isHighlighted = (line: Node) => line.children.some(({ marks }) => marks.some(({ type }) => type.name === 'highlight'));

const scenesToTick = (scenes: Scene[]) => scenes.map(({ id, number, heading }) => ({ id, name: `${number}. ${heading || 'Untitled scene'}` }));

function ScriptOptions({ app, session, source, choices, onChange }: Props<'script'>) {
  const { editor } = session;
  const { doc, scenes, settings } = source.snapshot;
  const { which, scenes: chosen, character, tones, notes } = choices;
  const characters = useMemo(() => charactersIn(doc), [doc]);
  const canHaveTitlePage = hasTitlePage(settings.titlePage);
  const done = settings.stickies.filter(({ isDone }) => isDone).length;
  const hasHighlights = useMemo(() => hasLine(doc, isHighlighted), [doc]);
  const hasNoteLines = useMemo(() => hasLine(doc, (line) => lineOf(line).type === 'note'), [doc]);
  const printsLines = notes.lines ?? settings.printNotes;
  const changeNotes = (change: Partial<NoteChoices>) => onChange({ notes: { ...notes, ...change } });
  /** Says why when there's nothing to tick. */
  const named = (name: string, isThere: boolean, why = 'none yet') => (isThere ? name : `${name} (${why})`);

  return (
    <>
      <label>
        What to export
        <select
          value={which}
          onChange={(event) => onChange({ which: event.target.value as typeof which, character: character || (characters[0] ?? '') })}
        >
          <option value="all">The whole script</option>
          <option value="scenes">Chosen scenes</option>
          {characters.length > 0 && <option value="character">One character’s scenes</option>}
        </select>
      </label>
      {which === 'character' && (
        <Choose
          label="Character"
          value={character}
          choices={Object.fromEntries(characters.map((name) => [name, name]))}
          onChange={(character) => onChange({ character })}
        />
      )}
      {which === 'scenes' && <Ticks name="Scenes" all={scenesToTick(scenes)} ticked={chosen} onChange={(scenes) => onChange({ scenes })} />}
      <fieldset>
        <legend>Include</legend>
        <Tick
          label={named('Title page', canHaveTitlePage, 'nothing on it yet')}
          isTicked={choices.hasTitlePage && canHaveTitlePage}
          isOff={!canHaveTitlePage}
          onChange={(hasTitlePage) => onChange({ hasTitlePage })}
        />
        <Tick label="Scene numbers" isTicked={settings.sceneNumbers} onChange={(sceneNumbers) => editor.changeSettings({ sceneNumbers })} />
      </fieldset>
      <fieldset>
        <legend>Notes</legend>
        <Tick
          label={named('Sticky notes and arrows', settings.stickies.length > 0)}
          hint={notes.stickies ? 'The page gets a little smaller, to make room beside it.' : undefined}
          isTicked={notes.stickies && settings.stickies.length > 0}
          isOff={settings.stickies.length === 0}
          onChange={(stickies) => changeNotes({ stickies })}
        />
        {notes.stickies && done > 0 && (
          <Tick label={`Ones marked as done (${done})`} isTicked={notes.done} onChange={(done) => changeNotes({ done })} />
        )}
        <Tick
          label={named('Highlights', hasHighlights)}
          isTicked={notes.highlights && hasHighlights}
          isOff={!hasHighlights}
          onChange={(highlights) => changeNotes({ highlights })}
        />
        <Tick
          label={named('Note lines', hasNoteLines)}
          hint={hasNoteLines && printsLines !== settings.printNotes ? 'Pages break in other places than on screen, because of the room they take.' : undefined}
          isTicked={printsLines && hasNoteLines}
          isOff={!hasNoteLines}
          onChange={(lines) => changeNotes({ lines })}
        />
      </fieldset>
      {source.tones.length > 0 && (
        <Choose
          label="Tone notes"
          value={tones}
          choices={toneStyles}
          hint={tones === 'lines' && 'Parentheticals take up rows, so pages can break in other places.'}
          onChange={(tones) => onChange({ tones })}
        />
      )}
      <div className="field">
        <TextBox label="Header" isShort value={settings.header} placeholder="Top of every page" session={session} onChange={(header) => editor.changeSettings({ header })} />
      </div>
      <div className="field">
        <TextBox label="Footer" isShort value={settings.footer} placeholder="Bottom of every page" session={session} onChange={(footer) => editor.changeSettings({ footer })} />
      </div>
      <fieldset>
        <legend>The whole script, for another app</legend>
        <div className="two-buttons">
          <button onClick={() => void app.exportScript('fdx')}>Final Draft…</button>
          <button onClick={() => void app.exportScript('fountain')}>Fountain…</button>
        </div>
      </fieldset>
    </>
  );
}

function ShotOptions({ source, choices, onChange }: Props<'shots'>) {
  const usual = useMemo(() => usualColumns(source), [source]);
  return (
    <>
      <Ticks
        name="Columns"
        all={source.columns.map(({ key, name }) => ({ id: key, name }))}
        ticked={choices.columns ?? usual}
        onChange={(columns) => onChange({ columns })}
      />
      <Tick label="A box to tick beside each shot" isTicked={choices.hasTicks} onChange={(hasTicks) => onChange({ hasTicks })} />
      <Choose label="Which way round the page goes" value={choices.direction} choices={directions} onChange={(direction) => onChange({ direction })} />
    </>
  );
}

function StoryboardOptions({ choices, onChange }: Props<'storyboard'>) {
  return (
    <>
      <div className="field">
        Pictures across the page
        <Segments
          label="Pictures across the page"
          value={String(choices.across) as '2' | '3' | '4'}
          choices={{ 2: '2', 3: '3', 4: '4' }}
          onChange={(across) => onChange({ across: Number(across) })}
        />
      </div>
      <Ticks
        name="With each picture"
        all={(Object.entries(frameDetails) as [FrameDetail, string][]).map(([id, name]) => ({ id, name }))}
        ticked={choices.details}
        onChange={(details) => onChange({ details })}
      />
      <Tick label="Only shots with a picture" isTicked={choices.isOnlyPictures} onChange={(isOnlyPictures) => onChange({ isOnlyPictures })} />
    </>
  );
}

function PeopleOptions({ what, source, choices, onChange }: Props<'characters' | 'locations'> & { what: 'characters' | 'locations' }) {
  const names = (what === 'characters' ? source.cast : source.locations).map(({ name }) => name);
  return (
    <>
      <Ticks
        name={what === 'characters' ? 'Who' : 'Which ones'}
        all={names.map((name) => ({ id: name, name }))}
        ticked={names.filter((name) => !choices.without.includes(name))}
        onChange={(ticked) => onChange({ without: names.filter((name) => !ticked.includes(name)) })}
      />
      <fieldset>
        <legend>Include</legend>
        <Tick label="Pictures" isTicked={choices.hasPictures} onChange={(hasPictures) => onChange({ hasPictures })} />
        {what === 'characters' && source.tones.length > 0 && (
          <Tick label="Tone notes" isTicked={choices.hasTones ?? false} onChange={(hasTones) => onChange({ hasTones })} />
        )}
      </fieldset>
      <Tick label="A page for each one" isTicked={choices.isPageEach} onChange={(isPageEach) => onChange({ isPageEach })} />
    </>
  );
}

function ElementOptions({ source, choices, onChange, onSpreadsheet }: Props<'elements'> & { onSpreadsheet: () => void }) {
  const { scenes, settings } = source.snapshot;
  const { what, which, without } = choices;
  const categories = [...settings.itemCategories, { id: '', name: 'No Category' }];
  return (
    <>
      <fieldset>
        <legend>What to make</legend>
        {(Object.keys(elementDocuments) as ItemDocument[]).map((one) => (
          <label key={one} className="tick">
            <input type="radio" name="document" checked={one === what} onChange={() => onChange({ what: one })} />
            {elementDocuments[one].name}
          </label>
        ))}
        <small className="quiet">{elementDocuments[what].hint}</small>
      </fieldset>
      <Choose
        label="For"
        value={which}
        choices={{ all: what === 'breakdown' ? 'Every scene' : 'The whole film', scenes: 'Chosen scenes' }}
        onChange={(which) => onChange({ which })}
      />
      {which === 'scenes' && (
        <Ticks
          name="Scenes"
          all={scenesToTick(scenes.filter(({ omitted }) => !omitted))}
          ticked={choices.scenes}
          onChange={(scenes) => onChange({ scenes })}
        />
      )}
      {what === 'list' && <Choose label="Group by" value={choices.order} choices={itemOrders} onChange={(order) => onChange({ order })} />}
      <Ticks
        name="Categories"
        all={categories}
        ticked={categories.map(({ id }) => id).filter((id) => !without[what].includes(id))}
        onChange={(ticked) => onChange({ without: { ...without, [what]: categories.map(({ id }) => id).filter((id) => !ticked.includes(id)) } })}
      />
      {what === 'list' && <Tick label="Pictures" isTicked={choices.hasPictures} onChange={(hasPictures) => onChange({ hasPictures })} />}
      {what === 'breakdown' && (
        <Tick label="Empty boxes to write in" isTicked={choices.hasEmptyBoxes} onChange={(hasEmptyBoxes) => onChange({ hasEmptyBoxes })} />
      )}
      <button data-tip="For Numbers, Excel or Google Sheets" onClick={onSpreadsheet}>
        Save Spreadsheet…
      </button>
    </>
  );
}

function BoardOptions({ source, choices, onChange }: Props<'board'>) {
  const { boards, boardInFront } = source;
  return (
    <>
      {boards.length > 1 && (
        <Ticks
          name="Which boards"
          all={boards.map(({ id, name }) => ({ id, name: name.trim() || 'Untitled board' }))}
          ticked={choices.boards ?? [boardInFront]}
          onChange={(boards) => onChange({ boards })}
        />
      )}
      <Choose label="How big" value={choices.size} choices={boardSizes} onChange={(size) => onChange({ size })} />
      <Tick
        label="Long cards in full"
        hint="Anything that doesn’t fit on its card is written out on a page at the end."
        isTicked={choices.hasFullText}
        onChange={(hasFullText) => onChange({ hasFullText })}
      />
    </>
  );
}

function OutlineOptions({ source, choices, onChange }: Props<'outline'>) {
  const { plan, storylines } = source.snapshot.settings;
  return (
    <fieldset>
      <legend>Include</legend>
      <Tick label="Chart of the story" isTicked={choices.hasChart} onChange={(hasChart) => onChange({ hasChart })} />
      <Tick label="Pictures" isTicked={choices.hasPictures} onChange={(hasPictures) => onChange({ hasPictures })} />
      {storylines.length > 0 && <Tick label="Storylines" isTicked={choices.hasStorylines} onChange={(hasStorylines) => onChange({ hasStorylines })} />}
      {plan.some(({ kind }) => kind === 'beat') && (
        <Tick label="Scenes that aren’t a beat" isTicked={choices.hasOtherScenes} onChange={(hasOtherScenes) => onChange({ hasOtherScenes })} />
      )}
    </fieldset>
  );
}

function NotesOptions({ source, choices, onChange }: Props<'notes'>) {
  const done = source.snapshot.settings.stickies.filter(({ isDone }) => isDone).length;
  return (
    <fieldset>
      <legend>Include</legend>
      <Tick label="Sticky notes" isTicked={choices.hasStickies} onChange={(hasStickies) => onChange({ hasStickies })} />
      {choices.hasStickies && done > 0 && (
        <Tick label={`Ones marked as done (${done})`} isTicked={choices.hasDone} onChange={(hasDone) => onChange({ hasDone })} />
      )}
      <Tick label="Notes about scenes and the film" isTicked={choices.hasSceneNotes} onChange={(hasSceneNotes) => onChange({ hasSceneNotes })} />
      <Tick label="Note lines in the script" isTicked={choices.hasNoteLines} onChange={(hasNoteLines) => onChange({ hasNoteLines })} />
    </fieldset>
  );
}

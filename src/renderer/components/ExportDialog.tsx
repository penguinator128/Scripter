import { useMemo, useState } from 'react';
import { unprintable } from '../../shared/checks/layout';
import { unnamedSpeakers } from '../../shared/checks/missing';
import { settingsOf } from '../../shared/script/schema';
import { charactersIn, makeSheets, scenesWith, textsOn, type ToneStyle, toneStyles } from '../../shared/script/sheets';
import { joinWithAnd } from '../../shared/script/credits';
import { hasTitlePage, type TitlePage } from '../../shared/script/title-page';
import { listTones } from '../../shared/script/tones';
import type { App } from '../app';
import { pdfOf, useSaving } from '../export/print-tools';
import type { Session } from '../session';
import { useStore } from '../store';
import { Dialog } from './Dialog';
import { PaperSelect, Preview, SceneTicks, Tick } from './export-parts';
import { formatCount } from './format';

/** Kept in the PDF's details, for whoever wrote it. */
function authorOf(titlePage: TitlePage): string {
  const written = titlePage.credits.find(({ role }) => role === 'written') ?? titlePage.credits[0];
  return written ? joinWithAnd(written.names.map((name) => name.trim()).filter(Boolean)) : '';
}

type Part = 'all' | 'scenes' | 'character';

export function ExportDialog({ app, session, onClose }: { app: App; session: Session; onClose: () => void }) {
  const { editor } = session;
  const { doc, scenes } = useStore(editor.snapshot);
  const settings = settingsOf(doc);
  const canHaveTitlePage = hasTitlePage(settings.titlePage);
  const characters = useMemo(() => charactersIn(doc), [doc]);

  const [titlePage, setTitlePage] = useState(canHaveTitlePage);
  const [part, setPart] = useState<Part>('all');
  const [chosen, setChosen] = useState<string[]>([]);
  const [character, setCharacter] = useState(characters[0] ?? '');
  const [tones, setTones] = useState<ToneStyle>('tiny');
  const hasTones = useMemo(() => listTones(doc).length > 0, [doc]);
  const { isSaving, problem, save } = useSaving({ app, session, onClose });

  const sceneIds = useMemo(() => {
    if (part === 'all') return null;
    return part === 'scenes' ? chosen : scenesWith(doc, character).map(({ id }) => id);
  }, [part, chosen, character, doc]);
  const { paper, sheets } = useMemo(() => makeSheets(doc, { titlePage, sceneIds, tones }), [doc, titlePage, sceneIds, tones]);
  const missing = useMemo(() => unprintable(textsOn(sheets)), [sheets]);
  const unnamed = useMemo(() => unnamedSpeakers(doc).length, [doc]);
  const isNothing = sceneIds !== null && sceneIds.length === 0;

  const chosenPart = part === 'character' ? character : part === 'scenes' ? 'chosen scenes' : undefined;
  const title = settings.titlePage.title.split('\n')[0]!.trim() || session.name.value;
  const make = () => pdfOf({ paper, sheets }, { title, author: authorOf(settings.titlePage) });

  return (
    <Dialog title="Export PDF" className="wide" onClose={onClose}>
      <div className="with-preview">
        <div className="options">
          <label>
            What to export
            <select value={part} onChange={(event) => setPart(event.target.value as Part)}>
              <option value="all">The whole script</option>
              <option value="scenes">Chosen scenes</option>
              {characters.length > 0 && <option value="character">One character’s scenes</option>}
            </select>
          </label>
          {part === 'character' && (
            <label>
              Character
              <select value={character} onChange={(event) => setCharacter(event.target.value)}>
                {characters.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
          {part === 'scenes' && <SceneTicks scenes={scenes} chosen={chosen} onChange={setChosen} />}
          <fieldset>
            <legend>Include</legend>
            <Tick
              label={canHaveTitlePage ? 'Title page' : 'Title page (nothing on it yet)'}
              isTicked={titlePage && canHaveTitlePage}
              isOff={!canHaveTitlePage}
              onChange={setTitlePage}
            />
            <Tick label="Scene numbers" isTicked={settings.sceneNumbers} onChange={(sceneNumbers) => editor.changeSettings({ sceneNumbers })} />
            <Tick label="Notes" isTicked={settings.printNotes} onChange={(printNotes) => editor.changeSettings({ printNotes })} />
            <p className="quiet">Printing notes takes up room, so it moves the page breaks in the editor too.</p>
          </fieldset>
          {hasTones && (
            <label>
              Tone notes
              <select value={tones} onChange={(event) => setTones(event.target.value as ToneStyle)}>
                {Object.entries(toneStyles).map(([style, name]) => (
                  <option key={style} value={style}>
                    {name}
                  </option>
                ))}
              </select>
              {tones === 'lines' && <span className="quiet">Parentheticals take up rows, so pages can break in other places.</span>}
            </label>
          )}
          <PaperSelect value={settings.paper} onChange={(paper) => editor.changeSettings({ paper })} />
          <h3>On the script pages</h3>
          <label>
            Watermark
            <input
              type="text"
              value={settings.watermark}
              placeholder="Such as DRAFT, or your name"
              onChange={(event) => editor.changeSettings({ watermark: event.target.value })}
            />
          </label>
          <label>
            Header
            <input
              type="text"
              value={settings.header}
              placeholder="Top of every page"
              onChange={(event) => editor.changeSettings({ header: event.target.value })}
            />
          </label>
          <label>
            Footer
            <input
              type="text"
              value={settings.footer}
              placeholder="Bottom of every page"
              onChange={(event) => editor.changeSettings({ footer: event.target.value })}
            />
          </label>
          <p className="quiet">These are never printed on the title page.</p>
        </div>
        <Preview work={{ paper, sheets }} instead={isNothing && 'Choose at least one scene to see it here.'} />
        <footer>
          {missing.length > 0 && (
            <p className="warning">
              Courier Prime can’t print these, so they’ll show as empty boxes: {missing.join(' ')}
            </p>
          )}
          {unnamed > 0 && (
            <p className="warning">
              {formatCount(unnamed, 'speech', 'speeches')} still {unnamed === 1 ? 'needs' : 'need'} a name. The name is left blank for now.
            </p>
          )}
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          <span className="quiet">{!isNothing && formatCount(sheets.length, 'page')}</span>
          <button onClick={onClose}>Cancel</button>
          <button className="main" disabled={isNothing || isSaving} onClick={() => void save(make, app.exportName(session, chosenPart), 'pdf')}>
            {isSaving ? 'Making PDF…' : 'Save PDF…'}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

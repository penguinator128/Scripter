import { useMemo, useState } from 'react';
import { productName } from '../../../package.json';
import { unprintable } from '../../shared/script/checks';
import { settingsOf } from '../../shared/script/schema';
import { unnamedSpeakers } from '../../shared/script/needs-info';
import { charactersIn, makeSheets, scenesWith, textsOn } from '../../shared/script/sheets';
import { joinWithAnd } from '../../shared/script/credits';
import { hasTitlePage, type TitlePage } from '../../shared/script/title-page';
import { type App, savedText } from '../app';
import { pictureBytes } from '../pictures';
import type { Session } from '../session';
import { useStore } from '../store';
import { Dialog } from './Dialog';
import { formatCount } from './format';
import { SheetView } from './SheetView';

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
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const sceneIds = useMemo(() => {
    if (part === 'all') return null;
    return part === 'scenes' ? chosen : scenesWith(doc, character).map(({ id }) => id);
  }, [part, chosen, character, doc]);
  const { paper, sheets } = useMemo(() => makeSheets(doc, { titlePage, sceneIds }), [doc, titlePage, sceneIds]);
  const missing = useMemo(
    () => unprintable(textsOn(sheets)),
    [sheets],
  );
  const unnamed = useMemo(() => unnamedSpeakers(doc).length, [doc]);
  const isNothing = sceneIds !== null && sceneIds.length === 0;

  const save = async () => {
    setIsSaving(true);
    setProblem(null);
    try {
      const [{ makePdf }, { fontFiles }] = await Promise.all([import('../export/pdf'), import('../export/fonts')]);
      const title = settings.titlePage.title.split('\n')[0]!.trim() || session.name.value;
      const contents = await makePdf(
        { paper, sheets },
        { title, author: authorOf(settings.titlePage), app: productName },
        fontFiles(),
        pictureBytes,
      );
      const chosenPart = part === 'character' ? character : part === 'scenes' ? 'chosen scenes' : undefined;
      const result = await window.bridge.saveExport(contents, app.exportName(session, chosenPart), 'pdf', session.film);
      if (result?.kind === 'saved') {
        app.say(savedText(result.name));
        onClose();
      } else if (result?.kind === 'problem') setProblem(result.message);
    } catch {
      setProblem("The PDF couldn't be made. Your script is fine, and nothing in it has changed.");
    } finally {
      setIsSaving(false);
    }
  };

  const tick = (label: string, isTicked: boolean, change: (value: boolean) => void, isDisabled = false) => (
    <label className="tick">
      <input
        type="checkbox"
        checked={isTicked}
        disabled={isDisabled}
        onChange={(event) => change(event.target.checked)}
      />
      {label}
    </label>
  );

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
          {part === 'scenes' && (
            <fieldset className="scene-choices">
              <legend>Scenes</legend>
              {scenes.map(({ id, number, heading }) => (
                <div key={id}>
                  {tick(`${number}. ${heading || 'Untitled scene'}`, chosen.includes(id), (isChosen) =>
                    setChosen(isChosen ? [...chosen, id] : chosen.filter((other) => other !== id)),
                  )}
                </div>
              ))}
            </fieldset>
          )}
          <fieldset>
            <legend>Include</legend>
            {tick(
              canHaveTitlePage ? 'Title page' : 'Title page (nothing on it yet)',
              titlePage && canHaveTitlePage,
              setTitlePage,
              !canHaveTitlePage,
            )}
            {tick('Scene numbers', settings.sceneNumbers, (sceneNumbers) => editor.changeSettings({ sceneNumbers }))}
            {tick('Notes', settings.printNotes, (printNotes) => editor.changeSettings({ printNotes }))}
            <p className="quiet">Printing notes takes up room, so it moves the page breaks in the editor too.</p>
          </fieldset>
          <label>
            Paper
            <select
              value={settings.paper}
              onChange={(event) => editor.changeSettings({ paper: event.target.value as 'a4' | 'letter' })}
            >
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </select>
          </label>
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
        <div className="preview" tabIndex={0} role="group" aria-label="Preview">
          {isNothing ? (
            <p className="empty">Choose at least one scene to see it here.</p>
          ) : (
            sheets.map((sheet, index) => (
              <SheetView key={index} sheet={sheet} paper={paper} label={`Page ${index + 1} of ${sheets.length}`} />
            ))
          )}
        </div>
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
          <button className="main" disabled={isNothing || isSaving} onClick={() => void save()}>
            {isSaving ? 'Making PDF…' : 'Save PDF…'}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

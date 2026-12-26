import { useCallback, useEffect } from 'react';
import { isWebsite } from '../../shared/platform';
import { elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import { device } from '../device';
import type { Session } from '../session';
import { linkMenu } from '../shots';
import { highlightMenu } from '../stickies';
import { usePart, useStore } from '../store';
import { tagMenu } from '../tagging';
import { BackupsDialog } from './BackupsDialog';
import { BringBackDialog } from './BringBackDialog';
import { BrowserDialog } from './BrowserDialog';
import { CategoriesDialog } from './Categories';
import { CheckImportDialog } from './CheckImportDialog';
import { CleanupDialog } from './CleanupDialog';
import { ColumnDialog } from './ColumnDialog';
import { ChoiceQuestionDialog, MessageDialog, ProgressDialog, QuestionDialog, TextQuestionDialog } from './Dialog';
import { ExportDialog } from './export/ExportDialog';
import { DockView } from './DockView';
import { useIsOnlyHere } from './DriveParts';
import { FilmPage } from './FilmPage';
import { formatDay } from './format';
import { HomeScreen } from './HomeScreen';
import { MenuBar } from './MenuBar';
import { sceneMenu } from './people-parts';
import { PhoneBar, PhoneTabs } from './PhoneBars';
import { PicturesDialog } from './PicturesDialog';
import { PopupMenu } from './PopupMenu';
import { SettingsDialog } from './settings/SettingsDialog';
import { SideBySideDialog } from './SideBySideDialog';
import { ScriptMenu } from './ScriptMenu';
import { SketchDialog } from './SketchDialog';
import { StatusBar } from './StatusBar';
import { TitlePageDialog } from './TitlePageDialog';
import { Tooltips } from './Tooltips';
import { TopBar } from './TopBar';
import { VersionsDialog } from './VersionsDialog';
import { WorkspaceDialog } from './WorkspaceDialog';

export function Shell({ app }: { app: App }) {
  const session = useStore(app.session);
  const isFocused = useStore(app.isFocused);
  const { isPhone } = useStore(device);
  return (
    <>
      {isWebsite && !isFocused && !isPhone && <MenuBar app={app} />}
      {session ? <Film key={session.film} app={app} session={session} /> : <HomeScreen app={app} />}
      <OpenDialog app={app} session={session} />
      <SmallMessage app={app} />
      <Tooltips app={app} />
    </>
  );
}

/** Says what just happened, and sometimes offers to undo it. */
function SmallMessage({ app }: { app: App }) {
  const notice = useStore(app.notice);
  return (
    <div className="notice" role="status" hidden={!notice}>
      {notice?.text}
      {notice?.action && (
        <button
          onClick={() => {
            app.notice.set(null);
            notice.action!.run();
          }}
        >
          {notice.action.name}
        </button>
      )}
    </div>
  );
}

/** The film that's open: its own page, or one of its scripts. */
function Film({ app, session }: { app: App; session: Session }) {
  const view = useStore(app.view);
  useStore(session.editing);
  if (view === 'film') return <FilmPage app={app} session={session} />;
  // Another script gets a writing window of its own, so nothing's left over from the last one.
  return <Workspace key={session.script} app={app} session={session} />;
}

function Workspace({ app, session }: { app: App; session: Session }) {
  const isFocused = useStore(app.isFocused);
  const { isPhone } = useStore(device);
  useEffect(() => session.editor.focus(), [session]);
  const Bar = isPhone ? PhoneBar : TopBar;
  const Foot = isPhone && !isFocused ? PhoneTabs : StatusBar;
  return (
    <div className="workspace">
      {!isFocused && <Bar app={app} session={session} />}
      {!isFocused && <CopyReminder app={app} session={session} />}
      <DockView app={app} session={session} />
      <Foot app={app} session={session} />
      <ScriptMenu app={app} session={session} />
      <QuickMenu app={app} session={session} />
    </div>
  );
}

/** Browsers can lose what they've kept, so the website suggests keeping a copy somewhere else. */
function CopyReminder({ app, session }: { app: App; session: Session }) {
  const reminder = useStore(app.copyReminder);
  const isOnlyHere = useIsOnlyHere(app, useStore(session.key));
  if (!reminder || !isOnlyHere) return null;
  const { since } = reminder;
  return (
    <p className="reminder" role="status">
      <span>
        {since === null
          ? 'This film is only in this browser, on this device.'
          : `You last downloaded a copy of this film on ${formatDay(since)}.`}{' '}
        Clearing your browser’s data would delete it, so a copy keeps it safe.
      </span>
      <button onClick={() => void app.saveAs()}>Download a Copy</button>
      <button className="plain" onClick={() => app.remindLater()}>
        Not Now
      </button>
    </p>
  );
}

/** A short list opened at the cursor by its shortcut, such as kinds of line, or categories to tag words with. */
function QuickMenu({ app, session }: { app: App; session: Session }) {
  const menu = useStore(app.quickMenu);
  const element = usePart(session.editor.snapshot, (now) => now.element);
  const close = useCallback(() => {
    app.quickMenu.set(null);
    session.editor.focus();
  }, [app, session]);
  if (!menu) return null;
  const { kind, x, y, from, isAbove } = menu;
  if (kind === 'tag') {
    const tagging = tagMenu(app, session);
    return tagging && <PopupMenu label="Tag Element" x={x} y={y} onClose={close} {...tagging} />;
  }
  if (kind === 'link') {
    const linking = linkMenu(app, session);
    return linking && <PopupMenu label="Link to Shot" x={x} y={y} onClose={close} {...linking} />;
  }
  if (kind === 'highlight') return <PopupMenu label="Highlight" x={x} y={y} onClose={close} choices={highlightMenu(app, session)} />;
  if (kind === 'people') return <PopupMenu label="Characters in This Scene" x={x} y={y} from={from} isAbove={isAbove} onClose={close} {...sceneMenu(app, session)} />;
  return (
    <PopupMenu
      label="Line Type"
      x={x}
      y={y}
      onClose={close}
      choices={elementChoices.map(({ choice, name }) => ({
        name,
        isTicked: choice === element,
        run: () => app.run(`element-${choice}`, 'button'),
      }))}
    />
  );
}

function OpenDialog({ app, session }: { app: App; session: Session | null }) {
  const dialog = useStore(app.dialog);
  // A dialog that Settings opened goes back there.
  const isFromSettings = dialog && 'isFromSettings' in dialog && dialog.isFromSettings;
  const close = () => app.dialog.set(isFromSettings ? { kind: 'settings' } : null);
  // Back to writing once a dialog has gone. While it's open, nothing behind it can be focused.
  useEffect(() => {
    if (!dialog && app.view.value === 'script') session?.editor.focus();
  }, [app, dialog, session]);
  switch (dialog?.kind) {
    case 'message':
      return <MessageDialog title={dialog.title} text={dialog.text} onClose={close} />;
    case 'in-a-browser':
      return <BrowserDialog app={app} onClose={close} />;
    case 'question':
      return <QuestionDialog question={dialog} />;
    case 'text-question':
      return <TextQuestionDialog question={dialog} />;
    case 'choice-question':
      return <ChoiceQuestionDialog question={dialog} />;
    case 'progress':
      return <ProgressDialog {...dialog} />;
    case 'check-import':
      return <CheckImportDialog hasFilm={session !== null} {...dialog} />;
    case 'side-by-side':
      return session && <SideBySideDialog app={app} session={session} {...dialog} onClose={close} />;
    case 'title-page':
      return session && <TitlePageDialog session={session} onClose={close} />;
    case 'export':
      return session && <ExportDialog app={app} session={session} part={dialog.part} tab={dialog.tab} onClose={close} />;
    case 'categories':
      return session && <CategoriesDialog session={session} onClose={close} />;
    case 'column':
      return session && <ColumnDialog app={app} session={session} column={dialog.column} onClose={close} />;
    case 'sketch':
      return session && <SketchDialog app={app} session={session} id={dialog.shot} onClose={close} />;
    case 'picture':
      return <PicturesDialog {...dialog} onClose={close} />;
    case 'cleanup':
      return session && <CleanupDialog app={app} session={session} pasted={dialog.pasted} onClose={close} />;
    case 'save-workspace':
      return <WorkspaceDialog app={app} onClose={close} />;
    case 'versions':
      return <VersionsDialog app={app} film={dialog.film} onClose={close} />;
    case 'restore-backup':
      return <BackupsDialog app={app} session={session} onClose={close} />;
    case 'settings':
      return <SettingsDialog app={app} session={session} opened={dialog} onClose={close} />;
    case 'bring-back':
      return <BringBackDialog app={app} set={dialog.set} onClose={close} />;
    default:
      return null;
  }
}

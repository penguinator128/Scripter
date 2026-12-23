import { useCallback, useEffect } from 'react';
import { elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { BackupsDialog } from './BackupsDialog';
import { CleanupDialog } from './CleanupDialog';
import { MessageDialog, SaveProblemDialog } from './Dialog';
import { ExportDialog } from './ExportDialog';
import { DockView } from './DockView';
import { HomeScreen } from './HomeScreen';
import { PopupMenu } from './PopupMenu';
import { SpellingMenu } from './SpellingMenu';
import { StatusBar } from './StatusBar';
import { TitlePageDialog } from './TitlePageDialog';
import { Tooltips } from './Tooltips';
import { TopBar } from './TopBar';
import { WorkspaceDialog } from './WorkspaceDialog';

export function Shell({ app }: { app: App }) {
  const session = useStore(app.session);
  const notice = useStore(app.notice);
  return (
    <>
      {session ? <Workspace key={session.film} app={app} session={session} /> : <HomeScreen app={app} />}
      <OpenDialog app={app} session={session} />
      <p className="notice" role="status" hidden={!notice}>
        {notice}
      </p>
      <Tooltips />
    </>
  );
}

function Workspace({ app, session }: { app: App; session: Session }) {
  const isFocused = useStore(app.isFocused);
  useEffect(() => session.editor.focus(), [session]);
  return (
    <div className="workspace">
      {!isFocused && <TopBar app={app} session={session} />}
      <DockView app={app} session={session} />
      <StatusBar app={app} session={session} />
      <SpellingMenu app={app} session={session} />
      <ElementMenu app={app} session={session} />
    </div>
  );
}

/** The list of elements, opened at the cursor by its shortcut. */
function ElementMenu({ app, session }: { app: App; session: Session }) {
  const place = useStore(app.elementMenu);
  const { element } = useStore(session.editor.snapshot);
  const close = useCallback(() => {
    app.elementMenu.set(null);
    session.editor.focus();
  }, [app, session]);
  if (!place) return null;
  return (
    <PopupMenu
      label="Element"
      {...place}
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
  const close = () => app.dialog.set(null);
  // Back to writing once a dialog has gone. While it's open, nothing behind it can be focused.
  useEffect(() => {
    if (!dialog) session?.editor.focus();
  }, [dialog, session]);
  switch (dialog?.kind) {
    case 'message':
      return <MessageDialog title={dialog.title} text={dialog.text} onClose={close} />;
    case 'save-problem':
      return <SaveProblemDialog text={dialog.text} onAnswer={dialog.answer} />;
    case 'title-page':
      return session && <TitlePageDialog session={session} onClose={close} />;
    case 'export-pdf':
      return session && <ExportDialog app={app} session={session} onClose={close} />;
    case 'cleanup':
      return session && <CleanupDialog app={app} session={session} onClose={close} />;
    case 'save-workspace':
      return <WorkspaceDialog app={app} onClose={close} />;
    case 'restore-backup':
      return session && <BackupsDialog app={app} session={session} onClose={close} />;
    default:
      return null;
  }
}

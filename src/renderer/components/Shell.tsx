import { useEffect } from 'react';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { BackupsDialog } from './BackupsDialog';
import { Desk } from './Desk';
import { MessageDialog, SaveProblemDialog } from './Dialog';
import { ExportDialog } from './ExportDialog';
import { HomeScreen } from './HomeScreen';
import { ScenesPanel } from './ScenesPanel';
import { SidePanel } from './SidePanel';
import { SpellingMenu } from './SpellingMenu';
import { StatusBar } from './StatusBar';
import { TitlePageDialog } from './TitlePageDialog';
import { Toolbar } from './Toolbar';

export function Shell({ app }: { app: App }) {
  const session = useStore(app.session);
  const notice = useStore(app.notice);
  return (
    <>
      {session ? <Workspace key={session.id} app={app} session={session} /> : <HomeScreen app={app} />}
      <OpenDialog app={app} session={session} />
      <p className="notice" role="status" hidden={!notice}>
        {notice}
      </p>
    </>
  );
}

function Workspace({ app, session }: { app: App; session: Session }) {
  const { showScenes, showDetails } = useStore(app.preferences);
  const isFocused = useStore(app.isFocused);
  useEffect(() => session.editor.focus(), [session]);
  return (
    <div className="workspace">
      {!isFocused && <Toolbar app={app} session={session} />}
      <div className="panels">
        {showScenes && !isFocused && <ScenesPanel app={app} session={session} />}
        <Desk app={app} session={session} />
        {showDetails && !isFocused && <SidePanel app={app} session={session} />}
      </div>
      <StatusBar app={app} session={session} />
      <SpellingMenu app={app} session={session} />
    </div>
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
    case 'restore-backup':
      return session && <BackupsDialog app={app} session={session} onClose={close} />;
    default:
      return null;
  }
}

import type { Node } from 'prosemirror-model';
import { type ComponentType, Fragment, type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Sight } from '../../shared/film/film';
import { byAge, type SightGroup, sightKey, sightName } from '../../shared/film/sights';
import type { App } from '../app';
import type { Session } from '../session';
import { useLater, useStore } from '../store';
import { barStep, CommandButton, tip } from './controls';
import { Icon } from './Icon';
import { ReadingPage } from './ReadingPage';
import { SightMenu, useSights } from './SightMenu';

type Props = { app: App; session: Session };

/** Another script, an older draft or a reference, to read next to yours. */
export function BesidePanel({ app, session }: Props) {
  const { beside } = useStore(session.index);
  const share = useStore(session.besideShare);
  const groups = useSights({ app, session });
  if (beside.length === 0) {
    return (
      <div className="beside-start">
        <p className="quiet">Read another script, an older draft or a reference here, next to yours.</p>
        <SightMenu app={app} label="What to read" groups={groups} sight={null} onChoose={(sight) => session.showBeside([sight])} />
        <button onClick={() => void app.importScript('reference', (sight) => session.showBeside([sight]))}>Import a Reference…</button>
      </div>
    );
  }
  const keys = beside.map(sightKey);
  return (
    <>
      <SideTools app={app} session={session} beside={beside} />
      <div className="beside">
        {beside.map((sight, index) => (
          // The same thing keeps its page when the sides are swapped.
          <Fragment key={`${keys[index]} ${keys.indexOf(keys[index]!) === index ? '' : 'again'}`}>
            {index > 0 && <SideHandle session={session} />}
            <Side
              app={app}
              session={session}
              sight={sight}
              share={beside.length === 1 ? 1 : index === 0 ? share : 1 - share}
              groups={groups}
              onChoose={(next) => session.showBeside(beside.with(index, next))}
              onClose={beside.length > 1 ? () => session.showBeside(beside.toSpliced(index, 1)) : undefined}
            />
          </Fragment>
        ))}
      </div>
    </>
  );
}

/** What you can do with two things side by side. */
function SideTools({ app, session, beside }: Props & { beside: Sight[] }) {
  const index = useStore(session.index);
  const [one, other = { kind: 'script', id: session.script }] = beside as [Sight, Sight?];
  return (
    <div className="side-tools">
      <CommandButton app={app} command="swap-sides">
        <span className="words">Swap Sides</span>
      </CommandButton>
      <CommandButton app={app} command="scroll-together">
        <span className="words">Scroll Together</span>
      </CommandButton>
      <button
        className="tool with-text"
        disabled={sightKey(one) === sightKey(other)}
        onClick={() => app.compare(...byAge(index, one, other))}
        {...tip('Compare Changes', 'What’s different between these two, line by line')}
      >
        <Icon name="compare" />
        <span className="words">Compare Changes</span>
      </button>
      <span className="spring" />
      <CommandButton app={app} command="save-workspace">
        <span className="words">Save Workspace…</span>
      </CommandButton>
    </div>
  );
}

/** The bar between two things you're reading, which you drag to resize them. */
function SideHandle({ session }: { session: Session }) {
  const isDragging = useRef(false);
  const share = useStore(session.besideShare);
  const put = (share: number) => session.besideShare.set(Math.max(0.2, Math.min(0.8, share)));
  const move = ({ currentTarget, clientX }: PointerEvent) => {
    const { left, width } = currentTarget.parentElement!.getBoundingClientRect();
    if (isDragging.current) put((clientX - left) / width);
  };
  return (
    <div
      className="side-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Between what you’re reading"
      aria-valuenow={Math.round(share * 100)}
      aria-valuemin={20}
      aria-valuemax={80}
      tabIndex={0}
      data-key-tip="Between what you’re reading"
      data-tip-hint="The arrow keys move this line."
      data-tips-beside
      onKeyDown={(event) => {
        const by = barStep(event, true);
        if (by === 0) return;
        event.preventDefault();
        put(share + by / event.currentTarget.parentElement!.clientWidth);
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        isDragging.current = true;
      }}
      onPointerMove={move}
      onPointerUp={(event) => {
        move(event);
        isDragging.current = false;
      }}
      onPointerCancel={() => (isDragging.current = false)}
      onDoubleClick={() => session.besideShare.set(0.5)}
    />
  );
}

function Side(props: Props & {
  sight: Sight;
  /** The part of the room it has. */
  share: number;
  groups: SightGroup[];
  onChoose: (sight: Sight) => void;
  onClose?: () => void;
}) {
  const { app, session, sight, share, groups, onChoose, onClose } = props;
  const { references } = useStore(session.index);
  const name = sightName(groups, sight);
  const isMine = sight.kind === 'script';
  const isOpen = isMine && sight.id === session.script;
  const isPdf = references.some(({ id, kind }) => id === sight.id && kind === 'pdf');
  return (
    <section aria-label={name || 'Side by Side'} style={{ flexGrow: share }}>
      <header>
        <SightMenu app={app} label="What to read" groups={groups} sight={sight} onChoose={onChoose} />
        <span className="quiet" {...tip('Read only', 'It can’t be changed here, so nothing happens to it by accident.')}>
          <Icon name="lock" />
          Read only
        </span>
        <span className="spring" />
        {isPdf && (
          <button onClick={() => void app.turnIntoScript(sight.id)} {...tip('Turn into a Script', 'Makes one you can change. These pages stay as they are.')}>
            Turn into a Script…
          </button>
        )}
        {isMine && !isOpen && (
          <button
            onClick={() => app.openSideBySide({ kind: 'script', id: session.script }, sight, sight)}
            {...tip('Write in This One', 'Swaps the two, so this is the one you can change')}
          >
            Write in This One
          </button>
        )}
        {onClose && (
          <button className="tiny" aria-label="Close this side" onClick={onClose} {...tip('Close this side')}>
            <Icon name="close" />
          </button>
        )}
      </header>
      {isOpen ? (
        <OpenScript app={app} session={session} label={name} />
      ) : (
        <Kept key={sightKey(sight)} app={app} sight={sight} label={name} />
      )}
    </section>
  );
}

/** The script you're writing, seen twice, so you can look back at an earlier page. */
function OpenScript({ app, session, label }: Props & { label: string }) {
  const { doc } = useLater(session.editor.settled);
  return <ReadingPage app={app} doc={doc} label={label} />;
}

type Found =
  | { kind: 'script'; doc: Node }
  | { kind: 'pdf'; bytes: Uint8Array; Pages: ComponentType<{ app: App; bytes: Uint8Array; name: string }> }
  | { kind: 'problem'; message: string };

/** Something kept in a film, or in another one. What shows a PDF is only loaded when there's one to show. */
function Kept({ app, sight, label }: { app: App; sight: Sight; label: string }) {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    let isWanted = true;
    const open = async (): Promise<Found> => {
      const next = await app.read(sight);
      return next.kind === 'pdf' ? { ...next, Pages: (await import('../pdf/PdfPages')).default } : next;
    };
    void open()
      .catch((): Found => ({ kind: 'problem', message: 'Those pages couldn’t be opened. Try again in a moment.' }))
      .then((next) => isWanted && setFound(next));
    return () => {
      isWanted = false;
    };
  }, []);
  if (!found) return null;
  if (found.kind === 'problem') return <p className="beside-start quiet">{found.message}</p>;
  if (found.kind === 'pdf') return <found.Pages app={app} bytes={found.bytes} name={label} />;
  return <ReadingPage app={app} doc={found.doc} label={label} />;
}

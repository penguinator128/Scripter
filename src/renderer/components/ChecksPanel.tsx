import { useState } from 'react';
import { alwaysKey, type CheckKind, checkKinds, checkOrder, countByKind, type Problem } from '../../shared/checks';
import { isLeftOut } from '../../shared/script/things';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { formatCount } from './format';
import { ProblemRow, useProblems } from './ProblemRow';

/** Titles you've said aren't shots, and things you don't want tagged, are kept in the same list. They're answers, not problems. */
const isAnswer = (key: string) => key.startsWith('title:') || isLeftOut(key);

/** Little things that might be worth a second look. Everything here can be ignored or turned off. */
export function ChecksPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { ignored } = useStore(editor.snapshot).settings;
  const problems = useProblems(app, session);
  const off = checkOrder.filter((kind) => app.checksOff.includes(kind));
  const left = ignored.filter((key) => !isAnswer(key)).length;
  return (
    <div className="checks">
      {problems.length === 0 && (
        <p className="empty">
          Nothing to look at right now. If Scripter notices a spelling, a layout slip or a missing detail, it’ll be here. It’s
          only ever a suggestion.
        </p>
      )}
      {countByKind(problems).map(([kind, here]) => (
        <Kind key={kind} app={app} session={session} kind={kind} problems={here} />
      ))}
      {(left > 0 || off.length > 0) && (
        <footer className="quiet">
          {left > 0 && (
            <p>
              {formatCount(left, 'thing')} ignored.{' '}
              <button className="link" onClick={() => editor.changeSettings({ ignored: ignored.filter(isAnswer) })}>
                {left === 1 ? 'Bring It Back' : 'Bring Them Back'}
              </button>
            </p>
          )}
          {off.map((kind) => (
            <p key={kind}>
              “{checkKinds[kind].name}” is off.{' '}
              <button className="link" onClick={() => app.switchCheck(kind, true)}>
                Turn It On
              </button>
            </p>
          ))}
        </footer>
      )}
    </div>
  );
}

/** Enough to see what's there, without making the panel endless. */
const most = 12;

function Kind({ app, session, kind, problems }: { app: App; session: Session; kind: CheckKind; problems: Problem[] }) {
  const [isLong, setIsLong] = useState(false);
  const { name, hint } = checkKinds[kind];
  const shown = isLong ? problems : problems.slice(0, most);
  return (
    <section aria-label={name}>
      <h4 {...tip(hint)}>
        {name} <span className="quiet">{problems.length}</span>
      </h4>
      <ul>
        {shown.map((problem) => (
          <ProblemRow key={`${alwaysKey(problem)} ${problem.line}`} app={app} session={session} problem={problem} />
        ))}
      </ul>
      {shown.length < problems.length && (
        <button className="link" onClick={() => setIsLong(true)}>
          Show {problems.length - shown.length} More
        </button>
      )}
    </section>
  );
}

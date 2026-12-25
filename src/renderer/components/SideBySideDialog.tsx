import { type FormEvent, useState } from 'react';
import type { Sight } from '../../shared/film/film';
import { sightKey } from '../../shared/film/sights';
import type { App } from '../app';
import type { Session } from '../session';
import { Dialog, startsHere } from './Dialog';
import { SightMenu, useSights } from './SightMenu';

/** Chooses any two scripts, drafts or references to open next to each other. */
export function SideBySideDialog(props: { app: App; session: Session; first?: Sight; second?: Sight; onClose: () => void }) {
  const { app, session, onClose } = props;
  const groups = useSights({ app, session });
  const all = groups.flatMap(({ choices }) => choices.map(({ sight }) => sight));
  const open: Sight = { kind: 'script', id: session.script };
  const isNot = (other: Sight) => (sight: Sight) => sightKey(sight) !== sightKey(other);
  const [left, setLeft] = useState(props.second && !props.first ? open : (props.first ?? open));
  const [right, setRight] = useState(props.second ?? all.find(isNot(left)) ?? left);

  const show = (event: FormEvent) => {
    event.preventDefault();
    onClose();
    app.openSideBySide(left, right);
  };
  return (
    <Dialog title="Side by Side" onClose={onClose}>
      <form onSubmit={show}>
        <div className="two-sides">
          <label className="field">
            Left
            <SightMenu app={app} label="Left" groups={groups} sight={left} onChoose={setLeft} />
          </label>
          <label className="field">
            Right
            <SightMenu app={app} label="Right" groups={groups} sight={right} onChoose={setRight} />
          </label>
        </div>
        <p className="quiet">
          {all.length > 1
            ? 'You can write in one of this film’s scripts. Everything else is only to read, so nothing changes by accident.'
            : 'There’s only one script so far, so both sides show it. Import a file to read beside yours, or start a revision to keep the draft you have now.'}
        </p>
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main" ref={startsHere}>
            Open Side by Side
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

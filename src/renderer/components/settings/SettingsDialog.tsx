import { Fragment, useEffect, useRef, useState } from 'react';
import type { Preferences } from '../../../shared/preferences';
import type { App, Dialog as OpenedDialog } from '../../app';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { tip } from '../controls';
import { Dialog } from '../Dialog';
import { useDrive } from '../DriveParts';
import { Icon } from '../Icon';
import { aboutSection } from './about';
import { accountSection } from './account';
import { appearanceSection } from './appearance';
import { filesSection } from './files';
import { goalsSection } from './goals';
import { type Group, type Row, type Scope, type Section, SettingRow } from './rows';
import { shortcutsSection } from './shortcuts';
import { topBarSection } from './top-bar';
import { updatesSection } from './updates';
import { writingSection } from './writing';

const scopes: Record<Scope, { name: string; hint: string }> = {
  app: { name: 'Whole app', hint: 'Used for everything, on this computer only' },
  script: { name: 'This script only', hint: 'Saved in the film, so it goes wherever the film goes' },
  new: { name: 'New scripts', hint: 'What a new script starts with. The ones you have don’t change.' },
};

interface SettingsProps {
  app: App;
  session: Session | null;
  /** How it was opened, which might be at one section. */
  opened: OpenedDialog & { kind: 'settings' };
  onClose: () => void;
}

/** Everything you can change, in one place. Changes show straight away. */
export function SettingsDialog({ app, session, opened, onClose }: SettingsProps) {
  const preferences = useStore(app.preferences);
  const drive = useDrive(app);
  const updates = useStore(app.updates.state);
  const [chosen, setChosen] = useState(() => (lastSection = opened.section ?? lastSection));
  const [search, setSearch] = useState('');
  const [undo, setUndo] = useState<{ section: string; before: Partial<Preferences> } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLUListElement>(null);

  const change = (next: Partial<Preferences>) => app.changePreferences(next);
  const details = { app, session, preferences, change };
  const sections: Section[] = [
    appearanceSection(details),
    writingSection(details),
    goalsSection(details),
    filesSection(details),
    ...(drive ? [accountSection(details, drive)] : []),
    topBarSection(details),
    shortcutsSection(details),
    updatesSection(details, updates),
    aboutSection(details),
  ];
  const section = sections.find(({ id }) => id === chosen) ?? sections[0]!;
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length > 0 ? searchIn(sections, words) : null;

  useEffect(() => {
    page.current!.scrollTop = 0;
    // On a phone they're in a row that's wider than the screen.
    names.current!.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [chosen, search]);

  const open = (id: string) => {
    lastSection = id;
    setChosen(id);
    setSearch('');
  };
  // The menus can ask for a section while this is open already.
  useEffect(() => {
    if (opened.section) open(opened.section);
  }, [opened]);
  const { usual, keeps } = section;
  const mine = Object.fromEntries(Object.keys(usual).map((key) => [key, preferences[key as keyof Preferences]]));
  const isChanged = JSON.stringify(mine) !== JSON.stringify(usual);

  return (
    <Dialog title="Settings" className="settings" onClose={onClose}>
      <div className="settings-body">
        <nav aria-label="Sections">
          <input
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !search) return;
              // The first Escape clears the search, and the next one closes Settings.
              event.preventDefault();
              event.stopPropagation();
              setSearch('');
            }}
          />
          <ul ref={names}>
            {sections.map(({ id, name, icon, tag }) => (
              <li key={id}>
                <button aria-current={!found && id === section.id ? 'page' : undefined} onClick={() => open(id)}>
                  <Icon name={icon} />
                  <span>
                    {name}
                    {tag && <small>{tag}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="settings-page" ref={page} tabIndex={-1} data-tips-beside>
          {found ? (
            <>
              {found.map((one) => (
                <SectionGroups key={one.id} section={one} title={one.name} />
              ))}
              {found.length === 0 && <p className="empty">Nothing matches “{search.trim()}”.</p>}
            </>
          ) : (
            <SectionGroups key={section.id} section={section} />
          )}
        </div>
      </div>
      <footer>
        {!found && Object.keys(usual).length > 0 && (
          <button
            disabled={!isChanged}
            onClick={() => {
              setUndo({ section: section.id, before: mine });
              change(usual);
            }}
            {...tip(`Reset ${section.name}`, `Puts this section back the way it started.${keeps ? ` ${keeps}` : ''}`)}
          >
            Reset {section.name}
          </button>
        )}
        {undo?.section === section.id && !found && !isChanged && (
          <span className="quiet" role="status">
            Back to how it started.{' '}
            <button
              className="link"
              onClick={() => {
                change(undo.before);
                setUndo(null);
              }}
            >
              Put Mine Back
            </button>
          </span>
        )}
        <span className="spring" />
        <button className="main" onClick={onClose}>
          Done
        </button>
      </footer>
    </Dialog>
  );
}

/** Settings opens where you were last. */
let lastSection = 'appearance';

function SectionGroups({ section, title }: { section: Section; title?: string }) {
  return (
    <section aria-label={section.name}>
      {title && <h3 className="settings-found">{title}</h3>}
      {section.groups.map(({ name, scope, note, rows }) => {
        const shown = rows.filter(({ isHidden }) => !isHidden);
        if (shown.length === 0 && !note) return null;
        return (
          <Fragment key={name}>
            <h4>
              {name}
              {scope && (
                <small className="scope" data-scope={scope} {...tip(scopes[scope].name, scopes[scope].hint)}>
                  {scopes[scope].name}
                </small>
              )}
            </h4>
            {note && <p className="quiet">{note}</p>}
            {shown.map((row) => (
              <SettingRow key={row.name} row={row} />
            ))}
          </Fragment>
        );
      })}
    </section>
  );
}

/** Keeps the settings where every word you've typed is in the name, the hint or the heading. */
function searchIn(sections: Section[], words: string[]): Section[] {
  const matches = (section: Section, group: Group, { name, hint = '', words: extra = '' }: Row) => {
    const text = `${name} ${hint} ${extra} ${group.name} ${section.name}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return sections
    .map((section) => ({
      ...section,
      groups: section.groups
        .map((group) => ({
          ...group,
          note: undefined,
          rows: group.rows.filter((row) => !row.isHidden && matches(section, group, row)),
        }))
        .filter(({ rows }) => rows.length > 0),
    }))
    .filter(({ groups }) => groups.length > 0);
}

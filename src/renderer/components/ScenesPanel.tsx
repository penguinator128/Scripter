import { type DragEvent, useEffect, useRef, useState } from 'react';
import type { Command } from '../../shared/commands';
import { formatEighths, type SceneLength } from '../../shared/script/layout';
import { type Storyline, storylineName } from '../../shared/script/plan';
import type { Scene } from '../../shared/script/scenes';
import { type LabelColour, labelColours, statuses } from '../../shared/script/schema';
import type { App } from '../app';
import { moveScene } from '../editor/scene-commands';
import type { Session } from '../session';
import { usePart, useStore } from '../store';
import { CommandButton } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { type MenuPlace, PopupMenu, under } from './PopupMenu';
import { useFollowed } from './storyline-parts';

const noFilters = { character: '', location: '', label: '', status: '', storyline: '', tag: '' };
type Filters = typeof noFilters;

const tagsOf = ({ info, noticed }: Scene) => [...new Set([...info.tags, ...noticed])];
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
const capitalise = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export function ScenesPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { scenes, layout, settings } = useStore(editor.settled);
  const here = usePart(editor.snapshot, ({ scene }) => scene?.id);
  const current = scenes.find(({ id }) => id === here);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters | null>(null);
  const [menu, setMenu] = useState<MenuPlace | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  /** The scene the dragged one would land in front of. Null means the end. */
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const list = useRef<HTMLOListElement>(null);
  const followed = useFollowed(session);
  const storylines = settings.storylines.map((line, index) => ({ ...line, name: storylineName(line, index) }));
  const storylinesOf = ({ info }: Scene) => storylines.filter(({ id }) => info.storylines.includes(id));

  const labelName = (label: LabelColour | null) =>
    label ? settings.labelNames[label]?.trim() || capitalise(label) : '';

  const isShown = (scene: Scene) => {
    const { info } = scene;
    const lines = storylinesOf(scene).map(({ name }) => name);
    const text = [scene.number, scene.heading, info.synopsis, info.notes, labelName(info.label), ...tagsOf(scene), ...scene.characters, ...lines];
    if (!text.join('\n').toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (!filters) return true;
    return (
      (!filters.character || scene.characters.includes(filters.character)) &&
      (!filters.location || scene.location === filters.location) &&
      (!filters.label || info.label === filters.label) &&
      (!filters.status || info.status === filters.status) &&
      (!filters.storyline || info.storylines.includes(filters.storyline)) &&
      (!filters.tag || tagsOf(scene).includes(filters.tag))
    );
  };
  const shown = scenes.filter(isShown);

  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.id]);

  /** Where the pointer is in the list: the scene it's in front of, or null for the end. */
  const placeAt = ({ target: over, clientY }: DragEvent<HTMLElement>): string | null => {
    const item = (over as Element).closest<HTMLElement>('[data-scene]');
    if (!item) return null;
    const { top, height } = item.getBoundingClientRect();
    const index = scenes.findIndex(({ id }) => id === item.dataset.scene);
    return scenes[clientY < top + height / 2 ? index : index + 1]?.id ?? null;
  };
  const endDrag = () => {
    setDragged(null);
    setTarget(undefined);
  };

  const filter = (name: keyof Filters, label: string, options: [value: string, text: string][]) => (
    <select
      aria-label={`Filter by ${label.toLowerCase()}`}
      value={filters![name]}
      onChange={(event) => setFilters({ ...filters!, [name]: event.target.value })}
    >
      <option value="">{label}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );
  const same = (values: string[]) => values.map((value): [string, string] => [value, value]);

  return (
    <div className="scenes">
      <header>
        <input
          type="search"
          placeholder="Search scenes"
          aria-label="Search scenes"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <span className="tools">
          <button
            className="tool"
            aria-label="Filter"
            aria-pressed={filters !== null}
            data-tip="Show only some scenes"
            onClick={() => setFilters(filters ? null : noFilters)}
          >
            <Icon name="filter" />
          </button>
          <CommandButton app={app} command="add-scene" name="Add" hint="Add a scene after this one" icon="add" />
        </span>
      </header>
      {filters && (
        <div className="filters">
          {filter('character', 'Character', same(unique(scenes.flatMap(({ characters }) => characters))))}
          {filter('location', 'Location', same(unique(scenes.map(({ location }) => location))))}
          {filter('label', 'Label', labelColours.map((label) => [label, labelName(label)]))}
          {filter('status', 'Status', same([...statuses]))}
          {storylines.length > 0 && filter('storyline', 'Storyline', storylines.map(({ id, name }) => [id, name]))}
          {filter('tag', 'Tag', same(unique(scenes.flatMap(tagsOf))))}
          <button onClick={() => setFilters(noFilters)}>Clear</button>
        </div>
      )}

      {scenes.length === 0 && (
        <p className="empty">Your scenes will be listed here. Start one by typing INT. or EXT. in the script.</p>
      )}
      {scenes.length > 0 && shown.length === 0 && <p className="empty">No scenes match.</p>}

      <ol
        ref={list}
        onDragOver={(event) => {
          if (!dragged) return;
          event.preventDefault();
          setTarget(placeAt(event));
        }}
        onDrop={(event) => {
          event.preventDefault();
          // Where it was let go, which can be a moment ahead of what's been drawn.
          const moved = event.dataTransfer.getData('text/x-scene');
          if (moved) editor.apply(moveScene(editor.state, moved, placeAt(event)));
          endDrag();
        }}
      >
        {shown.map((scene) => (
          <SceneItem
            key={scene.id}
            scene={scene}
            length={layout.scenes.get(scene.id)}
            page={layout.labels[(layout.scenes.get(scene.id)?.page ?? 1) - 1]!}
            labelName={labelName(scene.info.label)}
            storylines={storylinesOf(scene)}
            isFaded={followed !== null && !scene.info.storylines.includes(followed.id)}
            isCurrent={scene.id === current?.id}
            isDragged={scene.id === dragged}
            isTarget={scene.id === target}
            onOpen={() => app.goToScene(scene.id)}
            onMenu={(place) => {
              editor.showScene(scene.id);
              setMenu(place);
            }}
            onDragStart={() => setDragged(scene.id)}
            onDragEnd={endDrag}
          />
        ))}
        {dragged && target === null && <li className="drop-end" />}
      </ol>
      {shown.length < scenes.length && (
        <p className="empty">Showing {shown.length} of {formatCount(scenes.length, 'scene')}</p>
      )}

      {menu && current && (
        <PopupMenu
          label={`Scene ${current.number}`}
          {...menu}
          onClose={() => setMenu(null)}
          choices={(
            [
              ['Move Up', 'move-scene-up'],
              ['Move Down', 'move-scene-down'],
              ['Duplicate', 'duplicate-scene'],
              [current.omitted ? 'Restore' : 'Omit', 'omit-scene'],
              ['Delete', 'delete-scene'],
            ] satisfies [string, Command][]
          ).map(([name, command]) => ({
            name,
            separate: command === 'duplicate-scene' || command === 'delete-scene',
            run: () => app.run(command, 'button'),
          }))}
        />
      )}
    </div>
  );
}

function SceneItem(props: {
  scene: Scene;
  length: SceneLength | undefined;
  page: string;
  labelName: string;
  storylines: Storyline[];
  /** It isn't in the storyline you're following. */
  isFaded: boolean;
  isCurrent: boolean;
  isDragged: boolean;
  isTarget: boolean;
  onOpen: () => void;
  onMenu: (place: MenuPlace) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const { scene, length, labelName, storylines } = props;
  const { info } = scene;
  return (
    <li
      className={[
        'scene',
        props.isDragged && 'dragged',
        props.isTarget && 'drop-before',
        scene.omitted && 'omitted-scene',
        props.isFaded && 'faded',
      ]
        .filter(Boolean)
        .join(' ')}
      data-label={info.label ?? undefined}
      data-scene={scene.id}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', scene.heading);
        event.dataTransfer.setData('text/x-scene', scene.id);
        props.onDragStart();
      }}
      onDragEnd={props.onDragEnd}
      onContextMenu={(event) => {
        event.preventDefault();
        props.onMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <button aria-current={props.isCurrent || undefined} onClick={props.onOpen} data-tip="Go to this scene">
        <span className="number">{scene.number}</span>
        <span className="heading">{scene.heading || 'Untitled scene'}</span>
        {info.synopsis && <span className="synopsis">{info.synopsis}</span>}
        <span className="scene-facts">
          <span>
            {scene.omitted ? 'Omitted' : length && `Page ${props.page} · ${formatEighths(length.eighths)} pg`}
            {info.status && ` · ${info.status}`}
          </span>
          {labelName && <span className="label">{labelName}</span>}
          {storylines.length > 0 && (
            <span className="dots" data-tip={storylines.map(({ name }) => name).join(', ')} data-tip-hint="The storylines it’s in">
              {storylines.map(({ id, name, colour }) => (
                <span key={id} className="dot" role="img" aria-label={name} data-label={colour ?? ''} />
              ))}
            </span>
          )}
        </span>
        {tagsOf(scene).length > 0 && (
          <span className="chips">
            {tagsOf(scene).map((tag) => (
              <span key={tag} className={info.tags.includes(tag) ? 'chip' : 'chip faint'}>
                {tag}
              </span>
            ))}
          </span>
        )}
      </button>
      <button
        className="tiny more"
        aria-label={`More for scene ${scene.number}`}
        aria-haspopup="menu"
        data-tip="Move, duplicate, omit or delete"
        onClick={(event) => props.onMenu(under(event))}
      >
        <Icon name="more" />
      </button>
    </li>
  );
}

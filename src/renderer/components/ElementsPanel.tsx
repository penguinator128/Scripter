import { type CSSProperties, memo, type ReactNode, useState } from 'react';
import { type Item, type ItemCategory, itemDetails, itemStatuses, totalCost } from '../../shared/film/items';
import { notPacked } from '../../shared/print/items';
import { characterName, type Scene } from '../../shared/script/scenes';
import {
  filterItems, type GatheredItem, type ItemOrder, groupItems, isNeededIn, itemOrders, mentionsOf,
} from '../../shared/script/tags';
import type { App } from '../app';
import { device } from '../device';
import { changeCategory, changePerson } from '../editor/people-commands';
import { changeItem, changeItems, removeItem, tagMentions } from '../editor/tag-commands';
import { type ItemView, noFilter } from '../item-view';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { useStore } from '../store';
import { MoreButton } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { SceneChips } from './inspector/PeopleSections';
import { AddItem, CategorySelect, Dot, StatusSelect, useItems } from './item-parts';
import { PictureBox } from './PictureBox';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { TextBox } from './TextBox';

type Props = { app: App; session: Session };

/** Everything the film needs: a list to fill in, and what to pack for the scenes you're filming. */
export function ElementsPanel(props: Props) {
  const { isPacking } = useStore(props.session.itemView);
  return <div className="shots elements">{isPacking ? <Packing {...props} /> : <List {...props} />}</div>;
}

function useView({ itemView }: Session) {
  const view = useStore(itemView);
  return { view, change: (part: Partial<ItemView>) => itemView.set({ ...itemView.value, ...part }) };
}

function ViewButtons({ session }: { session: Session }) {
  const { view, change } = useView(session);
  return (
    <div className="segments" role="group" aria-label="Show">
      <button aria-pressed={!view.isPacking} onClick={() => change({ isPacking: false })}>
        Everything
      </button>
      <button
        aria-pressed={view.isPacking}
        data-tip="A checklist of what to bring, for the scenes you choose"
        onClick={() => change({ isPacking: true })}
      >
        Packing
      </button>
    </div>
  );
}

function List({ app, session }: Props) {
  const { view, change } = useView(session);
  const { items, scenes, settings, categories } = useItems(session);
  const { isPhone } = useStore(device);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const { order, words, category, status, scene } = view;
  const isFiltered = Boolean(words.trim() || category || status || scene);
  const found = filterItems(items, view, settings);
  const groups = groupItems(found, order, scenes, settings);
  const cost = totalCost(found.map(({ cost }) => cost));
  const isScene = scenes.some(({ id }) => id === scene);
  const columns = columnsFor(order);

  const pick = (label: string, value: string, all: string, choices: [value: string, name: string][], set: (value: string) => void) => (
    <select aria-label={label} value={value} onChange={(event) => set(event.target.value)}>
      <option value="">{all}</option>
      {choices.map(([value, name]) => (
        <option key={value} value={value}>
          {name}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <header className={isPhone && !isChoosing ? 'short' : undefined}>
        <ViewButtons session={session} />
        {isPhone && (
          <button
            className="tool with-text"
            aria-expanded={isChoosing}
            aria-pressed={isChoosing || isFiltered}
            onClick={() => setIsChoosing(!isChoosing)}
          >
            <Icon name="filter" />
            Search and Sort
          </button>
        )}
        <AddItem
          app={app}
          session={session}
          scene={isScene ? scene : undefined}
          // Whatever you've just added is always there to see.
          onAdd={(added) => change({ words: '', status: '', ...(category !== added && { category: '' }), ...(!isScene && { scene: '' }) })}
        />
        <select aria-label="Group by" value={order} onChange={(event) => change({ order: event.target.value as ItemOrder })}>
          {Object.entries(itemOrders).map(([key, name]) => (
            <option key={key} value={key}>
              By {name}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Search elements"
          placeholder="Search"
          value={words}
          onChange={(event) => change({ words: event.target.value })}
        />
        {pick('Show category', category, 'All categories', [...categories.map(({ id, name }): [string, string] => [id, name]), ['none', 'No category']], (category) => change({ category }))}
        {pick(
          'Show scene',
          scene,
          'All scenes',
          [
            ...(session.hasOtherScripts ? [['script', 'Only this script'] as [string, string]] : []),
            ['none', 'Not in a scene'],
            ...scenes.filter(({ omitted }) => !omitted).map(({ id, number, heading }): [string, string] => [id, `${number}. ${heading || 'Untitled scene'}`]),
          ],
          (scene) => change({ scene }),
        )}
        {pick('Show status', status, 'Any status', [...itemStatuses.map((one): [string, string] => [one, one]), ['none', 'No status']], (status) => change({ status }))}
        <button className="tool with-text" data-tip="Find what your script mentions, and tag it all at once" onClick={() => app.run('auto-tag', 'button')}>
          <Icon name="auto-tag" />
          Auto Tag…
        </button>
        <button className="tool with-text" data-tip="Change their names and colours, or add your own" onClick={() => app.dialog.set({ kind: 'categories' })}>
          <Icon name="palette" />
          Categories…
        </button>
        <button className="tool with-text" onClick={() => app.export('elements', { elements: { what: 'list' } })}>
          <Icon name="export" />
          Export…
        </button>
        <span className="quiet" role="status">
          {isFiltered && `${found.length} of `}
          {formatCount(items.length, 'element')}
          {cost && ` · ${cost}`}
        </span>
      </header>
      {groups.length === 0 ? (
        <p className="empty">
          {isFiltered ? (
            <>
              Nothing matches.
              <br />
              <button onClick={() => change(noFilter)}>Show Everything</button>
            </>
          ) : (
            `Auto Tag finds props, costumes and so on in your script. Or select a few words${device.value.isTouch ? '' : ', right-click'} and choose Tag Element${device.value.isTouch ? ' in the Scene menu' : ''}. You can also add things here that aren’t written down.`
          )}
        </p>
      ) : isPhone ? (
        <ShortList app={app} groups={groups} order={order} categories={categories} onMenu={setMenu} />
      ) : (
        <div className="shot-table">
          <table style={{ '--least': `${columns.reduce((total, { width }) => total + width, 0) / 10}rem` } as CSSProperties}>
            <colgroup>
              {columns.map(({ name, width }) => (
                <col key={name} style={{ width: `${width / 10}rem` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {columns.map(({ name }) => (
                  <th key={name}>{name}</th>
                ))}
              </tr>
            </thead>
            {groups.map(({ id, name, colour, items: here }) => (
              <tbody key={id}>
                <tr className="group-row">
                  <th colSpan={columns.length} scope="rowgroup">
                    {colour && <Dot colour={colour} />}
                    {order === 'scene' && id ? (
                      <button className="link" data-tip="Go to this scene" onClick={() => app.goToScene(id)}>
                        {name}
                      </button>
                    ) : (
                      name
                    )}{' '}
                    <span className="quiet">{here.length}</span>
                  </th>
                </tr>
                {here.map((item) => (
                  <Row key={item.id} app={app} session={session} item={item} order={order} categories={categories} onMenu={setMenu} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {menu && (
        <PopupMenu
          label="Element"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={rowMenu(app, session, items.find(({ id }) => id === menu.id))}
        />
      )}
    </>
  );
}

/** The list on a phone. Tapping something opens everything about it, to read or change. */
function ShortList({ app, groups, order, categories, onMenu }: Pick<RowProps, 'app' | 'order' | 'categories' | 'onMenu'> & {
  groups: ReturnType<typeof groupItems>;
}) {
  return (
    <div className="phone-list">
      {groups.map(({ id, name, colour, items }) => (
        <section key={id} aria-label={name}>
          <header>
            <h4>
              {colour && <Dot colour={colour} />}
              {name}
            </h4>
            <small className="quiet">{items.length}</small>
          </header>
          <ul>
            {items.map((item) => {
              const { category, quantity, status, description, inScenes, picture } = item;
              const about = order !== 'category' && categories.find(({ id }) => id === category);
              const scenes = inScenes.length > 0 && `${inScenes.length > 1 ? 'Scenes' : 'Scene'} ${inScenes.map(({ number }) => number).join(', ')}`;
              return (
                <li
                  key={item.id}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    onMenu({ x: event.clientX, y: event.clientY, id: item.id });
                  }}
                >
                  <button className="plain" onClick={() => app.inspect(inspectedAs(item))}>
                    <span className="about">
                      <span>
                        {item.name}
                        {quantity.trim() && ` (${quantity.trim()})`}
                      </span>
                      {description.trim() && <small>{description.trim()}</small>}
                      <small>{[about && about.name, status, scenes].filter(Boolean).join(' · ')}</small>
                    </span>
                    {picture && <img src={pictureUrl(picture)} alt="" />}
                  </button>
                  <MoreButton label={item.name} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function rowMenu(app: App, session: Session, item: GatheredItem | undefined): MenuChoice[] {
  const { editor } = session;
  if (!item) return [];
  const others = item.isCharacter ? 0 : mentionsOf(editor.doc, item.name).length;
  const isOnList = editor.snapshot.value.settings.items.some(({ id }) => id === item.id);
  return [
    { name: 'Go to It in the Script', isOff: item.tags.length === 0, run: () => app.goToLine(item.tags[0]!.line) },
    { name: 'Open in the Inspector', run: () => app.inspect(inspectedAs(item)) },
    ...(others > 0
      ? [{ name: `Tag ${formatCount(others, 'Other Place')}`, run: () => void editor.apply(tagMentions(editor.state, item)) }]
      : []),
    ...(isOnList ? [{ name: 'Delete Element', separate: true, run: () => deleteItem(app, session, item) }] : []),
  ];
}

export function deleteItem(app: App, session: Session, { id, name }: Item): void {
  const { editor } = session;
  editor.apply(removeItem(editor.state, id));
  app.sayWithUndo(`Took “${name}” off the list. The words in your script haven’t changed.`, session);
}

/** Everybody in Cast has a page of their own, so that's what opens. */
export const inspectedAs = ({ id, name, person }: GatheredItem) =>
  person !== null ? ({ kind: 'character', name: characterName(name) } as const) : ({ kind: 'item', id } as const);

interface Column {
  name: string;
  /** In pixels, at the usual interface size. */
  width: number;
  /** Left out when the list is grouped by it. */
  not?: ItemOrder;
}

const allColumns: Column[] = [
  { name: 'Picture', width: 66 },
  { name: 'Element', width: 190 },
  { name: 'Category', width: 116, not: 'category' },
  { name: 'Description', width: 230 },
  { name: 'Quantity', width: 72 },
  { name: 'Status', width: 96 },
  { name: 'Who’s bringing it', width: 136 },
  { name: 'Where it’s from', width: 136 },
  { name: 'Cost', width: 72 },
  { name: 'Scenes', width: 110 },
  { name: 'Notes', width: 220 },
];
const columnsFor = (order: ItemOrder) => allColumns.filter(({ not }) => not !== order);

interface RowProps extends Props {
  item: GatheredItem;
  order: ItemOrder;
  categories: ItemCategory[];
  onMenu: (menu: { x: number; y: number; id: string }) => void;
}

/** Whether a row would look the same, so typing in the script doesn't draw the whole list again. */
function isSameRow(before: RowProps, now: RowProps): boolean {
  const scenesOf = ({ inScenes }: GatheredItem) => inScenes.map(({ id, number, heading }) => `${id} ${number} ${heading}`).join('\n');
  const [a, b] = [before.item, now.item];
  return (
    before.order === now.order && before.session === now.session && before.categories === now.categories &&
    a.name === b.name && a.category === b.category && a.isCharacter === b.isCharacter && a.person === b.person &&
    itemDetails.every((name) => a[name] === b[name]) && scenesOf(a) === scenesOf(b)
  );
}

const Row = memo(function Row({ app, session, item, order, categories, onMenu }: RowProps) {
  const { editor } = session;
  const { id, name, isCharacter, person } = item;
  const change = (part: Partial<Item>) => editor.apply(changeItem(editor.state, id, part));
  /** What's on somebody's page is only ever kept there. */
  const describe = (part: Partial<Record<'picture' | 'description' | 'notes', string>>) =>
    person === null ? change(part) : editor.apply(changePerson(editor.state, person, part));
  const box = (label: string, key: 'name' | 'description' | 'quantity' | 'who' | 'source' | 'cost' | 'notes') => (
    <TextBox
      label={`${label}, ${name}`}
      isCell
      value={item[key]}
      session={session}
      onChange={(value) => (key === 'description' || key === 'notes' ? describe : change)({ [key]: value })}
    />
  );
  const cells: Record<string, ReactNode> = {
    Picture: <PictureBox app={app} picture={item.picture} alt={name} onChange={(picture) => describe({ picture })} />,
    Element: (
      <span className="with-more">
        {person === null ? (
          box('Name', 'name')
        ) : (
          <button className="link" data-tip="Open their page" onClick={() => app.inspect(inspectedAs(item))}>
            {name}
          </button>
        )}
        <MoreButton label={name} />
      </span>
    ),
    Category: isCharacter ? (
      <span>Cast</span>
    ) : (
      <CategorySelect
        label={`Category, ${name}`}
        value={item.category}
        categories={categories}
        onChange={(category) => editor.apply(changeCategory(editor.state, item, category))}
      />
    ),
    Description: box('Description', 'description'),
    Scenes: <SceneChips app={app} scenes={item.inScenes} />,
    Notes: box('Notes', 'notes'),
    // Somebody who speaks isn't always on the list, so there's nowhere to keep the rest.
    ...(!isCharacter && {
      Quantity: box('Quantity', 'quantity'),
      Status: <StatusSelect label={`Status, ${name}`} value={item.status} onChange={(status) => change({ status })} />,
      'Who’s bringing it': box('Who’s bringing it', 'who'),
      'Where it’s from': box('Where it’s from', 'source'),
      Cost: box('Cost', 'cost'),
    }),
  };
  return (
    <tr
      className={isCharacter ? 'person' : undefined}
      onFocus={() => session.inspect(inspectedAs(item))}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY, id });
      }}
    >
      {columnsFor(order).map(({ name }) => (
        <td key={name}>{cells[name]}</td>
      ))}
    </tr>
  );
}, isSameRow);

/** Big tick boxes for what to bring. Ticking one marks it as Packed everywhere. */
function Packing({ app, session }: Props) {
  const { view, change } = useView(session);
  const { items, scenes, settings } = useItems(session);
  const { editor } = session;
  const { packFor } = view;
  const filmed = scenes.filter(({ omitted }) => !omitted);
  const isFor = (scene: Scene) => packFor === null || packFor.includes(scene.id);
  const chosen = filmed.filter(isFor);
  const needed = items.filter(
    (item) => !notPacked.includes(item.category) && (packFor === null || chosen.some((scene) => isNeededIn(item, scene))),
  );
  const packed = needed.filter(({ status }) => status === 'Packed');
  const pick = (id: string) => change({ packFor: packFor?.includes(id) ? packFor.filter((one) => one !== id) : [...(packFor ?? []), id] });
  const empty = () => {
    const ids = new Set(packed.map(({ id }) => id));
    editor.apply(changeItems(editor.state, (all) => all.map((item) => (ids.has(item.id) ? { ...item, status: 'Have' } : item))));
  };
  return (
    <>
      <header>
        <ViewButtons session={session} />
        <div className="chips pack-for" role="group" aria-label="Pack for">
          <button className="chip" aria-pressed={packFor === null} onClick={() => change({ packFor: packFor === null ? [] : null })}>
            Every Scene
          </button>
          {filmed.map(({ id, number, heading }) => (
            <button
              key={id}
              className="chip"
              aria-pressed={packFor?.includes(id) ?? false}
              aria-label={`Scene ${number}, ${heading}`}
              data-tip={heading || 'Untitled scene'}
              onClick={() => pick(id)}
            >
              {number}
            </button>
          ))}
        </div>
        <button
          className="tool with-text"
          onClick={() =>
            app.export('elements', { elements: { what: 'packing', ...(packFor ? { which: 'scenes', scenes: chosen.map(({ id }) => id) } : { which: 'all' }) } })
          }
        >
          <Icon name="export" />
          Export…
        </button>
        {packed.length > 0 && (
          <button className="tool with-text" data-tip="Marks everything here as Have again" onClick={empty}>
            Untick All
          </button>
        )}
        <span className="quiet" role="status">
          {packed.length} of {needed.length} packed
        </span>
        <progress aria-label="Packed" value={packed.length} max={Math.max(1, needed.length)} />
      </header>
      {needed.length === 0 ? (
        <p className="empty">
          {packFor !== null && chosen.length === 0
            ? 'Choose the scenes you’re filming, and everything they need is listed here.'
            : 'There’s nothing to pack for these scenes yet. People aren’t listed here.'}
        </p>
      ) : (
        <div className="packing">
          {groupItems(needed, 'category', scenes, settings).map(({ id, name, colour, items: here }) => (
            <section key={id} aria-label={name}>
              <h4>
                <Dot colour={colour} />
                {name}
              </h4>
              <ul>
                {here.map((item) => (
                  <li key={item.id}>
                    <label className="tick">
                      <input
                        type="checkbox"
                        checked={item.status === 'Packed'}
                        onChange={(event) =>
                          editor.apply(changeItem(editor.state, item.id, { status: event.target.checked ? 'Packed' : 'Have' }))
                        }
                      />
                      <span>
                        {item.name}
                        {item.quantity.trim() && <> ({item.quantity.trim()})</>}
                        <small className="quiet">{[item.who, item.source, item.notes].map((one) => one.trim()).filter(Boolean).join(' · ')}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}


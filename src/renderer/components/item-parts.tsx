import { useState } from 'react';
import { type ItemCategory, itemKey, type ItemStatus, itemStatuses } from '../../shared/film/items';
import { type GatheredItem, gatherItems } from '../../shared/script/tags';
import type { ScriptSnapshot } from '../editor/script-editor';
import type { App } from '../app';
import { addItem } from '../editor/tag-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { useOneEnter } from './controls';
import { Icon } from './Icon';

// What the Elements panel and the Inspector share, so an element looks and works the same in both.

const gathered = new WeakMap<ScriptSnapshot['doc'], GatheredItem[]>();

/** The film's elements, with everywhere this script needs them. They're put together once, however many panels ask. */
export function useItems({ editor }: Session) {
  const { doc, scenes, settings } = useStore(editor.snapshot);
  const items = gathered.get(doc) ?? gatherItems(doc, scenes, settings);
  gathered.set(doc, items);
  return { items, scenes, settings, categories: settings.itemCategories };
}

export const Dot = ({ colour }: { colour?: string }) => <span className="dot" style={{ background: colour }} />;

export function CategorySelect(props: {
  label: string;
  value: string;
  categories: ItemCategory[];
  onChange: (id: string) => void;
}) {
  const { label, value, categories, onChange } = props;
  return (
    <select
      aria-label={label}
      value={categories.some(({ id }) => id === value) ? value : ''}
      onChange={(event) => onChange(event.target.value)}
    >
      {categories.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="">No Category</option>
    </select>
  );
}

export function StatusSelect(props: { label: string; value: ItemStatus | ''; onChange: (status: ItemStatus | '') => void }) {
  const { label, value, onChange } = props;
  return (
    <select
      aria-label={label}
      data-status={value || undefined}
      value={value}
      onChange={(event) => onChange(event.target.value as ItemStatus | '')}
    >
      <option value="">No status</option>
      {itemStatuses.map((status) => (
        <option key={status}>{status}</option>
      ))}
    </select>
  );
}

/** Puts something on the list by its name, without it needing to be in the script. */
export function AddItem({ app, session, scene, onAdd }: { app: App; session: Session; scene?: string; onAdd?: (category: string) => void }) {
  const { editor } = session;
  const { items, itemCategories } = useStore(editor.snapshot).settings;
  const { addTo } = useStore(session.itemView);
  const [name, setName] = useState('');
  const press = useOneEnter();
  const list = `known-items-${scene ?? 'all'}`;
  const add = () => {
    if (!name.trim()) return;
    // For a scene, something that's already on the list is what you mean, whichever category it's in.
    const known = scene ? items.filter((item) => itemKey(item.name) === itemKey(name)) : [];
    const category = known.length === 1 ? known[0]!.category : addTo;
    const { change, item } = addItem(editor.state, name, category, scene);
    if (!editor.apply(change)) app.say(`“${item.name}” is already there.`);
    onAdd?.(item.category);
    setName('');
  };
  return (
    <form
      className="add-item"
      onKeyDown={press}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <input
        type="text"
        aria-label={scene ? 'Add an element to this scene' : 'Add an element'}
        placeholder="Add an element"
        list={list}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <datalist id={list}>
        {scene && items.map(({ id, name }) => <option key={id} value={name} />)}
      </datalist>
      <CategorySelect
        label="Its category"
        value={addTo}
        categories={itemCategories}
        onChange={(addTo) => session.itemView.set({ ...session.itemView.value, addTo })}
      />
      <button aria-label="Add" data-tip="Add it" disabled={!name.trim()}>
        <Icon name="add" />
      </button>
    </form>
  );
}

import { useEffect, useLayoutEffect, useRef } from 'react';
import { newId } from '../../shared/id';
import { type ItemCategory, nextColour, startingCategories } from '../../shared/film/items';
import { changeCategories } from '../editor/tag-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { TextBox } from './TextBox';

/** Any colour you like. It's passed on once you've settled on one, so that's one step to undo. */
export function ColourWell({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    const element = input.current!;
    const settle = () => change.current(element.value);
    element.addEventListener('change', settle);
    return () => element.removeEventListener('change', settle);
  }, []);
  return <input key={value} ref={input} type="color" className="colour-well" aria-label={label} defaultValue={value} {...tip('Change the colour')} />;
}

/** The kinds of element there are. Each has a name and a colour, and you can add your own. */
export function CategoryList(props: {
  categories: ItemCategory[];
  session?: Session;
  onChange: (categories: ItemCategory[]) => void;
}) {
  const { categories, session, onChange } = props;
  const list = useRef<HTMLUListElement>(null);
  const added = useRef('');
  // A new one is ready to be named straight away.
  useLayoutEffect(() => {
    const index = categories.findIndex(({ id }) => id === added.current);
    if (index < 0) return;
    added.current = '';
    list.current!.children[index]!.querySelector<HTMLInputElement>('input[type=text]')!.select();
  }, [categories]);
  const change = (id: string, part: Partial<ItemCategory>) =>
    onChange(categories.map((one) => (one.id === id ? { ...one, ...part } : one)));
  // A deleted one can come back with its old ID, so whatever was in it goes back in as well.
  const missing = startingCategories.filter(({ id }) => !categories.some((one) => one.id === id));
  return (
    <>
      <ul className="category-list" ref={list}>
        {categories.map(({ id, name, colour }) => (
          <li key={id}>
            <ColourWell key={colour} label={`Colour of ${name}`} value={colour} onChange={(colour) => change(id, { colour })} />
            <TextBox label="Name" isBare isShort value={name} session={session} onChange={(name) => change(id, { name: name.trim() || 'Unnamed' })} />
            <button
              className="tiny"
              aria-label={`Delete ${name}`}
              onClick={() => onChange(categories.filter((one) => one.id !== id))}
              {...tip(`Delete ${name}`, 'Whatever’s in it stays on your list, without a category.')}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      <div className="answers">
        <button
          onClick={() => {
            added.current = newId();
            onChange([...categories, { id: added.current, name: 'New Category', colour: nextColour(categories) }]);
          }}
        >
          Add a Category
        </button>
        {missing.length > 0 && (
          <button
            onClick={() => onChange([...categories, ...missing])}
            {...tip('Bring Back the Usual Ones', missing.map(({ name }) => name).join(', '))}
          >
            Bring Back the Usual Ones
          </button>
        )}
      </div>
    </>
  );
}

/** The open film's categories, changed as you go. */
export function FilmCategories({ session }: { session: Session }) {
  const { editor } = session;
  const { itemCategories } = useStore(editor.snapshot).settings;
  return (
    <CategoryList
      categories={itemCategories}
      session={session}
      onChange={(next) => editor.apply(changeCategories(editor.state, next))}
    />
  );
}

export function CategoriesDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  return (
    <Dialog title="Categories" onClose={onClose}>
      <p className="quiet">For everything in this film. Undo takes back any change you make here.</p>
      <FilmCategories session={session} />
      <footer>
        <button className="main" onClick={onClose}>
          Done
        </button>
      </footer>
    </Dialog>
  );
}

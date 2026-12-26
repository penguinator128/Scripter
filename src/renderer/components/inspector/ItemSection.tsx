import { memo } from 'react';
import type { Item } from '../../../shared/film/items';
import type { Scene } from '../../../shared/script/scenes';
import { type GatheredItem, mentionsOf } from '../../../shared/script/tags';
import { joinItems } from '../../../shared/film/items';
import { changeItem, changeItems, tagMentions } from '../../editor/tag-commands';
import { deleteItem, inspectedAs } from '../ElementsPanel';
import { formatCount } from '../format';
import { AddItem, CategorySelect, Dot, StatusSelect, useItems } from '../item-parts';
import { PictureBox } from '../PictureBox';
import { TextBox } from '../TextBox';
import { FoundInScene } from './AutoTag';
import type { PartProps } from './Inspector';
import { SceneChips } from './PeopleSections';
import { Section } from './Section';

/** Everything about one thing the film needs. It's the same one as in the Elements list. */
export const ItemSection = memo(function ItemSection({ app, session, item }: PartProps & { item: GatheredItem }) {
  const { editor } = session;
  const { items, scenes, settings, categories } = useItems(session);
  const { doc } = editor;
  const { id, name } = item;
  const change = (part: Partial<Item>) => editor.apply(changeItem(editor.state, id, part));
  const box = (label: string, key: 'quantity' | 'who' | 'source' | 'cost') => (
    <div>
      <TextBox label={label} isShort value={item[key]} session={session} onChange={(value) => change({ [key]: value })} />
    </div>
  );
  const others = mentionsOf(doc, name).length;
  const free = scenes.filter((scene) => !scene.omitted && !item.inScenes.includes(scene));
  const byHand = scenes.filter((scene) => item.scenes.includes(scene.id));
  const joinable = settings.items.filter((one) => one.id !== id);
  return (
    <Section app={app} name="item" title="Element">
      <PictureBox app={app} picture={item.picture} alt={name} onChange={(picture) => change({ picture })} />
      <TextBox label="Name" isShort value={name} session={session} onChange={(value) => change({ name: value.trim() || name })} />
      <div className="pairs">
        <div>
          <label>Category</label>
          <CategorySelect label="Category" value={item.category} categories={categories} onChange={(category) => change({ category })} />
        </div>
        <div>
          <label>Status</label>
          <StatusSelect label="Status" value={item.status} onChange={(status) => change({ status })} />
        </div>
        {box('Quantity', 'quantity')}
        {box('Cost', 'cost')}
        {box('Who’s bringing it', 'who')}
        {box('Where it’s from', 'source')}
      </div>
      <TextBox label="Description" rows={2} value={item.description} session={session} onChange={(description) => change({ description })} />
      <TextBox label="Notes" rows={2} value={item.notes} session={session} onChange={(notes) => change({ notes })} />

      <h4>{formatCount(item.inScenes.length, 'scene')}</h4>
      <SceneChips app={app} scenes={item.inScenes} />
      <div className="inline">
        {free.length > 0 && (
          <SceneMenu
            label="Add it to a scene"
            first="Add to a scene…"
            scenes={free}
            onChoose={(scene) => change({ scenes: [...item.scenes, scene] })}
          />
        )}
        {byHand.length > 0 && (
          <SceneMenu
            label="Take it out of a scene"
            first="Take out of a scene…"
            scenes={byHand}
            onChoose={(scene) => change({ scenes: item.scenes.filter((one) => one !== scene) })}
          />
        )}
      </div>

      {item.tags.length > 0 && (
        <>
          <h4>In the script</h4>
          <ol className="jump-list">
            {item.tags.map(({ from, line, text, scene }) => (
              <li key={from}>
                <button data-tip="Go to this line" onClick={() => app.goToLine(line)}>
                  <span className="quiet">{scenes.find((one) => one.id === scene)?.number ?? '–'}. </span>
                  {doc.nodeAt(from) ? doc.resolve(from).parent.textContent : text}
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      {others > 0 && (
        <button className="link" onClick={() => editor.apply(tagMentions(editor.state, item))}>
          Tag “{name}” in {formatCount(others, 'more place')}
        </button>
      )}
      {joinable.length > 0 && (
        <select
          aria-label="Same thing as"
          data-tip="Makes two elements into one. Nothing you’ve written about them is lost unless both have it."
          value=""
          onChange={(event) => {
            const gone = event.target.value;
            const { name: other } = joinable.find((one) => one.id === gone)!;
            editor.apply(changeItems(editor.state, (all) => joinItems(all, id, gone)));
            app.sayWithUndo(`“${other}” and “${name}” are one element now.`, session);
          }}
        >
          <option value="">Same thing as…</option>
          {items
            .filter((one) => joinable.some((other) => other.id === one.id))
            .map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
        </select>
      )}
      <div className="answers">
        <button onClick={() => app.showPanel('elements')}>Open Elements</button>
        <button onClick={() => deleteItem(app, session, item)}>Delete Element</button>
      </div>
    </Section>
  );
});

function SceneMenu(props: { label: string; first: string; scenes: Scene[]; onChoose: (id: string) => void }) {
  const { label, first, scenes, onChoose } = props;
  return (
    <select aria-label={label} value="" onChange={(event) => onChoose(event.target.value)}>
      <option value="">{first}</option>
      {scenes.map(({ id, number, heading }) => (
        <option key={id} value={id}>
          {number}. {heading || 'Untitled scene'}
        </option>
      ))}
    </select>
  );
}

/** What a scene needs, apart from the people in it. */
export function SceneItems({ app, session, scene }: PartProps & { scene: Scene }) {
  const { items, categories } = useItems(session);
  const here = items.filter((item) => item.person === null && item.inScenes.includes(scene));
  const colours = new Map(categories.map(({ id, colour }) => [id, colour]));
  return (
    <>
      <h4>Elements</h4>
      {here.length === 0 ? (
        <p className="quiet">Anything you tag in this scene is listed here.</p>
      ) : (
        <div className="chips">
          {here.map((item) => (
            <button key={item.id} className="chip with-dot" onClick={() => app.inspect(inspectedAs(item))}>
              <Dot colour={colours.get(item.category)} />
              {item.name}
            </button>
          ))}
        </div>
      )}
      {!scene.omitted && (
        <>
          <FoundInScene app={app} session={session} scene={scene} />
          <AddItem app={app} session={session} scene={scene.id} />
        </>
      )}
    </>
  );
}

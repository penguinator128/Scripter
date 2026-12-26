import { memo, useMemo } from 'react';
import { type PersonDetail, personDetails } from '../../../shared/film/people';
import { type Character, gatherCast } from '../../../shared/script/cast';
import type { Scene } from '../../../shared/script/scenes';
import type { Speech } from '../../../shared/script/speeches';
import type { GatheredItem } from '../../../shared/script/tags';
import type { App } from '../../app';
import { changeCategory } from '../../editor/people-commands';
import { useLater, useStore } from '../../store';
import { CategorySelect } from '../item-parts';
import { Portrait } from '../Portrait';
import type { PartProps } from './Inspector';
import { Facts, Section } from './Section';

/** Small numbered buttons for scenes. A dashed one is only mentioned there. */
export function SceneChips({ app, scenes, mentioned = [] }: { app: App; scenes: Scene[]; mentioned?: Scene[] }) {
  return (
    <span className="chips">
      {[...scenes, ...mentioned]
        .sort((a, b) => a.from - b.from)
        .map((scene) => (
          <button
            key={scene.id}
            className={mentioned.includes(scene) ? 'chip faint' : 'chip'}
            data-tip={`${scene.heading}${mentioned.includes(scene) ? ' (named in the action)' : ''}`}
            aria-label={`Scene ${scene.number}, ${scene.heading}`}
            onClick={() => app.goToScene(scene.id)}
          >
            {scene.number}
          </button>
        ))}
    </span>
  );
}

/** Everyone in some part of the script. Each one opens their page. */
export function PersonChips({ app, people }: { app: App; people: Character[] }) {
  return (
    <div className="chips">
      {people.map(({ name }) => (
        <button key={name} className="chip" onClick={() => app.inspect({ kind: 'character', name })}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** What somebody says, a speech at a time. Each one goes to its line. */
export function SpeechList({ app, speeches }: { app: App; speeches: Speech[] }) {
  return (
    <ol className="jump-list">
      {speeches.map(({ cue, lines, isVoiceover }) => (
        <li key={cue}>
          <button data-tip="Go to this line" onClick={() => app.goToLine(lines[0]!.id)}>
            {isVoiceover && <span className="quiet">(V.O.) </span>}
            {lines.map(({ text }) => text).join(' ')}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** What's worth seeing at a glance while you write what they say. */
const atAGlance: PersonDetail[] = ['actor', 'voiceActor', 'age', 'tone', 'accent', 'pace', 'volume'];

/**
 * Whoever's speaking where the cursor is, or is tagged there. This is the short version, and everything
 * else about them is on their page.
 */
export const CharacterSection = memo(function CharacterSection({ app, session, name, scene, tagged }: PartProps & { name: string; scene?: Scene; tagged?: GatheredItem }) {
  const { editor } = session;
  const { itemCategories } = useStore(editor.settled).settings;
  // The words you're typing come first, and this catches up with them.
  const { doc, scenes } = useLater(editor.settled);
  const character = useMemo(() => gatherCast(doc, scenes).find((one) => one.name === name), [doc, scenes, name]);
  const about = character?.about;
  const spoken = character?.speeches.filter((speech) => speech.scene?.id === scene?.id && speech.lines.length > 0) ?? [];
  const look = character?.heard === 'voice' ? about?.voice : about?.description;
  return (
    <Section app={app} name="character" title="Character">
      <div className="who">
        <Portrait picture={about?.picture ?? ''} />
        <h3>{name}</h3>
      </div>
      {about && <Facts facts={atAGlance.map((key) => [personDetails[key].name, about[key].trim()])} />}
      {look?.trim() && <p>{look}</p>}
      {tagged && !tagged.isCharacter && (
        <>
          <label>Category</label>
          <CategorySelect
            label="Category"
            value={tagged.category}
            categories={itemCategories}
            onChange={(category) => editor.apply(changeCategory(editor.state, tagged, category))}
          />
        </>
      )}
      {(!tagged || spoken.length > 0) && <h4>{scene ? 'Lines in this scene' : 'What they say'}</h4>}
      {spoken.length > 0 ? <SpeechList app={app} speeches={spoken} /> : !tagged && <p className="quiet">Nothing yet.</p>}
      <div className="answers">
        <button onClick={() => app.inspect({ kind: 'character', name })}>Open Their Page</button>
        {!tagged && (
          <button data-tip="Say how they say it, tiny and grey beside the line" onClick={() => app.run('tone', 'button')}>
            Tone…
          </button>
        )}
      </div>
    </Section>
  );
});

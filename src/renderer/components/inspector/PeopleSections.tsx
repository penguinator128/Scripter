import { useDeferredValue, useMemo } from 'react';
import { formatEighths } from '../../../shared/script/layout';
import { parseHeading, type Scene } from '../../../shared/script/scenes';
import { countWords, listSpeeches, type Speech } from '../../../shared/script/speeches';
import { track } from '../../../shared/script/tracker';
import type { App } from '../../app';
import { useStore } from '../../store';
import { formatCount } from '../format';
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

const wordsIn = (speeches: Speech[]) =>
  speeches.reduce((total, { lines }) => total + lines.reduce((sum, { text }) => sum + countWords(text), 0), 0);

/** Enough of what somebody says to find a line, without making the Inspector endless. */
const mostSpeeches = 20;

export function CharacterSection({ app, session, name, scene }: PartProps & { name: string; scene?: Scene }) {
  const { doc, scenes } = useDeferredValue(useStore(session.editor.snapshot));
  const said = useMemo(() => listSpeeches(doc, scenes).filter((speech) => speech.name === name), [doc, scenes, name]);
  const found = useMemo(() => track(doc, scenes).characters.find((one) => one.name === name), [doc, scenes, name]);
  const here = scene ? said.filter((speech) => speech.scene?.id === scene.id) : said;
  const spoken = here.filter(({ lines }) => lines.length > 0);
  const voiceovers = said.filter(({ isVoiceover }) => isVoiceover).length;
  return (
    <Section app={app} name="character" title="Character">
      <h3>{name}</h3>
      <Facts
        facts={[
          ['Speeches', said.length.toLocaleString('en-AU')],
          ['Words', wordsIn(said).toLocaleString('en-AU')],
          ['Voiceovers', voiceovers > 0 ? voiceovers.toLocaleString('en-AU') : ''],
        ]}
      />
      {found && (
        <>
          <h4>{formatCount(found.scenes.length, 'scene')}</h4>
          <SceneChips app={app} scenes={found.scenes} mentioned={found.mentioned} />
        </>
      )}
      <h4>{scene ? 'Lines in this scene' : 'Everything they say'}</h4>
      {spoken.length === 0 ? (
        <p className="quiet">Nothing yet.</p>
      ) : (
        <ol className="jump-list">
          {spoken.slice(0, mostSpeeches).map(({ cue, lines, isVoiceover, scene: at }) => (
            <li key={cue}>
              <button data-tip="Go to this line" onClick={() => app.goToLine(lines[0]!.id)}>
                {!scene && at && <span className="quiet">{at.number}. </span>}
                {isVoiceover && <span className="quiet">(V.O.) </span>}
                {lines.map(({ text }) => text).join(' ')}
              </button>
            </li>
          ))}
        </ol>
      )}
      {spoken.length > mostSpeeches && <p className="quiet">And {formatCount(spoken.length - mostSpeeches, 'more speech', 'more speeches')}.</p>}
      {scene && (
        <button className="link" onClick={() => app.inspect({ kind: 'character', name })}>
          Everything {name} Says
        </button>
      )}
    </Section>
  );
}

export function LocationSection({ app, session, name }: PartProps & { name: string }) {
  const { scenes, layout } = useStore(session.editor.snapshot);
  const here = scenes.filter(({ location, omitted }) => location === name && !omitted);
  const eighths = here.reduce((total, { id }) => total + (layout.scenes.get(id)?.eighths ?? 0), 0);
  const times = [...new Set(here.map(({ heading }) => parseHeading(heading).time).filter(Boolean))];
  const people = [...new Set(here.flatMap(({ characters }) => characters))];
  return (
    <Section app={app} name="location" title="Location">
      <h3>{name}</h3>
      <Facts
        facts={[
          ['Pages', eighths > 0 ? formatEighths(eighths) : ''],
          ['Time of day', times.join(', ')],
        ]}
      />
      <h4>{formatCount(here.length, 'scene')}</h4>
      <SceneChips app={app} scenes={here} />
      <h4>Characters here</h4>
      {people.length === 0 ? (
        <p className="quiet">Nobody speaks here yet.</p>
      ) : (
        <div className="chips">
          {people.map((one) => (
            <button key={one} className="chip" onClick={() => app.inspect({ kind: 'character', name: one })}>
              {one}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

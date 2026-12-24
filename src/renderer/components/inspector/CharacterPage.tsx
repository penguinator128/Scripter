import { useMemo, useState } from 'react';
import {
  type Heard, heardChoices, type Person, type PersonDetail, personDetails, type PersonField, type Relationship,
} from '../../../shared/film/people';
import { newId } from '../../../shared/id';
import { type Character, relationshipsOf } from '../../../shared/script/cast';
import { notConnected } from '../../../shared/script/map';
import type { Scene } from '../../../shared/script/scenes';
import { countWords, type Speech } from '../../../shared/script/speeches';
import { inBrackets, listTones } from '../../../shared/script/tones';
import { track } from '../../../shared/script/tracker';
import type { App } from '../../app';
import {
  changeFields, changeOwn, changePerson, connectPeople, labelRelationship, removePerson, removeRelationships,
} from '../../editor/people-commands';
import { formatCount } from '../format';
import { addToBoard, NameBox, Segments, useCast } from '../people-parts';
import { PictureBox } from '../PictureBox';
import { PopupMenu } from '../PopupMenu';
import { TextBox } from '../TextBox';
import type { PartProps } from './Inspector';
import { SceneChips, SpeechList } from './PeopleSections';
import { Facts, Section } from './Section';

type Props = PartProps & { character: Character };

const lookDetails: PersonDetail[] = ['age', 'actor', 'voiceActor', 'description', 'personality', 'ideas', 'notes'];
const voiceDetails: PersonDetail[] = ['tone', 'accent', 'pace', 'volume', 'voice', 'recording'];
const storyDetails: PersonDetail[] = ['arc', 'goal', 'fear'];

/** Everything about one character. What you write here is the same everywhere they are. */
export function CharacterPage(props: Props) {
  const { app, character } = props;
  const { about, heard } = character;
  const isVoice = heard === 'voice';
  return (
    <>
      <Who {...props} />
      <Section app={app} name="character-about" title="About Them">
        <Details {...props} details={isVoice ? lookDetails.filter((key) => key !== 'description') : lookDetails} />
        {isVoice && about.description.trim() && (
          <p className="quiet">Their description is hidden, because we only hear them. It’s kept in case you switch back.</p>
        )}
      </Section>
      {heard !== 'screen' && (
        <Section app={app} name="character-voice" title="Voice">
          <Details {...props} details={voiceDetails} />
        </Section>
      )}
      <Section app={app} name="character-story" title="Story">
        <Details {...props} details={storyDetails} />
      </Section>
      <Relationships {...props} />
      <OwnBoxes {...props} />
      <ToneThroughScript {...props} />
      <EverythingTheySay {...props} />
    </>
  );
}

const wordsIn = (speeches: Speech[]) =>
  speeches.reduce((total, { lines }) => total + lines.reduce((sum, { text }) => sum + countWords(text), 0), 0);

function Who({ app, session, character }: Props) {
  const { editor } = session;
  const { doc, scenes } = useCast(session);
  const { name, about, speeches, heard, isHere } = character;
  const change = (part: Partial<Person>) => void editor.apply(changePerson(editor.state, about.name, part));
  const mentioned = useMemo(() => track(doc, scenes).characters.find((one) => one.name === name)?.mentioned, [doc, scenes, name]);
  const voiceovers = speeches.filter(({ isVoiceover }) => isVoiceover).length;
  const number = (value: number) => (value > 0 ? value.toLocaleString('en-AU') : '');
  return (
    <Section app={app} name="character" title="Character">
      <div className="portrait-box">
        <PictureBox app={app} picture={about.picture} alt={name} onChange={(picture) => change({ picture })} />
      </div>
      <NameBox app={app} session={session} kind="character" value={name} />
      <Segments<Heard> label="How they appear" value={heard} choices={heardChoices} onChange={(heard) => change({ heard })} />
      {about.heard && isHere ? (
        <button className="link" data-tip="Works it out from (V.O.) in the script" onClick={() => change({ heard: '' })}>
          Go by the Script
        </button>
      ) : (
        isHere && <p className="quiet">Worked out from your script.</p>
      )}
      <Facts
        facts={[
          ['Speeches', number(speeches.length)],
          ['Words', number(wordsIn(speeches))],
          ['Voiceovers', number(voiceovers)],
        ]}
      />
      {isHere ? (
        <>
          <h4>{formatCount(character.scenes.length, 'scene')}</h4>
          <SceneChips app={app} scenes={character.scenes} mentioned={mentioned?.filter((scene) => !character.scenes.includes(scene))} />
        </>
      ) : (
        <p className="quiet">They aren’t in this script{session.hasOtherScripts ? '' : ' yet'}.</p>
      )}
      <div className="answers">
        <button data-tip="Puts them on the board, with their picture and details" onClick={() => addToBoard(app, session, name)}>
          Add to Node Board
        </button>
        {!isHere && (
          <button
            onClick={() => {
              editor.apply(removePerson(editor.state, about.name));
              session.inspect({ kind: 'cursor' });
              app.sayWithUndo(`Took “${name}” out of your characters.`, session);
            }}
          >
            Delete Character
          </button>
        )}
      </div>
    </Section>
  );
}

function Details({ session, character: { about }, details }: Props & { details: PersonDetail[] }) {
  const { editor } = session;
  const isLong = (key: PersonDetail) => 'isLong' in personDetails[key];
  const box = (key: PersonDetail) => (
    <TextBox
      label={personDetails[key].name}
      placeholder={'hint' in personDetails[key] ? (personDetails[key] as { hint: string }).hint : undefined}
      isShort={!isLong(key)}
      rows={2}
      value={about[key]}
      session={session}
      onChange={(text) => void editor.apply(changePerson(editor.state, about.name, { [key]: text }))}
    />
  );
  const short = details.filter((key) => !isLong(key));
  return (
    <>
      {short.length > 0 && (
        <div className="pairs">
          {short.map((key) => (
            <div key={key}>{box(key)}</div>
          ))}
        </div>
      )}
      {details.filter(isLong).map((key) => (
        <div key={key} className="long-box">
          {box(key)}
        </div>
      ))}
    </>
  );
}

function Relationships({ app, session, character: { about } }: Props) {
  const { editor } = session;
  const { cast, settings } = useCast(session);
  const { relationships } = settings;
  const nameOf = (key: string) => cast.find((one) => one.about.name === key)?.name ?? key;
  const other = ({ from, to }: Relationship) => (from === about.name ? to : from);
  const free = notConnected(cast, relationships, about.name);
  return (
    <Section app={app} name="character-relationships" title="Relationships">
      {relationshipsOf(relationships, about.name).map((one) => (
        <div key={one.id} className="relationship">
          <button className="link" data-tip="Open their page" onClick={() => app.inspect({ kind: 'character', name: nameOf(other(one)) })}>
            {nameOf(other(one))}
          </button>
          <button
            className="tiny"
            aria-label={`Remove the connection to ${nameOf(other(one))}`}
            data-tip="They aren’t connected"
            onClick={() => {
              editor.apply(removeRelationships(editor.state, new Set([one.id])));
              app.sayWithUndo(`“${nameOf(about.name)}” and “${nameOf(other(one))}” aren’t connected now.`, session);
            }}
          >
            ✕
          </button>
          <TextBox
            label={`How they’re connected to ${nameOf(other(one))}`}
            placeholder="How they’re connected"
            isBare
            isShort
            value={one.label}
            session={session}
            onChange={(label) => void editor.apply(labelRelationship(editor.state, one.id, label))}
          />
        </div>
      ))}
      {free.length > 0 && (
        <select
          aria-label="Connect them to"
          value=""
          onChange={({ target }) => void editor.apply(connectPeople(editor.state, about.name, target.value).change)}
        >
          <option value="">Connect them to…</option>
          {free.map((one) => (
            <option key={one.about.name} value={one.about.name}>
              {one.name}
            </option>
          ))}
        </select>
      )}
      <div className="answers">
        <button
          onClick={() => {
            session.castView.set('map');
            app.showPanel('characters');
          }}
        >
          Open the Map
        </button>
      </div>
    </Section>
  );
}

/** Boxes you've made yourself. Every character has the same ones. */
function OwnBoxes({ app, session, character: { about } }: Props) {
  const { editor } = session;
  const { personFields } = useCast(session).settings;
  const [menu, setMenu] = useState<{ x: number; y: number; field: PersonField } | null>(null);
  const change = (fields: PersonField[]) => editor.apply(changeFields(editor.state, fields));
  const add = async () => {
    const name = await app.askFor({ title: 'New Box', label: 'Name', value: '', button: 'Add to Every Character' });
    if (name) change([...personFields, { id: newId(), name }]);
  };
  const rename = async (field: PersonField) => {
    const name = await app.askFor({ title: 'Rename Box', label: 'Name', value: field.name, button: 'Rename' });
    if (name) change(personFields.map((one) => (one.id === field.id ? { ...one, name } : one)));
  };
  const remove = (field: PersonField) => {
    change(personFields.filter(({ id }) => id !== field.id));
    app.sayWithUndo(`Took the “${field.name}” box, and what was in it, off every character.`, session);
  };
  return (
    <Section app={app} name="character-own" title="Your Own Boxes">
      {personFields.map((field) => (
        <div key={field.id} className="long-box own-box">
          <TextBox
            label={field.name}
            rows={2}
            value={about.own[field.id] ?? ''}
            session={session}
            onChange={(text) => void editor.apply(changeOwn(editor.state, about.name, field.id, text))}
          />
          <button
            className="tiny"
            aria-label={`Change the ${field.name} box`}
            aria-haspopup="menu"
            onClick={({ currentTarget }) => {
              const { left, bottom } = currentTarget.getBoundingClientRect();
              setMenu({ x: left, y: bottom + 2, field });
            }}
          >
            ⋯
          </button>
        </div>
      ))}
      <button className="link" data-tip="For anything else you’d like to keep track of" onClick={() => void add()}>
        + Add a Box…
      </button>
      {menu && (
        <PopupMenu
          label="Box"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={[
            { name: 'Rename…', run: () => void rename(menu.field) },
            { name: 'Remove from Every Character', separate: true, run: () => remove(menu.field) },
          ]}
        />
      )}
    </Section>
  );
}

/** Sorts things by the scene they're in, with anything before the first scene at the start. */
const byScene = <T,>(scenes: Scene[], things: T[], sceneOf: (thing: T) => Scene | undefined) =>
  [undefined, ...scenes].flatMap((scene) => {
    const here = things.filter((thing) => sceneOf(thing)?.id === scene?.id);
    return here.length > 0 ? [{ scene, here }] : [];
  });

function SceneLink({ app, scene }: { app: App; scene: Scene | undefined }) {
  return (
    scene && (
      <button className="link" data-tip="Go to this scene" onClick={() => app.goToScene(scene.id)}>
        {scene.number}. {scene.heading || 'Untitled scene'}
      </button>
    )
  );
}

const shorten = (text: string) => (text.length > 60 ? `${text.slice(0, 58).trimEnd()}…` : text);

/** Every tone note they have, in order, so you can see how they change. */
function ToneThroughScript({ app, session, character: { name } }: Props) {
  const { doc, scenes } = useCast(session);
  const tones = useMemo(() => listTones(doc).filter((tone) => tone.name === name), [doc, name]);
  return (
    <Section app={app} name="character-tone" title="Tone Through the Script">
      {tones.length === 0 && (
        <p className="quiet">Click something they say to add a note about how they say it. They’re all listed here in order.</p>
      )}
      {byScene(scenes, tones, ({ from }) => scenes.findLast((scene) => scene.from <= from)).map(({ scene, here }) => (
        <div key={scene?.id ?? 'start'} className="scene-lines">
          <SceneLink app={app} scene={scene} />
          <ol className="tone-list">
            {here.map((tone) => (
              <li key={tone.id}>
                <button data-tip="Go to these words" onClick={() => app.goToWords(tone)}>
                  {tone.above && <span>{inBrackets(tone.above)}</span>}
                  <span className="quiet">{shorten(tone.text)}</span>
                  {tone.below && <span>{inBrackets(tone.below)}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </Section>
  );
}

/** Enough speeches to find your way around in, before you ask for them all. */
const mostSpeeches = 40;

function EverythingTheySay({ app, session, character }: Props) {
  const { scenes } = useCast(session);
  const [isAll, setIsAll] = useState(false);
  const spoken = character.speeches.filter(({ lines }) => lines.length > 0);
  const shown = isAll ? spoken : spoken.slice(0, mostSpeeches);
  return (
    <Section app={app} name="character-lines" title="Everything They Say">
      {spoken.length === 0 && <p className="quiet">Nothing yet.</p>}
      {byScene(scenes, shown, (speech) => speech.scene).map(({ scene, here }) => (
        <div key={scene?.id ?? 'start'} className="scene-lines">
          <SceneLink app={app} scene={scene} />
          <SpeechList app={app} speeches={here} />
        </div>
      ))}
      {shown.length < spoken.length && (
        <button className="link" onClick={() => setIsAll(true)}>
          Show All {spoken.length.toLocaleString('en-AU')} Speeches
        </button>
      )}
    </Section>
  );
}

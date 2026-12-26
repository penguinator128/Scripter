import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import type { StatGroup, StatName } from '../../../shared/stat-choices';
import { formatEighths, pagesUsed } from '../../../shared/script/layout';
import { count, type Scene, sceneName } from '../../../shared/script/scenes';
import { type MeasuredScene, type ScriptStats, scriptStats } from '../../../shared/script/stats';
import type { App } from '../../app';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { formatCount, formatRunningTime } from '../format';
import { SceneChips } from '../inspector/PeopleSections';
import { Facts, Section } from '../inspector/Section';
import { useShots } from '../shot-parts';
import { Meter } from './Goals';

/** How many names are listed before the rest are folded away. */
const mostNames = 12;

/** Goes on to the next row whole, when there isn't room for all of it. */
const keepTogether = (words: string) => words.replaceAll(' ', '\u00a0');

const plain = (amount: number) => amount.toLocaleString('en-AU');
const percent = (part: number, all: number) => `${Math.round((part / all) * 100)}%`;
const pagesText = (eighths: number) => keepTogether(`${formatEighths(Math.max(1, Math.round(eighths)))} ${eighths > 8 ? 'pages' : 'page'}`);

interface Props {
  app: App;
  session: Session;
  isOn: (stat: StatName) => boolean;
  /** Whether anything in a group is switched on. */
  hasAny: (group: StatGroup) => boolean;
}

/** Everything there is to count in the script that's open. */
export function ScriptParts({ app, session, isOn, hasAny }: Props) {
  const { doc, scenes, layout } = useDeferredValue(useStore(session.editor.snapshot));
  const stats = useMemo(() => scriptStats(doc, scenes, layout), [doc, scenes, layout]);
  const { words } = useMemo(() => count(doc), [doc]);
  const part = (group: StatGroup, title: string, inside: ReactNode) =>
    hasAny(group) && (
      <Section app={app} name={`stats-${group}`} title={title}>
        {inside}
      </Section>
    );

  return (
    <>
      {part('length', 'Length', (
        <Facts
          facts={[
            ['Pages', isOn('length-pages') && plain(layout.pageCount)],
            ['Runs for', isOn('length-time') && `About ${formatRunningTime(pagesUsed(layout))}`],
            ['Words', isOn('length-words') && plain(words)],
            ['Shots', isOn('length-shots') && <ShotCount app={app} session={session} />],
          ]}
        />
      ))}
      {part('scenes', 'Scenes', <Scenes app={app} stats={stats} isOn={isOn} />)}
      {part('dialogue', 'Dialogue', <Dialogue app={app} stats={stats} isOn={isOn} />)}
      {part('characters', withCount('Characters', stats.characters.length), <Characters app={app} stats={stats} />)}
      {part('locations', withCount('Locations', stats.locations.length), <Locations app={app} stats={stats} />)}
    </>
  );
}

const withCount = (title: string, count: number) => (count > 0 ? `${title} (${plain(count)})` : title);

function ShotCount({ app, session }: { app: App; session: Session }) {
  return plain(useShots({ app, session }).shots.length);
}

type PartProps = { app: App; stats: ScriptStats; isOn: (stat: StatName) => boolean };

function Scenes({ app, stats: { scenes }, isOn }: PartProps) {
  const { count, average, longest, shortest, quiet, settings, times } = scenes;
  // When they're all the same length, one's no shorter than another.
  const hasShortest = longest && shortest && shortest.eighths < longest.eighths;
  if (count === 0) return <p className="quiet">Once you’ve written a scene, you’ll see how long yours are and where they happen.</p>;
  const { inside, outside, both } = settings;
  const where = [inside && `${inside} inside`, outside && `${outside} outside`, both && `${both} both`].filter(Boolean);
  const link = ({ scene, eighths }: MeasuredScene) => (
    <>
      <SceneLink app={app} scene={scene} /> <span className="quiet">{pagesText(eighths)}</span>
    </>
  );
  return (
    <>
      <Facts
        facts={[
          ['Scenes', isOn('scenes-count') && plain(count)],
          ['Average length', isOn('scenes-average') && pagesText(average)],
          ['Without dialogue', isOn('scenes-quiet') && plain(quiet)],
        ]}
      />
      <Lines
        lines={[
          ['Longest', isOn('scenes-longest') && longest && link(longest)],
          ['Shortest', isOn('scenes-shortest') && hasShortest && link(shortest)],
          ['Inside and outside', isOn('scenes-settings') && where.join(' · ')],
          ['Times of day', isOn('scenes-times') && times.map(({ name, count }) => `${name} ${count}`).join(' · ')],
        ]}
      />
    </>
  );
}

function Dialogue({ app, stats: { dialogue }, isOn }: PartProps) {
  const { spoken, described, speeches, average, longest, voiceover } = dialogue;
  if (speeches === 0) return <p className="quiet">When somebody speaks, you’ll see how much of your script is dialogue.</p>;
  const all = spoken + described;
  return (
    <>
      {isOn('dialogue-share') && all > 0 && (
        <div className="share">
          <p>
            <span>Dialogue {percent(spoken, all)}</span>
            <span className="quiet" data-tip="Action" data-tip-hint="Everything that says what we see and hear, such as shots, sounds and words on screen">
              Action {percent(all - spoken, all)}
            </span>
          </p>
          <Meter part={spoken / all} />
        </div>
      )}
      <Facts
        facts={[
          ['Speeches', isOn('dialogue-speeches') && plain(speeches)],
          ['Average speech', isOn('dialogue-average') && formatCount(Math.round(average), 'word')],
          ['Voiceover', isOn('dialogue-voiceover') && voiceover > 0 && formatCount(voiceover, 'speech', 'speeches')],
        ]}
      />
      <Lines
        lines={[
          ['Longest speech', isOn('dialogue-longest') && longest && (
            <>
              <button className="link" data-tip="Go to it" onClick={() => app.goToLine(longest.line)}>
                {longest.name || 'No name yet'}
              </button>{' '}
              <span className="quiet">{formatCount(longest.words, 'word')}</span>
            </>
          )],
        ]}
      />
    </>
  );
}

function Characters({ app, stats: { characters, dialogue } }: Omit<PartProps, 'isOn'>) {
  const most = characters[0]?.words ?? 0;
  return (
    <NameList
      empty="Anyone who speaks is listed here, with how much they say and the scenes they’re in."
      names={characters.map(({ name, words, speeches, scenes, mentioned }) => ({
        name,
        about: [
          formatCount(words, 'word'),
          dialogue.spoken > 0 && `${percent(words, dialogue.spoken)} of the dialogue`,
          formatCount(speeches, 'speech', 'speeches'),
          formatCount(scenes.length, 'scene'),
        ],
        part: most > 0 ? words / most : 0,
        open: () => app.inspect({ kind: 'character', name }),
        chips: <SceneChips app={app} scenes={scenes} mentioned={mentioned} />,
      }))}
    />
  );
}

function Locations({ app, stats: { locations } }: Omit<PartProps, 'isOn'>) {
  const most = locations[0]?.eighths ?? 0;
  return (
    <NameList
      empty="The places in your scene headings are listed here, with how long you spend in each one."
      names={locations.map(({ name, scenes, eighths }) => ({
        name,
        about: [pagesText(eighths), formatCount(scenes.length, 'scene')],
        part: most > 0 ? eighths / most : 0,
        open: () => app.inspect({ kind: 'location', name }),
        chips: <SceneChips app={app} scenes={scenes} />,
      }))}
    />
  );
}

interface Named {
  name: string;
  about: (string | false)[];
  /** How it compares with the one at the top of the list. */
  part: number;
  open: () => void;
  chips: ReactNode;
}

/** Everyone or everywhere, with a bar to compare them by. */
function NameList({ names, empty }: { names: Named[]; empty: string }) {
  const [isAll, setAll] = useState(false);
  if (names.length === 0) return <p className="quiet">{empty}</p>;
  const shown = isAll ? names : names.slice(0, mostNames);
  return (
    <>
      <ul className="name-list">
        {shown.map(({ name, about, part, open, chips }) => (
          <li key={name}>
            <button className="link" data-tip="See it in the Inspector" onClick={open}>
              {name}
            </button>
            <Meter part={part} />
            <small className="quiet">{about.filter((one) => one !== false).map(keepTogether).join(' · ')}</small>
            {chips}
          </li>
        ))}
      </ul>
      {names.length > mostNames && <button onClick={() => setAll(!isAll)}>{isAll ? 'Show Fewer' : `Show All ${plain(names.length)}`}</button>}
    </>
  );
}

function SceneLink({ app, scene }: { app: App; scene: Scene }) {
  return (
    <button className="link" data-tip="Go to it" onClick={() => app.goToScene(scene.id)}>
      {sceneName(scene)}
    </button>
  );
}

/** Longer facts, one under another. Ones with nothing to say are left out. */
function Lines({ lines }: { lines: [string, ReactNode][] }) {
  return (
    <dl className="fact-lines">
      {lines.map(
        ([name, value]) =>
          value && (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

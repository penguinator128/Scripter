import { type FormEvent, useState } from 'react';
import { checkKinds, checkOrder } from '../../../shared/checks';
import { frameShapes } from '../../../shared/script/shot-list';
import { isMark, markWords } from '../../../shared/script/watermark';
import type { App } from '../../app';
import { device } from '../../device';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { CategoryList, FilmCategories } from '../Categories';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { TextBox } from '../TextBox';
import { buttonsFor, choiceOf, type Details, type Row, type Section, startingWith, switchFor, textFor } from './rows';

const papers = [
  ['a4', 'A4'],
  ['letter', 'US Letter'],
] as const;

export function writingSection({ app, session, preferences, change }: Details): Section {
  return {
    id: 'writing',
    name: 'Page & Writing',
    icon: 'pages',
    usual: startingWith(
      'newPaper', 'newSceneNumbers', 'newBoldHeadings', 'newHeader', 'newFooter', 'newWatermark', 'newShotLayout', 'newFrame', 'newCategories',
      'pageView', 'darkPage', 'showShots', 'showStructure', 'showTags', 'showNotes', 'typewriter', 'highlightLine', 'fadeInFocus',
      'spellcheck', 'dictionary', 'autocomplete', 'detection', 'formatPastes', 'offerTones', 'autoTag', 'smartQuotes', 'checksOff',
    ),
    keeps: 'The script that’s open and your dictionary stay as they are.',
    groups: [
      {
        name: 'The script that’s open',
        scope: 'script',
        note: session ? undefined : 'Open a film to change its own page settings here.',
        rows: session ? scriptRows(app, session) : [],
      },
      {
        name: 'Scripts you start from now on',
        scope: 'new',
        rows: [
          {
            name: 'Paper',
            words: 'page size a4 us letter default',
            control: buttonsFor(preferences.newPaper, [...papers], (newPaper) => change({ newPaper })),
          },
          {
            name: 'Scene numbers',
            words: 'default',
            control: switchFor(preferences.newSceneNumbers, (newSceneNumbers) => change({ newSceneNumbers })),
          },
          {
            name: 'Bold scene headings',
            words: 'default subheaders',
            control: switchFor(preferences.newBoldHeadings, (newBoldHeadings) => change({ newBoldHeadings })),
          },
          {
            name: 'Header',
            words: 'default top of page',
            control: textFor(preferences.newHeader, (newHeader) => change({ newHeader }), 'Top of every page'),
          },
          {
            name: 'Footer',
            words: 'default bottom of page',
            control: textFor(preferences.newFooter, (newFooter) => change({ newFooter }), 'Bottom of every page'),
          },
          {
            name: 'Watermark',
            hint: preferences.watermarks.length > 0 ? undefined : 'Design one while you’re exporting, and save it there to choose it here.',
            words: 'default across the page draft logo',
            control: choiceOf(
              preferences.watermarks.some(({ name }) => name === preferences.newWatermark) ? preferences.newWatermark : '',
              [['', 'None'], ...preferences.watermarks.map(({ name }) => [name, name] as const)],
              (newWatermark) => change({ newWatermark }),
            ),
          },
          {
            name: 'Shot list columns',
            hint:
              preferences.shotLayouts.length > 0
                ? undefined
                : 'Save your own from the + at the end of a shot list’s headings, and it’ll be here to choose.',
            words: 'default layout table shots',
            control: choiceOf(
              preferences.newShotLayout,
              [['', 'Usual Columns'], ...preferences.shotLayouts.map(({ name }) => [name, name] as const)],
              (newShotLayout) => change({ newShotLayout }),
            ),
          },
          {
            name: 'Frame shape',
            hint: 'For a new film’s storyboard.',
            words: 'default aspect ratio 16:9 2.39 widescreen vertical storyboard shots',
            control: choiceOf(
              preferences.newFrame,
              frameShapes.map(({ value, name }) => [value, `${value} – ${name}`] as const),
              (newFrame) => change({ newFrame }),
            ),
          },
          {
            name: 'Element categories',
            hint: 'What a new film sorts its props, costumes and everything else into.',
            words: 'default tag colours props wardrobe',
            isWide: true,
            control: <CategoryList categories={preferences.newCategories} onChange={(newCategories) => change({ newCategories })} />,
          },
        ],
      },
      {
        name: 'On screen',
        scope: 'app',
        rows: [
          {
            name: 'Show separate pages',
            hint: 'Off gives you one long page, with a line where each page ends.',
            words: 'page view continuous default',
            control: switchFor(preferences.pageView, (pageView) => change({ pageView })),
          },
          {
            name: 'Dark page',
            hint: 'Only on screen. Exports are always black on white.',
            words: 'night',
            control: switchFor(preferences.darkPage, (darkPage) => change({ darkPage })),
          },
          {
            name: 'Mark shots beside the script',
            hint: 'A coloured marker for each one, next to the lines it covers. Only on screen.',
            words: 'shot markers markings lines cover colour',
            control: switchFor(preferences.showShots, (showShots) => change({ showShots })),
          },
          {
            name: 'Structure lines beside the script',
            hint: 'Your acts, beats and storylines, down the side of the page. Only on screen.',
            words: 'act beat storyline outline arc lines',
            control: switchFor(preferences.showStructure, (showStructure) => change({ showStructure })),
          },
          {
            name: 'Colour the words I’ve tagged',
            hint: 'Props, costumes and other elements. Only on screen.',
            words: 'tag tags elements highlight category',
            control: switchFor(preferences.showTags, (showTags) => change({ showTags })),
          },
          {
            name: 'Sticky notes and highlights',
            hint: 'Hiding them keeps them all, for when you’d like to read the script on its own.',
            words: 'note notes arrow highlight marker markup annotate',
            control: switchFor(preferences.showNotes, (showNotes) => change({ showNotes })),
          },
          {
            name: 'Typewriter mode',
            hint: 'The line you’re on stays in the middle while the page moves.',
            words: 'scroll centre',
            control: switchFor(preferences.typewriter, (typewriter) => change({ typewriter })),
          },
          {
            name: 'Light up the line you’re on',
            words: 'highlight current',
            control: switchFor(preferences.highlightLine, (highlightLine) => change({ highlightLine })),
          },
          {
            name: 'Fade the other lines in Focus',
            hint: 'So only the line you’re writing stands out.',
            words: 'dim concentrate distraction',
            control: switchFor(preferences.fadeInFocus, (fadeInFocus) => change({ fadeInFocus })),
          },
        ],
      },
      {
        name: 'Help while you write',
        scope: 'app',
        rows: [
          {
            name: 'Work out what each line is',
            hint: {
              automatic: 'INT. turns into a scene heading as you type, CUT TO: into a transition, and so on.',
              ask: 'Scripter offers beside the line. Tab says yes and Escape says no.',
              off: 'Nothing changes until you choose it yourself.',
            }[preferences.detection],
            words: 'detect detection automatic ask off format smart scene heading transition',
            control: buttonsFor(
              preferences.detection,
              [
                ['off', 'Off'],
                ['ask', 'Ask Me'],
                ['automatic', 'Automatic When Sure'],
              ],
              (detection) => change({ detection }),
            ),
          },
          {
            name: 'Offer to format what I paste',
            hint:
              preferences.detection === 'off'
                ? 'Only when Scripter works out what each line is, just above.'
                : 'For a few lines of plain text or more. You see it first, and nothing changes until you say so.',
            words: 'paste plain text cleanup preview',
            control: switchFor(preferences.formatPastes, (formatPastes) => change({ formatPastes })),
          },
          {
            name: 'Suggest names, places and times',
            hint: 'Only ones already in your script.',
            words: 'autocomplete complete',
            control: switchFor(preferences.autocomplete, (autocomplete) => change({ autocomplete })),
          },
          {
            name: 'Offer a tone note when I click a speech',
            hint: 'A small box beside it, for saying how it’s said. It goes as soon as you type.',
            words: 'tone notes character voice emotion performance bracket',
            isHidden: device.value.isPhone,
            control: switchFor(preferences.offerTones, (offerTones) => change({ offerTones })),
          },
          {
            name: 'Tag props, costumes and so on',
            hint: 'What’s in a line is tagged once you leave it. Undo takes the tags back off.',
            words: 'auto tagger automatic elements weather set dressing breakdown',
            control: switchFor(preferences.autoTag, (autoTag) => change({ autoTag })),
          },
          {
            name: 'Curly quotes and long dashes',
            hint: 'Undo gives back what you typed. Most scripts use straight ones.',
            words: 'smart typography apostrophe em',
            control: switchFor(preferences.smartQuotes, (smartQuotes) => change({ smartQuotes })),
          },
        ],
      },
      {
        name: 'Spelling',
        scope: 'app',
        rows: [
          {
            name: 'Check spelling',
            hint: 'Right-click a marked word to fix it. It all happens on your computer.',
            words: 'spellcheck mistakes',
            control: switchFor(preferences.spellcheck, (spellcheck) => change({ spellcheck })),
          },
          {
            name: 'English',
            words: 'dictionary language australian british american spelling',
            control: choiceOf(
              preferences.dictionary,
              [
                ['au', 'Australian'],
                ['gb', 'British'],
                ['us', 'American'],
              ],
              (dictionary) => change({ dictionary }),
            ),
          },
          {
            name: 'My dictionary',
            hint: 'Words you’ve told Scripter are right.',
            words: 'spelling add word custom',
            isWide: true,
            control: <MyWords app={app} />,
          },
        ],
      },
      {
        name: 'Checks',
        scope: 'app',
        note: 'Little things worth a second look, listed in the Checks panel. They’re there to help, not to mark your writing.',
        rows: checkOrder
          .filter((kind) => kind !== 'spelling')
          .map((kind) => ({
            name: checkKinds[kind].name,
            hint: checkKinds[kind].hint,
            words: 'check checks problems turn off',
            control: switchFor(!preferences.checksOff.includes(kind), (isOn) => change({ checksOff: withCheck(preferences.checksOff, kind, isOn) })),
          })),
      },
    ],
  };
}

/** The checks that are off, with one of them switched on or off. */
const withCheck = (off: string[], kind: string, isOn: boolean) =>
  isOn ? off.filter((one) => one !== kind) : [...off, kind];

function scriptRows(app: App, session: Session): Row[] {
  const { editor } = session;
  const { settings } = editor.snapshot.value;
  return [
    {
      name: 'Paper',
      words: 'page size a4 us letter',
      control: <ScriptPaper editor={editor} />,
    },
    {
      name: 'Scene numbers',
      control: (id) => <ScriptSwitch id={id} editor={editor} setting="sceneNumbers" />,
    },
    {
      name: 'Bold scene headings',
      words: 'subheaders',
      control: (id) => <ScriptSwitch id={id} editor={editor} setting="boldHeadings" />,
    },
    {
      name: 'Print notes',
      hint: 'Takes up room, so it moves the page breaks.',
      words: 'export',
      control: (id) => <ScriptSwitch id={id} editor={editor} setting="printNotes" />,
    },
    ...(['header', 'footer'] as const).map((setting) => ({
      name: { header: 'Header', footer: 'Footer' }[setting],
      words: settings[setting],
      control: (id: string) => <ScriptText id={id} session={session} setting={setting} />,
    })),
    {
      name: 'Watermark',
      hint: isMark(settings.watermark) ? markWords(settings.watermark) || 'Your logo' : 'None yet.',
      words: 'across the page draft logo',
      control: (id: string) => (
        <button id={id} onClick={() => app.export(undefined, { tab: 'watermark' })}>
          {isMark(settings.watermark) ? 'Change…' : 'Add…'}
        </button>
      ),
    },
    {
      name: 'Element categories',
      hint: 'Every script in this film shares them.',
      words: `tag colours ${settings.itemCategories.map(({ name }) => name).join(' ')}`,
      isWide: true,
      control: <FilmCategories session={session} />,
    },
  ];
}

type Editor = Session['editor'];

function ScriptPaper({ editor }: { editor: Editor }) {
  const { settings } = useStore(editor.snapshot);
  return buttonsFor(settings.paper, [...papers], (paper) => editor.changeSettings({ paper }));
}

function ScriptSwitch(props: { id: string; editor: Editor; setting: 'sceneNumbers' | 'boldHeadings' | 'printNotes' }) {
  const { id, editor, setting } = props;
  const { settings } = useStore(editor.snapshot);
  return switchFor(settings[setting], (isOn) => editor.changeSettings({ [setting]: isOn }))(id);
}

function ScriptText(props: { id: string; session: Session; setting: 'header' | 'footer' }) {
  const { id, session, setting } = props;
  const { editor } = session;
  const { settings } = useStore(editor.snapshot);
  return (
    <TextBox
      id={id}
      isShort
      value={settings[setting]}
      placeholder={{ header: 'Top of every page', footer: 'Bottom of every page' }[setting]}
      session={session}
      onChange={(text) => editor.changeSettings({ [setting]: text })}
    />
  );
}

/** The words you've added, with a way to add more and take them out. */
function MyWords({ app }: { app: App }) {
  const { words } = useStore(app.preferences);
  const [typed, setTyped] = useState('');
  const word = typed.trim();
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (word && !words.includes(word)) app.allowWord(word);
    setTyped('');
  };
  return (
    <div className="my-words">
      <form onSubmit={add}>
        <input
          type="text"
          aria-label="Add a word"
          placeholder="Add a word"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button disabled={!word}>Add</button>
      </form>
      {words.length === 0 && <p className="quiet">Nothing here yet. Right-clicking a marked word can add it too.</p>}
      <ul className="word-list">
        {[...words]
          .sort((a, b) => a.localeCompare(b))
          .map((one) => (
            <li key={one}>
              {one}
              <button
                className="tiny"
                aria-label={`Take out ${one}`}
                onClick={() => app.changePreferences({ words: words.filter((other) => other !== one) })}
                {...tip(`Take out ${one}`)}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

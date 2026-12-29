import { formatCount } from '../count';
import { type Heard, type PersonDetail, personDetails, type PlaceDetail, placeDetails, type Setting } from '../film/people';
import { type Character, type Location, relationshipsOf } from '../script/cast';
import { formatPages } from '../board/faces';
import type { Layout } from '../script/layout';
import { parseHeading, type Scene } from '../script/scenes';
import type { ScriptSettings } from '../script/schema';
import { inBrackets, type Tone } from '../script/tones';
import type { Block, Paperwork } from './paperwork';

// Everything you've written about a character or a location. Boxes you've left blank aren't there at all.

export interface PeopleSource {
  film: string;
  cast: Character[];
  locations: Location[];
  settings: ScriptSettings;
  layout: Layout;
  /** Every tone note, to show how somebody's voice changes. */
  tones: Tone[];
}

export interface ProfileChoices {
  hasPictures: boolean;
  /** Starts each one on a page of its own. */
  isPageEach: boolean;
  /** Only for characters. */
  hasTones?: boolean;
}

type Row = [name: string, value: string];

const heardWords: Record<Heard, string> = { screen: 'On screen', voice: 'Voice only', both: 'On screen and voice' };
const settingWords: Record<Setting, string> = { interior: 'Interior', exterior: 'Exterior', both: 'Interior and exterior' };

const lookDetails: PersonDetail[] = ['age', 'actor', 'voiceActor', 'description', 'personality', 'ideas', 'notes'];
const voiceDetails: PersonDetail[] = ['tone', 'accent', 'pace', 'volume', 'voice', 'recording'];
const storyDetails: PersonDetail[] = ['arc', 'goal', 'fear'];
const placeOrder: PlaceDetail[] = ['address', 'notes', 'power', 'sound', 'light', 'permission'];

/** "Scene 3", or "4 scenes: 1, 2, 5 and 6". */
function scenesRow(scenes: Scene[]): Row {
  const numbers = scenes.map(({ number }) => number);
  const last = numbers.at(-1);
  if (!last) return ['Scenes', ''];
  return ['Scenes', numbers.length === 1 ? `Scene ${last}` : `${formatCount(numbers.length, 'scene')}: ${numbers.slice(0, -1).join(', ')} and ${last}`];
}

const profiles = <T extends { name: string }>(all: T[], isPageEach: boolean, detailsOf: (one: T) => { detail: string; pictures: string[]; rows: Row[] }): Block[] =>
  all.flatMap((one, index): Block[] => {
    const { detail, pictures, rows } = detailsOf(one);
    return [
      ...(index > 0 && isPageEach ? [{ kind: 'new-page' } as const] : []),
      { kind: 'heading', text: one.name, detail },
      { kind: 'details', pictures, rows },
    ];
  });

export function characterProfiles(source: PeopleSource, chosen: Character[], { hasPictures, isPageEach, hasTones }: ProfileChoices): Paperwork {
  const { film, cast, settings, tones } = source;
  const nameOf = (key: string) => cast.find(({ about }) => about.name === key)?.name ?? key;
  const blocks = profiles(chosen, isPageEach, (character) => {
    const { name, about, heard, scenes, speeches } = character;
    const rowsFor = (keys: PersonDetail[]) => keys.map((key): Row => [personDetails[key].name, about[key]]);
    const connected = relationshipsOf(settings.relationships, about.name).map(
      ({ from, to, label }) => `${nameOf(from === about.name ? to : from)}${label.trim() ? `: ${label.trim()}` : ''}`,
    );
    const said = tones
      .filter((tone) => tone.name === name)
      .map(({ above, below, text }) => [above && inBrackets(above), text.replace(/\s+/g, ' ').trim(), below && inBrackets(below)].filter(Boolean).join(' '));
    return {
      detail: [heardWords[heard], speeches.length > 0 && formatCount(speeches.length, 'speech', 'speeches')].filter(Boolean).join(' · '),
      pictures: hasPictures && about.picture ? [about.picture] : [],
      rows: [
        // We never see them, so what they look like stays out of it, the same as on their page.
        ...rowsFor(heard === 'voice' ? lookDetails.filter((key) => key !== 'description') : lookDetails),
        ...(heard === 'screen' ? [] : rowsFor(voiceDetails)),
        ...rowsFor(storyDetails),
        ['Relationships', connected.join('\n')],
        ...settings.personFields.map((field): Row => [field.name, about.own[field.id] ?? '']),
        scenesRow(scenes),
        ...(hasTones ? [['Tone notes', said.join('\n')] satisfies Row] : []),
      ],
    };
  });
  return { title: 'Characters', detail: `${film} · ${formatCount(chosen.length, 'character')}`, footer: `${film} · Characters`, blocks };
}

export function locationProfiles(source: PeopleSource, chosen: Location[], { hasPictures, isPageEach }: ProfileChoices): Paperwork {
  const { film, cast, layout } = source;
  const blocks = profiles(chosen, isPageEach, ({ about, scenes, setting }) => {
    const eighths = scenes.reduce((total, { id }) => total + (layout.scenes.get(id)?.eighths ?? 0), 0);
    const here = new Set(scenes.map(({ id }) => id));
    const people = cast.filter((one) => one.scenes.some(({ id }) => here.has(id)));
    return {
      detail: [setting && settingWords[setting], eighths > 0 ? formatPages(eighths) : ''].filter(Boolean).join(' · '),
      pictures: hasPictures ? about.pictures : [],
      rows: [
        ...placeOrder.map((key): Row => [placeDetails[key].name, about[key]]),
        ['Time of day', [...new Set(scenes.map(({ heading }) => parseHeading(heading).time).filter(Boolean))].join(', ')],
        scenesRow(scenes),
        ['Characters here', people.map(({ name }) => name).join(', ')],
      ],
    };
  });
  return { title: 'Locations', detail: `${film} · ${formatCount(chosen.length, 'location')}`, footer: `${film} · Locations`, blocks };
}

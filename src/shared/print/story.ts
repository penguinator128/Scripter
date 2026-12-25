import type { Node } from 'prosemirror-model';
import { formatCount } from '../count';
import { beatLength, formatPages, type Known } from '../board/faces';
import { labelShades } from '../script/label-colours';
import type { Layout } from '../script/layout';
import { type Act, actName, type BeatNow, beatsByScene, lengthsOf, plannedLength, type Step, storyOf, storylineName } from '../script/plan';
import { eachLine, type Scene } from '../script/scenes';
import { lineOf, type ScriptSettings, textOf } from '../script/schema';
import { listStickies, pointsAt } from '../script/stickies';
import { stickyInk, stickyPalette } from '../script/sticky-colours';
import type { PrintCard } from './blocks';
import type { Block, Paperwork } from './paperwork';
import type { PrintGroup, PrintRow } from './table';

// Your outline and your notes, as something to read.

export interface StorySource {
  film: string;
  scenes: Scene[];
  settings: ScriptSettings;
  layout: Layout;
  known: Pick<Known, 'beats' | 'scenes' | 'lengths'>;
}

export interface OutlineChoices {
  /** Your story by length across the top of the first page. */
  hasChart: boolean;
  hasPictures: boolean;
  hasStorylines: boolean;
  /** Scenes that aren't one of your beats. */
  hasOtherScenes: boolean;
}

/** Acts, beats and scenes, in the order of the story. */
export function outline({ film, scenes, settings, known }: StorySource, choices: OutlineChoices): Paperwork {
  const { plan, storylines } = settings;
  const { hasChart, hasPictures, hasStorylines, hasOtherScenes } = choices;
  const story = storyOf(plan, scenes.filter(({ omitted }) => !omitted).map(({ id }) => id));
  const lengths = new Map([...known.lengths].map(([id, { eighths }]) => [id, eighths]));
  const written = beatsByScene(plan);
  const acts = new Map(plan.flatMap((item): [string, Act][] => (item.kind === 'act' ? [[item.id, item]] : [])));

  const rowFor = (beat: BeatNow | undefined, scene: Scene | null | undefined): PrintRow => {
    const place = scene ? `Scene ${scene.number}${beat?.title.trim() ? `, ${scene.heading || 'untitled'}` : ''}` : 'Not written yet';
    const heading = scene ? scene.heading || 'Untitled scene' : 'Untitled beat';
    const on = beat?.storylines ?? scene?.info.storylines ?? [];
    const words = [scene?.info.synopsis, beat?.text].map((text) => text?.trim()).filter(Boolean).join('\n\n');
    const length = beat ? beatLength(beat, known.lengths) : scene && lengths.get(scene.id) ? formatPages(lengths.get(scene.id)!) : '';
    return {
      cells: [
        { text: beat?.title.trim() || heading, isBold: true, under: place },
        words,
        ...(hasStorylines ? [storylines.flatMap((one, index) => (on.includes(one.id) ? [storylineName(one, index)] : [])).join('\n')] : []),
        length,
        ...(hasPictures ? [{ picture: beat?.picture ?? '' }] : []),
      ],
    };
  };

  const groups: (PrintGroup & { steps: Step[] })[] = [{ rows: [], steps: [] }];
  for (const step of story) {
    const { kind, id } = step;
    if (kind === 'act') {
      const act = acts.get(id)!;
      groups.push({ title: actName(act, groups.filter(({ title }) => title).length), colour: act.colour ? labelShades[act.colour] : '#8b8e94', rows: [], steps: [] });
      continue;
    }
    const group = groups.at(-1)!;
    group.steps.push(step);
    const beat = kind === 'beat' ? known.beats.get(id) : known.beats.get(written.get(id)?.id ?? '');
    if (kind === 'scene' && !beat && !hasOtherScenes) continue;
    group.rows.push(rowFor(beat, kind === 'scene' ? known.scenes.get(id) : beat?.scene));
  }
  const pagesIn = (steps: Step[]) => {
    const eighths = plannedLength(steps, plan, lengths);
    return eighths > 0 ? formatPages(eighths) : '';
  };
  const shown = groups.filter(({ title, rows }) => title || rows.length > 0);
  const beats = plan.filter(({ kind }) => kind === 'beat').length;
  const table: Block = {
    kind: 'table',
    columns: [
      { title: beats > 0 ? 'Beat or Scene' : 'Scene', share: 2.4 },
      { title: 'What Happens', share: 4 },
      ...(hasStorylines ? [{ title: 'Storylines', share: 1.4 }] : []),
      { title: 'Length', share: 0, isOneRow: true },
      ...(hasPictures ? [{ title: 'Picture', width: 74 }] : []),
    ],
    groups: shown.map(({ steps, rows, ...group }) => ({ ...group, detail: group.title && pagesIn(steps), rows })),
  };
  return {
    title: 'Outline',
    detail: [
      film, acts.size > 0 && formatCount(acts.size, 'act'), beats > 0 && formatCount(beats, 'beat'), formatCount(scenes.filter(({ omitted }) => !omitted).length, 'scene'),
      pagesIn(story),
    ].filter(Boolean).join(' · '),
    footer: `${film} · Outline`,
    blocks: [...(hasChart ? [chartOf(story, settings, known, lengths)] : []), table],
  };
}

/** Your story by length, the way the outline draws it: acts, then beats and scenes, then a row for each storyline. */
function chartOf(story: Step[], { plan, storylines }: ScriptSettings, known: StorySource['known'], lengths: Map<string, number>): Block {
  const spans = lengthsOf(story, plan, lengths);
  const written = beatsByScene(plan);
  const acts = new Map(plan.flatMap((item, index) => (item.kind === 'act' ? [[item.id, { item, index }] as const] : [])));
  const beatOf = (id: string) => known.beats.get(written.get(id)?.id ?? '');
  const steps = [
    ...spans.scenes.map((span) => {
      const [beat, scene] = [beatOf(span.id), known.scenes.get(span.id)];
      return { ...span, name: beat?.title.trim() || scene?.number || '', colour: scene?.info.label ?? null, lines: scene?.info.storylines ?? [], isWritten: true };
    }),
    ...spans.beats.map((span) => {
      const beat = known.beats.get(span.id);
      return { ...span, name: beat?.title.trim() ?? '', colour: beat?.colour ?? null, lines: beat?.storylines ?? [], isWritten: false };
    }),
  ].sort((one, two) => one.from - two.from);
  const shade = (colour: keyof typeof labelShades | null) => (colour ? labelShades[colour] : '#8b8e94');
  return {
    kind: 'chart',
    end: spans.end,
    rows: [
      ...(spans.acts.length > 0
        ? [{
            name: 'Acts',
            bars: spans.acts.map(({ id, from, to }, index) => ({ from, to, text: actName(acts.get(id)!.item, index), colour: shade(acts.get(id)!.item.colour) })),
          }]
        : []),
      { name: 'Story', bars: steps.map(({ from, to, name, colour, isWritten }) => ({ from, to, text: name, colour: shade(colour), isOutline: !isWritten })) },
      ...storylines.flatMap((one, index) => {
        const bars = steps.filter(({ lines }) => lines.includes(one.id)).map(({ from, to }) => ({ from, to, text: '', colour: shade(one.colour) }));
        return bars.length > 0 ? [{ name: storylineName(one, index), bars, isThin: true }] : [];
      }),
    ],
  };
}

export interface NotesChoices {
  hasStickies: boolean;
  /** Notes that are marked as done. */
  hasDone: boolean;
  /** Each scene's own notes. */
  hasSceneNotes: boolean;
  /** Lines in the script that are notes. */
  hasNoteLines: boolean;
}

/** Everything there is to say about each scene: its notes, the sticky notes beside it, and any note lines. */
export function notesList(source: Omit<StorySource, 'known'> & { doc: Node }, choices: NotesChoices): Paperwork {
  const { film, scenes, settings, layout, doc } = source;
  const { hasStickies, hasDone, hasSceneNotes, hasNoteLines } = choices;
  /** By the scene they're in, with what's before the first one under nothing. */
  const found = new Map<string, { pos: number; card: PrintCard }[]>();
  const add = (scene: Scene | undefined, pos: number, card: PrintCard) => found.set(scene?.id ?? '', [...(found.get(scene?.id ?? '') ?? []), { pos, card }]);
  const pageAt = (pos: number) => `Page ${layout.pageAt(pos)}`;
  let count = 0;
  if (hasSceneNotes) {
    for (const scene of scenes) {
      if (!scene.info.notes.trim()) continue;
      add(scene, scene.from - 1, { text: scene.info.notes, under: ['Notes about this scene'] });
      count++;
    }
  }
  if (hasStickies) {
    for (const { sticky, pos, scene, arrows } of listStickies(doc, scenes, settings.stickies)) {
      const { text, colour, isDone } = sticky;
      if (isDone && !hasDone) continue;
      const [paper, line] = [stickyPalette[colour].paper[0], stickyPalette[colour].line[0]];
      const placed = arrows.filter(({ place }) => place).map((one) => pointsAt(one));
      const others = arrows.filter(({ place }) => !place).map((one) => pointsAt(one));
      add(scene, pos, {
        text, colour: { paper, line }, ink: stickyInk[0],
        under: [
          [
            placed.length > 0 && `About ${placed.join(' and ')}`, ...others,
            scene?.omitted ? 'In an omitted scene' : pageAt(arrows.find(({ place }) => place)?.place?.from ?? pos), isDone && 'Done',
          ].filter(Boolean).join(' · '),
        ],
      });
      count++;
    }
  }
  if (hasNoteLines) {
    eachLine(doc, (line, pos) => {
      if (lineOf(line).type !== 'note' || !textOf(line).trim()) return;
      add(scenes.findLast(({ from }) => from <= pos), pos, { text: textOf(line), under: [`Written in the script · ${pageAt(pos)}`] });
      count++;
    });
  }
  const cardsFor = (id: string): Block[] => {
    const cards = (found.get(id) ?? []).toSorted((one, two) => one.pos - two.pos).map(({ card }) => card);
    return cards.length > 0 ? [{ kind: 'cards', cards }] : [];
  };
  const { notes } = settings.details;
  const filmNotes = hasSceneNotes && notes.trim() ? notes : '';
  const start = cardsFor('');
  return {
    title: 'Notes',
    detail: `${film} · ${formatCount(count + (filmNotes ? 1 : 0), 'note')}`,
    footer: `${film} · Notes`,
    blocks: [
      ...(filmNotes ? ([{ kind: 'heading', text: 'The Film' }, { kind: 'cards', cards: [{ text: filmNotes }] }] satisfies Block[]) : []),
      ...(start.length > 0 ? ([{ kind: 'heading', text: 'Before the First Scene' }, ...start] satisfies Block[]) : []),
      ...scenes.flatMap((scene): Block[] => {
        const cards = cardsFor(scene.id);
        return cards.length > 0 ? [{ kind: 'heading', text: `${scene.number}. ${scene.heading || 'Untitled scene'}` }, ...cards] : [];
      }),
    ],
  };
}

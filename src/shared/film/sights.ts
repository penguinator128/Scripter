import { type Revision, type RevisionColour, revisionColours } from '../script/schema';
import type { FilmIndex, ScriptEntry, Sight, Version } from './film';
import { pinnedFirst, type ScriptSummary } from './summary';

/** One draft of a script. */
export interface Draft {
  script: ScriptEntry;
  /** Null means the first draft, from before any revisions. */
  revision: Revision | null;
  /** The copy that was kept of it. Null for the draft you're on now, or when it was made before 0.3. */
  version: Version | null;
  /** Whether it's the script as it is now. */
  isNow: boolean;
}

export const firstDraft = 'First Draft';

/** Every draft of a script, newest first. A script with no revisions only has the one you're writing. */
export function draftsOf({ versions }: Pick<FilmIndex, 'versions'>, script: ScriptEntry): Draft[] {
  const kept = (revision: string | null) =>
    versions.find((one) => one.script === script.id && one.revision === revision) ?? null;
  const drafts = script.revisions.toReversed().map((revision, index): Draft => {
    const isNow = index === 0;
    return { script, revision, version: isNow ? null : kept(revision.id), isNow };
  });
  const first = kept(null);
  if (first && drafts.length > 0) drafts.push({ script, revision: null, version: first, isNow: false });
  return drafts;
}

/** What to open to read a draft. Null when no copy of it was kept. */
export const sightOf = ({ script, version, isNow }: Draft): Sight | null =>
  isNow ? { kind: 'script', id: script.id } : version && { kind: 'version', id: version.id };

/** The same text for the same thing, so sights can be compared and chosen from a list. */
export const sightKey = (sight: Sight): string =>
  [sight.kind, sight.kind === 'other' ? sight.film : '', sight.id].join(' ');

/** The paper colour in a name, such as "Kettle GOLD v2", as a place in their usual order. -1 when there isn't one. */
function colourIn(name: string): number {
  const words = name.toLowerCase().match(/[a-z]+/g) ?? [];
  return Math.max(-1, ...words.map((word) => revisionColours.indexOf((word === 'gold' ? 'goldenrod' : word) as RevisionColour)));
}

/**
 * Two drafts, with the older one first. What you're writing is always the newest, and drafts you've
 * imported go by the colours in their names, if they have them.
 */
export function byAge(index: FilmIndex, one: Sight, other: Sight): [older: Sight, newer: Sight] {
  const ageOf = (sight: Sight): number => {
    if (sight.kind === 'script') return sight.id === index.open ? 2e15 : 1e15;
    if (sight.kind === 'version') return index.versions.find(({ id }) => id === sight.id)?.savedAt ?? 0;
    return sight.kind === 'reference' ? colourIn(index.references.find(({ id }) => id === sight.id)?.name ?? '') : -1;
  };
  return ageOf(one) > ageOf(other) ? [other, one] : [one, other];
}

/** What to compare a script with if you haven't said: the last draft of it that was kept. */
export function lastDraft(index: FilmIndex, script: string): Sight | null {
  const entry = index.scripts.find(({ id }) => id === script);
  const kept = entry && draftsOf(index, entry).find(({ isNow, version }) => !isNow && version);
  return kept ? sightOf(kept) : null;
}

/** Another film, as far as choosing one of its scripts goes. */
export interface OtherFilm {
  id: string;
  name: string;
  scripts: Pick<ScriptSummary, 'id' | 'name'>[];
}

export interface SightGroup {
  name: string;
  choices: { sight: Sight; name: string }[];
}

/** The scripts in your other films. A film with one script goes by its own name. */
export function scriptsElsewhere(films: OtherFilm[], thisFilm: string): SightGroup['choices'] {
  return films
    .filter(({ id }) => id !== thisFilm)
    .flatMap(({ id: film, name, scripts }) =>
      scripts.map((script) => ({
        sight: { kind: 'other' as const, film, id: script.id },
        name: scripts.length === 1 ? name : `${name}: ${script.name}`,
      })),
    );
}

/** Everything you can read beside a script, in the order it's offered. */
export function sightGroups(index: FilmIndex, films: OtherFilm[]): SightGroup[] {
  const scripts = pinnedFirst(index.scripts);
  const called = (script: ScriptEntry, draft: string) => (scripts.length === 1 ? draft : `${script.name}: ${draft}`);
  const older = scripts.flatMap((script) =>
    draftsOf(index, script).flatMap((draft) => {
      const sight = draft.isNow ? null : sightOf(draft);
      return sight ? [{ sight, name: called(script, draft.revision?.name ?? firstDraft) }] : [];
    }),
  );
  const groups: SightGroup[] = [
    {
      name: 'Scripts',
      choices: scripts.map((script) => {
        const now = script.revisions.at(-1);
        return { sight: { kind: 'script', id: script.id }, name: now ? `${script.name} (${now.name}, now)` : script.name };
      }),
    },
    { name: 'Older drafts', choices: older },
    {
      name: 'Reference scripts',
      choices: index.references.map(({ id, name }) => ({ sight: { kind: 'reference', id }, name })),
    },
    { name: 'Other films', choices: scriptsElsewhere(films, index.id) },
  ];
  return groups.filter(({ choices }) => choices.length > 0);
}

/** What something's called in those lists. Empty when it isn't there any more. */
export const sightName = (groups: SightGroup[], sight: Sight): string =>
  groups.flatMap(({ choices }) => choices).find((choice) => sightKey(choice.sight) === sightKey(sight))?.name ?? '';

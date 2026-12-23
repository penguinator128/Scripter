import type { Revision } from '../script/schema';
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

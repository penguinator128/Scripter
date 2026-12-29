export const extension = 'scripter';

/** A file's name without its ending: "My Film.scripter" is My Film. */
export const filmName = (file: string): string => file.replace(new RegExp(`\\.${extension}$`, 'i'), '');

/**
 * A film's title. A file's name can't have a question mark, so the title is kept in the film as well.
 * If the file has been renamed by hand since, its new name wins.
 */
export const titleFor = (title: string, file: string): string => (title && safeFileName(title) === file ? title : file);

export interface ExportDetails {
  title: string;
  /** Which part of the script it is, when it isn't the whole thing. */
  part?: string;
  /** The newest revision's name. */
  draft?: string;
}

/** What an export's name can be made from. Settings lists these. */
export const nameParts = ['title', 'date', 'draft'] as const;

/** Fills in the name you've chosen for exports, such as "[title] - [date]". Anything blank is left out. */
export function exportNameFor(pattern: string, { title, part = '', draft = '' }: ExportDetails, now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const values: Record<(typeof nameParts)[number], string> = { title, date, draft };
  const gap = '\u0000';
  const filled = pattern
    .replace(/\[(title|date|draft)\]/gi, (_all, name: string) => values[name.toLowerCase() as keyof typeof values] || gap)
    // Whatever joined a blank part to its neighbour goes with it.
    .replace(new RegExp(`^(?:${gap}[\\s_-]*)+|(?:[\\s_-]*${gap})+`, 'g'), '')
    .trim();
  const name = safeFileName(filled || title);
  if (!part) return name;
  // A long title gives way, so what's different about each file can always be seen.
  const end = ` - ${safeFileName(part)}`;
  return safeFileName(`${name.slice(0, Math.max(20, mostLetters - end.length)).trim()}${end}`);
}

const mostLetters = 100;

/** A name every kind of computer accepts for a file. */
export function safeFileName(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  // Windows keeps these names for itself.
  const isReserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe);
  return (isReserved ? `${safe} film` : safe).slice(0, mostLetters) || 'Untitled';
}

/** Numbers any names that are the same, so several files can go in one place: Shot List, then Shot List 2. */
export function differentNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    let different = name;
    // Some computers can't tell capitals apart in a file's name.
    for (let number = 2; taken.has(different.toLowerCase()); number++) different = `${name} ${number}`;
    taken.add(different.toLowerCase());
    return different;
  });
}

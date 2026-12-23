export const extension = 'scripter';

/** A file's name without its ending: "My Film.scripter" is My Film. */
export const filmName = (file: string): string => file.replace(new RegExp(`\\.${extension}$`, 'i'), '');

/** A name every kind of computer accepts for a file. */
export function safeFileName(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  // Windows keeps these names for itself.
  const isReserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe);
  return (isReserved ? `${safe} film` : safe).slice(0, 100) || 'Untitled';
}

/** Enough of some words to know them by. It stops between two words, unless there's a very long one. */
export function shorten(text: string, most = 60): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words.length <= most) return words;
  const end = words.lastIndexOf(' ', most - 1);
  return `${words.slice(0, end > most / 3 ? end : most - 1).replace(/[\s.,;:–—-]+$/, '')}…`;
}

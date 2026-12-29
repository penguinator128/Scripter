export { formatCount } from '../../shared/count';

const time = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
const dayAndTime = new Intl.DateTimeFormat('en-AU', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

const longDate = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

export const formatDate = (date: Date) => longDate.format(date);
export const formatTime = (at: number) => time.format(at);
export const formatDay = (at: number) => dayAndTime.format(at);
const short = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' });
const shortWithYear = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** "Today at 9:30 am", "Yesterday", "3 Mar", or "3 Mar 2025" when it was another year. */
export function formatWhen(at: number, now = new Date()): string {
  const date = new Date(at);
  const days = Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000);
  if (days === 0) return `Today at ${formatTime(at)}`;
  if (days === 1) return 'Yesterday';
  return (date.getFullYear() === now.getFullYear() ? short : shortWithYear).format(date);
}

/** A deadline, written as 2026-12-31. Null when there isn't one. */
export function formatDeadline(deadline: string, now = new Date()): string | null {
  const [year, month, day] = deadline.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  const text = (year === now.getFullYear() ? short : shortWithYear).format(date);
  return date < startOfDay(now) ? `Was due ${text}` : `Due ${text}`;
}

/** "12 min" or "1 h 32 min". */
export function formatRunningTime(minutes: number): string {
  const all = Math.max(1, Math.round(minutes));
  const hours = Math.floor(all / 60);
  return hours ? `${hours} h ${all % 60} min` : `${all} min`;
}
/** "45 sec" or "1 min 30 sec", for something short. */
export function formatShortTime(minutes: number): string {
  const seconds = Math.max(5, Math.round(minutes * 12) * 5);
  const whole = Math.floor(seconds / 60);
  return [whole > 0 && `${whole} min`, seconds % 60 > 0 && `${seconds % 60} sec`].filter(Boolean).join(' ');
}
/** A column's width, which is in pixels at the usual sizes, and grows with the words in it. */
export const columnWidth = (pixels: number) => `${pixels / 12}em`;

export const formatSize = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;

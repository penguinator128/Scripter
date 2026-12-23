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
export const formatCount = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-AU')} ${count === 1 ? one : many}`;
/** "12 min" or "1 h 32 min". */
export function formatRunningTime(minutes: number): string {
  const all = Math.max(1, Math.round(minutes));
  const hours = Math.floor(all / 60);
  return hours ? `${hours} h ${all % 60} min` : `${all} min`;
}
export const formatSize = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;

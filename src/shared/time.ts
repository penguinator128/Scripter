const parts = /^(\d+(?:\.\d+)?)\s*(h(?:(?:ou)?rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)?(?![a-z])\.?\s*(?:and\s+|,\s*)?/;
const seconds = { h: 3600, m: 60, s: 1 };
type Unit = keyof typeof seconds;

/**
 * Reads a length of time however it's written: "20 min", "1 h 30", "1:30", or "20" on its own for
 * minutes. Gives back seconds, or null when it isn't one.
 */
export function readTime(text: string): number | null {
  let rest = text.trim().toLowerCase().replace(/^(?:~|about|around|approx(?:imately)?\.?)\s*/, '');
  if (!rest) return null;
  const clock = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(rest);
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] ?? 0);
  let total = 0;
  // A number on its own means whatever comes next down: 1 h 30 is thirty minutes.
  let unit: Unit | null = 'm';
  while (rest) {
    const found: RegExpExecArray | null = parts.exec(rest);
    const written = found?.[2]?.[0] as Unit | undefined;
    unit = written ?? unit;
    if (!found || !unit) return null;
    total += Number(found[1]) * seconds[unit];
    unit = unit === 'h' ? 'm' : unit === 'm' ? 's' : null;
    rest = rest.slice(found[0].length);
  }
  return total;
}

/** Such as 1 h 30 min. */
export function timeText(time: number): string {
  const whole = Math.round(time);
  const amounts = [
    [Math.floor(whole / 3600), 'h'],
    [Math.floor((whole % 3600) / 60), 'min'],
    [whole % 60, 'sec'],
  ] as const;
  return amounts.flatMap(([amount, unit]) => (amount > 0 ? [`${amount} ${unit}`] : [])).join(' ') || '0 min';
}

/** Adds up the times that can be read. Null when there aren't any. */
export function addTimes(texts: string[]): number | null {
  const times = texts.map(readTime).filter((time) => time !== null);
  return times.length > 0 ? times.reduce((total, time) => total + time) : null;
}

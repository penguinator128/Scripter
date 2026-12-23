/**
 * How far a word is from what was typed. Swapped letters and a missing double letter are the usual
 * slips, so they count for less, and the first letter is nearly always right.
 */
function distance(typed: string, word: string): number {
  const rows: number[][] = [Array.from({ length: word.length + 1 }, (_, column) => column)];
  for (let row = 1; row <= typed.length; row++) {
    const costs = [row];
    for (let column = 1; column <= word.length; column++) {
      const [mine, theirs] = [typed[row - 1], word[column - 1]];
      const isDouble = theirs === word[column - 2] || mine === typed[row - 2];
      const options = [
        rows[row - 1]![column - 1]! + (mine === theirs ? 0 : 1),
        rows[row - 1]![column]! + (isDouble ? 0.5 : 1),
        costs[column - 1]! + (isDouble ? 0.5 : 1),
      ];
      const isSwapped = row > 1 && column > 1 && mine === word[column - 2] && typed[row - 2] === theirs;
      if (isSwapped) options.push(rows[row - 2]![column - 2]! + 0.5);
      costs.push(Math.min(...options));
    }
    rows.push(costs);
  }
  return rows[typed.length]![word.length]! + (typed[0] === word[0] ? 0 : 0.5);
}

/** Puts the likeliest corrections first. Ones that are as likely as each other stay in order. */
export function closestFirst(typed: string, words: string[]): string[] {
  const start = typed.toLowerCase();
  const scores = new Map(words.map((word) => [word, distance(start, word.toLowerCase())]));
  return [...words].sort((one, other) => scores.get(one)! - scores.get(other)!);
}

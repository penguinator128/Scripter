/** "1 scene" or "2 scenes". */
export const formatCount = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-AU')} ${count === 1 ? one : many}`;

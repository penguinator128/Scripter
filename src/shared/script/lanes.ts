/**
 * Puts things that cover the same part of the script side by side, using as few lanes as it can.
 * 0 is the lane nearest the words, and `lanes` is how many there are where each one is.
 */
export function giveLanes(places: { from: number; to: number }[]): { lane: number; lanes: number }[] {
  const order = places.map((_place, index) => index).sort((a, b) => places[a]!.from - places[b]!.from || places[b]!.to - places[a]!.to);
  const given: { lane: number; lanes: number }[] = [];
  let group: number[] = [];
  let ends: number[] = [];
  const finish = () => {
    for (const index of group) given[index]!.lanes = ends.length;
    [group, ends] = [[], []];
  };
  for (const index of order) {
    const { from, to } = places[index]!;
    if (ends.every((end) => end <= from)) finish();
    const free = ends.findIndex((end) => end <= from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    group.push(index);
    given[index] = { lane, lanes: 0 };
  }
  finish();
  return given;
}

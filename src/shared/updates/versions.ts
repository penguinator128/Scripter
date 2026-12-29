const numbersIn = (version: string): number[] | null => {
  const match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(version.trim());
  return match && match.slice(1).map(Number);
};

/** Whether one version came after another. 0.3.10 is newer than 0.3.9. */
export function isNewer(version: string, than: string): boolean {
  const [one, other] = [numbersIn(version), numbersIn(than)];
  if (!one || !other) return false;
  const first = one.findIndex((number, index) => number !== other[index]);
  return first >= 0 && one[first]! > other[first]!;
}

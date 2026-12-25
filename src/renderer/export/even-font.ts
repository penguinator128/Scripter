/**
 * A PDF only holds the letters it uses, and it can only point at ones that start at an even place in
 * the font. Some of Inter's don't, and they'd be missing from the page. This makes sure that they all do.
 */
export function evenOut(file: Uint8Array): Uint8Array {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const tables = new Map<string, { record: number; start: number; length: number }>();
  for (let index = 0; index < view.getUint16(4); index++) {
    const record = 12 + index * 16;
    const name = String.fromCharCode(...file.subarray(record, record + 4));
    tables.set(name, { record, start: view.getUint32(record + 8), length: view.getUint32(record + 12) });
  }
  const [head, places, shapes] = [tables.get('head'), tables.get('loca'), tables.get('glyf')];
  // Fonts that keep places in the shorter way already have even ones.
  if (!head || !places || !shapes || view.getInt16(head.start + 50) === 0) return file;

  const starts = Array.from({ length: places.length / 4 }, (_, index) => view.getUint32(places.start + index * 4));
  const even = new Uint8Array(file.length + shapes.length + starts.length);
  even.set(file);
  const changes = new DataView(even.buffer);
  // The shapes go again at the end, further apart, and the font's told that's where they are.
  let length = 0;
  starts.forEach((start, index) => {
    const shape = file.subarray(shapes.start + start, shapes.start + (starts[index + 1] ?? start));
    changes.setUint32(places.start + index * 4, length);
    even.set(shape, file.length + length);
    length += shape.length + (shape.length % 2);
  });
  changes.setUint32(shapes.record + 8, file.length);
  changes.setUint32(shapes.record + 12, length);
  return even.subarray(0, file.length + length);
}

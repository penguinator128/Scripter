// Draws the website's icons from build/icon.svg. If you change that, run: node scripts/draw-icons.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const icon = await readFile('build/icon.svg', 'utf8');
/** Shows part of the drawing, with a few things in it changed. */
const drawing = (view, ...changes) =>
  [[/viewBox=".*?"/, `viewBox="${view}"`], ...changes].reduce((svg, [from, to]) => {
    const changed = svg.replace(from, to);
    if (changed === svg) throw new Error(`${from} isn’t in the icon any more`);
    return changed;
  }, icon);
// Phones and tablets cut out a shape of their own, so the background and the page go past the edges.
const whole = [
  [' clip-path="url(#tile)"', ''],
  [/<rect x="100" y="100" width="824" height="824" fill/, '<rect x="-500" y="-500" width="2000" height="2000" fill'],
  ['width="500" height="760"', 'width="500" height="1200"'],
];

async function draw(name, size, svg) {
  // Drawn bigger first, so its edges come out smooth.
  const large = createCanvas(size * 4, size * 4);
  large.getContext('2d').drawImage(await loadImage(Buffer.from(svg)), 0, 0, size * 4, size * 4);
  const canvas = createCanvas(size, size);
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(large, 0, 0, size, size);
  await writeFile(`src/website/public/${name}.png`, await canvas.encode('png'));
}

// Without the empty margin a Mac needs round it.
await draw('icon-192', 192, drawing('100 100 824 824'));
await draw('icon-512', 512, drawing('100 100 824 824'));
await draw('apple-touch-icon', 180, drawing('100 100 824 824', ...whole));
// Some phones cut quite a lot off this one, so there's more room round the page.
await draw('icon-whole', 512, drawing('-20 0 1064 1064', ...whole));

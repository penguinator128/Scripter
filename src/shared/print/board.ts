import { formatCount } from '../count';
import { mix } from '../appearance';
import { cardHeight, type Face, faceOf, type Known, rowsOn } from '../board/faces';
import { type Box, crossingsIn, drawRoute, headAt, middleOf, overlaps, type Route, routeLinks } from '../board/routes';
import { shapeOf, shapePath } from '../board/shapes';
import { type Board, type BoardFrame, type BoardNode, nodeWidth } from '../script/board';
import { labelShades } from '../script/label-colours';
import { type Storyline, storylineName } from '../script/plan';
import type { LabelColour } from '../script/schema';
import { drawCards } from './blocks';
import { body, hairline, ink, margin, type Measure, Printer, type PrintTools, quiet, small, wrapText } from './printer';
import type { Sheets, Size } from './sheet';
import { sideways } from './shots';

// A node board on white paper. A big one goes over several pages that fit together, and no card is
// ever cut in half: every one is whole on one of them.

export const boardSizes = { auto: 'Whichever’s easy to read', one: 'All on one page', many: 'Big, over more pages' } as const;
export type BoardSize = keyof typeof boardSizes;

export interface BoardChoices {
  size: BoardSize;
  /** Anything with more to say than fits on its card is written out in full afterwards. */
  hasFullText: boolean;
}

export interface BoardSource {
  film: string;
  /** With every scene and beat that turns up on it by itself. */
  board: Board;
  known: Known;
  storylines: Storyline[];
}

interface Card {
  node: BoardNode;
  face: Face;
  box: Box;
  title: string[];
  text: string[];
  /** Some of its words didn't fit. */
  isShort: boolean;
}

/** How big a board can be drawn: the same as on screen, for its words to be about 9 points. */
const most = 0.75;
/** How small it can be on one page before it's better over a few, and how small it can be on those. */
const least = 0.52;
const leastOfMany = 0.6;
const around = 14;
/** From the top of a page down to the board. */
const above = 46;
const lineColour = '#8b8e94';
const edgeColour = '#a5a8ae';

const inkOf = (colour: LabelColour | null | undefined, usual = lineColour) => (colour ? labelShades[colour] : usual);

/** Rows of words for a card, with an ellipsis on the last one if there are more. */
function fitRows(text: string, room: number, count: number, measure: Measure, isBold: boolean): { rows: string[]; isShort: boolean } {
  if (!text) return { rows: [], isShort: false };
  const rows = wrapText(text, room, 12, measure, isBold);
  if (rows.length <= count) return { rows, isShort: false };
  let last = rows[count - 1] ?? '';
  while (last && measure(`${last}…`, isBold) * 12 > room) last = last.slice(0, -1);
  return { rows: [...rows.slice(0, count - 1), `${last.trimEnd()}…`], isShort: true };
}

const sidePadding = 10;
const portraitSize = 34;
const leastPicture = 48;
const hasPortrait = ({ isPerson, picture }: Face) => isPerson && picture !== '';

function layCard(node: BoardNode, face: Face, { measure }: PrintTools): Card {
  const room = nodeWidth - sidePadding * 2 - (hasPortrait(face) ? portraitSize + 8 : 0);
  const usual = rowsOn(face);
  const height = cardHeight(face);
  // A picture gives up some of its space, so more of the words fit than on screen.
  const most = Math.floor((height - 42 - (face.picture && !face.isPerson ? leastPicture : 0)) / 16);
  const title = fitRows(face.title, room, Math.max(usual.title, Math.min(most, 3)), measure, true);
  const text = fitRows(face.text, room, Math.max(usual.text, most - title.rows.length), measure, false);
  return {
    node, face, box: { x: node.x, y: node.y, width: nodeWidth, height },
    title: title.rows, text: text.rows, isShort: title.isShort || text.isShort,
  };
}

/** Where an area's name goes: inside the top corner of a rectangle, or above any other shape. */
function namePlace(area: BoardFrame, width: number): Box {
  const height = 18;
  if (shapeOf(area) === 'rectangle') return { x: area.x + 12, y: area.y + 8, width, height };
  const top = shapeOf(area) === 'drawn' ? area.points!.reduce((highest, point) => (point.y < highest.y ? point : highest)).x : 0.5;
  return { x: area.x + top * area.width - width / 2, y: area.y - 26, width, height };
}

const isInside = (box: Box, view: Box) =>
  box.x >= view.x && box.y >= view.y && box.x + box.width <= view.x + view.width && box.y + box.height <= view.y + view.height;

/** The smallest box with all of these in it. */
function boundsOf(boxes: Box[]): Box {
  const [x, y] = [Math.min(...boxes.map((one) => one.x)), Math.min(...boxes.map((one) => one.y))];
  return { x, y, width: Math.max(...boxes.map((one) => one.x + one.width)) - x, height: Math.max(...boxes.map((one) => one.y + one.height)) - y };
}

/**
 * Where each page starts, going one way. A card that would be cut by the end of one page is whole on
 * the next, so that starts a little further back.
 */
export function pageStarts(cards: { from: number; to: number }[], from: number, to: number, room: number): number[] {
  const starts = [from];
  for (let start = from; start + room < to; ) {
    const end = start + room;
    const cut = cards.filter((card) => card.from > start && card.from < end && card.to > end).map((card) => card.from - around);
    start = Math.max(Math.min(end, ...cut), start + room / 2);
    starts.push(start);
  }
  return starts;
}

interface Tile {
  /** What part of the board it shows, and the part that no other page is for. */
  view: Box;
  own: Box;
  column: number;
  row: number;
}

const touches = ({ points }: Route, area: Box) =>
  points.slice(1).some((to, index) => {
    const from = points[index]!;
    const stretch = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
    return stretch.x <= area.x + area.width && area.x <= stretch.x + stretch.width && stretch.y <= area.y + area.height && area.y <= stretch.y + stretch.height;
  });

/** The pages it takes to show everything at one size, leaving out any that'd be empty. */
function tilesFor(cards: Card[], areas: Box[], names: Box[], routes: Route[], whole: Box, room: Size): Tile[] {
  const [right, bottom] = [whole.x + whole.width, whole.y + whole.height];
  const lefts = pageStarts(cards.map(({ box }) => ({ from: box.x, to: box.x + box.width })), whole.x, right, room.width);
  const tops = pageStarts(cards.map(({ box }) => ({ from: box.y, to: box.y + box.height })), whole.y, bottom, room.height);
  const tiles = tops.flatMap((y, row) =>
    lefts.map((x, column): Tile => ({
      row, column, view: { x, y, ...room }, own: { x, y, width: (lefts[column + 1] ?? right) - x, height: (tops[row + 1] ?? bottom) - y },
    })),
  );
  const startsIn = (box: Box, { x, y, width, height }: Box) => box.x >= x && box.x < x + width && box.y >= y && box.y < y + height;
  const used = tiles.filter(
    ({ own }) =>
      cards.some(({ box }) => startsIn(box, own)) || names.some((name) => startsIn(name, own)) ||
      areas.some((area) => overlaps(area, own)) || routes.some((route) => touches(route, own)),
  );
  return used.length > 0 ? used : tiles;
}

export function printBoard({ film, board, known, storylines }: BoardSource, { size, hasFullText }: BoardChoices, paper: Size, tools: PrintTools): Sheets {
  const cards = board.nodes.flatMap((node) => {
    const face = faceOf(node, known);
    return face ? [layCard(node, face, tools)] : [];
  });
  const boxes = new Map(cards.map(({ node, box }) => [node.id, box]));
  const links = board.links.filter(({ from, to }) => boxes.has(from) && boxes.has(to));
  const routes = routeLinks(boxes, links);
  const areas = board.frames.toSorted((one, two) => two.width * two.height - one.width * one.height);
  const nameWidth = (name: string, points = 14) => tools.measure(name, true) * points;
  const names = areas.map((area) => {
    // It's never wider than a rectangle it's inside.
    const room = shapeOf(area) === 'rectangle' ? area.width - 24 : Infinity;
    return namePlace(area, Math.min(room, nameWidth(area.name)));
  });
  const lines = storylines.filter(({ id }) => cards.some(({ face }) => face.storylines.includes(id)));
  const name = board.name.trim() || 'Node Board';

  const everything = [
    ...boxes.values(), ...areas, ...names.filter((_box, index) => areas[index]!.name),
    ...routes.flatMap(({ points }) => points.map((point) => ({ ...point, width: 0, height: 0 }))),
  ];
  const content = everything.length > 0 ? boundsOf(everything) : { x: 0, y: 0, width: 0, height: 0 };
  const whole = { x: content.x - around, y: content.y - around, width: content.width + around * 2, height: content.height + around * 2 };

  const roomOn = (page: Size): Size => ({ width: page.width - margin * 2, height: page.height - margin * 2 - 18 - above - (lines.length > 0 ? 18 : 0) });
  /** Everything on one page, whichever way up that's bigger. */
  const single = [paper, sideways(paper)]
    .map((page) => ({ page, scale: Math.min(most, roomOn(page).width / whole.width, roomOn(page).height / whole.height) }))
    .reduce((best, one) => (one.scale > best.scale + 0.001 ? one : best));
  const isOnOne = size === 'one' || single.scale >= (size === 'many' ? most : least);
  /** Over as few as it takes to be easy to read, whichever way up that is. */
  const overSeveral = () =>
    (size === 'many' ? [most] : [most, 0.7, 0.65, leastOfMany])
      .flatMap((scale) => [paper, sideways(paper)].map((page) => ({ page, scale })))
      .map(({ page, scale }) => {
        const room = roomOn(page);
        return { page, scale, tiles: tilesFor(cards, areas, names, routes, whole, { width: room.width / scale, height: room.height / scale }) };
      })
      .reduce((best, one) => (one.tiles.length < best.tiles.length ? one : best));
  const { page, scale, tiles } = isOnOne ? { ...single, tiles: [] as Tile[] } : overSeveral();
  const room = roomOn(page);
  if (tiles.length === 0) {
    // On a page by itself, it goes in the middle.
    const spare = room.width / scale - whole.width;
    const view = { x: whole.x - spare / 2, y: whole.y, width: room.width / scale, height: room.height / scale };
    tiles.push({ view, own: view, column: 0, row: 0 });
  }

  const printer = new Printer(name, page, tools);
  const crossings = crossingsIn(routes);
  const pageOf = (tile: Tile | undefined) => (tile ? tiles.indexOf(tile) + 1 : 0);
  tiles.forEach((tile, index) => {
    if (index > 0) printer.newPage();
    else {
      printer.write(printer.shorten(name, printer.room - 80, 18, true), margin, margin, { size: 18, isBold: true });
      printer.write([film, formatCount(cards.length, 'card')].join(' · '), margin, margin + 23, { size: body + 0.5, colour: quiet });
    }
    const { view } = tile;
    const window = { x: margin, y: margin + above, ...room };
    /** From the board to the paper. */
    const at = (x: number, y: number) => ({ x: window.x + (x - view.x) * scale, y: window.y + (y - view.y) * scale });
    const { paths, images } = printer.sheet;
    const words = (text: string, x: number, y: number, points: number, style: { isBold?: boolean; colour?: string } = {}) => {
      const place = at(x, y);
      printer.write(text, place.x, place.y, { size: points * scale, ...style });
    };
    /** Draws something from the board, and only as much of it as is on this page. */
    const draw = (path: Omit<(typeof paths)[number], 'x' | 'y' | 'scale'>, x = 0, y = 0) => paths.push({ ...path, ...at(x, y), scale, within: window });

    areas.forEach((area, place) => {
      const colour = inkOf(area.colour);
      draw({ d: shapePath(area), fill: colour, opacity: 0.12 }, area.x, area.y);
      draw({ d: shapePath(area), stroke: mix(colour, '#ffffff', 0.8), line: 1.5 }, area.x, area.y);
      const box = names[place]!;
      if (!area.name) return;
      if (isInside(box, view)) words(printer.shorten(area.name, (box.width + 1) * scale, 14 * scale, true), box.x, box.y, 14, { isBold: true });
      else if (shapeOf(area) === 'rectangle' && overlaps(area, view)) {
        // It started on another page, so it says which one it is again.
        const again = { ...box, x: Math.max(area.x, view.x) + 12, y: Math.max(area.y, view.y) + 8, width: box.width + 80 };
        const isClear = isInside(again, view) && isInside(again, area) && !cards.some((card) => overlaps(card.box, again));
        if (isClear) words(`${area.name} (continued)`, again.x, again.y, 12, { colour: quiet });
      }
    });

    for (const { id, points } of routes) {
      const link = links.find((one) => one.id === id)!;
      const colour = inkOf(link.colour);
      draw({ d: drawRoute(points, crossings.filter(({ under }) => under === id)), stroke: colour, line: 1.5 });
      const heads = (link.direction === 'none' ? '' : headAt(points)) + (link.direction === 'both' ? headAt(points, true) : '');
      if (heads) draw({ d: heads, fill: colour });
    }
    // Their words go on top of every line.
    for (const { id, points } of routes) {
      const { label } = links.find((one) => one.id === id)!;
      if (!label) continue;
      const width = tools.measure(label) * 12;
      const middle = middleOf(points);
      const box = { x: middle.x - width / 2, y: middle.y - 8, width, height: 16 };
      if (!isInside(box, view)) continue;
      draw({ d: `M-4 0H${width + 4}V16H-4Z`, fill: '#ffffff' }, box.x, box.y);
      words(label, box.x, box.y + 1.5, 12);
    }

    for (const card of cards) {
      const { node, face, box, title, text } = card;
      if (!overlaps(box, view)) continue;
      const { width, height } = box;
      if (!isInside(box, view)) {
        // It's whole on another page. This only shows where it is.
        const home = tiles.find((other) => other !== tile && isInside(box, other.view));
        draw({ d: roundBox(width, height, 6), fill: '#ffffff', stroke: hairline, line: 1.2, dashes: [5, 4] }, box.x, box.y);
        const label = `Page ${pageOf(home)}`;
        const seen = { from: Math.max(box.x, view.x), to: Math.min(box.x + width, view.x + view.width) };
        const [wide, y] = [tools.measure(label) * 11, Math.max(box.y, view.y) + 6];
        if (home && seen.to - seen.from > wide + 12 && y + 16 < Math.min(box.y + height, view.y + view.height)) {
          words(label, (seen.from + seen.to - wide) / 2, y, 11, { colour: quiet });
        }
        continue;
      }
      const { kind } = node;
      const colour = inkOf(face.colour, '');
      const corner = kind === 'idea' ? 14 : 6;
      const paper = kind === 'note' ? mix(colour || lineColour, '#ffffff', 0.12) : '#ffffff';
      draw({ d: roundBox(width, height, corner), fill: paper }, box.x, box.y);
      if (kind === 'beat') draw({ d: `M4 0V${height}H6A6 6 0 0 1 0 ${height - 6}V6A6 6 0 0 1 6 0Z`, fill: colour || lineColour }, box.x, box.y);
      else if (colour && kind === 'idea') draw({ d: `M12 0H${width - 12}V3H12Z`, fill: colour }, box.x, box.y);
      else if (colour) draw({ d: `M0 6A6 6 0 0 1 6 0H${width - 6}A6 6 0 0 1 ${width} 6V4H0Z`, fill: colour }, box.x, box.y);
      draw({ d: roundBox(width, height, corner), stroke: edgeColour, ...(kind === 'idea' && { dashes: [4, 3] }) }, box.x, box.y);

      const detailWidth = tools.measure(face.detail) * 10;
      words(printer.shorten(face.label, (width - sidePadding * 2 - (detailWidth ? detailWidth + 6 : 0)) * scale, 10 * scale), box.x + sidePadding, box.y + 8, 10, { colour: quiet });
      words(face.detail, box.x + width - sidePadding - detailWidth, box.y + 8, 10, { colour: quiet });

      const rows = [...title.map((row) => ({ row, isBold: true })), ...text.map((row) => ({ row, isBold: false }))];
      const gap = title.length > 0 && text.length > 0 ? 2 : 0;
      let [left, top] = [box.x + sidePadding, box.y + 25];
      if (face.picture && !face.isPerson) {
        const tall = height - 26 - (rows.length > 0 ? rows.length * 16 + gap + 17 : 9);
        const space = { ...at(box.x + 1, box.y + 26), width: (width - 2) * scale, height: tall * scale };
        const shape = tools.sizeOf(face.picture);
        if (shape && tall > 0) images.push({ ...coverOr(kind === 'image' ? 'whole' : 'cover', shape, space), data: face.picture, within: space });
        top = box.y + 26 + tall + 4;
      } else if (hasPortrait(face)) {
        const space = { ...at(left, top), width: portraitSize * scale, height: portraitSize * scale };
        const shape = tools.sizeOf(face.picture);
        if (shape) images.push({ ...coverOr('cover', shape, space), data: face.picture, within: space });
        left += portraitSize + 8;
        top += Math.max(0, (portraitSize - rows.length * 16 - gap) / 2);
      }
      rows.forEach(({ row, isBold }, line) => {
        const y = top + line * 16 + (isBold ? 0 : gap) + 1.5;
        words(row, left, y, 12, isBold ? { isBold } : { colour: kind === 'note' ? ink : '#55565b' });
      });

      storylines.filter(({ id }) => face.storylines.includes(id)).forEach((one, place) =>
        draw({ d: roundBox(26, 4, 2), fill: inkOf(one.colour) }, box.x + sidePadding + place * 30, box.y + height - 9),
      );
    }

    if (tiles.length > 1) {
      printer.sheet.boxes.push({ ...window, stroke: hairline, line: 0.6 });
      drawPlaces(printer, tiles, tile);
      const next = (across: number, down: number) => pageOf(tiles.find(({ row, column }) => row === tile.row + down && column === tile.column + across));
      const style = { size: small, colour: quiet };
      const [middleX, middleY] = [window.x + window.width / 2, window.y + window.height / 2 - small];
      const say = (number: number, text: string, place: (width: number) => [x: number, y: number]) => {
        if (number > 0) printer.write(text, ...place(printer.widthOf(text, style)), style);
      };
      say(next(-1, 0), `‹ ${next(-1, 0)}`, (width) => [window.x - width - 6, middleY]);
      say(next(1, 0), `${next(1, 0)} ›`, () => [window.x + window.width + 6, middleY]);
      say(next(0, -1), `Page ${next(0, -1)} is above`, (width) => [middleX - width / 2, window.y - 12]);
      say(next(0, 1), `Page ${next(0, 1)} is below`, (width) => [middleX - width / 2, window.y + window.height + 3]);
    }
    if (lines.length > 0) drawStorylines(printer, lines, storylines, window.y + window.height + (tiles.length > 1 ? 16 : 8));
  });

  const long = hasFullText ? cards.filter(({ isShort }) => isShort) : [];
  if (long.length > 0) {
    printer.newPage();
    printer.write('In Full', margin, printer.y, { size: 13, isBold: true });
    printer.write('Everything that was too long for its card.', margin, printer.y + 19, { colour: quiet });
    printer.y += 40;
    const inOrder = long.toSorted((one, two) => one.box.y - two.box.y || one.box.x - two.box.x);
    drawCards(printer, { kind: 'cards', cards: inOrder.map(({ face: { title, text, label } }) => ({ title, text, under: [label] })) });
  }
  return { paper: page, sheets: printer.finish(`${film} · ${name}`) };
}

const roundBox = (width: number, height: number, corner: number) =>
  `M${corner} 0H${width - corner}A${corner} ${corner} 0 0 1 ${width} ${corner}V${height - corner}A${corner} ${corner} 0 0 1 ${width - corner} ${height}` +
  `H${corner}A${corner} ${corner} 0 0 1 0 ${height - corner}V${corner}A${corner} ${corner} 0 0 1 ${corner} 0Z`;

/** Fills a space with a picture, or shows all of it. Either way it keeps its shape, and it's in the middle. */
function coverOr(how: 'cover' | 'whole', shape: Size, space: Box): Box {
  const scales = [space.width / shape.width, space.height / shape.height];
  const scale = how === 'cover' ? Math.max(...scales) : Math.min(...scales);
  const [width, height] = [shape.width * scale, shape.height * scale];
  return { x: space.x + (space.width - width) / 2, y: space.y + (space.height - height) / 2, width, height };
}

/** A tiny map of how the pages go together, with this one filled in. */
function drawPlaces(printer: Printer, tiles: Tile[], now: Tile): void {
  const isWide = printer.paper.width > printer.paper.height;
  const [columns, rows] = [Math.max(...tiles.map(({ column }) => column)) + 1, Math.max(...tiles.map(({ row }) => row)) + 1];
  const unit = Math.min(9, 60 / columns, 24 / (rows * (isWide ? 0.7 : 1.4)));
  const size = { width: unit, height: unit * (isWide ? 0.7 : 1.4) };
  const left = margin + printer.room - columns * (size.width + 1.5);
  for (const tile of tiles) {
    printer.sheet.boxes.push({
      x: left + tile.column * (size.width + 1.5), y: margin + 17 + tile.row * (size.height + 1.5), ...size, ...(tile === now && { fill: '#6b6e74' }), stroke: '#6b6e74', line: 0.5,
    });
  }
}

/** Which colour is which storyline. */
function drawStorylines(printer: Printer, lines: Storyline[], all: Storyline[], top: number): void {
  let x = margin;
  for (const line of lines) {
    const name = storylineName(line, all.indexOf(line));
    const width = printer.widthOf(name, { size: small + 0.5 });
    if (x + 22 + width > margin + printer.room) break;
    printer.sheet.paths.push({ d: roundBox(14, 3, 1.5), x, y: top + 3.6, fill: inkOf(line.colour) });
    printer.write(name, x + 18, top, { size: small + 0.5, colour: '#444444' });
    x += width + 32;
  }
}

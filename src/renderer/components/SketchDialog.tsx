import { type CSSProperties, type PointerEvent, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { readFrame, usualFrame } from '../../shared/script/shot-list';
import type { App } from '../app';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { fillIn, shotNow } from '../shots';
import { useStore } from '../store';
import { canvasOf, keepCanvas } from '../title-art';
import { tip } from './controls';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { FrameShape } from './shot-parts';

/** How many dots there are along the longer side of a sketch. */
const longest = 1280;
const pens = { Fine: 3, Medium: 7, Thick: 16, Marker: 40 };
const paper = '#ffffff';
const colours = {
  Black: '#1b1c1e',
  Grey: '#8a8d93',
  White: paper,
  Red: '#cb4f47',
  Orange: '#d9782f',
  Yellow: '#ecc53c',
  Green: '#3d9657',
  Blue: '#3f7fd6',
  Brown: '#8a5a3b',
};

/** Measured from the middle of the frame, so changing its shape never moves what you've drawn. */
interface Point {
  x: number;
  y: number;
  width: number;
}
interface Line {
  /** Null rubs things out. */
  colour: string | null;
  points: Point[];
}
type Step = Line | 'clear';

/** A simple pad to draw a shot on. What you draw is kept as the shot's storyboard picture. */
export function SketchDialog({ app, session, id, onClose }: { app: App; session: Session; id: string; onClose: () => void }) {
  const [{ frame, number }] = useState(() => {
    const shot = shotNow(session, id);
    return { frame: shot?.cells.frame ?? '', number: shot?.number ?? '' };
  });
  const { frameShape } = useStore(session.editor.snapshot).settings;
  const shape = readFrame(frameShape) ?? readFrame(usualFrame)!;
  const [colour, setColour] = useState(colours.Black);
  const [width, setWidth] = useState(pens.Medium);
  const [isErasing, setErasing] = useState(false);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  // Rubbing out what you've drawn on a photo shows the photo again. On a drawing, it leaves blank paper.
  const isPhoto = frame.endsWith('.jpg');

  const view = useRef<HTMLCanvasElement>(null);
  const [ink] = useState(() => canvasOf(1, 1));
  const steps = useRef<{ done: Step[]; undone: Step[] }>({ done: [], undone: [] });
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const drawing = useRef<{ line: Line; pointer: number; isPen: boolean; drawn: number } | null>(null);
  const hasPen = useRef(false);

  useEffect(() => {
    if (!frame) return;
    let isHere = true;
    const image = new Image();
    image.src = pictureUrl(frame);
    image.decode().then(
      () => isHere && setBase(image),
      () => {},
    );
    return () => void (isHere = false);
  }, [frame]);

  /** Puts the paper, the picture and the ink together. */
  const show = useCallback(() => {
    const canvas = view.current!;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = paper;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    if (base) {
      const scale = Math.min(canvas.width / base.naturalWidth, canvas.height / base.naturalHeight);
      const [across, down] = [base.naturalWidth * scale, base.naturalHeight * scale];
      pen.drawImage(base, (canvas.width - across) / 2, (canvas.height - down) / 2, across, down);
    }
    pen.drawImage(ink.canvas, 0, 0);
  }, [base, ink]);

  const redraw = useCallback(() => {
    wipe(ink, null);
    for (const step of steps.current.done) {
      if (step === 'clear') wipe(ink, isPhoto ? null : paper);
      else drawLine(ink.pen, step, isPhoto, 0, true);
    }
    show();
  }, [ink, isPhoto, show]);

  useLayoutEffect(() => {
    const [across, down] = shape >= 1 ? [longest, longest / shape] : [longest * shape, longest];
    for (const canvas of [view.current!, ink.canvas]) {
      canvas.width = Math.round(across);
      canvas.height = Math.round(down);
    }
    ink.pen.translate(ink.canvas.width / 2, ink.canvas.height / 2);
    redraw();
  }, [shape, ink, redraw]);

  const undo = useCallback(() => {
    const step = steps.current.done.pop();
    if (!step) return;
    steps.current.undone.push(step);
    redraw();
    refresh();
  }, [redraw]);
  const redo = useCallback(() => {
    const step = steps.current.undone.pop();
    if (!step) return;
    steps.current.done.push(step);
    redraw();
    refresh();
  }, [redraw]);
  const add = (step: Step) => {
    steps.current.done.push(step);
    steps.current.undone = [];
    refresh();
  };
  useEffect(() => {
    app.sketchPad = { undo, redo };
    return () => void (app.sketchPad = null);
  }, [app, undo, redo]);

  useEffect(() => {
    // An iPad is always ready to turn what a Pencil writes into typing, and would miss quick strokes while it makes up its mind.
    const isDrawing = (event: Event) => event.preventDefault();
    const canvas = view.current!;
    canvas.addEventListener('touchmove', isDrawing, { passive: false });
    return () => canvas.removeEventListener('touchmove', isDrawing);
  }, []);

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    const { pointerId, pointerType, button, isPrimary, currentTarget } = event;
    const isPen = pointerType === 'pen';
    if (!isPrimary || (button !== 0 && button !== 5)) return;
    if (drawing.current) {
      if (!isPen || drawing.current.isPen) return;
      // Your hand touched the screen just before the pen did, so that wasn't meant to be a line.
      drawing.current = null;
      redraw();
    }
    hasPen.current ||= isPen;
    // Once there's a pen, a finger is most likely your hand resting on the screen.
    if (hasPen.current && pointerType === 'touch') return;
    event.preventDefault();
    currentTarget.setPointerCapture(pointerId);
    // Turning some pens over rubs out.
    const line: Line = { colour: isErasing || button === 5 ? null : colour, points: [] };
    drawing.current = { line, pointer: pointerId, isPen, drawn: 0 };
    draw(event);
  };
  const draw = (event: PointerEvent<HTMLCanvasElement>, isLast = false) => {
    const now = drawing.current;
    if (now?.pointer !== event.pointerId) return;
    const { left, top, width: across } = view.current!.getBoundingClientRect();
    const { width: dots, height } = view.current!;
    const scale = dots / across;
    const missed = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const { clientX, clientY, pressure, pointerType } of missed.length > 0 ? missed : [event]) {
      const x = (clientX - left) * scale - dots / 2;
      const y = (clientY - top) * scale - height / 2;
      const before = now.line.points.at(-1);
      if (before && Math.hypot(before.x - x, before.y - y) < 1) continue;
      const press = pointerType === 'pen' && pressure > 0 ? 0.35 + pressure * 1.3 : 1;
      now.line.points.push({ x, y, width: (now.line.colour === null ? width * 3 : width) * press });
    }
    drawLine(ink.pen, now.line, isPhoto, now.drawn, isLast);
    now.drawn = now.line.points.length;
    show();
  };
  const stop = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current?.pointer !== event.pointerId) return;
    draw(event, true);
    add(drawing.current.line);
    drawing.current = null;
  };

  const { done, undone } = steps.current;
  const finish = () => {
    const drawn = done.length > 0 && keepCanvas(view.current!, isPhoto ? 'image/jpeg' : 'image/png');
    if (drawn) fillIn(session, id, 'frame', drawn);
    onClose();
  };

  return (
    // Escape keeps the drawing too, so it's never lost by accident.
    <Dialog title={`Sketch for Shot ${number}`} className="sketch" onClose={finish}>
      <div className="sketch-tools">
        <div className="segments">
          <button aria-pressed={!isErasing} onClick={() => setErasing(false)}>
            Pen
          </button>
          <button aria-pressed={isErasing} onClick={() => setErasing(true)}>
            Eraser
          </button>
        </div>
        <div className="swatches" role="group" aria-label="Thickness">
          {Object.entries(pens).map(([name, size]) => (
            <button key={name} className="tool pen-size" aria-label={name} data-tip={name} aria-pressed={size === width} onClick={() => setWidth(size)}>
              <span style={{ '--size': `${4 + Math.sqrt(size) * 1.9}px` } as CSSProperties} />
            </button>
          ))}
        </div>
        <div className="swatches" role="group" aria-label="Colour">
          {Object.entries(colours).map(([name, value]) => (
            <button
              key={name}
              className="swatch"
              aria-label={name}
              data-tip={name}
              aria-pressed={!isErasing && value === colour}
              style={{ '--label': value } as CSSProperties}
              onClick={() => {
                setColour(value);
                setErasing(false);
              }}
            />
          ))}
          <input
            type="color"
            className="colour-well"
            aria-label="Another colour"
            data-tip="Another colour"
            value={colour}
            onChange={({ target }) => {
              setColour(target.value);
              setErasing(false);
            }}
          />
        </div>
        <div className="sketch-steps">
          <button className="tool" aria-label="Undo" {...tip('Undo')} disabled={done.length === 0} onClick={undo}>
            <Icon name="undo" />
          </button>
          <button className="tool" aria-label="Redo" {...tip('Redo')} disabled={undone.length === 0} onClick={redo}>
            <Icon name="redo" />
          </button>
          <button
            disabled={done.length === 0 && (!base || isPhoto)}
            onClick={() => {
              add('clear');
              redraw();
            }}
          >
            Clear
          </button>
        </div>
        <FrameShape app={app} session={session} />
      </div>
      <div className="sketch-paper">
        <canvas
          ref={view}
          role="img"
          aria-label="Drawing"
          style={{ '--shape': shape } as CSSProperties}
          onPointerDown={start}
          onPointerMove={draw}
          onPointerUp={stop}
          onPointerCancel={stop}
        />
      </div>
      <footer>
        <button onClick={onClose}>Cancel</button>
        <button className="main" onClick={finish}>
          Done
        </button>
      </footer>
    </Dialog>
  );
}

function wipe({ canvas, pen }: ReturnType<typeof canvasOf>, colour: string | null): void {
  const { width, height } = canvas;
  pen.globalCompositeOperation = 'source-over';
  pen.clearRect(-width / 2, -height / 2, width, height);
  if (!colour) return;
  pen.fillStyle = colour;
  pen.fillRect(-width / 2, -height / 2, width, height);
}

/** Draws a line, curving gently through its points. `from` says how many of them are drawn already. */
function drawLine(pen: CanvasRenderingContext2D, { colour, points }: Line, isPhoto: boolean, from: number, isWhole: boolean): void {
  pen.globalCompositeOperation = colour === null && isPhoto ? 'destination-out' : 'source-over';
  pen.strokeStyle = colour ?? paper;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  const between = (one: Point, other: Point): [number, number] => [(one.x + other.x) / 2, (one.y + other.y) / 2];
  for (let index = from; index < points.length; index++) {
    const point = points[index]!;
    const before = points[index - 1] ?? point;
    pen.lineWidth = (before.width + point.width) / 2;
    pen.beginPath();
    pen.moveTo(...between(points[index - 2] ?? before, before));
    pen.quadraticCurveTo(before.x, before.y, ...between(before, point));
    pen.stroke();
  }
  const end = points.at(-1);
  if (!isWhole || !end) return;
  pen.lineWidth = end.width;
  pen.beginPath();
  pen.moveTo(...between(points.at(-2) ?? end, end));
  pen.lineTo(end.x, end.y);
  pen.stroke();
}

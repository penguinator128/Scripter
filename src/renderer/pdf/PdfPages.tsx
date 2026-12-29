import type { PDFDocumentProxy } from 'pdfjs-dist';
import { TextLayer } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { App } from '../app';
import { keepPlace, useScrollTogether } from '../scroll-together';
import { useStore } from '../store';
import { type OpenPdf, openPdf, whyNot } from './open-pdf';

interface Size {
  width: number;
  height: number;
}

/** The real pages of a PDF, to read beside your script. Words can be selected and copied, and nothing can be changed. */
export default function PdfPages({ app, bytes, name }: { app: App; bytes: Uint8Array; name: string }) {
  const { zoom, darkPage } = useStore(app.preferences);
  const [file, setFile] = useState<{ pdf: PDFDocumentProxy; sizes: Size[] } | null>(null);
  const [problem, setProblem] = useState('');
  const [room, setRoom] = useState(0);
  const desk = useRef<HTMLDivElement>(null);
  useScrollTogether(app, desk, file?.sizes.length ?? 0);

  useEffect(() => {
    let isWanted = true;
    let opened: OpenPdf | undefined;
    const open = async () => {
      opened = await openPdf(bytes);
      const { pdf } = opened;
      const pages = await Promise.all(Array.from({ length: pdf.numPages }, (_, index) => pdf.getPage(index + 1)));
      if (isWanted) setFile({ pdf, sizes: pages.map((page) => page.getViewport({ scale: 1 })) });
      else opened.close();
    };
    open().catch((error) => isWanted && setProblem(whyNot(error, name)));
    return () => {
      isWanted = false;
      opened?.close();
    };
  }, [bytes]);

  useLayoutEffect(() => {
    const measure = () => setRoom(desk.current?.clientWidth ?? 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(desk.current!);
    return () => observer.disconnect();
  }, []);

  // A point is a 72nd of an inch, and there are 96 of the screen's pixels in one.
  const widest = Math.max(1, ...(file?.sizes ?? []).map(({ width }) => width)) * (96 / 72);
  const scale = Math.max(0.25, Math.min(zoom, (room - 40) / widest)) * (96 / 72);
  const pages = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (pages.current) keepPlace(desk.current!, () => pages.current!.style.setProperty('--total-scale-factor', String(scale)));
  }, [file, scale]);
  return (
    <div className="desk reading" ref={desk} tabIndex={0} role="document" aria-label={name}>
      {problem ? <p className="quiet">{problem}</p> : !file && <p className="quiet">Opening the pages…</p>}
      {file && (
        <div ref={pages} className={darkPage ? 'pages pdf-pages dark' : 'pages pdf-pages'}>
          {file.sizes.map((size, index) => (
            <Page key={index} pdf={file.pdf} number={index + 1} size={size} scale={scale} />
          ))}
        </div>
      )}
    </div>
  );
}

const scaled = (length: number) => `calc(var(--total-scale-factor) * ${length}px)`;

/** One page. It's only drawn while it's on the screen, or about to be, so a long script stays light. */
function Page({ pdf, number, size, scale }: { pdf: PDFDocumentProxy; number: number; size: Size; scale: number }) {
  const element = useRef<HTMLElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [state, setState] = useState<'waiting' | 'drawn' | 'broken'>('waiting');

  useEffect(() => {
    // On a busy computer it can hear about several changes at once. The last one is how things are now.
    const near = new IntersectionObserver((changes) => setIsNear(changes.at(-1)!.isIntersecting), {
      root: element.current!.closest('.desk'),
      rootMargin: '100% 0px',
    });
    near.observe(element.current!);
    return () => near.disconnect();
  }, []);

  useEffect(() => {
    if (!isNear) return;
    let isWanted = true;
    let stop = () => {};
    const draw = async () => {
      const page = await pdf.getPage(number);
      if (!isWanted) return;
      // Drawn as sharp as the screen can show it, without using too much memory for a very big page.
      const most = Math.sqrt(16e6 / (size.width * size.height * scale * scale));
      const viewport = page.getViewport({ scale: scale * Math.min(devicePixelRatio, most) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const drawing = page.render({ canvas, viewport });
      stop = () => drawing.cancel();
      await drawing.promise;
      picture.current?.replaceChildren(canvas);
      setState('drawn');
    };
    const giveUp = (error: unknown) => {
      if (!isWanted) return;
      console.warn(`Page ${number} couldn't be drawn.`, error);
      setState('broken');
    };
    // While you're resizing, the last picture stretches until you stop.
    const timer = setTimeout(() => void draw().catch(giveUp), picture.current!.hasChildNodes() ? 120 : 0);
    return () => {
      isWanted = false;
      clearTimeout(timer);
      stop();
    };
  }, [isNear, pdf, number, size, scale]);

  // The words go over the picture, where they can be selected. They follow its size by themselves.
  useEffect(() => {
    if (!isNear) return;
    const container = words.current!;
    let layer: TextLayer | undefined;
    let isWanted = true;
    void pdf.getPage(number).then(async (page) => {
      const textContentSource = await page.getTextContent();
      if (!isWanted) return;
      layer = new TextLayer({ textContentSource, container, viewport: page.getViewport({ scale: 1 }) });
      await layer.render().catch(() => {});
    }, () => {});
    return () => {
      isWanted = false;
      layer?.cancel();
      container.replaceChildren();
      picture.current?.replaceChildren();
      setState('waiting');
    };
  }, [isNear, pdf, number]);

  return (
    <section ref={element} className="pdf-page" aria-label={`Page ${number}`} aria-busy={isNear && state === 'waiting'} style={{ width: scaled(size.width), height: scaled(size.height) }}>
      <div ref={picture} aria-hidden="true" />
      <div ref={words} className="pdf-words" />
      {state === 'broken' && <p className="quiet">This page couldn’t be drawn, but the rest of the file’s fine.</p>}
    </section>
  );
}

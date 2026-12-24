import type { Node } from 'prosemirror-model';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { papers } from '../../shared/script/layout';
import { titleSheet } from '../../shared/script/sheets';
import { settingsOf } from '../../shared/script/schema';
import { hasTitlePage } from '../../shared/script/title-page';
import type { App } from '../app';
import { ScriptReader } from '../editor/script-reader';
import { useScrollTogether } from '../scroll-together';
import { useStore } from '../store';
import { pagesClass, sizePages } from './Desk';
import { SheetView } from './SheetView';

/** A script to read, looking the way yours does. It gets smaller if there isn't room for a whole page. */
export function ReadingPage({ app, doc, label }: { app: App; doc: Node; label: string }) {
  const { pageView, darkPage, zoom } = useStore(app.preferences);
  const { paper: size, boldHeadings, titlePage } = settingsOf(doc);
  const paper = papers[size];
  const desk = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const reader = useMemo(() => new ScriptReader(doc, label), []);
  const [pages, setPages] = useState(reader.layout.pageCount);
  useScrollTogether(app, desk, pages + (pageView && hasTitlePage(titlePage) ? 1 : 0));

  useLayoutEffect(() => {
    page.current!.append(reader.view.dom);
    const measure = () => setRoom(desk.current!.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(desk.current!);
    return () => {
      observer.disconnect();
      reader.close();
    };
  }, [reader]);
  useEffect(() => {
    reader.show(doc);
    setPages(reader.layout.pageCount);
  }, [reader, doc]);

  useLayoutEffect(() => {
    const widest = (room - 40) / ((paper.width * 4) / 3);
    sizePages(page.current!.parentElement!, paper, Math.max(0.25, Math.min(zoom, widest)), reader.layout.emptyRowsAtEnd);
  }, [room, zoom, paper, reader, doc]);

  return (
    <div className="desk reading" ref={desk}>
      <div className={pagesClass({ pageView, darkPage }, boldHeadings)}>
        {pageView && hasTitlePage(titlePage) && (
          <div className="title-sheet">
            <SheetView sheet={titleSheet(titlePage, paper)} paper={paper} label="Title page" />
          </div>
        )}
        <div ref={page} className="page" />
      </div>
    </div>
  );
}

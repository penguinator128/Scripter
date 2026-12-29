import { memo, type Ref, useEffect, useRef, useState } from 'react';
import type { Sheet, Size } from '../../../shared/print/sheet';
import type { Stamp } from '../../../shared/script/watermark';
import type { ExportPart, Printed } from '../../export/contents';
import { formatCount } from '../format';
import { SheetView } from '../SheetView';

// The small controls in the export window, and its preview.

export function Tick(props: { label: string; hint?: string; isTicked: boolean; isOff?: boolean; onChange: (isTicked: boolean) => void }) {
  const { label, hint, isTicked, isOff, onChange } = props;
  return (
    <label className="tick">
      <input type="checkbox" checked={isTicked} disabled={isOff} onChange={(event) => onChange(event.target.checked)} />
      {hint ? (
        <span>
          {label}
          <small className="quiet">{hint}</small>
        </span>
      ) : (
        label
      )}
    </label>
  );
}

/** Several things to tick, and a quick way to tick them all. */
export function Ticks<Id extends string>(props: {
  name: string;
  all: { id: Id; name: string }[];
  ticked: readonly Id[];
  onChange: (ids: Id[]) => void;
}) {
  const { name, all, ticked, onChange } = props;
  const isAll = all.every(({ id }) => ticked.includes(id));
  return (
    <fieldset className="tick-list">
      <legend>{name}</legend>
      {all.length > 3 && (
        <button className="link" onClick={() => onChange(isAll ? [] : all.map(({ id }) => id))}>
          {isAll ? 'Untick All' : 'Tick All'}
        </button>
      )}
      <div>
        {all.map(({ id, name }) => (
          <Tick
            key={id}
            label={name}
            isTicked={ticked.includes(id)}
            onChange={(isTicked) => onChange(all.flatMap((one) => ((one.id === id ? isTicked : ticked.includes(one.id)) ? [one.id] : [])))}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** A drop-down with its name over it. */
export function Choose<Value extends string>(props: {
  label: string;
  value: Value;
  choices: Record<Value, string>;
  hint?: string | false;
  onChange: (value: Value) => void;
}) {
  const { label, value, choices, hint, onChange } = props;
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as Value)}>
        {(Object.entries(choices) as [Value, string][]).map(([one, name]) => (
          <option key={one} value={one}>
            {name}
          </option>
        ))}
      </select>
      {hint && <small className="quiet">{hint}</small>}
    </label>
  );
}

/** A slider that says what it's at. */
export function Slide(props: {
  label: string;
  value: number;
  /** What that means, such as 55°. */
  says: string;
  limits: readonly [number, number];
  step: number;
  onChange: (value: number) => void;
}) {
  const { label, value, says, limits: [least, most], step, onChange } = props;
  return (
    <label className="slide">
      {label}
      <output>{says}</output>
      <input type="range" aria-label={label} aria-valuetext={says} min={least} max={most} step={step} value={value} onChange={(event) => onChange(event.target.valueAsNumber)} />
    </label>
  );
}

/** A number you can type. Until it makes sense, nothing changes. */
export function NumberBox(props: { label: string; value: number; limits: readonly [number, number]; onChange: (value: number) => void }) {
  const { label, value, limits: [least, most], onChange } = props;
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      min={least}
      max={most}
      value={typed ?? Math.round(value)}
      onChange={({ target }) => {
        setTyped(target.value);
        if (target.valueAsNumber >= least && target.valueAsNumber <= most) onChange(target.valueAsNumber);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** The pages of one part of what's being exported. */
export interface Shown {
  id: ExportPart;
  name: string;
  printed: Printed;
}

/** Every page just as it'll be printed, with a few words in place of anything that has none. */
export function Preview({ place, parts, stamp }: { place: Ref<HTMLDivElement>; parts: Shown[]; stamp: Stamp | null }) {
  const total = parts.reduce((count, { printed }) => count + (printed.work?.sheets.length ?? 0), 0);
  let page = 0;
  return (
    <div ref={place} className="preview" tabIndex={0} role="group" aria-label="Preview">
      {parts.map(({ id, name, printed: { work, instead } }) => (
        <section key={id} data-part={id} aria-label={name}>
          {parts.length > 1 && (
            <h3>
              {name}
              {work && <small>{formatCount(work.sheets.length, 'page')}</small>}
            </h3>
          )}
          {instead && <p className="empty">{instead}</p>}
          {work?.sheets.map((sheet, index) => (
            <Page key={index} sheet={sheet} paper={work.paper} label={`Page ${++page} of ${total}`} stamp={stamp} />
          ))}
        </section>
      ))}
    </div>
  );
}

/** A page is only drawn while it's near enough to see, so a long script is quick to look at. */
const Page = memo(function Page({ sheet, paper, label, stamp }: { sheet: Sheet; paper: Size; label: string; stamp: Stamp | null }) {
  const place = useRef<SVGSVGElement>(null);
  const [isNear, setIsNear] = useState(false);
  useEffect(() => {
    const page = place.current!;
    const watcher = new IntersectionObserver((seen) => setIsNear(seen.at(-1)!.isIntersecting), {
      root: page.closest('.preview'),
      rootMargin: '100% 0px',
    });
    watcher.observe(page);
    return () => watcher.disconnect();
  }, []);
  return <SheetView place={place} sheet={sheet} paper={paper} label={label} stamp={stamp} isBlank={!isNear} />;
});

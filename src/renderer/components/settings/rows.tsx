import { type ReactNode, useId } from 'react';
import { defaultPreferences, type Preferences } from '../../../shared/preferences';
import type { App } from '../../app';
import type { Session } from '../../session';
import type { IconName } from '../Icon';

/** What a setting is for: everything, the script that's open, or scripts you haven't started yet. */
export type Scope = 'app' | 'script' | 'new';

export interface Row {
  name: string;
  hint?: ReactNode & string;
  /** Other words someone might search for. */
  words?: string;
  /** True when it wouldn't do anything right now, such as folders on the website. */
  isHidden?: boolean;
  /** Puts the control under the name, with the whole width to itself. */
  isWide?: boolean;
  control: ReactNode | ((id: string) => ReactNode);
}

export interface Group {
  name: string;
  scope?: Scope;
  note?: string;
  rows: Row[];
}

export interface Section {
  id: string;
  name: string;
  icon: IconName;
  /** A few words under its name in the list, when there's something to see in there. */
  tag?: string;
  groups: Group[];
  /** What Reset puts back to how it started, and what it leaves alone. */
  usual: Partial<Preferences>;
  keeps?: string;
}

/** How these settings start out. */
export const startingWith = (...names: (keyof Preferences)[]): Partial<Preferences> =>
  Object.fromEntries(names.map((name) => [name, defaultPreferences[name]]));

export interface Details {
  app: App;
  session: Session | null;
  preferences: Preferences;
  change: (next: Partial<Preferences>) => void;
}

export function SettingRow({ row }: { row: Row }) {
  const id = useId();
  const { name, hint, isWide, control } = row;
  const isLabelled = typeof control === 'function';
  const words = (
    <>
      {name}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </>
  );
  return (
    <div className={isWide ? 'setting wide-setting' : 'setting'} role={isLabelled ? undefined : 'group'} aria-label={isLabelled ? undefined : name}>
      {isLabelled ? (
        <label className="setting-name" htmlFor={id}>
          {words}
        </label>
      ) : (
        <span className="setting-name">{words}</span>
      )}
      <div className="setting-control">{isLabelled ? control(id) : control}</div>
    </div>
  );
}

// The usual controls. Each gives back what goes in a row's `control`.

export const switchFor = (isOn: boolean, change: (isOn: boolean) => void) => (id: string) => (
  <input
    id={id}
    type="checkbox"
    role="switch"
    className="switch"
    checked={isOn}
    aria-describedby={`${id}-hint`}
    onChange={(event) => change(event.target.checked)}
  />
);

export const choiceOf = <Value extends string | number>(
  value: Value,
  choices: (readonly [Value, string])[],
  change: (value: Value) => void,
) => (id: string) => (
  <select
    id={id}
    value={String(value)}
    onChange={(event) => change(choices.find(([one]) => String(one) === event.target.value)![0])}
  >
    {/* A size picked another way, such as Fit Page Width, still shows. */}
    {!choices.some(([one]) => one === value) && <option value={String(value)}>{String(value)}</option>}
    {choices.map(([one, name]) => (
      <option key={String(one)} value={String(one)}>
        {name}
      </option>
    ))}
  </select>
);

/** Two or three choices side by side, for when it helps to see them all at once. */
export const buttonsFor = <Value extends string>(
  value: Value,
  choices: (readonly [Value, string])[],
  change: (value: Value) => void,
) => (
  <div className="segments">
    {choices.map(([one, name]) => (
      <button key={one} aria-pressed={one === value} onClick={() => change(one)}>
        {name}
      </button>
    ))}
  </div>
);

export const sliderFor = (
  value: number,
  ends: [string, string],
  change: (value: number) => void,
) => (id: string) => (
  <div className="slider">
    <small>{ends[0]}</small>
    <input id={id} type="range" min={0} max={100} value={value} onChange={(event) => change(Number(event.target.value))} />
    <small>{ends[1]}</small>
  </div>
);

export const textFor = (value: string, change: (value: string) => void, placeholder?: string) => (id: string) => (
  <input id={id} type="text" value={value} placeholder={placeholder} onChange={(event) => change(event.target.value)} />
);

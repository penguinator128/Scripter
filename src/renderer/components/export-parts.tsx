import type { ReactNode } from 'react';
import type { Scene } from '../../shared/script/scenes';
import type { Paper } from '../../shared/script/schema';
import type { Sheets } from '../../shared/script/sheets';
import { SheetView } from './SheetView';

// What every export window shares.

export function Tick(props: { label: string; isTicked: boolean; isOff?: boolean; onChange: (isTicked: boolean) => void }) {
  const { label, isTicked, isOff, onChange } = props;
  return (
    <label className="tick">
      <input type="checkbox" checked={isTicked} disabled={isOff} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export function PaperSelect({ value, onChange }: { value: Paper; onChange: (paper: Paper) => void }) {
  return (
    <label>
      Paper
      <select value={value} onChange={(event) => onChange(event.target.value as Paper)}>
        <option value="a4">A4</option>
        <option value="letter">US Letter</option>
      </select>
    </label>
  );
}

export function SceneTicks({ scenes, chosen, onChange }: { scenes: Scene[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset className="scene-choices">
      <legend>Scenes</legend>
      {scenes.map(({ id, number, heading }) => (
        <div key={id}>
          <Tick
            label={`${number}. ${heading || 'Untitled scene'}`}
            isTicked={chosen.includes(id)}
            onChange={(isChosen) => onChange(isChosen ? [...chosen, id] : chosen.filter((other) => other !== id))}
          />
        </div>
      ))}
    </fieldset>
  );
}

/** Every page exactly as it'll be printed, or a few words about why there aren't any. */
export function Preview({ work: { paper, sheets }, instead }: { work: Sheets; instead?: ReactNode }) {
  return (
    <div className="preview" tabIndex={0} role="group" aria-label="Preview">
      {instead ? (
        <p className="empty">{instead}</p>
      ) : (
        sheets.map((sheet, index) => (
          <SheetView key={index} sheet={sheet} paper={paper} label={`Page ${index + 1} of ${sheets.length}`} />
        ))
      )}
    </div>
  );
}

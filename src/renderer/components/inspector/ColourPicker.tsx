import { type LabelColour, labelColours } from '../../../shared/script/schema';
import type { Session } from '../../session';
import { useStore } from '../../store';

/** The same colours for scenes, nodes and anything else you can colour. */
export function ColourPicker(props: {
  title?: string;
  session: Session;
  colour: LabelColour | null;
  onChange: (colour: LabelColour | null) => void;
}) {
  const { title = 'Label', session, colour, onChange } = props;
  const { labelNames } = useStore(session.editor.settled).settings;
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="swatches">
        <button className="swatch none" aria-label="None" aria-pressed={!colour} data-tip={`No ${title.toLowerCase()}`} onClick={() => onChange(null)} />
        {labelColours.map((label) => (
          <button
            key={label}
            className="swatch"
            data-label={label}
            aria-pressed={colour === label}
            aria-label={labelNames[label] || label}
            data-tip={labelNames[label] || label}
            onClick={() => onChange(label)}
          />
        ))}
      </div>
    </fieldset>
  );
}

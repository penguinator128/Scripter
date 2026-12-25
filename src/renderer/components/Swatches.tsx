import { tip } from './controls';

/** Colours to pick from, and any other you like. In Settings there's also the one that comes with the theme. */
export function Swatches(props: {
  name: string;
  /** Blank means the theme's own. */
  value: string;
  /** What the theme's own is, when that's one of the choices. */
  usual?: string;
  colours: [colour: string, name: string][];
  onChange: (colour: string) => void;
}) {
  const { name, value, usual, colours, onChange } = props;
  const isCustom = value !== '' && !colours.some(([colour]) => colour === value);
  return (
    <div className="colours" role="group" aria-label={name}>
      {usual && (
        <button className="colour usual" aria-pressed={!value} onClick={() => onChange('')} {...tip('The theme’s own')}>
          <span style={{ background: usual }} />
          From the Theme
        </button>
      )}
      {colours.map(([colour, colourName]) => (
        <button
          key={colour}
          className="colour"
          aria-label={colourName}
          aria-pressed={colour === value}
          onClick={() => onChange(colour)}
          style={{ background: colour }}
          {...tip(colourName)}
        />
      ))}
      <label className={isCustom ? 'colour usual chosen' : 'colour usual'} {...tip('Any colour you like')}>
        <input
          type="color"
          aria-label={`${name}: any colour`}
          value={value || usual}
          onChange={(event) => onChange(event.target.value)}
        />
        Any Colour…
      </label>
    </div>
  );
}

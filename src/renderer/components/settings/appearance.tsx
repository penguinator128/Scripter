import { accents, coloursFor, desks, type Look, lookOf, palettes } from '../../../shared/appearance';
import { type StatusFact, statusFacts } from '../../../shared/preferences';
import { zoomSteps } from '../../app';
import { tip } from '../controls';
import { buttonsFor, choiceOf, type Details, type Section, sliderFor, startingWith, switchFor } from './rows';

const sizes = [0.8, 0.9, 1, 1.1, 1.25, 1.5].map((size) => [size, `${Math.round(size * 100)}%`] as const);
const factNames: Record<StatusFact, string> = {
  page: 'The page you’re on',
  scene: 'The scene you’re in',
  words: 'How many words',
  scenes: 'How many scenes',
  time: 'About how long it runs',
};

export function appearanceSection({ app, preferences, change }: Details): Section {
  const { theme, palette, darkness, lightness, accent, desk, strongContrast, interfaceSize, textSize, zoom, statusBar } =
    preferences;
  const look = { ...lookOf(preferences, true), isLight: app.isLight };
  return {
    id: 'appearance',
    name: 'Appearance',
    icon: 'palette',
    usual: startingWith(
      'theme', 'palette', 'darkness', 'lightness', 'accent', 'desk', 'strongContrast', 'interfaceSize', 'textSize',
      'zoom', 'tooltips', 'statusBar',
    ),
    groups: [
      {
        name: 'Brightness',
        scope: 'app',
        rows: [
          {
            name: 'Dark or light',
            words: 'mode theme match my computer automatic system darkness lightness black white',
            control: buttonsFor(
              theme,
              [
                ['dark', 'Dark'],
                ['light', 'Light'],
                ['auto', 'Match My Computer'],
              ],
              (theme) => change({ theme }),
            ),
          },
          {
            name: 'Darkness',
            hint: 'All the way right is completely black.',
            words: 'dark mode slider brightness',
            isHidden: theme === 'light',
            control: sliderFor(darkness, ['Soft', 'Black'], (darkness) => change({ darkness })),
          },
          {
            name: 'Lightness',
            hint: 'All the way right is completely white.',
            words: 'light mode slider brightness',
            isHidden: theme === 'dark',
            control: sliderFor(lightness, ['Soft', 'White'], (lightness) => change({ lightness })),
          },
          {
            name: 'Stronger contrast',
            hint: 'Bolder words and clearer edges. Everything stays readable without it too.',
            words: 'accessibility readable high',
            control: switchFor(strongContrast, (strongContrast) => change({ strongContrast })),
          },
        ],
      },
      {
        name: 'Colours',
        scope: 'app',
        rows: [
          {
            name: 'Theme',
            words: `palette colour ${palettes.map(({ name }) => name).join(' ')}`,
            isWide: true,
            control: (
              <div className="themes">
                {palettes.map(({ name }) => (
                  <ThemeCard
                    key={name}
                    name={name}
                    look={look}
                    isChosen={name === palette}
                    // A theme brings its own colours, so any you'd picked yourself make way for them.
                    onChoose={() => change({ palette: name, accent: '', desk: '' })}
                  />
                ))}
              </div>
            ),
          },
          {
            name: 'Accent colour',
            hint: 'Shows what’s chosen, switched on or most important.',
            words: 'highlight buttons',
            isWide: true,
            control: (
              <Swatches
                name="Accent colour"
                value={accent}
                usual={coloursFor({ ...look, accent: '' }).accent}
                colours={accents}
                onChange={(accent) => change({ accent })}
              />
            ),
          },
          {
            name: 'Around the page',
            hint: 'The colour of the desk your script sits on.',
            words: 'background desk grey area colour',
            isWide: true,
            control: (
              <Swatches
                name="Around the page"
                value={desk}
                usual={coloursFor({ ...look, desk: '' }).desk}
                colours={desks}
                onChange={(desk) => change({ desk })}
              />
            ),
          },
        ],
      },
      {
        name: 'Size',
        scope: 'app',
        rows: [
          {
            name: 'Interface size',
            hint: 'Buttons, panels and everything in them.',
            words: 'scale scaling bigger smaller',
            control: choiceOf(interfaceSize, sizes, (interfaceSize) => change({ interfaceSize })),
          },
          {
            name: 'Text size in the interface',
            hint: 'Only the words in menus and panels.',
            words: 'font bigger smaller',
            control: choiceOf(textSize, sizes.filter(([size]) => size <= 1.25), (textSize) => change({ textSize })),
          },
          {
            name: 'Text size in the script',
            hint: 'On screen only. Exports stay at 12 pt.',
            words: 'zoom font bigger smaller page',
            control: choiceOf(
              Math.round(zoom * 100) / 100,
              zoomSteps.map((size) => [size, `${Math.round(size * 100)}%`] as const),
              (zoom) => change({ zoom }),
            ),
          },
        ],
      },
      {
        name: 'Help on screen',
        scope: 'app',
        rows: [
          {
            name: 'Labels when you point at something',
            hint: 'A name, what it does and its shortcut.',
            words: 'tooltips hints',
            control: switchFor(preferences.tooltips, (tooltips) => change({ tooltips })),
          },
          {
            name: 'Along the bottom of the window',
            words: `status bar ${Object.values(factNames).join(' ')}`,
            isWide: true,
            control: (
              <div className="ticks">
                {statusFacts.map((fact) => (
                  <label key={fact} className="tick">
                    <input
                      type="checkbox"
                      checked={statusBar.includes(fact)}
                      onChange={(event) =>
                        change({
                          statusBar: statusFacts.filter((one) => (one === fact ? event.target.checked : statusBar.includes(one))),
                        })
                      }
                    />
                    {factNames[fact]}
                  </label>
                ))}
              </div>
            ),
          },
        ],
      },
    ],
  };
}

/** A small picture of the window in each theme, at the brightness you're using. */
function ThemeCard(props: { name: string; look: Look; isChosen: boolean; onChoose: () => void }) {
  const { name, look, isChosen, onChoose } = props;
  const colours = coloursFor({ ...look, palette: name, accent: '', desk: '' });
  return (
    <button className="theme" aria-pressed={isChosen} onClick={onChoose}>
      <svg viewBox="0 0 96 54" aria-hidden="true">
        <path fill={colours.window} d="M0 0h96v54H0z" />
        <path fill={colours.bar} d="M0 0h96v9H0z" />
        <path fill={colours.panel} d="M0 10h22v44H0z" />
        <path fill={colours.desk} d="M23 10h73v44H23z" />
        <path fill={look.darkPage ? colours['dark-page'] : '#fdfdfb'} d="M38 15h43v39H38z" />
        <path stroke={colours['quiet-text']} strokeWidth="1.5" d="M4 16h14 M4 21h10 M4 31h12" />
        <path stroke={colours.accent} strokeWidth="2.5" d="M4 26h14 M5 4.5h9" />
        <path stroke="#8b8b8b" strokeWidth="1.2" d="M43 21h18 M43 26h33 M43 30h28 M52 37h15 M48 41h24" />
      </svg>
      {name}
    </button>
  );
}

/** Colours to pick from, the one that comes with the theme, and any other you like. */
function Swatches(props: {
  name: string;
  /** Blank means the theme's own. */
  value: string;
  usual: string;
  colours: [colour: string, name: string][];
  onChange: (colour: string) => void;
}) {
  const { name, value, usual, colours, onChange } = props;
  const isCustom = value !== '' && !colours.some(([colour]) => colour === value);
  return (
    <div className="colours">
      <button className="colour usual" aria-pressed={!value} onClick={() => onChange('')} {...tip('The theme’s own')}>
        <span style={{ background: usual }} />
        From the Theme
      </button>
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

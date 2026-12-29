import { useMemo, useState } from 'react';
import type { ExportSource } from '../../export/contents';
import {
  acrossChoices, blankMark, downChoices, isMark, type Lettering, type MarkFont, markFonts, markLimits, type MarkLine, markLooks,
  markWeights, markWords, mostOpacity, readMark, seenOpacity, type Watermark, weightIn, withLook, writtenLines,
} from '../../../shared/script/watermark';
import type { App } from '../../app';
import { pictureUrl } from '../../pictures';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { logoAsText, readLogo } from '../../title-art';
import { intoFilm } from '../../watermarks';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { Segments } from '../people-parts';
import { Swatches } from '../Swatches';
import { TextBox } from '../TextBox';
import { Choose, NumberBox, Slide, Tick } from './parts';

const markColours: [string, string][] = [['#000000', 'Black'], ['#8a8a8a', 'Grey'], ['#c62828', 'Red'], ['#1565c0', 'Blue'], ['#2e7d32', 'Green']];
const turns = { 0: 'Level', 55: 'Diagonal', 90: 'Upwards' } as const;
const percent = (part: number) => `${Math.round(part * 100)}%`;

/** Everyone who gets a copy of their own, and whose you're looking at. */
export interface Copies {
  isOn: boolean;
  /** Just as you typed them, one on each row. */
  names: string[];
  shown: string;
  onSwitch: (isOn: boolean) => void;
  onNames: (names: string[]) => void;
  onShow: (name: string) => void;
}

interface Props {
  app: App;
  session: Session;
  source: ExportSource;
  watermark: Watermark | null;
  onChange: (watermark: Watermark | null) => void;
  /** Characters that can't be drawn, so they're left out. */
  missing: string[];
  /** Whether it had to be made smaller to fit on the page. */
  isShrunk: boolean;
  /** Whether it's on any of the pages you're about to export. */
  isSeen: boolean;
  copies: Copies;
}

/** Designs the watermark. You see every change straight away on the pages beside it. */
export function WatermarkOptions({ app, session, source, watermark, onChange, missing, isShrunk, isSeen, copies }: Props) {
  const design = watermark ?? blankMark;
  const { lines, nameLine, logo, colour, angle } = design;
  const change = (part: Partial<Watermark>) => onChange({ ...design, ...part });
  const written = writtenLines(design);
  const [isEach, setIsEach] = useState(() => lines.some(({ font, weight, spacing }) => font !== lines[0]!.font || weight !== lines[0]!.weight || spacing !== lines[0]!.spacing));
  const first = lines[0] ?? { ...blankMark.lines[0]!, ...nameLine };

  const changeLine = (at: number, part: Partial<MarkLine>) => change({ lines: lines.map((line, index) => (index === at ? { ...line, ...part } : line)) });
  /** Changes every line, and the name under them, so they still go together. */
  const changeAll = (part: Partial<Lettering>) => {
    const { weight, ...rest } = part;
    const restyled = <T extends Lettering>(line: T): T => ({ ...line, ...part, weight: weightIn(part.font ?? line.font, part.weight ?? line.weight) });
    change({ lines: lines.map(restyled), nameLine: { ...nameLine, ...rest, weight: weightIn(rest.font ?? nameLine.font, nameLine.weight) } });
  };
  const most = mostOpacity(design);

  return (
    <>
      <fieldset className="mark-lines">
        <legend>Words</legend>
        {lines.map((line, index) => (
          <div key={index} className="mark-line">
            <input
              type="text"
              aria-label={`Line ${index + 1}`}
              placeholder={index === 0 ? 'Such as DRAFT' : 'Another line'}
              value={line.text}
              onChange={(event) => changeLine(index, { text: event.target.value })}
            />
            <NumberBox label={`Size of line ${index + 1}`} value={line.size} limits={markLimits.size} onChange={(size) => changeLine(index, { size })} />
            <button
              className="tool"
              aria-label={`Take out line ${index + 1}`}
              {...tip('Take Out')}
              disabled={lines.length < 2 && !line.text}
              onClick={() => change({ lines: lines.length > 1 ? lines.toSpliced(index, 1) : [{ ...line, text: '' }] })}
            >
              <Icon name="close" />
            </button>
            {isEach && lines.length > 1 && <LetteringOptions name={`Line ${index + 1}`} lettering={line} onChange={(part) => changeLine(index, part)} />}
          </div>
        ))}
        <button className="link" onClick={() => change({ lines: [...lines, { ...(lines.at(-1) ?? first), text: '', size: Math.round((lines.at(-1) ?? first).size / 2) }] })}>
          Add a Line
        </button>
        {isShrunk && <small className="quiet">It’s been made a little smaller, so all of it fits on the page.</small>}
        {!isSeen && (
          <p className="warning">
            It’s only on the script so far.{' '}
            <button className="link" onClick={() => change({ onOthers: true })}>
              Put It on These Pages
            </button>
          </p>
        )}
        {missing.length > 0 && <p className="warning">None of these fonts have {missing.join(' ')}, so {missing.length === 1 ? 'it’s' : 'they’re'} left out.</p>}
      </fieldset>
      <Looks app={app} watermark={watermark} canStart={isMark(watermark) || copies.isOn} onChange={onChange} />
      {(!isEach || lines.length < 2) && <LetteringOptions lettering={first} onChange={changeAll} />}
      {(written.length > 1 || copies.isOn) && (
        <Slide label="Space between lines" value={design.leading} says={design.leading.toFixed(2)} limits={markLimits.leading} step={0.05} onChange={(leading) => change({ leading })} />
      )}
      {lines.length > 1 && (
        <Tick
          label="Each line has its own font"
          isTicked={isEach}
          onChange={(isTicked) => {
            setIsEach(isTicked);
            if (!isTicked) change({ lines: lines.map((line) => ({ ...line, font: first.font, weight: first.weight, spacing: first.spacing })) });
          }}
        />
      )}

      <LogoOptions source={source} logo={logo} hasWords={written.length > 0} onChange={(logo) => change({ logo })} />

      <div className="field">
        Colour
        <Swatches name="Watermark colour" value={colour} colours={markColours} onChange={(colour) => change({ colour })} />
      </div>
      <Slide label="Strength" value={seenOpacity(design)} says={percent(seenOpacity(design))} limits={[0.02, most]} step={0.01} onChange={(opacity) => change({ opacity })} />
      {design.opacity >= most && <small className="quiet">That’s as strong as it goes, so the script on top stays easy to read.</small>}
      <Slide label="Angle" value={angle} says={`${Math.round(angle)}°`} limits={markLimits.angle} step={1} onChange={(angle) => change({ angle })} />
      <Segments label="Quick angles" value={String(angle) in turns ? (String(angle) as '0' | '55' | '90') : ''} choices={turns} onChange={(turn) => change({ angle: Number(turn) })} />

      <Tick label="Repeat it across the page" isTicked={design.isRepeated} onChange={(isRepeated) => change({ isRepeated })} />
      {design.isRepeated ? (
        <Slide label="Space between them" value={design.gap} says={`${Math.round(design.gap)} pt`} limits={markLimits.gap} step={5} onChange={(gap) => change({ gap })} />
      ) : (
        <div className="field">
          Position
          <div className="mark-places" role="group" aria-label="Position">
            {(Object.keys(downChoices) as Watermark['down'][]).flatMap((down) =>
              (Object.keys(acrossChoices) as Watermark['across'][]).map((across) => {
                const name = down === 'middle' && across === 'middle' ? 'Middle' : `${downChoices[down]} ${acrossChoices[across].toLowerCase()}`;
                return (
                  <button
                    key={`${down} ${across}`}
                    aria-label={name}
                    aria-pressed={design.down === down && design.across === across}
                    {...tip(name)}
                    onClick={() => change({ down, across })}
                  />
                );
              }),
            )}
          </div>
        </div>
      )}

      <fieldset>
        <legend>It’s on every page of the script, and also:</legend>
        <Tick label="The title page" isTicked={design.onTitlePage} onChange={(onTitlePage) => change({ onTitlePage })} />
        <Tick label="Everything else you export" isTicked={design.onOthers} onChange={(onOthers) => change({ onOthers })} />
      </fieldset>

      <CopyOptions session={session} source={source} design={design} onChange={change} copies={copies} hasOwnFont={isEach && lines.length > 1} />
      {isMark(watermark) && (
        <button className="link" onClick={() => onChange(null)}>
          Take Off the Watermark
        </button>
      )}
    </>
  );
}

/** The font, how heavy it is, and how far apart its letters are. */
function LetteringOptions({ name = '', lettering, onChange }: { name?: string; lettering: Lettering; onChange: (part: Partial<Lettering>) => void }) {
  const { font, weight, spacing } = lettering;
  const fonts = Object.fromEntries(Object.entries(markFonts).map(([key, { name }]) => [key, name])) as Record<MarkFont, string>;
  const weights = Object.fromEntries(markFonts[font].weights.map((one) => [one, markWeights[one]]));
  return (
    <div className="mark-lettering" role="group" aria-label={name ? `${name}: lettering` : 'Lettering'}>
      <Choose label="Font" value={font} choices={fonts} onChange={(font) => onChange({ font, weight: weightIn(font, weight) })} />
      <Choose label="Weight" value={weight} choices={weights as Record<typeof weight, string>} onChange={(weight) => onChange({ weight })} />
      <Slide label="Space between letters" value={spacing} says={percent(spacing)} limits={markLimits.spacing} step={0.01} onChange={(spacing) => onChange({ spacing })} />
    </div>
  );
}

/** Ways to set it out, and the ones you've saved. */
function Looks({ app, watermark, canStart, onChange }: Pick<Props, 'app' | 'watermark' | 'onChange'> & { canStart: boolean }) {
  const { watermarks } = useStore(app.preferences);
  const [name, setName] = useState<string | null>(null);
  const [gone, setGone] = useState<(typeof watermarks)[number] | null>(null);
  const [problem, setProblem] = useState('');
  const keep = (next: typeof watermarks) => app.changePreferences({ watermarks: next });
  const save = async () => {
    const wanted = name?.trim();
    if (!wanted || !watermark) return;
    const { logo } = watermark;
    const picture = logo && (await logoAsText(logo.picture));
    if (logo && !picture) return setProblem('Its logo couldn’t be read, so it wasn’t saved.');
    const design = { ...watermark, logo: logo && picture ? { ...logo, picture } : null };
    keep([...watermarks.filter((one) => one.name !== wanted), { name: wanted, design }]);
    setName(null);
    setProblem('');
  };

  return (
    <fieldset className="mark-looks">
      <legend>Look</legend>
      <div>
        {markLooks.map((look) => (
          <button key={look.name} disabled={!canStart} onClick={() => onChange(withLook(watermark ?? blankMark, look))}>
            {look.name}
          </button>
        ))}
      </div>
      {watermarks.length > 0 && (
        <ul aria-label="Your watermarks">
          {watermarks.map((one) => (
            <li key={one.name}>
              <button onClick={() => onChange(intoFilm(readMark(one.design)))}>{one.name}</button>
              <button
                className="tool"
                aria-label={`Delete ${one.name}`}
                {...tip('Delete')}
                onClick={() => {
                  setGone(one);
                  keep(watermarks.filter((other) => other !== one));
                }}
              >
                <Icon name="bin" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {gone && !watermarks.some((one) => one.name === gone.name) && (
        <p className="quiet">
          Deleted “{gone.name}”.{' '}
          <button
            className="link"
            onClick={() => {
              keep([...watermarks, gone]);
              setGone(null);
            }}
          >
            Undo
          </button>
        </p>
      )}
      {name === null ? (
        <button className="link" disabled={!isMark(watermark)} onClick={() => setName(watermark ? markWords(watermark) : '')}>
          Save This One to Use Again…
        </button>
      ) : (
        <form
          className="mark-save"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <input type="text" aria-label="Name for this watermark" placeholder="Name" value={name} autoFocus onChange={(event) => setName(event.target.value)} />
          <button type="submit" disabled={!name.trim()}>
            {watermarks.some((one) => one.name === name.trim()) ? 'Replace' : 'Save'}
          </button>
          <button type="button" onClick={() => setName(null)}>
            Cancel
          </button>
        </form>
      )}
      {problem && <p className="warning">{problem}</p>}
    </fieldset>
  );
}

function LogoOptions(props: { source: ExportSource; logo: Watermark['logo']; hasWords: boolean; onChange: (logo: Watermark['logo']) => void }) {
  const { source, logo, hasWords, onChange } = props;
  const { settings } = source.snapshot;
  const [problem, setProblem] = useState('');
  const onTitle = settings.titlePage.logo;
  const use = ({ data, width, height }: { data: string; width: number; height: number }) =>
    onChange({ isBelow: false, ...logo, picture: data, width: logo?.width ?? 220, shape: height / width });
  return (
    <fieldset className="mark-logo">
      <legend>My logo</legend>
      {logo && (
        <>
          <div>
            <img src={pictureUrl(logo.picture)} alt="Your logo" />
            <button className="link" onClick={() => onChange(null)}>
              Take Out
            </button>
          </div>
          <Slide
            label="Logo width"
            value={logo.width}
            says={settings.paper === 'letter' ? `${(logo.width / 72).toFixed(1)} in` : `${((logo.width / 72) * 2.54).toFixed(1)} cm`}
            limits={markLimits.logo}
            step={5}
            onChange={(width) => onChange({ ...logo, width })}
          />
          {hasWords && (
            <Segments
              label="Where the logo goes"
              value={logo.isBelow ? 'below' : 'above'}
              choices={{ above: 'Over the words', below: 'Under them' }}
              onChange={(where) => onChange({ ...logo, isBelow: where === 'below' })}
            />
          )}
        </>
      )}
      <label>
        {logo ? 'Swap it for another' : 'Choose a PNG or SVG'}
        <input
          type="file"
          accept=".png,.svg,image/png,image/svg+xml"
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            if (!file) return;
            const art = await readLogo(file, 220);
            setProblem(art ? '' : 'That picture couldn’t be read. Try saving it again as a PNG.');
            if (art) use(art);
          }}
        />
      </label>
      {onTitle && onTitle.data !== logo?.picture && (
        <button className="link" onClick={() => use(onTitle)}>
          Use the One on the Title Page
        </button>
      )}
      {problem && <p className="warning">{problem}</p>}
    </fieldset>
  );
}

/** People in the film who could have a copy, and what they do. */
function peopleIn({ cast, snapshot: { settings } }: ExportSource): { name: string; does: string }[] {
  const people = [
    ...settings.details.crew.map(({ name, role }) => ({ name, does: role })),
    ...cast.flatMap(({ name, about }) => [
      { name: about.actor, does: name },
      { name: about.voiceActor, does: `${name}’s voice` },
    ]),
  ].map(({ name, does }) => ({ name: name.trim(), does: does.trim() }));
  return people.filter(({ name }, index) => name && people.findIndex((one) => one.name === name) === index);
}

function CopyOptions(props: Pick<Props, 'session' | 'source' | 'copies'> & { design: Watermark; hasOwnFont: boolean; onChange: (part: Partial<Watermark>) => void }) {
  const { session, source, copies, design, hasOwnFont, onChange } = props;
  const { isOn, names, shown } = copies;
  const { nameLine } = design;
  const listed = names.map((name) => name.trim()).filter(Boolean);
  const others = useMemo(() => peopleIn(source), [source]).filter(({ name }) => !listed.includes(name));
  const changeName = (part: Partial<Lettering>) => onChange({ nameLine: { ...nameLine, ...part } });
  const add = (more: string[]) => {
    // Whatever's half-typed goes in first.
    session.finishTyping();
    copies.onNames([...session.editor.snapshot.value.settings.copyNames.filter((name) => name.trim()), ...more]);
  };
  return (
    <fieldset className="mark-copies">
      <legend>Copies</legend>
      <Tick
        label="A PDF for each person"
        hint="Each one has their name on it, so you know whose it is."
        isTicked={isOn}
        onChange={copies.onSwitch}
      />
      {isOn && (
        <>
          <div className="field">
            <TextBox label="Names, one on each line" rows={4} value={names.join('\n')} session={session} onChange={(text) => copies.onNames(text.split('\n'))} />
          </div>
          {others.length > 0 && (
            <label>
              Add from the film
              <select value="" onChange={(event) => add(event.target.value === '*' ? others.map(({ name }) => name) : [event.target.value])}>
                <option value="" disabled>
                  Choose someone…
                </option>
                {others.length > 1 && <option value="*">Everyone</option>}
                {others.map(({ name, does }) => (
                  <option key={name} value={name}>
                    {does ? `${name} – ${does}` : name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {listed.length > 1 && (
            <Choose label="Show the copy for" value={shown} choices={Object.fromEntries(listed.map((name) => [name, name]))} onChange={copies.onShow} />
          )}
          <div className="mark-line">
            <span>Size of the name</span>
            <NumberBox label="Size of the name" value={nameLine.size} limits={markLimits.size} onChange={(size) => changeName({ size })} />
          </div>
          {hasOwnFont && <LetteringOptions name="The name" lettering={nameLine} onChange={changeName} />}
        </>
      )}
    </fieldset>
  );
}

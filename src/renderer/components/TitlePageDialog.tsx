import { type FormEvent, useEffect, useRef, useState } from 'react';
import { type Credit, type RoleKey, roles } from '../../shared/script/credits';
import { papers } from '../../shared/script/layout';
import { newId, settingsOf } from '../../shared/script/schema';
import { titleSheet } from '../../shared/script/sheets';
import { creditLinesOf, type TitleFont, type TitlePage } from '../../shared/script/title-page';
import type { Session } from '../session';
import { drawTitle, installedFonts, readLogo } from '../title-art';
import { Dialog } from './Dialog';
import { formatDate } from './format';
import { Icon } from './Icon';
import { SheetView } from './SheetView';

const inch = 72;

export function TitlePageDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const settings = settingsOf(session.editor.doc);
  const [page, setPage] = useState(settings.titlePage);
  const paper = papers[settings.paper];
  const change = (part: Partial<TitlePage>) => setPage((now) => ({ ...now, ...part }));

  const save = (event: FormEvent) => {
    event.preventDefault();
    session.editor.changeSettings({ titlePage: page });
    onClose();
  };
  const box = (name: 'source' | 'contact' | 'draftNote' | 'copyright', label: string, hint: string, rows = 1) => {
    const shared = {
      value: page[name],
      placeholder: hint,
      onChange: (event: { target: { value: string } }) => change({ [name]: event.target.value }),
    };
    return (
      <label>
        {label}
        {rows > 1 ? <textarea rows={rows} {...shared} /> : <input type="text" {...shared} />}
      </label>
    );
  };

  return (
    <Dialog title="Title Page" className="wide" onClose={onClose}>
      <form className="with-preview" onSubmit={save}>
        <div className="options">
          <TitleOptions page={page} change={change} widest={paper.width - 2 * inch} />
          <CreditOptions page={page} change={change} />
          {box('source', 'Another line', 'Such as: based on the novel by …', 2)}
          <h3>Bottom of the page</h3>
          {box('contact', 'Contact, on the left', 'Email, phone, address or agent', 4)}
          <label>
            Date, on the right
            <span className="inline">
              <input type="text" value={page.date} placeholder="Any wording" onChange={(event) => change({ date: event.target.value })} />
              <input
                type="date"
                className="picker"
                aria-label="Pick a date"
                data-tip="Pick a date"
                onChange={({ target }) => {
                  if (target.valueAsNumber) change({ date: formatDate(new Date(`${target.value}T12:00`)) });
                }}
              />
              <button type="button" onClick={() => change({ date: formatDate(new Date()) })}>
                Today
              </button>
            </span>
          </label>
          {box('draftNote', 'Draft note, in the middle', 'Such as: FINAL PRODUCTION DRAFT', 3)}
          {box('copyright', 'Copyright', 'Such as: © 2026 and your name')}
          <p className="quiet">Anything you leave blank isn’t printed.</p>
        </div>
        <div className="preview whole">
          <SheetView sheet={titleSheet(page, paper)} paper={paper} label="Title page preview" />
        </div>
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main">Done</button>
        </footer>
      </form>
    </Dialog>
  );
}

interface PartProps {
  page: TitlePage;
  change: (part: Partial<TitlePage>) => void;
}

function TitleOptions({ page, change, widest }: PartProps & { widest: number }) {
  const { title, style, font, logo } = page;
  const [fonts, setFonts] = useState<string[] | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (style === 'font' && !fonts) void installedFonts().then(setFonts);
  }, [style, fonts]);

  const latest = useRef(0);
  const redraw = (part: { title?: string; font?: TitleFont }) => {
    const next = { title, font, ...part };
    const turn = ++latest.current;
    change(part);
    // Only the last drawing counts, whichever one finishes first.
    void drawTitle(next.title, next.font, widest).then(
      (styled) => turn === latest.current && change({ styled }),
      () => {},
    );
  };
  const changeFont = (part: Partial<TitleFont>) => redraw({ font: { ...font, ...part } });

  return (
    <>
      <label>
        Title
        <textarea rows={2} value={title} onChange={(event) => redraw({ title: event.target.value })} />
      </label>
      <div className="group" role="group" aria-label="Title style">
        {([['plain', 'Plain Courier'], ['font', 'Your fonts'], ['logo', 'Logo']] as const).map(([key, name]) => (
          <button type="button" key={key} aria-pressed={style === key} onClick={() => change({ style: key })}>
            {name}
          </button>
        ))}
      </div>
      {style === 'font' && (
        <>
          <label>
            Font
            {fonts && fonts.length > 0 ? (
              <select value={font.family} onChange={(event) => changeFont({ family: event.target.value })}>
                <option value="" disabled>
                  Choose a font
                </option>
                {font.family && !fonts.includes(font.family) && (
                  <option value={font.family}>{font.family} (not on this computer)</option>
                )}
                {fonts.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={font.family}
                placeholder={fonts ? 'Type the name of a font you have' : 'Finding your fonts…'}
                onChange={(event) => changeFont({ family: event.target.value })}
              />
            )}
          </label>
          <span className="inline">
            Size
            <input
              type="number"
              aria-label="Size"
              min={6}
              max={300}
              value={font.size || ''}
              onChange={(event) => changeFont({ size: event.target.valueAsNumber || 0 })}
            />
            <button type="button" aria-pressed={font.bold} onClick={() => changeFont({ bold: !font.bold })}>
              <span className="mark bold">B</span>
            </button>
            <button type="button" aria-pressed={font.italic} onClick={() => changeFont({ italic: !font.italic })}>
              <span className="mark italic">I</span>
            </button>
          </span>
        </>
      )}
      {style === 'logo' && (
        <>
          <label>
            {logo ? 'Swap the logo' : 'Choose a PNG or SVG'}
            <input
              type="file"
              accept=".png,.svg,image/png,image/svg+xml"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                const art = await readLogo(file, logo?.width ?? 4 * inch);
                setProblem(art ? '' : 'That picture couldn’t be read. Try saving it again as a PNG.');
                if (art) change({ logo: art });
              }}
            />
          </label>
          {problem && <p className="warning">{problem}</p>}
          {logo && (
            <label>
              Width: {(logo.width / inch).toFixed(1)} inches
              <input
                type="range"
                min={inch}
                max={widest}
                step={inch / 10}
                value={logo.width}
                onChange={(event) => {
                  const width = event.target.valueAsNumber;
                  change({ logo: { ...logo, width, height: (logo.height * width) / logo.width } });
                }}
              />
            </label>
          )}
        </>
      )}
    </>
  );
}

function CreditOptions({ page, change }: PartProps) {
  const { credits, overrides, isStacked } = page;
  const [added, setAdded] = useState<string | null>(null);
  const lines = creditLinesOf(page);
  const changeCredit = (id: string, part: Partial<Credit>) =>
    change({ credits: credits.map((credit) => (credit.id === id ? { ...credit, ...part } : credit)) });
  const add = (role: RoleKey) => {
    const id = newId();
    change({ credits: [...credits, { id, role, label: '', names: [''] }] });
    setAdded(id);
  };
  const reword = (automatic: string, text: string | null) => {
    const others = overrides.filter((override) => override.automatic !== automatic);
    change({ overrides: text === null ? others : [...others, { automatic, text }] });
  };

  return (
    <fieldset className="credits">
      <legend>
        <h3>Credits</h3>
      </legend>
      {credits.map(({ id, role, label, names }) => {
        const { name } = roles.find(({ key }) => key === role)!;
        return (
          <div key={id} className="credit">
            <div>
              {role === 'custom' ? (
                <input
                  type="text"
                  aria-label="Role"
                  placeholder="The role, such as Costumes"
                  value={label}
                  autoFocus={id === added}
                  onChange={(event) => changeCredit(id, { label: event.target.value })}
                />
              ) : (
                <span className="role">{name}</span>
              )}
              <button
                type="button"
                className="tiny"
                aria-label={`Remove ${label || name}`}
                data-tip="Remove this credit"
                onClick={() => change({ credits: credits.filter((credit) => credit.id !== id) })}
              >
                <Icon name="close" />
              </button>
            </div>
            {names.map((text, index) => (
              <input
                key={index}
                type="text"
                aria-label={`${label || name}, name ${index + 1}`}
                placeholder={role === 'based' ? 'Such as: the novel by …' : 'Name'}
                value={text}
                autoFocus={id === added && role !== 'custom'}
                onChange={(event) => changeCredit(id, { names: names.with(index, event.target.value) })}
              />
            ))}
            {role !== 'based' && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  changeCredit(id, { names: [...names, ''] });
                  setAdded(id);
                }}
              >
                + Another name
              </button>
            )}
          </div>
        );
      })}
      <select aria-label="Add credit" value="" onChange={(event) => add(event.target.value as RoleKey)}>
        <option value="" disabled>
          Add credit…
        </option>
        {roles.map(({ key, name }) => (
          <option key={key} value={key} disabled={key !== 'custom' && credits.some(({ role }) => role === key)}>
            {name}
          </option>
        ))}
      </select>
      {lines.length > 0 && (
        <>
          <p className="quiet">This is the wording. Change any line to say it your way.</p>
          {lines.map(({ automatic, text, isOwn }) => (
            <div key={automatic} className="wording">
              <textarea
                aria-label={`Wording: ${automatic}`}
                rows={text.split('\n').length}
                value={text}
                onChange={(event) => reword(automatic, event.target.value)}
              />
              {isOwn && (
                <button type="button" className="link" onClick={() => reword(automatic, null)}>
                  Use the automatic wording
                </button>
              )}
            </div>
          ))}
          <label className="tick">
            <input type="checkbox" checked={isStacked} onChange={(event) => change({ isStacked: event.target.checked })} />
            Names on their own row
          </label>
        </>
      )}
    </fieldset>
  );
}

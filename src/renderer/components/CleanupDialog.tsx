import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type Answer, type Answers, isSpoken, type NoteRow, type Notes, readNotes, type Result, shape,
} from '../../shared/cleanup/cleanup';
import { type CleanType, cleanTypes, nameKey } from '../../shared/cleanup/rules';
import { angleChoices, movementChoices, readShot, sizeChoices } from '../../shared/cleanup/shot-words';
import { textOfRuns } from '../../shared/convert/inline';
import { type ElementChoice, elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import { applyCleanup, type ShotAnswers } from '../editor/cleanup-commands';
import type { Pasted } from '../editor/script-editor';
import type { Session } from '../session';
import { useOneEnter } from './controls';
import { Dialog } from './Dialog';
import { formatCount } from './format';

type Range = 'selection' | 'scene' | 'all';
type Stage = 'start' | 'questions' | 'preview';

export const typeName = (type: CleanType) => elementChoices.find(({ choice }) => choice === (type as ElementChoice))!.name;
const wordsOf = ({ lines, row }: Result) => textOfRuns(lines.at(-1)?.runs ?? []) || row.text;

/** Sorts rough notes into script elements. It asks, shows you everything first, then changes it all at once. */
export function CleanupDialog(props: { app: App; session: Session; pasted?: Pasted; onClose: () => void }) {
  const { app, session, pasted, onClose } = props;
  const { editor } = session;
  const { selection } = editor.state;
  const { scene } = editor.snapshot.value;
  const [range, setRange] = useState<Range>(!selection.empty ? 'selection' : 'all');
  const [stage, setStage] = useState<Stage>(pasted ? 'questions' : 'start');
  const [answers, setAnswers] = useState<Answers>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<ShotAnswers>({});
  /** Titles such as "Ms Jones" that you've just said aren't shots. */
  const [titles, setTitles] = useState<string[]>([]);
  const [showsAll, setShowsAll] = useState(pasted !== undefined);
  const [removeEmpty, setRemoveEmpty] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const notes = useMemo(() => {
    if (pasted) return readNotes(editor.doc, pasted.from, pasted.to, pasted);
    const { from, to } =
      range === 'selection' ? selection : range === 'scene' && scene ? scene : { from: 0, to: editor.doc.content.size };
    return readNotes(editor.doc, from, to);
  }, [editor, pasted, range, selection, scene]);
  const results = useMemo(
    () => shape({ ...notes, titles: new Set([...notes.titles, ...titles]) }, answers),
    [notes, titles, answers],
  );
  const listed = results.filter(({ isChange, finding }) => isChange || finding.confidence === 'unsure');
  const chosen = listed.filter(({ isUsed, isChange }) => isUsed && isChange).length;
  const byKey = new Map(results.map((result) => [result.row.key, result]));
  const shown = showsAll ? notes.rows : listed.map(({ row }) => row);

  const answer = (keys: string[], part: Answer) =>
    setAnswers((now) => ({ ...now, ...Object.fromEntries(keys.map((key) => [key, { ...now[key], ...part }])) }));
  const skip = (...keys: string[]) => setSkipped((now) => new Set([...now, ...keys]));

  /** One answer covers the whole of a speech, and the same words or the same title anywhere else. */
  const alike = ({ row, group, finding: { about } }: Result) =>
    results
      .filter(
        (one) =>
          group.includes(one.row.key) ||
          nameKey(one.row.text) === nameKey(row.text) ||
          (about && one.finding.about && nameKey(one.finding.about) === nameKey(about)),
      )
      .map(({ row: { key } }) => key);
  const answerType = (result: Result, type: CleanType) => {
    const { about } = result.finding;
    if (about && type !== 'shot') setTitles((now) => [...now, nameKey(about)]);
    answer(alike(result), { type });
  };

  // The next thing worth asking. Answering one can settle others, so this is worked out each time.
  const question = useMemo(() => {
    for (const result of results) {
      const { key } = result.row;
      if (result.finding.confidence === 'unsure' && !answers[key]?.type && !skipped.has(`type ${key}`)) {
        return { kind: 'type' as const, result };
      }
      if (result.needsName && result.isUsed && !skipped.has(`name ${key}`)) return { kind: 'name' as const, result };
    }
    // Pasting can bring in a lot of shots, and their details can always be added in the Shot List.
    if (pasted) return undefined;
    const shot = results.find(({ type, isUsed, row }) => type === 'shot' && isUsed && !skipped.has(`shot ${row.key}`));
    return shot && { kind: 'shot' as const, result: shot };
  }, [results, answers, skipped, pasted]);

  const now: Stage = stage === 'questions' && !question ? 'preview' : stage;
  const asked = now === 'questions' ? results.filter(({ row }) => question!.result.group.includes(row.key)) : [];
  const lit = asked.map(({ row }) => row.lineId).join(' ');
  useEffect(() => {
    editor.light(lit ? lit.split(' ') : []);
    return () => editor.light([]);
  }, [editor, lit]);

  const apply = async () => {
    setIsSaving(true);
    try {
      // What you've just pasted can't be lost, because Undo has it.
      if (!pasted) await window.bridge.keepBackup(session.film, session.change());
    } catch {
      setIsSaving(false);
      app.dialog.set({
        kind: 'message',
        title: 'Nothing was changed',
        text: 'A safety copy couldn’t be saved first, so Cleanup stopped. Check there’s some free space, then try again.',
      });
      return;
    }
    onClose();
    const change = applyCleanup(editor.state, notes, results, details, removeEmpty, titles);
    if (!editor.apply(change)) return;
    app.say(
      pasted
        ? 'Formatted. Undo goes back to plain text.'
        : 'Cleaned up. Undo puts everything back, and a copy from before is in your backups.',
    );
  };

  if (now === 'start') {
    const choices: [Range, string, boolean][] = [
      ['selection', 'What I’ve selected', !selection.empty],
      ['scene', 'This scene', scene !== undefined],
      ['all', 'The whole script', true],
    ];
    return (
      <Dialog title="Cleanup" className="small" onClose={onClose}>
        <p>Sorts rough notes into dialogue, voiceover, shots and so on. Your words stay exactly as they are.</p>
        <fieldset>
          {choices.map(([key, name, canUse]) => (
            <label key={key} className="tick">
              <input type="radio" name="range" checked={range === key} disabled={!canUse} onChange={() => setRange(key)} />
              {name}
            </label>
          ))}
        </fieldset>
        <p className="quiet">
          {listed.length === 0
            ? 'Everything here is already in place.'
            : `${formatCount(listed.length, 'line')} to sort. Nothing changes until you’ve seen it.`}
        </p>
        <footer>
          <button onClick={onClose}>Cancel</button>
          <button className="main" disabled={listed.length === 0} onClick={() => setStage('questions')} autoFocus>
            Start
          </button>
        </footer>
      </Dialog>
    );
  }

  if (now === 'questions') {
    const { kind, result } = question!;
    const { key } = result.row;
    const texts = asked.map((one) => (kind === 'type' ? one.row.text : wordsOf(one)));
    const shared = { key: `${kind} ${key}`, texts, onSkipAll: () => setStage('preview'), onClose };
    if (kind === 'type') {
      return (
        <TypeQuestion
          {...shared}
          result={result}
          onSkip={() => skip(...alike(result).map((one) => `type ${one}`))}
          onAnswer={(type) => answerType(result, type)}
        />
      );
    }
    if (kind === 'name') {
      return (
        <NameQuestion
          {...shared}
          result={result}
          names={namesFor(notes, results, result.type)}
          others={results.filter((one) => one.needsName && one.isUsed && one.type === result.type)}
          onSkip={() => skip(`name ${key}`)}
          onAnswer={(name, keys) => answer(keys, { name })}
        />
      );
    }
    return (
      <ShotQuestion
        {...shared}
        words={wordsOf(result)}
        onSkip={() => skip(`shot ${key}`)}
        onAnswer={(cells) => {
          setDetails((all) => ({ ...all, [key]: cells }));
          skip(`shot ${key}`);
        }}
      />
    );
  }

  return (
    <Dialog title={pasted ? 'Format what you pasted' : 'Check the changes'} className="wide cleanup" onClose={onClose}>
      {pasted && <p className="quiet">Your words stay exactly as they are. Anything here can be changed with a click.</p>}
      <div className="cleanup-rows">
        <table>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Tick every line"
                  checked={listed.every(({ isUsed }) => isUsed)}
                  onChange={(event) => answer(listed.map(({ row }) => row.key), { isUsed: event.target.checked })}
                />
              </th>
              <th>Before</th>
              <th>After</th>
              <th>How sure</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const result = byKey.get(row.key);
              if (!result) return <FinishedRow key={row.key} row={row} />;
              return (
                <PreviewRow
                  key={row.key}
                  result={result}
                  names={namesFor(notes, results, result.type)}
                  answer={answers[row.key]}
                  onChange={(part) => answer([row.key], part)}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <footer>
        {(showsAll || listed.length < notes.rows.length) && (
          <label className="tick">
            <input type="checkbox" checked={showsAll} onChange={(event) => setShowsAll(event.target.checked)} />
            Show every line
          </label>
        )}
        {notes.empty.length > 0 && (
          <label className="tick">
            <input type="checkbox" checked={removeEmpty} onChange={(event) => setRemoveEmpty(event.target.checked)} />
            Take out {formatCount(notes.empty.length, 'empty line')}
          </label>
        )}
        <span className="quiet">
          {chosen} of {formatCount(listed.length, 'line')} ticked
        </span>
        <button onClick={onClose}>{pasted ? 'Leave as Plain Text' : 'Cancel'}</button>
        <button
          className="main"
          disabled={isSaving || (chosen === 0 && !(removeEmpty && notes.empty.length > 0) && !listed.some(({ isUsed }) => isUsed))}
          onClick={() => void apply()}
        >
          Apply
        </button>
      </footer>
    </Dialog>
  );
}

/** Names in the script and in these notes. Anyone who's had a voiceover comes first for another one. */
function namesFor({ names, narrators }: Notes, results: Result[], type: CleanType): string[] {
  const found = results.flatMap(({ lines, isUsed }) =>
    lines.filter((line) => isUsed && line.type === 'character').map(({ runs }) => textOfRuns(runs).replace(/(\s*\([^)]*\))+$/, '')),
  );
  const all = [...new Set([...names, ...found.map(nameKey)])].filter(Boolean);
  const isFirst = (name: string) => narrators.has(name) === (type === 'voiceover');
  return [...all.filter(isFirst), ...all.filter((name) => !isFirst(name))];
}

interface QuestionProps {
  /** The lines it's asking about. */
  texts: string[];
  onSkip: () => void;
  onSkipAll: () => void;
  onClose: () => void;
}

/** Enough lines to know which ones it means. */
const mostTexts = 5;

function Question(
  props: QuestionProps & { title: string; why?: string; children: ReactNode; onSubmit?: () => void; canApply?: boolean },
) {
  const { title, texts, why, children, onSkip, onSkipAll, onClose, onSubmit, canApply = true } = props;
  const others = texts.length - mostTexts;
  const oneEnter = useOneEnter();
  return (
    <Dialog title={title} className="small question" onClose={onClose}>
      <form
        onKeyDown={oneEnter}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (canApply) onSubmit?.();
        }}
      >
        <div className="asked-line">
          {texts.slice(0, mostTexts).map((text, index) => (
            <p key={index}>{text}</p>
          ))}
          {others > 0 && <p className="quiet">and {formatCount(others, 'more line')}</p>}
        </div>
        {why && <p className="quiet">{why}</p>}
        {children}
        <footer>
          <button type="button" onClick={onSkip}>
            Skip
          </button>
          <button type="button" onClick={onSkipAll}>
            Skip all
          </button>
          <span className="space" />
          {onSubmit && (
            <button className="main" disabled={!canApply}>
              Apply
            </button>
          )}
        </footer>
      </form>
    </Dialog>
  );
}

function TypeQuestion({ result, onAnswer, ...props }: QuestionProps & { result: Result; onAnswer: (type: CleanType) => void }) {
  const { options, about, why } = result.finding;
  const others = cleanTypes.filter((type) => !options.includes(type));
  // "Ms Jones" is either a medium shot or a person, so it's a simpler question.
  const nameOf = (type: CleanType) =>
    about && type === 'shot' ? 'Yes, It’s a Shot' : about && type === 'action' ? 'No, It’s a Name' : typeName(type);
  return (
    <Question title={about ? `Is “${about.split(/\s/)[0]}” a shot type here?` : 'What is this?'} why={why} {...props}>
      <div className="answers">
        {options.map((type) => (
          <button type="button" key={type} onClick={() => onAnswer(type)}>
            {nameOf(type)}
          </button>
        ))}
        <select aria-label="Something else" value="" onChange={(event) => onAnswer(event.target.value as CleanType)}>
          <option value="" disabled>
            Something else…
          </option>
          {others.map((type) => (
            <option key={type} value={type}>
              {typeName(type)}
            </option>
          ))}
        </select>
      </div>
    </Question>
  );
}

/** Enough names to click on. The rest are in the list. */
const mostNames = 6;

function NameQuestion(
  props: QuestionProps & { result: Result; names: string[]; others: Result[]; onAnswer: (name: string, keys: string[]) => void },
) {
  const { result, names, others, onAnswer, ...shared } = props;
  const [name, setName] = useState('');
  const [isNarrator, setIsNarrator] = useState(false);
  const [use, setUse] = useState<'this' | 'all' | 'some'>('this');
  const [some, setSome] = useState<string[]>([result.row.key]);
  const box = useRef<HTMLInputElement>(null);
  const list = useId();
  const isVoiceover = result.type === 'voiceover';
  const what = isVoiceover ? 'unnamed VO lines' : 'unnamed lines';
  const final = isNarrator ? 'Narrator' : name.trim();
  const radio = (value: typeof use, label: string) => (
    <label className="tick">
      <input type="radio" name="use" checked={use === value} onChange={() => setUse(value)} />
      {label}
    </label>
  );
  return (
    <Question
      title="Who’s speaking?"
      {...shared}
      canApply={final !== '' && (use !== 'some' || some.length > 0)}
      onSubmit={() =>
        onAnswer(final, use === 'this' ? [result.row.key] : use === 'all' ? others.map(({ row }) => row.key) : some)
      }
    >
      <div className="inline">
        <input
          ref={box}
          type="text"
          aria-label="Name"
          placeholder="Choose or type a name"
          list={list}
          value={isNarrator ? 'Narrator' : name}
          disabled={isNarrator}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        <datalist id={list}>
          {names.map((one) => (
            <option key={one} value={one} />
          ))}
        </datalist>
        <label className="tick">
          <input type="checkbox" checked={isNarrator} onChange={(event) => setIsNarrator(event.target.checked)} />
          Narrator
        </label>
      </div>
      {names.length > 0 && !isNarrator && (
        <div className="chips">
          {names.slice(0, mostNames).map((one) => (
            <button
              type="button"
              key={one}
              className="chip"
              aria-pressed={one === nameKey(name)}
              onClick={() => {
                setName(one);
                // So Enter finishes it.
                box.current?.focus();
              }}
            >
              {one}
            </button>
          ))}
        </div>
      )}
      {others.length > 1 && (
        <fieldset>
          <legend>Use for</legend>
          {radio('this', shared.texts.length > 1 ? 'These lines' : 'This line')}
          {radio('all', `All ${others.length} ${what}`)}
          {radio('some', 'Let me choose lines…')}
          {use === 'some' && (
            <div className="scene-choices">
              {others.map((other) => (
                <label key={other.row.key} className="tick">
                  <input
                    type="checkbox"
                    checked={some.includes(other.row.key)}
                    onChange={(event) =>
                      setSome(event.target.checked ? [...some, other.row.key] : some.filter((key) => key !== other.row.key))
                    }
                  />
                  {wordsOf(other)}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </Question>
  );
}

const shotFields: { key: 'size' | 'angle' | 'movement' | 'audio'; label: string; choices: [string, string][] }[] = [
  { key: 'size', label: 'Size', choices: sizeChoices.map(({ short, name }) => [short, name]) },
  { key: 'angle', label: 'Angle', choices: angleChoices.map((angle) => [angle, '']) },
  { key: 'movement', label: 'Movement', choices: movementChoices.map((movement) => [movement, '']) },
  { key: 'audio', label: 'Audio', choices: [] },
];

function ShotQuestion({ words, onAnswer, ...props }: QuestionProps & { words: string; onAnswer: (cells: ShotAnswers[string]) => void }) {
  // Anything already in your description is filled in. Nothing is guessed.
  const [cells, setCells] = useState<Record<string, string>>(() => ({ ...readShot(words), audio: '' }));
  const list = useId();
  return (
    <Question title="Anything to add to this shot?" {...props} onSubmit={() => onAnswer(cells)}>
      <div className="shot-fields">
        {shotFields.map(({ key, label, choices }, index) => (
          <label key={key}>
            {label}
            <input
              type="text"
              value={cells[key]}
              autoFocus={index === 0}
              list={choices.length > 0 ? `${list}${key}` : undefined}
              onChange={(event) => setCells({ ...cells, [key]: event.target.value })}
            />
            {choices.length > 0 && (
              <datalist id={`${list}${key}`}>
                {choices.map(([value, name]) => (
                  <option key={value} value={value} label={name || undefined} />
                ))}
              </datalist>
            )}
          </label>
        ))}
      </div>
    </Question>
  );
}

const sureness = { sure: 'Sure', likely: 'Likely', unsure: 'Unsure' };

/** A line that's in place already, shown so you can see what's around the others. */
function FinishedRow({ row }: { row: NoteRow }) {
  return (
    <tr className="finished">
      <td />
      <td>{row.text}</td>
      <td>{row.type && typeName(row.type)}</td>
      <td>Already in place</td>
    </tr>
  );
}

function PreviewRow(props: {
  result: Result;
  names: string[];
  answer: Answer | undefined;
  onChange: (part: Answer) => void;
}) {
  const { result, names, answer, onChange } = props;
  const { row, type, lines, isUsed, isChange, finding, needsName } = result;
  const list = useId();
  const canTick = isChange || finding.confidence === 'unsure';
  // Whatever else it's likely to be is one click away.
  const isPlain = finding.type === 'action' && finding.options.length === 1;
  const likely: CleanType[] = finding.isDirection
    ? ['parenthetical', 'action']
    : isPlain
      ? ['action', 'dialogue', 'voiceover', 'shot']
      : [...finding.options, finding.type, 'action'];
  const quick = [...new Set(likely)].filter((one) => one !== type || !isUsed).slice(0, 3);
  const choose = (one: CleanType) => onChange({ type: one, isUsed: true });
  return (
    <tr className={isUsed ? undefined : 'unused'}>
      <td>
        {canTick && (
          <input
            type="checkbox"
            aria-label={`Change “${row.text}”`}
            checked={isUsed}
            onChange={(event) => onChange({ isUsed: event.target.checked })}
          />
        )}
      </td>
      <td>{row.text}</td>
      <td>
        <span className="inline">
          <select aria-label={`Type of “${row.text}”`} value={type} onChange={(event) => choose(event.target.value as CleanType)}>
            {cleanTypes.map((one) => (
              <option key={one} value={one}>
                {typeName(one)}
              </option>
            ))}
          </select>
          <span className="quick">
            {quick.map((one) => (
              <button key={one} data-tip={`Make it ${typeName(one)}`} onClick={() => choose(one)}>
                {typeName(one)}
              </button>
            ))}
          </span>
        </span>
        {isSpoken(type) && (needsName || answer?.name !== undefined) && (
          <span className="inline">
            <input
              type="text"
              aria-label="Who’s speaking"
              placeholder="Who’s speaking?"
              list={list}
              value={answer?.name ?? ''}
              onChange={(event) => onChange({ name: event.target.value })}
            />
            <datalist id={list}>
              {names.map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          </span>
        )}
        {isChange &&
          lines.map((line, index) => (
            <div key={index} className={`after ${line.type}`}>
              {line.type === 'character' ? (textOfRuns(line.runs) || 'Unassigned') + (line.vo ? ' (V.O.)' : '') : textOfRuns(line.runs)}
            </div>
          ))}
      </td>
      <td className={answer?.type ? undefined : finding.confidence}>
        {answer?.type ? 'Your choice' : sureness[finding.confidence]}
        {!answer?.type && <small className="quiet">{finding.why}</small>}
      </td>
    </tr>
  );
}

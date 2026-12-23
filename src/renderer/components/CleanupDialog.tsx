import { type FormEvent, useEffect, useId, useMemo, useState } from 'react';
import { type Answer, type Answers, isSpoken, type Notes, readNotes, type Result, shape } from '../../shared/cleanup/cleanup';
import { type CleanType, cleanTypes, nameKey } from '../../shared/cleanup/rules';
import { readShot } from '../../shared/cleanup/shot-words';
import { textOfRuns } from '../../shared/convert/inline';
import { type ElementChoice, elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import { applyCleanup, type ShotAnswers } from '../editor/cleanup-commands';
import type { Session } from '../session';
import { Dialog } from './Dialog';
import { formatCount } from './format';

type Range = 'selection' | 'scene' | 'all';
type Stage = 'start' | 'questions' | 'preview';

const typeName = (type: CleanType) => elementChoices.find(({ choice }) => choice === (type as ElementChoice))!.name;
const wordsOf = ({ lines }: Result) => textOfRuns(lines.at(-1)?.runs ?? []);

/** Sorts rough notes into script elements. It asks, shows you everything first, then changes it all at once. */
export function CleanupDialog({ app, session, onClose }: { app: App; session: Session; onClose: () => void }) {
  const { editor } = session;
  const { selection } = editor.state;
  const { scene } = editor.snapshot.value;
  const [range, setRange] = useState<Range>(!selection.empty ? 'selection' : 'all');
  const [stage, setStage] = useState<Stage>('start');
  const [answers, setAnswers] = useState<Answers>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<ShotAnswers>({});
  const [removeEmpty, setRemoveEmpty] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const notes = useMemo(() => {
    const { from, to } =
      range === 'selection' ? selection : range === 'scene' && scene ? scene : { from: 0, to: editor.doc.content.size };
    return readNotes(editor.doc, from, to);
  }, [editor, range, selection, scene]);
  const results = useMemo(() => shape(notes, answers), [notes, answers]);
  const listed = results.filter(({ isChange, finding }) => isChange || finding.confidence === 'unsure');
  const chosen = listed.filter(({ isUsed, isChange }) => isUsed && isChange).length;

  const answer = (keys: string[], part: Answer) =>
    setAnswers((now) => ({ ...now, ...Object.fromEntries(keys.map((key) => [key, { ...now[key], ...part }])) }));
  const skip = (...keys: string[]) => setSkipped((now) => new Set([...now, ...keys]));

  // The next thing worth asking. Answering one can settle others, so this is worked out each time.
  const question = useMemo(() => {
    for (const result of results) {
      const { key } = result.row;
      if (result.finding.confidence === 'unsure' && !answers[key]?.type && !skipped.has(`type ${key}`)) {
        return { kind: 'type' as const, result };
      }
      if (result.needsName && result.isUsed && !skipped.has(`name ${key}`)) return { kind: 'name' as const, result };
    }
    const shot = results.find(({ type, isUsed, row }) => type === 'shot' && isUsed && !skipped.has(`shot ${row.key}`));
    return shot && { kind: 'shot' as const, result: shot };
  }, [results, answers, skipped]);

  const now: Stage = stage === 'questions' && !question ? 'preview' : stage;
  const litLine = now === 'questions' ? question!.result.row.lineId : null;
  useEffect(() => {
    editor.light(litLine);
    return () => editor.light(null);
  }, [editor, litLine]);

  const apply = async () => {
    setIsSaving(true);
    try {
      await window.bridge.keepBackup(session.film, session.change());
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
    if (editor.apply(applyCleanup(editor.state, notes, results, details, removeEmpty))) {
      app.say('Cleaned up. Undo puts everything back, and a copy from before is in your backups.');
    }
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
    const shared = { key: `${kind} ${key}`, result, onSkipAll: () => setStage('preview'), onClose };
    if (kind === 'type') {
      const same = results.filter(({ row }) => nameKey(row.text) === nameKey(result.row.text)).map(({ row }) => row.key);
      return (
        <TypeQuestion
          {...shared}
          onSkip={() => skip(...same.map((one) => `type ${one}`))}
          onAnswer={(type) => answer(same, { type })}
        />
      );
    }
    if (kind === 'name') {
      return (
        <NameQuestion
          {...shared}
          names={namesFor(notes, results)}
          others={results.filter((one) => one.needsName && one.isUsed && one.type === result.type)}
          onSkip={() => skip(`name ${key}`)}
          onAnswer={(name, keys) => answer(keys, { name })}
        />
      );
    }
    return (
      <ShotQuestion
        {...shared}
        onSkip={() => skip(`shot ${key}`)}
        onAnswer={(cells) => {
          setDetails((all) => ({ ...all, [key]: cells }));
          skip(`shot ${key}`);
        }}
      />
    );
  }

  return (
    <Dialog title="Check the changes" className="wide cleanup" onClose={onClose}>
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
            {listed.map((result) => (
              <PreviewRow
                key={result.row.key}
                result={result}
                names={namesFor(notes, results)}
                name={answers[result.row.key]?.name}
                onChange={(part) => answer([result.row.key], part)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <footer>
        {notes.empty.length > 0 && (
          <label className="tick">
            <input type="checkbox" checked={removeEmpty} onChange={(event) => setRemoveEmpty(event.target.checked)} />
            Take out {formatCount(notes.empty.length, 'empty line')}
          </label>
        )}
        <span className="quiet">
          {chosen} of {formatCount(listed.length, 'line')} ticked
        </span>
        <button onClick={onClose}>Cancel</button>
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

/** Names in the script and in these notes, then any you've just given. */
function namesFor({ names }: Notes, results: Result[]): string[] {
  const found = results.flatMap(({ lines, isUsed }) =>
    lines.filter(({ type }) => isUsed && type === 'character').map(({ runs }) => textOfRuns(runs).replace(/(\s*\([^)]*\))+$/, '')),
  );
  return [...new Set([...names, ...found.map(nameKey)])].filter(Boolean);
}

interface QuestionProps {
  result: Result;
  onSkip: () => void;
  onSkipAll: () => void;
  onClose: () => void;
}

function Question(props: QuestionProps & { title: string; children: React.ReactNode; onSubmit?: () => void; canApply?: boolean }) {
  const { title, result, children, onSkip, onSkipAll, onClose, onSubmit, canApply = true } = props;
  return (
    <Dialog title={title} className="small question" onClose={onClose}>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (canApply) onSubmit?.();
        }}
      >
        <p className="asked-line">{wordsOf(result) || result.row.text}</p>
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

function TypeQuestion({ onAnswer, ...props }: QuestionProps & { onAnswer: (type: CleanType) => void }) {
  const { options } = props.result.finding;
  const others = cleanTypes.filter((type) => !options.includes(type));
  return (
    <Question title="What is this?" {...props}>
      <div className="group">
        {options.map((type) => (
          <button type="button" key={type} onClick={() => onAnswer(type)}>
            {typeName(type)}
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

function NameQuestion(
  props: QuestionProps & { names: string[]; others: Result[]; onAnswer: (name: string, keys: string[]) => void },
) {
  const { result, names, others, onAnswer } = props;
  const [name, setName] = useState('');
  const [isNarrator, setIsNarrator] = useState(false);
  const [use, setUse] = useState<'this' | 'all' | 'some'>('this');
  const [some, setSome] = useState<string[]>([result.row.key]);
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
      {...props}
      canApply={final !== '' && (use !== 'some' || some.length > 0)}
      onSubmit={() =>
        onAnswer(final, use === 'this' ? [result.row.key] : use === 'all' ? others.map(({ row }) => row.key) : some)
      }
    >
      <div className="inline">
        <input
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
      {others.length > 1 && (
        <fieldset>
          <legend>Use for</legend>
          {radio('this', 'This line')}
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
                  {wordsOf(other) || other.row.text}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </Question>
  );
}

const shotFields = { size: 'Size', angle: 'Angle', movement: 'Movement', audio: 'Audio' };

function ShotQuestion({ onAnswer, ...props }: QuestionProps & { onAnswer: (cells: ShotAnswers[string]) => void }) {
  // Anything already in your description is filled in. Nothing is guessed.
  const [cells, setCells] = useState<Record<string, string>>(() => ({ ...readShot(wordsOf(props.result)), audio: '' }));
  return (
    <Question title="Anything to add to this shot?" {...props} onSubmit={() => onAnswer(cells)}>
      <div className="shot-fields">
        {Object.entries(shotFields).map(([key, label], index) => (
          <label key={key}>
            {label}
            <input
              type="text"
              value={cells[key]}
              autoFocus={index === 0}
              onChange={(event) => setCells({ ...cells, [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
    </Question>
  );
}

const sureness = { sure: 'Sure', likely: 'Likely', unsure: 'Unsure' };

function PreviewRow(props: { result: Result; names: string[]; name: string | undefined; onChange: (part: Answer) => void }) {
  const { result, names, name, onChange } = props;
  const { row, type, lines, isUsed, finding, needsName } = result;
  const list = useId();
  return (
    <tr className={isUsed ? undefined : 'unused'}>
      <td>
        <input
          type="checkbox"
          aria-label={`Change “${row.text}”`}
          checked={isUsed}
          onChange={(event) => onChange({ isUsed: event.target.checked })}
        />
      </td>
      <td>{row.text}</td>
      <td>
        <span className="inline">
          <select aria-label={`Type of “${row.text}”`} value={type} onChange={(event) => onChange({ type: event.target.value as CleanType, isUsed: true })}>
            {cleanTypes.map((one) => (
              <option key={one} value={one}>
                {typeName(one)}
              </option>
            ))}
          </select>
          {isSpoken(type) && (needsName || name !== undefined) && (
            <>
              <input
                type="text"
                aria-label="Who’s speaking"
                placeholder="Who’s speaking?"
                list={list}
                value={name ?? ''}
                onChange={(event) => onChange({ name: event.target.value })}
              />
              <datalist id={list}>
                {names.map((one) => (
                  <option key={one} value={one} />
                ))}
              </datalist>
            </>
          )}
        </span>
        {lines.map((line, index) => (
          <div key={index} className={`after ${line.type}`}>
            {line.type === 'character' ? (textOfRuns(line.runs) || 'Unassigned') + (line.vo ? ' (V.O.)' : '') : textOfRuns(line.runs)}
          </div>
        ))}
      </td>
      <td className={finding.confidence}>{sureness[finding.confidence]}</td>
    </tr>
  );
}

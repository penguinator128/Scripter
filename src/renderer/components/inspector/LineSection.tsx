import type { Node } from 'prosemirror-model';
import { useDeferredValue, useMemo } from 'react';
import { type CleanType, cleanTypes, type Finding } from '../../../shared/cleanup/rules';
import { isSpoken, readAround, titleKey } from '../../../shared/cleanup/cleanup';
import { readShot } from '../../../shared/cleanup/shot-words';
import { commandList } from '../../../shared/commands';
import { choiceFor, type ElementChoice, elementChoices, extensions } from '../../../shared/script/elements';
import { findNode } from '../../../shared/script/scenes';
import { lineOf, textOf } from '../../../shared/script/schema';
import { directionMove, ignore, markShot, setLine, settleLine, sortLine, switchDirection } from '../../editor/line-commands';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { typeName } from '../CleanupDialog';
import { keepFocus } from '../controls';
import { ProblemRow, useLineProblems } from '../ProblemRow';
import type { PartProps } from './Inspector';
import { Section } from './Section';

const nameOf = (choice: ElementChoice) => elementChoices.find((one) => one.choice === choice)!.name;

function ElementSelect({ label, value, onChange }: { label: string; value: ElementChoice | ''; onChange: (choice: ElementChoice) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as ElementChoice)}>
      {!value && (
        <option value="" disabled>
          Choose…
        </option>
      )}
      {elementChoices.map(({ choice, name }) => (
        <option key={choice} value={choice}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** What a line is, what Scripter thinks it is and why, and anything worth fixing. */
export function LineSection({ app, session, line }: PartProps & { line: Node }) {
  const { editor } = session;
  const { doc } = useStore(editor.snapshot);
  const { id, type, vo, original } = lineOf(line);
  const text = textOf(line);
  const choice = choiceFor(type, vo);
  const problems = useLineProblems(app, session, id);
  const move = directionMove(doc, id);
  const isCleaned = original !== null && original.text !== text;

  return (
    <Section app={app} name="line" title="Line">
      <ElementSelect
        label="What kind of line this is"
        value={choice}
        onChange={(next) => editor.apply(setLine(editor.state, id, next))}
      />
      <p className="quiet">{commandList[`element-${choice}`].hint}</p>
      {type === 'character' && (
        <div className="group" role="group" aria-label="After the name">
          {extensions.map((extension) => (
            <button
              key={extension}
              aria-pressed={text.toUpperCase().includes(extension) || (extension === '(V.O.)' && vo)}
              data-tip={commandList[`extension-${extension}`].hint}
              onMouseDown={keepFocus}
              onClick={() => app.run(`extension-${extension}`, 'button')}
            >
              {extension}
            </button>
          ))}
        </div>
      )}
      {text.trim() && <Guess session={session} line={line} />}
      {move && (
        <div className="check-fixes">
          <button onMouseDown={keepFocus} onClick={() => editor.apply(switchDirection(editor.state, id))}>
            {move === 'out' ? 'Move to the Far Left' : 'Move Into the Speech'}
          </button>
        </div>
      )}
      {isCleaned && (
        <>
          <p className="quiet">Before Cleanup: “{original.text}”</p>
          <div className="check-fixes">
            <button onMouseDown={keepFocus} onClick={() => app.run('restore-original', 'button')}>
              Restore Original Text
            </button>
          </div>
        </>
      )}
      {problems.length > 0 && (
        <ul>
          {problems.map((problem) => (
            <ProblemRow key={`${problem.kind} ${problem.subject}`} app={app} session={session} problem={problem} isHere />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Whether what a line looks like is what it already is. */
const isSame = (choice: ElementChoice, type: CleanType) =>
  choice === type || (choice === 'dialogue' && isSpoken(type)) || (choice === 'voiceover' && type === 'character');

const capitalise = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** What Scripter would make of the line on its own, and why. It never changes anything until you click. */
function Guess({ session, line }: { session: Session; line: Node }) {
  const { editor } = session;
  // It can wait a moment while you're typing.
  const doc = useDeferredValue(useStore(editor.snapshot).doc);
  const { id, type, vo, original } = lineOf(line);
  const finding = useMemo(() => (findNode(doc, id) ? readAround(doc, id)?.result.finding : undefined), [doc, id]);
  const choice = choiceFor(type, vo);
  if (!finding || !(cleanTypes as readonly string[]).includes(choice)) return null;

  const button = (name: string, run: () => void, isMain = false) => (
    <button key={name} className={isMain ? 'main' : undefined} onMouseDown={keepFocus} onClick={run}>
      {name}
    </button>
  );
  const make = (one: CleanType) =>
    button(typeName(one), () => editor.apply(one === choice ? settleLine(editor.state, id) : sortLine(editor.state, id, one)));

  if (finding.about) {
    const title = finding.about;
    return (
      <Thought finding={finding} says={`Is “${title.split(/\s/)[0]}” a shot type here?`}>
        {button('Yes, It’s a Shot', () => editor.apply(markShot(editor.state, id, { size: 'MS' })))}
        {button('No, It’s a Name', () => editor.apply(ignore(editor.state, titleKey(title))))}
      </Thought>
    );
  }
  // Settled by you, or by Cleanup, so it's only worth a word when they agree.
  const isSettled = original !== null || choice !== 'action';
  if (finding.confidence === 'unsure') {
    if (isSettled) return null;
    return (
      <Thought finding={finding} says="This could be a few things.">
        {finding.options.map(make)}
      </Thought>
    );
  }
  if (isSame(choice, finding.type)) return <Thought finding={finding} says="Looks right." />;
  // Anything can be plain action, so that's no reason to doubt what you've chosen.
  if (finding.type === 'action' || original !== null) return null;
  const details = finding.type === 'shot' ? Object.entries(readShot(textOf(line))).filter(([, value]) => value) : [];
  return (
    <Thought
      finding={finding}
      says={isSettled ? `It could also be ${typeName(finding.type)}.` : `Looks like ${typeName(finding.type)}.`}
      more={details.length > 0 ? `It’d fill in ${details.map(([name, value]) => `${capitalise(name)}: ${value}`).join(', ')}.` : ''}
    >
      {button(`Make It ${typeName(finding.type)}`, () => editor.apply(sortLine(editor.state, id, finding.type)), true)}
      {finding.options.filter((one) => one !== finding.type && one !== choice).map(make)}
      {button('It’s Fine', () => editor.apply(settleLine(editor.state, id)))}
    </Thought>
  );
}

function Thought(props: { finding: Finding; says: string; more?: string; children?: React.ReactNode }) {
  const { finding, says, more, children } = props;
  return (
    <div className="thought">
      <p>
        {says} <span className="quiet">{finding.why}</span>
        {more && <span className="quiet"> {more}</span>}
      </p>
      {children && <div className="check-fixes">{children}</div>}
    </div>
  );
}

/** A few lines at once: change them all, or sort them out with Cleanup. */
export function SeveralLines({ app, session, lines }: PartProps & { lines: Node[] }) {
  const { editor } = session;
  const choices = new Set(lines.map((line) => choiceFor(lineOf(line).type, lineOf(line).vo)));
  return (
    <Section app={app} name="line" title={`${lines.length} Lines`}>
      <ElementSelect
        label="What kind of lines these are"
        value={choices.size === 1 ? [...choices][0]! : ''}
        onChange={(choice) => editor.setElement(choice)}
      />
      <p className="quiet">
        {choices.size === 1 ? `They’re all ${nameOf([...choices][0]!)}.` : 'Choosing one changes every line you’ve selected.'}
      </p>
      <div className="check-fixes">
        <button onMouseDown={keepFocus} onClick={() => app.run('cleanup', 'button')}>
          Cleanup…
        </button>
      </div>
    </Section>
  );
}

import { useCallback } from 'react';
import { angleChoices, movementChoices, sizeChoices } from '../../shared/cleanup/shot-words';
import { choiceFor, elementChoices } from '../../shared/script/elements';
import { characterName, findNode } from '../../shared/script/scenes';
import { lineOf, textOf } from '../../shared/script/schema';
import { type ShotField, shotFields } from '../../shared/script/shot-list';
import { shotsIn } from '../../shared/script/shots';
import type { App } from '../app';
import { runEdit } from '../clipboard';
import { canBeShot, directionMove, markShot, setLine, switchDirection } from '../editor/line-commands';
import { toneSpot } from '../editor/tone-commands';
import { canHighlight } from '../editor/sticky-commands';
import type { Session } from '../session';
import { addShotFromScript, linkMenu, rememberChoice } from '../shots';
import { highlightMenu } from '../stickies';
import { useStore } from '../store';
import { tagMenu } from '../tagging';
import { type MenuChoice, PopupMenu } from './PopupMenu';

/** What you can do with whatever you've right-clicked in the script. */
export function ScriptMenu({ app, session }: { app: App; session: Session }) {
  const menu = useStore(session.scriptMenu);
  const { editor } = session;
  const close = useCallback(() => {
    session.scriptMenu.set(null);
    session.editor.focus();
  }, [session]);
  const line = menu && findNode(editor.doc, menu.line)?.node;
  if (!menu || !line) return null;
  const { mistake, suggestions } = menu;
  const { type, vo } = lineOf(line);
  const { selection } = editor.state;
  const { doc, scenes } = editor.snapshot.value;
  const hasSeveral = !selection.$from.sameParent(selection.$to);
  const move = directionMove(doc, menu.line);
  const tagging = tagMenu(app, session);
  const linking = linkMenu(app, session);
  const speaker = type === 'character' ? characterName(textOf(line)) : '';

  const spelling: MenuChoice[] = mistake
    ? [
        ...(suggestions ?? []).map((word) => ({
          name: word,
          run: () => editor.replaceText(mistake.from, mistake.to, word),
        })),
        { name: `Add “${mistake.word}” to Dictionary`, separate: true, run: () => app.allowWord(mistake.word) },
      ]
    : [];

  const cells = shotsIn(doc, scenes).find((shot) => shot.line === menu.line)?.cells;
  const shotChoice = (column: ShotField, value: string, name = value, rest: Partial<MenuChoice> = {}): MenuChoice => ({
    name,
    isTicked: cells?.[column].toLowerCase() === value.toLowerCase(),
    run: () => {
      if (editor.apply(markShot(editor.state, menu.line, { [column]: value }))) app.say(`${name}. It’s in the Shot List too.`);
    },
    ...rest,
  });
  /** What you've added to a drop-down yourself, and a way to add something else. */
  const ownChoices = (column: 'size' | 'angle' | 'movement'): MenuChoice[] => [
    ...(app.preferences.value.shotChoices[column] ?? []).map((value) => shotChoice(column, value)),
    {
      name: `Custom ${shotFields[column].name}…`,
      run: async () => {
        const { name } = shotFields[column];
        const words = (await app.askFor({ title: `Custom ${name}`, label: name, value: '', button: 'Use It' }))?.trim();
        if (!words || !editor.apply(markShot(editor.state, menu.line, { [column]: words }))) return;
        rememberChoice(app, column, words);
        app.say(`${words}. It’s in the Shot List too.`);
      },
    },
  ];
  const shots: MenuChoice[] = canBeShot(line)
    ? [
        {
          name: 'Shot Type',
          separate: true,
          choices: [
            ...sizeChoices.map(({ short, name }) => shotChoice('size', short, name, { detail: short })),
            ...ownChoices('size'),
            ...angleChoices.map((angle, index) => shotChoice('angle', angle, angle, { separate: index === 0 })),
            ...ownChoices('angle'),
          ],
        },
        { name: 'Camera Movement', choices: [...movementChoices.map((movement) => shotChoice('movement', movement)), ...ownChoices('movement')] },
      ]
    : [];

  return (
    <PopupMenu
      label="Script"
      x={menu.x}
      y={menu.y}
      message={mistake ? (suggestions === null ? 'Looking…' : suggestions.length === 0 ? 'No suggestions' : undefined) : undefined}
      onClose={close}
      choices={[
        ...spelling,
        ...shots,
        ...(move
          ? [
              {
                name: move === 'out' ? 'Move to the Far Left' : 'Move Into the Speech',
                separate: true,
                run: () => void editor.apply(switchDirection(editor.state, menu.line)),
              },
            ]
          : []),
        { name: 'Link to Shot', separate: shots.length === 0, ...(linking ?? { isOff: true }) },
        { name: 'Add a Shot Here', run: () => addShotFromScript(app, session) },
        tagging
          ? { name: 'Tag Element', ...tagging }
          : { name: 'Tag Element', isOff: true },
        canHighlight(editor.state)
          ? { name: 'Highlight', choices: highlightMenu(app, session) }
          : { name: 'Highlight', isOff: true },
        { name: 'Add Sticky Note', run: () => app.run('add-note', 'menu') },
        ...(toneSpot(editor.state) ? [{ name: 'Tone…', run: () => app.run('tone', 'menu') }] : []),
        ...(speaker ? [{ name: `Open ${speaker}’s Page`, run: () => app.inspect({ kind: 'character', name: speaker }) }] : []),
        {
          name: 'Line Type',
          choices: elementChoices.map(({ choice, name }) => ({
            name,
            isTicked: !hasSeveral && choice === choiceFor(type, vo),
            run: () => void (hasSeveral ? editor.setElement(choice) : editor.apply(setLine(editor.state, menu.line, choice))),
          })),
        },
        ...(hasSeveral ? [{ name: 'Cleanup…', run: () => app.run('cleanup', 'menu') }] : []),
        { name: 'Cut', separate: true, isOff: selection.empty, run: () => void runEdit(app, 'cut') },
        { name: 'Copy', isOff: selection.empty, run: () => void runEdit(app, 'copy') },
        { name: 'Paste', run: () => void runEdit(app, 'paste') },
      ]}
    />
  );
}

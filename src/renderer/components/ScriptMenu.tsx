import { useCallback } from 'react';
import { angleChoices, movementChoices, sizeChoices } from '../../shared/cleanup/shot-words';
import { choiceFor, elementChoices } from '../../shared/script/elements';
import { findNode } from '../../shared/script/scenes';
import { lineOf } from '../../shared/script/schema';
import type { ShotColumn } from '../../shared/script/shot-list';
import { gatherShots } from '../../shared/script/shots';
import type { App } from '../app';
import { runEdit } from '../clipboard';
import { canBeShot, directionMove, markShot, setLine, switchDirection } from '../editor/line-commands';
import type { Session } from '../session';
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
  const { doc, scenes, settings } = editor.snapshot.value;
  const hasSeveral = !selection.$from.sameParent(selection.$to);
  const move = directionMove(doc, menu.line);
  const tagging = tagMenu(app, session);

  const spelling: MenuChoice[] = mistake
    ? [
        ...(suggestions ?? []).map((word) => ({
          name: word,
          run: () => editor.replaceText(mistake.from, mistake.to, word),
        })),
        { name: `Add “${mistake.word}” to Dictionary`, separate: true, run: () => app.allowWord(mistake.word) },
      ]
    : [];

  const cells = gatherShots(doc, scenes, settings.shotList).find((shot) => shot.line === menu.line)?.cells;
  const shotChoice = (column: ShotColumn, value: string, name = value, rest: Partial<MenuChoice> = {}): MenuChoice => ({
    name,
    isTicked: cells?.[column].toLowerCase() === value.toLowerCase(),
    run: () => {
      if (editor.apply(markShot(editor.state, menu.line, { [column]: value }))) app.say(`${name}. It’s in the Shot List too.`);
    },
    ...rest,
  });
  const shots: MenuChoice[] = canBeShot(line)
    ? [
        {
          name: 'Shot Type',
          separate: true,
          choices: [
            ...sizeChoices.map(({ short, name }) => shotChoice('size', short, name, { detail: short })),
            ...angleChoices.map((angle, index) => shotChoice('angle', angle, angle, { separate: index === 0 })),
          ],
        },
        { name: 'Camera Movement', choices: movementChoices.map((movement) => shotChoice('movement', movement)) },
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
        tagging
          ? { name: 'Tag Element', separate: shots.length === 0, ...tagging }
          : { name: 'Tag Element', separate: shots.length === 0, isOff: true },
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

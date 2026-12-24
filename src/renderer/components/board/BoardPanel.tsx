import { useRef, useState } from 'react';
import { type Board, boardsIn, connect, emptyBoard } from '../../../shared/script/board';
import { newId } from '../../../shared/script/schema';
import type { App } from '../../app';
import { changeBoard } from '../../known';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { BoardOrderDialog } from '../BoardOrderDialog';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { Segments } from '../people-parts';
import { type MenuChoice, PopupMenu } from '../PopupMenu';
import { FollowStoryline } from '../storyline-parts';
import { BeatList } from './BeatList';
import { BoardCanvas } from './BoardCanvas';

/** Your boards, one at a time. The one for beats can be a list as well. */
export function BoardPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { boards: saved } = useStore(editor.snapshot).settings;
  const view = useStore(session.boardView);
  const boardId = useStore(session.board);
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [isOrdering, setIsOrdering] = useState(false);
  const showNext = useRef<() => void>(() => {});
  /** Whether you've gone to a board yourself, rather than opening this panel. */
  const isOpened = useRef(false);

  const boards = boardsIn(saved);
  const board = boards.find(({ id }) => id === boardId) ?? boards[0]!;
  const isList = Boolean(board.hasAllBeats) && view.isList;
  const change = (make: (board: Board) => Board) => editor.apply(changeBoard(editor, board.id, make));

  const open = (id: string) => {
    isOpened.current = true;
    session.board.set(id);
  };
  const add = async () => {
    const name = await app.askFor({ title: 'New Board', label: 'Board name', value: '', button: 'Add' });
    if (!name) return;
    const id = newId();
    editor.changeSettings({ boards: [...boards, emptyBoard(id, name)] });
    open(id);
  };
  const rename = async () => {
    const name = await app.askFor({ title: 'Rename Board', label: 'Board name', value: board.name, button: 'Rename' });
    if (name) change((now) => ({ ...now, name }));
  };
  const remove = () => {
    const others = boards.filter(({ id }) => id !== board.id);
    editor.changeSettings({ boards: others });
    session.board.set(others[0]!.id);
    app.sayWithUndo(`The “${board.name}” board is deleted. Your script’s just the same.`, session);
  };
  const connectAll = () =>
    change((now) => {
      const inOrder = editor.snapshot.value.scenes.flatMap(({ id }) => now.nodes.filter(({ kind, link }) => kind === 'scene' && link === id));
      return inOrder.slice(1).reduce((all, node, index) => connect(all, inOrder[index]!.id, node.id, newId()), now);
    });
  // There's always a board for beats, and at least one other.
  const canDelete = !board.hasAllBeats && boards.length > 2;
  const choices = (): MenuChoice[] => [
    ...(board.hasAllBeats
      ? []
      : [
          { name: 'Connect Scenes in Script Order', run: connectAll },
          {
            name: 'Show Every Scene',
            isTicked: board.hasAllScenes,
            run: () => void change((now) => ({ ...now, hasAllScenes: !now.hasAllScenes, removed: [] })),
          },
        ]),
    { name: 'New Board…', separate: !board.hasAllBeats, run: add },
    { name: 'Rename Board…', run: rename },
    ...(canDelete ? [{ name: 'Delete Board', separate: true, run: remove }] : []),
  ];

  return (
    <div className="board">
      <header>
        <div role="tablist" aria-label="Boards">
          {boards.map(({ id, name }) => (
            <button
              key={id}
              role="tab"
              aria-selected={id === board.id}
              onClick={() => open(id)}
              onDoubleClick={rename}
              onContextMenu={(event) => {
                event.preventDefault();
                session.board.set(id);
                setMenu({ x: event.clientX, y: event.clientY });
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button className="tool" aria-label="New board" {...tip('New Board', 'For one scene, one idea, or anything else')} onClick={add}>
          <Icon name="add" />
        </button>
        <button
          className="tool"
          aria-label="Board options"
          data-tip="Board Options"
          aria-haspopup="menu"
          onClick={({ currentTarget }) => {
            const { left, bottom } = currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 2 });
          }}
        >
          <Icon name="more" />
        </button>
        <span className="space" />
        {board.hasAllBeats && (
          <Segments
            label="Show beats as"
            value={isList ? 'list' : 'cards'}
            choices={{ cards: 'Cards', list: 'List' }}
            onChange={(value) => session.boardView.set({ ...view, isList: value === 'list' })}
          />
        )}
        <FollowStoryline app={app} session={session} />
        {!isList && (
          <button className="tool with-text" {...tip('Apply Board Order', 'Puts the script in the order things are connected here. You see it first.')} onClick={() => setIsOrdering(true)}>
            Apply Board Order…
          </button>
        )}
        <input
          type="search"
          placeholder="Search"
          aria-label="Search the board"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && showNext.current()}
        />
      </header>
      {isList ? (
        <BeatList app={app} session={session} search={search} />
      ) : (
        <BoardCanvas key={board.id} app={app} session={session} board={board} search={search} showNext={showNext} isOpened={isOpened.current} />
      )}
      {menu && <PopupMenu label="Board" x={menu.x} y={menu.y} choices={choices()} onClose={() => setMenu(null)} />}
      {isOrdering && <BoardOrderDialog app={app} session={session} board={board} onClose={() => setIsOrdering(false)} />}
    </div>
  );
}

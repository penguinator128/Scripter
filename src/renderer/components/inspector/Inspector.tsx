import type { Node } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { choiceFor, elementChoices } from '../../../shared/script/elements';
import { characterName, findNode } from '../../../shared/script/scenes';
import { lineOf, textOf } from '../../../shared/script/schema';
import { actName, storylineName } from '../../../shared/script/plan';
import { listStickies } from '../../../shared/script/stickies';
import type { App } from '../../app';
import { tagAt } from '../../editor/tag-commands';
import { currentLine } from '../../editor/typing';
import type { Inspected } from '../../inspected';
import { knownIn } from '../../known';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { useItems } from '../item-parts';
import { useCast } from '../people-parts';
import { useShots } from '../shot-parts';
import { AutoTagList, AutoTagSection } from './AutoTag';
import { FrameSection, LinkSection, nodeName, NodeSection, useBoard } from './BoardSections';
import { CharacterPage } from './CharacterPage';
import { ItemSection } from './ItemSection';
import { LineSection, SeveralLines } from './LineSection';
import { LocationPage } from './LocationPage';
import { Overview } from './Overview';
import { CharacterSection } from './PeopleSections';
import { ActSection, BeatSection, StorylineSection, useActs } from './PlanSections';
import { SceneSection } from './SceneSection';
import { ShotSection } from './ShotSection';
import { StickySection } from './StickySection';

export interface PartProps {
  app: App;
  session: Session;
}

/** Everything about whatever you've clicked. In the script, that's the line you're on and its scene. */
export function Inspector({ app, session }: PartProps) {
  const snapshot = useStore(session.editor.settled);
  const { scenes } = snapshot;
  const known = knownIn(snapshot);
  const inspected = useStore(session.inspected);
  const board = useBoard(session, 'board' in inspected ? inspected.board : null);
  const { shots } = useShots({ app, session });
  const { items } = useItems(session);
  const { cast, locations } = useCast(session);
  const acts = useActs(session);
  const shared = { app, session };

  // Anything that's since been deleted leaves the Inspector following the cursor.
  switch (inspected.kind) {
    case 'script':
      return (
        <Parts {...shared} path={[]}>
          <Overview {...shared} />
          <AutoTagSection {...shared} />
        </Parts>
      );
    case 'auto-tag':
      return (
        <Parts {...shared} path={[['Auto Tag']]}>
          <AutoTagList {...shared} />
        </Parts>
      );
    case 'scene': {
      const scene = scenes.find(({ id }) => id === inspected.id);
      if (!scene) break;
      return (
        <Parts {...shared} path={[[`Scene ${scene.number}`]]}>
          <SceneSection key={`scene ${scene.id}`} {...shared} scene={scene} />
        </Parts>
      );
    }
    case 'shot': {
      const shot = shots.find(({ id }) => id === inspected.id);
      if (!shot) break;
      const scene = scenes.find(({ id }) => id === shot.sceneId);
      return (
        <Parts {...shared} path={[...(scene ? [sceneStep(scene)] : []), [`Shot ${shot.number}`]]}>
          <ShotSection key={`shot ${shot.id}`} {...shared} shot={shot} />
        </Parts>
      );
    }
    case 'item': {
      const item = items.find(({ id, same }) => id === inspected.id || same.includes(inspected.id));
      if (!item) break;
      const person = cast.find(({ about }) => about.name === item.person);
      return person ? (
        <Parts {...shared} path={[[person.name]]}>
          <CharacterPage key={person.name} {...shared} character={person} />
        </Parts>
      ) : (
        <Parts {...shared} path={[[item.name || 'Element']]}>
          <ItemSection key={`item ${item.id}`} {...shared} item={item} />
        </Parts>
      );
    }
    case 'character': {
      const character = cast.find(({ name }) => name === inspected.name);
      if (!character) break;
      return (
        <Parts {...shared} path={[[character.name]]}>
          <CharacterPage key={character.name} {...shared} character={character} />
        </Parts>
      );
    }
    case 'location': {
      const location = locations.find(({ name }) => name === inspected.name);
      if (!location) break;
      return (
        <Parts {...shared} path={[[location.name]]}>
          <LocationPage key={location.name} {...shared} location={location} />
        </Parts>
      );
    }
    case 'sticky': {
      const note = listStickies(snapshot.doc, scenes, snapshot.settings.stickies.filter(({ id }) => id === inspected.id))[0];
      if (!note) break;
      return (
        <Parts {...shared} path={[...(note.scene ? [sceneStep(note.scene)] : []), ['Sticky Note']]}>
          <StickySection key={`sticky ${note.sticky.id}`} {...shared} note={note} />
        </Parts>
      );
    }
    case 'beat': {
      const beat = known.beats.get(inspected.id);
      if (!beat) break;
      const { scene } = beat;
      return (
        <Parts {...shared} path={[[beat.title.trim() || 'Beat']]}>
          <BeatSection key={`beat ${beat.id}`} {...shared} beat={beat} />
          {scene && <SceneSection key={`scene ${scene.id}`} {...shared} scene={scene} />}
        </Parts>
      );
    }
    case 'act': {
      const index = acts.findIndex(({ id }) => id === inspected.id);
      if (index < 0) break;
      return (
        <Parts {...shared} path={[[actName(acts[index]!, index)]]}>
          <ActSection key={inspected.id} {...shared} act={acts[index]!} />
        </Parts>
      );
    }
    case 'storyline': {
      const { storylines } = snapshot.settings;
      const index = storylines.findIndex(({ id }) => id === inspected.id);
      if (index < 0) break;
      return (
        <Parts {...shared} path={[[storylineName(storylines[index]!, index)]]}>
          <StorylineSection key={inspected.id} {...shared} storyline={storylines[index]!} index={index} />
        </Parts>
      );
    }
    case 'node': {
      const node = board?.nodes.find(({ id }) => id === inspected.id);
      if (!board || !node) break;
      const beat = node.kind === 'beat' ? known.beats.get(node.link ?? '') : undefined;
      const scene = beat ? beat.scene : node.kind === 'scene' ? scenes.find(({ id }) => id === node.link) : undefined;
      const shot = node.kind === 'shot' ? shots.find(({ line }) => line !== null && line === node.link) : undefined;
      const person = node.kind === 'character' ? cast.find(({ name }) => name === characterName(node.text)) : undefined;
      return (
        <Parts {...shared} path={[[board.name], [nodeName(node, known)]]}>
          {beat && <BeatSection key={`beat ${beat.id}`} {...shared} beat={beat} />}
          <NodeSection key={node.id} {...shared} board={board} node={node} />
          {scene && <SceneSection key={`scene ${scene.id}`} {...shared} scene={scene} />}
          {shot && <ShotSection key={`shot ${shot.id}`} {...shared} shot={shot} />}
          {person && <CharacterPage key={person.name} {...shared} character={person} />}
        </Parts>
      );
    }
    case 'link': {
      const link = board?.links.find(({ id }) => id === inspected.id);
      if (!board || !link) break;
      return (
        <Parts {...shared} path={[[board.name], ['Connection']]}>
          <LinkSection key={link.id} {...shared} board={board} link={link} />
        </Parts>
      );
    }
    case 'frame': {
      const frame = board?.frames.find(({ id }) => id === inspected.id);
      if (!board || !frame) break;
      return (
        <Parts {...shared} path={[[board.name], [frame.name || 'Area']]}>
          <FrameSection key={frame.id} {...shared} board={board} frame={frame} />
        </Parts>
      );
    }
  }
  return <AtCursor {...shared} />;
}

// A heading and its scene share an ID, and so do a shot and its line, so every key below says what it's for.
type Step = [name: string, goes?: Inspected];
const sceneStep = ({ id, number }: { id: string; number: string }): Step => [`Scene ${number}`, { kind: 'scene', id }];

/** Where this is, and a way back out: Script, then the scene, then what you've clicked. */
function Parts({ app, session, path, children }: PartProps & { path: Step[]; children: React.ReactNode }) {
  const inspected = useStore(session.inspected);
  const steps: Step[] = [['Script', { kind: 'script' }], ...path];
  return (
    <div className="inspector">
      <nav aria-label="Where this is">
        <span className="trail">
          {steps.map(([name, goes], index) =>
            goes && index < steps.length - 1 ? (
              <span key={index}>
                <button className="link" onClick={() => app.inspect(goes)}>
                  {name}
                </button>
                <span className="quiet"> › </span>
              </span>
            ) : (
              <span key={index} aria-current="true">
                {name}
                {index < steps.length - 1 && <span className="quiet"> › </span>}
              </span>
            ),
          )}
        </span>
        {inspected.kind !== 'cursor' && (
          <button className="link" data-tip="Follow the cursor again" onClick={() => app.inspect({ kind: 'cursor' })}>
            Back to Your Line
          </button>
        )}
      </nav>
      {children}
    </div>
  );
}

/** Every line in what you've selected. */
function linesIn({ doc, selection }: EditorState): Node[] {
  const lines: Node[] = [];
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name === 'line') lines.push(node);
    return node.type.name !== 'omitted';
  });
  return lines;
}

/** What the cursor's in: the line, whatever it says about a shot or somebody speaking, then the scene. */
function AtCursor(shared: PartProps) {
  const { editor } = shared.session;
  const { doc, scene: here, scenes } = useStore(editor.snapshot);
  const settled = useStore(editor.settled).scenes;
  // Everything but the line itself can wait until you pause.
  const scene = here && (settled.find(({ id }) => id === here.id) ?? here);
  const { shots } = useShots(shared);
  const { items } = useItems(shared.session);
  const { state } = editor;
  const line = currentLine(state)?.node;
  const lines = linesIn(state);
  const sceneSection = scene && <SceneSection key={`scene ${scene.id}`} {...shared} scene={scene} />;
  const start = scene ? [sceneStep(scene)] : [];

  if (lines.length > 1) {
    return (
      <Parts {...shared} path={[...start, [`${lines.length} lines`]]}>
        <SeveralLines {...shared} lines={lines} />
        {sceneSection}
        <AutoTagSection {...shared} />
      </Parts>
    );
  }
  if (!line || (scenes.length === 0 && !doc.textContent.trim())) {
    return (
      <Parts {...shared} path={scene ? [[`Scene ${scene.number}`]] : []}>
        {sceneSection ?? <Overview {...shared} />}
        <AutoTagSection {...shared} />
      </Parts>
    );
  }

  const { id, type, vo } = lineOf(line);
  const shot = shots.find((one) => one.line === id);
  const tagged = tagAt(state)?.item.id;
  const item = items.find((one) => one.id === tagged);
  const speaker = speakerOf(state);
  const person = item?.person != null ? characterName(item.name) : '';
  const lineSection = <LineSection key={`line ${id}`} {...shared} line={line} />;
  const isHeading = type === 'scene';
  const element = elementChoices.find(({ choice }) => choice === choiceFor(type, vo))!.name;
  return (
    <Parts {...shared} path={isHeading ? [[`Scene ${scene?.number}`]] : [...start, [speaker && type === 'character' ? speaker : element]]}>
      {item && !person && <ItemSection key={`item ${item.id}`} {...shared} item={item} />}
      {person && person !== speaker && <CharacterSection key={person} {...shared} name={person} scene={scene} tagged={item} />}
      {isHeading && sceneSection}
      {lineSection}
      {shot && <ShotSection key={`shot ${shot.id}`} {...shared} shot={shot} />}
      {speaker && <CharacterSection key={speaker} {...shared} name={speaker} scene={scene} />}
      {!isHeading && sceneSection}
      <AutoTagSection {...shared} />
    </Parts>
  );
}

/** Who's speaking on the line the cursor's in, if anybody is. */
function speakerOf({ doc, selection: { $head } }: EditorState): string {
  if ($head.parent.type.name !== 'line') return '';
  const parent = $head.node(-1);
  for (let index = $head.index(-1); index >= 0; index--) {
    const node = parent.child(index);
    if (node.type.name !== 'line') return '';
    const { type, id } = lineOf(node);
    if (type === 'character') return findNode(doc, id) ? characterName(textOf(node)) : '';
    if (type !== 'dialogue' && type !== 'parenthetical') return '';
  }
  return '';
}

import { Fragment, type Node } from 'prosemirror-model';
import { type EditorState, NodeSelection, TextSelection, type Transaction } from 'prosemirror-state';
import { eachLine, listScenes, type Scene } from '../../shared/script/scenes';
import { lineOf, newId, newLine, type SceneInfo, schema, settingsOf } from '../../shared/script/schema';
import { unmarked } from './plugins/revisions';

// Each of these is one change to the script, so Undo reverses it in one step.

function find(state: EditorState, id: string): Scene | undefined {
  return listScenes(state.doc).find((scene) => scene.id === id);
}

function contentOf(state: EditorState, scene: Scene): Fragment {
  return state.doc.slice(scene.from, scene.to).content;
}

function selectAt(tr: Transaction, pos: number): Transaction {
  const isOmitted = tr.doc.nodeAt(pos)?.type.name === 'omitted';
  return tr.setSelection(
    isOmitted ? NodeSelection.create(tr.doc, pos) : TextSelection.near(tr.doc.resolve(pos + 1)),
  );
}

export function goToScene(state: EditorState, id: string): Transaction | null {
  const scene = find(state, id);
  return scene ? selectAt(state.tr, scene.from) : null;
}

/** Moves a scene, with everything in it, to just before another one. Null means the end. */
export function moveScene(state: EditorState, id: string, beforeId: string | null): Transaction | null {
  const scenes = listScenes(state.doc);
  const index = scenes.findIndex((scene) => scene.id === id);
  const scene = scenes[index];
  if (!scene || id === beforeId || (scenes[index + 1]?.id ?? null) === beforeId) return null;
  const before = scenes.find((other) => other.id === beforeId);
  const target = before ? before.from : state.doc.content.size;
  const tr = state.tr.insert(target, contentOf(state, scene));
  tr.delete(tr.mapping.map(scene.from), tr.mapping.map(scene.to, -1));
  return selectAt(tr, listScenes(tr.doc).find((moved) => moved.id === id)!.from);
}

export function addScene(state: EditorState, afterId: string | null): Transaction {
  const after = afterId ? find(state, afterId) : undefined;
  const pos = after ? after.to : state.doc.content.size;
  const tr = state.tr.insert(pos, newLine('scene'));
  return selectAt(tr, pos);
}

export function duplicateScene(state: EditorState, id: string): Transaction | null {
  const scene = find(state, id);
  if (!scene) return null;
  const copies: Node[] = [];
  contentOf(state, scene).forEach((node) => void copies.push(copyWithNewIds(node)));
  return selectAt(state.tr.insert(scene.to, copies), scene.to);
}

function copyWithNewIds(node: Node): Node {
  if (node.type.name === 'line') return node.type.create({ ...node.attrs, id: newId() }, node.content);
  if (node.type.name === 'omitted') {
    const lines = (node.attrs.lines as unknown[]).map((line) =>
      copyWithNewIds(schema.nodeFromJSON(line)).toJSON(),
    );
    return node.type.create({ id: newId(), lines });
  }
  const children: Node[] = [];
  node.forEach((child) => void children.push(copyWithNewIds(child)));
  return node.copy(Fragment.from(children));
}

/** Takes a scene out of the pages but keeps all of it, along with its number. */
export function omitScene(state: EditorState, id: string): Transaction | null {
  const scene = find(state, id);
  if (!scene || scene.omitted) return null;
  const lines = contentOf(state, scene).toJSON();
  const tr = state.tr.replaceWith(scene.from, scene.to, schema.nodes.omitted.create({ id, lines }));
  return selectAt(tr, scene.from);
}

export function restoreScene(state: EditorState, id: string): Transaction | null {
  const scene = find(state, id);
  const node = scene && state.doc.nodeAt(scene.from);
  if (!scene?.omitted || !node) return null;
  const lines = (node.attrs.lines as unknown[]).map((line) => schema.nodeFromJSON(line));
  return selectAt(state.tr.replaceWith(scene.from, scene.from + node.nodeSize, lines), scene.from);
}

export function deleteScene(state: EditorState, id: string): Transaction | null {
  const scene = find(state, id);
  if (!scene) return null;
  const isWholeScript = scene.from === 0 && scene.to === state.doc.content.size;
  if (isWholeScript) {
    return selectAt(state.tr.replaceWith(0, scene.to, newLine('scene')), 0);
  }
  const tr = state.tr.delete(scene.from, scene.to);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(scene.from, tr.doc.content.size))));
}

export function changeSceneInfo(
  state: EditorState,
  id: string,
  change: Partial<SceneInfo>,
  tr = state.tr,
): Transaction | null {
  const scene = find(state, id);
  const node = scene && state.doc.nodeAt(scene.from);
  if (!scene || !node) return null;
  const info = { ...scene.info, ...change };
  if (!scene.omitted) return tr.setNodeAttribute(scene.from, 'scene', info);
  const [heading, ...rest] = node.attrs.lines as { attrs: object }[];
  const lines = [{ ...heading, attrs: { ...heading!.attrs, scene: info } }, ...rest];
  return tr.setNodeAttribute(scene.from, 'lines', lines);
}

/** The scene the cursor is in. */
export function sceneAt(scenes: Scene[], pos: number): Scene | undefined {
  return scenes.findLast((scene) => scene.from <= pos);
}

/** Forgets a revision, and takes its marks off every line. The words stay as they are. */
export function removeRevision(state: EditorState, id: string): Transaction {
  const revisions = settingsOf(state.doc).revisions.filter((revision) => revision.id !== id);
  const tr = state.tr.setDocAttribute('revisions', revisions);
  if (revisions.length === 0) tr.setDocAttribute('markChanges', false);
  eachLine(state.doc, (line, pos) => {
    if (lineOf(line).revision === id) tr.setNodeAttribute(pos, 'revision', null);
  });
  return tr.setMeta(unmarked, true);
}

/** Puts the scenes in a new order, all at once. Anything before the first scene stays first. */
export function reorderScenes(state: EditorState, ids: string[]): Transaction | null {
  const scenes = listScenes(state.doc);
  const sorted = ids.map((id) => scenes.find((scene) => scene.id === id));
  if (sorted.length !== scenes.length || !sorted.every((scene) => scene !== undefined)) return null;
  if (sorted.every((scene, index) => scene === scenes[index])) return null;
  const start = scenes[0]!.from;
  const content = sorted.reduce((all, scene) => all.append(contentOf(state, scene)), Fragment.empty);
  return selectAt(state.tr.replaceWith(start, state.doc.content.size, content), start);
}

/** Replaces the words in one line, such as a scene's heading. */
export function changeLineText(state: EditorState, id: string, text: string): Transaction | null {
  let found = -1;
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'line' && node.attrs.id === id) found = pos;
    return found < 0;
  });
  const line = found < 0 ? null : state.doc.nodeAt(found)!;
  if (!line || line.textContent === text) return null;
  const { from, to } = { from: found + 1, to: found + 1 + line.content.size };
  return text ? state.tr.insertText(text, from, to) : state.tr.delete(from, to);
}

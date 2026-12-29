import { type Command, commandList, isKnownCommand } from '../shared/commands';
import type { IconName } from './components/Icon';

/** Something that can go in the top bar. Most are commands, and two are small controls. */
export type ToolName = Command | 'element-menu' | 'text-size';

const icons: Partial<Record<Command, IconName>> = {
  new: 'film', 'new-script': 'new', 'side-by-side': 'beside', compare: 'compare', open: 'folder', import: 'import', home: 'home', save: 'save', 'save-as': 'save-as',
  'restore-backup': 'history', 'title-page': 'title', 'export-pdf': 'export', 'export-fdx': 'export', 'export-fountain': 'export',
  settings: 'settings', undo: 'undo', redo: 'redo', bold: 'bold', italic: 'italic', underline: 'underline',
  'line-menu': 'more', find: 'find', 'find-next': 'down', 'find-previous': 'up',
  'choose-element': 'elements', direction: 'direction', dual: 'dual',
  'element-scene': 'scene', 'element-action': 'action', 'element-character': 'character',
  'element-parenthetical': 'parenthetical', 'element-dialogue': 'dialogue', 'element-transition': 'transition',
  'element-shot': 'shot', 'element-voiceover': 'voiceover', 'element-audio': 'audio', 'element-text': 'text',
  'element-quote': 'quote', 'element-note': 'note', 'element-general': 'general', 'element-fade': 'fade',
  'element-subheader': 'subheader', 'element-intercut': 'intercut',
  'add-scene': 'add', 'duplicate-scene': 'duplicate', 'omit-scene': 'omit', 'delete-scene': 'bin',
  'move-scene-up': 'up', 'move-scene-down': 'down', 'scene-numbers': 'numbers',
  'add-shot': 'add-shot', 'link-shot': 'link', 'show-shots': 'markers',
  tone: 'tone', 'scene-characters': 'people', 'tag-element': 'tag', 'auto-tag': 'auto-tag', 'show-tags': 'tag-colours', 'export-elements': 'export',
  'paper-a4': 'page', 'paper-letter': 'page', 'lock-pages': 'lock', 'print-notes': 'print',
  spellcheck: 'spelling', cleanup: 'cleanup', 'restore-original': 'history', highlight: 'highlight', 'add-note': 'add-note', 'show-notes': 'sticky-note', 'next-change': 'down', 'previous-change': 'up',
  'save-workspace': 'layout', 'reset-workspace': 'layout', 'fill-window': 'expand', 'swap-sides': 'swap', 'scroll-together': 'scroll-together', 'next-panel': 'forward', 'previous-panel': 'back',
  'panel-script': 'script', 'panel-scenes': 'scenes', 'panel-details': 'details', 'panel-notes': 'note', 'panel-tracker': 'tracker',
  'panel-checks': 'check', 'panel-shots': 'shots', 'panel-storyboard': 'storyboard', 'panel-characters': 'people', 'panel-elements': 'umbrella', 'panel-board': 'nodes', 'panel-outline': 'outline', 'panel-revisions': 'revision', 'panel-beside': 'beside', 'panel-compare': 'compare',
  focus: 'focus', 'dark-page': 'moon', 'page-view': 'pages', typewriter: 'typewriter', 'show-structure': 'structure', 'light-theme': 'sun',
  'zoom-in': 'bigger', 'zoom-out': 'smaller', 'zoom-reset': 'text-size', 'zoom-fit': 'fit', 'all-tools': 'grid',
};

/** The picture for a command. A few change with whether they're switched on. */
export const iconFor = (command: Command, isOn = true): IconName | null =>
  command === 'lock-pages' && !isOn ? 'unlock' : (icons[command] ?? null);

const controls = {
  'element-menu': { group: 'Line Types', name: 'Line Type Menu', hint: 'What kind of line this is, as a list' },
  'text-size': { group: 'View', name: 'Text Size', hint: 'Only on screen. Exports stay at 12 pt.' },
} as const;

export const isTool = (name: string): name is ToolName => name in controls || isKnownCommand(name);

export function toolInfo(name: ToolName) {
  return name in controls ? controls[name as keyof typeof controls] : commandList[name as keyof typeof commandList];
}

/** Everything you can choose from, in the order it's listed. The top bar's own button isn't one. */
export const allTools: ToolName[] = [
  ...(Object.keys(controls) as ToolName[]),
  ...(Object.keys(commandList) as ToolName[]).filter((name) => name !== 'all-tools' && name !== 'choose-element'),
];

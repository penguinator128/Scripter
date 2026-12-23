/** Every kind of line a script can hold, in the order they appear in menus. */
export const elementTypes = [
  'scene',
  'action',
  'character',
  'parenthetical',
  'dialogue',
  'transition',
  'shot',
  'audio',
  'text',
  'quote',
  'note',
  'general',
] as const;

export type ElementType = (typeof elementTypes)[number];

/** What you can pick from the menu. A voiceover is a Character line with a V.O. marker. */
export type ElementChoice = ElementType | 'voiceover';

export const elementChoices: { choice: ElementChoice; name: string; shortcut: string }[] = [
  { choice: 'scene', name: 'Scene Heading', shortcut: 'CmdOrCtrl+1' },
  { choice: 'action', name: 'Action', shortcut: 'CmdOrCtrl+2' },
  { choice: 'character', name: 'Character', shortcut: 'CmdOrCtrl+3' },
  { choice: 'parenthetical', name: 'Parenthetical', shortcut: 'CmdOrCtrl+4' },
  { choice: 'dialogue', name: 'Dialogue', shortcut: 'CmdOrCtrl+5' },
  { choice: 'transition', name: 'Transition', shortcut: 'CmdOrCtrl+6' },
  { choice: 'shot', name: 'Shot', shortcut: 'CmdOrCtrl+7' },
  { choice: 'voiceover', name: 'Voiceover', shortcut: 'CmdOrCtrl+8' },
  { choice: 'audio', name: 'Audio/SFX', shortcut: 'CmdOrCtrl+9' },
  { choice: 'text', name: 'On-screen Text', shortcut: 'CmdOrCtrl+Alt+1' },
  { choice: 'quote', name: 'Quote', shortcut: 'CmdOrCtrl+Alt+2' },
  { choice: 'note', name: 'Note', shortcut: 'CmdOrCtrl+Alt+3' },
  { choice: 'general', name: 'General', shortcut: 'CmdOrCtrl+Alt+4' },
];

interface ElementLayout {
  /** How far the text starts from the left margin, in characters. */
  indent: number;
  /** The most characters on one line, or null to run to the right margin. */
  width: number | null;
  /** Blank lines above it. */
  space: number;
  /** Shown in capitals. Your own capitals are kept underneath. */
  capitals?: boolean;
  /** Lined up against the right margin. */
  right?: boolean;
  /** Printed before the text, because the position alone doesn't say what it is. */
  label?: string;
}

/** Room for the longest label plus a gap, so labelled lines all start in the same place. */
const labelWidth = 9;

/**
 * Where each element sits on the page. The left margin is 1.5 inches and there are 10 characters
 * to an inch, so dialogue (indent 10) starts 2.5 inches from the edge of the paper.
 * src/renderer/script-page.css uses the same numbers, and a test checks that the two agree.
 */
export const elementLayouts: Record<ElementType, ElementLayout> = {
  scene: { indent: 0, width: null, space: 2, capitals: true },
  action: { indent: 0, width: null, space: 1 },
  character: { indent: 22, width: null, space: 1, capitals: true },
  parenthetical: { indent: 16, width: 25, space: 1 },
  dialogue: { indent: 10, width: 35, space: 1 },
  transition: { indent: 0, width: null, space: 1, capitals: true, right: true },
  shot: { indent: labelWidth, width: null, space: 1, label: '[SHOT]' },
  audio: { indent: labelWidth, width: null, space: 1, label: '[SFX]' },
  text: { indent: labelWidth, width: null, space: 1, label: '[TEXT]' },
  quote: { indent: labelWidth, width: null, space: 1, label: '[QUOTE]' },
  note: { indent: labelWidth, width: null, space: 1, label: '[NOTE]' },
  general: { indent: 0, width: null, space: 1 },
};

/** Positions inside one side of dual dialogue. */
export const dualLayouts: Partial<Record<ElementType, { indent: number; trim: number }>> = {
  character: { indent: 7, trim: 0 },
  parenthetical: { indent: 3, trim: 3 },
};

export const voiceoverMark = ' (V.O.)';

/** Lines that belong to the character speaking above them. */
export function isSpeech(type: ElementType | undefined): boolean {
  return type === 'dialogue' || type === 'parenthetical';
}

/** Capitals that never change how many characters there are, so positions in the text still match. */
export function capitals(text: string): string {
  let result = '';
  for (const character of text) {
    const upper = character.toUpperCase();
    result += upper.length === character.length ? upper : character;
  }
  return result;
}

export function choiceFor(type: ElementType, voiceover: boolean): ElementChoice {
  return type === 'character' && voiceover ? 'voiceover' : type;
}

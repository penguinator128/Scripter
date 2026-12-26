export type PanelName =
  | 'script' | 'scenes' | 'details' | 'notes' | 'tracker' | 'checks' | 'revisions' | 'shots' | 'storyboard' | 'characters' | 'elements' | 'board'
  | 'outline' | 'beside' | 'compare';

interface Panel {
  title: string;
  /** Where it opens. "top" is just above the script, and "beside" shares the script's room equally. */
  home: 'middle' | 'left' | 'right' | 'top' | 'bottom' | 'beside';
  hint: string;
}

/** Every part of the window that can be moved around. */
export const panels: Record<PanelName, Panel> = {
  script: { title: 'Script', home: 'middle', hint: 'The script itself' },
  scenes: { title: 'Scenes', home: 'left', hint: 'Every scene, in order. Drag one to move it.' },
  details: { title: 'Inspector', home: 'right', hint: 'Everything about what you’ve clicked' },
  notes: { title: 'Notes', home: 'right', hint: 'Notes on this scene, and in the script' },
  /** It was called the Tracker first, and saved workspaces still go by that. */
  tracker: { title: 'Stats', home: 'left', hint: 'Your goals, what you’ve written, and a tracker for scenes, dialogue, characters and locations' },
  checks: { title: 'Checks', home: 'right', hint: 'Spelling, formatting and anything else worth a second look' },
  shots: { title: 'Shot List', home: 'bottom', hint: 'Every shot you’ve written, as a table' },
  storyboard: { title: 'Storyboard', home: 'bottom', hint: 'A card for each shot, with a picture or a sketch' },
  characters: { title: 'Characters', home: 'bottom', hint: 'Everyone in your film, how they’re connected, and your locations' },
  elements: { title: 'Elements', home: 'bottom', hint: 'Everything your film needs, such as props and costumes' },
  board: { title: 'Node Board', home: 'bottom', hint: 'Scenes, beats and ideas as cards you can move and connect' },
  outline: { title: 'Outline', home: 'top', hint: 'Your whole story by length: acts, scenes, beats and storylines' },
  revisions: { title: 'Revisions', home: 'right', hint: 'Coloured revisions, and what changed in each one' },
  beside: { title: 'Side by Side', home: 'beside', hint: 'Another script, an older draft or a reference, to read next to yours' },
  compare: { title: 'Compare Changes', home: 'beside', hint: 'What’s new, gone or moved between two drafts, down to the word' },
};

export const panelNames = Object.keys(panels) as PanelName[];

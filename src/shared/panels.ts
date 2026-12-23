export type PanelName = 'script' | 'scenes' | 'details' | 'notes' | 'tracker' | 'checks' | 'revisions' | 'shots' | 'board';

interface Panel {
  title: string;
  /** Where it opens. */
  home: 'middle' | 'left' | 'right' | 'bottom';
  hint: string;
}

/** Every part of the window that can be moved around. */
export const panels: Record<PanelName, Panel> = {
  script: { title: 'Script', home: 'middle', hint: 'The script itself' },
  scenes: { title: 'Scenes', home: 'left', hint: 'Every scene, in order. Drag one to move it.' },
  details: { title: 'Inspector', home: 'right', hint: 'Everything about what you’ve clicked' },
  notes: { title: 'Notes', home: 'right', hint: 'Notes on this scene, and in the script' },
  tracker: { title: 'Tracker', home: 'left', hint: 'Pages, scenes, and where each character and location appears' },
  checks: { title: 'Formatting', home: 'right', hint: 'Layout slips, such as a character with no dialogue' },
  shots: { title: 'Shot List', home: 'bottom', hint: 'Every shot you’ve written, as a table' },
  board: { title: 'Node Board', home: 'bottom', hint: 'Scenes and ideas as nodes you can move and connect' },
  revisions: { title: 'Revisions', home: 'right', hint: 'Coloured revisions, and what changed in each one' },
};

export const panelNames = Object.keys(panels) as PanelName[];

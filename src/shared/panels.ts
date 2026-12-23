export type PanelName = 'script' | 'scenes' | 'details' | 'notes' | 'tracker' | 'checks' | 'revisions' | 'shots' | 'board';

/** Every part of the window that can be moved around, and where it opens. */
export const panels: Record<PanelName, { title: string; home: 'middle' | 'left' | 'right' | 'bottom' }> = {
  script: { title: 'Script', home: 'middle' },
  scenes: { title: 'Scenes', home: 'left' },
  details: { title: 'Inspector', home: 'right' },
  notes: { title: 'Notes', home: 'right' },
  tracker: { title: 'Tracker', home: 'left' },
  checks: { title: 'Formatting', home: 'right' },
  shots: { title: 'Shot List', home: 'bottom' },
  board: { title: 'Node Board', home: 'bottom' },
  revisions: { title: 'Revisions', home: 'right' },
};

export const panelNames = Object.keys(panels) as PanelName[];

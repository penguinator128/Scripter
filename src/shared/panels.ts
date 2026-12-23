export type PanelName = 'script' | 'scenes' | 'details' | 'notes' | 'checks' | 'revisions';

/** Every part of the window that can be moved around, and where it opens. */
export const panels: Record<PanelName, { title: string; home: 'middle' | 'left' | 'right' | 'bottom' }> = {
  script: { title: 'Script', home: 'middle' },
  scenes: { title: 'Scenes', home: 'left' },
  details: { title: 'Inspector', home: 'right' },
  notes: { title: 'Notes', home: 'right' },
  checks: { title: 'Formatting', home: 'right' },
  revisions: { title: 'Revisions', home: 'right' },
};

export const panelNames = Object.keys(panels) as PanelName[];

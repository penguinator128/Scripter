/** What the Inspector is showing. It follows the cursor until you click something else. */
export type Inspected =
  | { kind: 'cursor' }
  /** The whole script at a glance. */
  | { kind: 'script' }
  /** Everything Scripter's found that you could tag. */
  | { kind: 'auto-tag' }
  | { kind: 'scene' | 'shot' | 'item' | 'sticky'; id: string }
  /** Something in your plan. */
  | { kind: 'beat' | 'act' | 'storyline'; id: string }
  | { kind: 'character' | 'location'; name: string }
  /** Something on a node board. */
  | { kind: 'node' | 'link' | 'frame'; board: string; id: string };

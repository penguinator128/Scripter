/** What the Inspector is showing. It follows the cursor until you click something else. */
export type Inspected =
  | { kind: 'cursor' }
  /** The whole script at a glance. */
  | { kind: 'script' }
  | { kind: 'scene' | 'shot' | 'item'; id: string }
  | { kind: 'character' | 'location'; name: string }
  /** Something on a node board. */
  | { kind: 'node' | 'link' | 'frame'; board: string; id: string };

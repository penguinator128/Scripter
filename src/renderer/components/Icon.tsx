/** Line icons drawn for this app, on a 20 by 20 grid. They take the colour of the text around them. */
const drawings = {
  scene: 'M3 8.5h14V16H3z M3 8.5l.8-4.3 13.4 0-.2 4.3 M7.6 4.2 6.6 8.5 M12.2 4.2l-1 4.3',
  action: 'M3 5h14 M3 10h14 M3 15h8.5',
  character: 'M13 6.8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M4 16.5c.3-3.2 2.6-4.8 6-4.8s5.7 1.6 6 4.8',
  parenthetical: 'M7 3.5c-3.2 4-3.2 9 0 13 M13 3.5c3.2 4 3.2 9 0 13 M8.7 10h2.6',
  dialogue: 'M3 4h14v9.2H9.2L5.6 16.5v-3.3H3z',
  transition: 'M3 10h10 M9.5 6.2 13.3 10l-3.8 3.8 M16.8 4v12',
  shot: 'M2.8 6h10v8.2h-10z M12.8 9l4.4-2.6v7.4l-4.4-2.6',
  quote: 'M2.5 4h15v12h-15z M6 11.8V9.7c0-1.2.7-1.9 1.9-2 M10.8 11.8V9.7c0-1.2.7-1.9 1.9-2',
  numbers: 'M7.8 3.5l-1.8 13 M14 3.5l-1.8 13 M3.6 7.6h13.2 M3.2 12.4h13.2',
  lock: 'M4.5 9h11v7.5h-11z M7 9V6.5a3 3 0 0 1 6 0V9',
  unlock: 'M4.5 9h11v7.5h-11z M7 9V6.5a3 3 0 0 1 5.8-1',
  note: 'M4 3.5h12v8.8l-4.2 4.2H4z M11.8 16.5v-4.2H16',
  voiceover: 'M7.5 5.8a2.5 2.5 0 0 1 5 0v3.7a2.5 2.5 0 0 1-5 0z M4.8 9.5c0 3 2.2 4.8 5.2 4.8s5.2-1.8 5.2-4.8 M10 14.3v2.7',
  audio: 'M3.5 7.8h2.8L10 4.5v11l-3.7-3.3H3.5z M12.8 7.5c1.2 1.4 1.2 3.6 0 5 M15.2 5.5c2.3 2.6 2.3 6.4 0 9',
  text: 'M3 4.5h14v11H3z M7 8h6 M10 8v5',
  fade: 'M3 4.5h14v11H3z M3 15.5l14-11 M8 15.5l9-7 M13 15.5l4-3',
  subheader: 'M3 5.5h9 M3 6.5h9 M3 11h14 M3 15h10',
  intercut: 'M4 6.5h11 M12.2 3.7 15 6.5l-2.8 2.8 M16 13.5H5 M7.8 10.7 5 13.5l2.8 2.8',
  dual: 'M2.5 5h6.5v6.5H6L4 13.5v-2H2.5z M11 5h6.5v6.5H16v2l-2-2h-3z',
  undo: 'M7.2 4 3.8 7.4l3.4 3.4 M4 7.4h7.5a4 4 0 0 1 0 8.1H8',
  redo: 'M12.8 4l3.4 3.4-3.4 3.4 M16 7.4H8.5a4 4 0 0 0 0 8.1H12',
  find: 'M13 8.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z M11.8 11.8l4.7 4.7',
  title: 'M4.5 3h11v14h-11z M7.5 8h5 M8.5 10.5h3',
  export: 'M10 12.5V3.5 M6.8 6.5 10 3.3l3.2 3.2 M4 11.5v5h12v-5',
  add: 'M10 4v12 M4 10h12',
  spelling: 'M3 11.5 5.8 4l2.8 7.5 M4 9h3.7 M9.5 13l2.7 2.8L17 9.5',
  check: 'M4 10.5l4 4 8-9',
  pages: 'M5 3h7.5v10H5z M8 13v4h7.5V7h-3',
  scroll: 'M5 2.5v15 M15 2.5v15 M8 6h4 M8 10h4 M8 14h4',
  moon: 'M15.8 12A6.5 6.5 0 0 1 8 4.2a6.5 6.5 0 1 0 7.8 7.8z',
  focus: 'M3.5 7V3.5H7 M13 3.5h3.5V7 M16.5 13v3.5H13 M7 16.5H3.5V13',
  typewriter: 'M3 10h14 M6.5 6.5h7 M6.5 13.5h7',
  revision: 'M4 16.5l.8-3.5L13 4.8l2.7 2.7-8.2 8.2z M11.5 6.3 14.2 9',
  watermark: 'M4.5 3h11v14h-11z M7 13.5l6-7',
  cleanup: 'M4 16l7-7 M12.5 3.5v3 M12.5 9.5v2 M9 7h2 M14 7h2.5',
  shots: 'M3 4.5h14v11H3z M3 8h14 M3 11.8h14 M7 4.5v11',
  nodes: 'M3 4h5v4H3z M12 12h5v4h-5z M8 6h3v8h1',
  filter: 'M3.5 5h13l-5 5.8v4.7l-3-1.5v-3.2z',
  scenes: 'M3 5h2 M3 10h2 M3 15h2 M7.5 5H17 M7.5 10H17 M7.5 15H17',
  details: 'M3 4h14v12H3z M12 4v12',
  import: 'M10 3.5v9 M6.8 9.5 10 12.7l3.2-3.2 M4 11.5v5h12v-5',
  collapse: 'M6 8l4 4 4-4',
  close: 'M6 6l8 8 M14 6l-8 8',
  tracker: 'M3.5 16.5v-5h3v5z M8.5 16.5v-9h3v9z M13.5 16.5v-13h3v13z',
} as const;

export type IconName = keyof typeof drawings;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d={drawings[name]} />
    </svg>
  );
}

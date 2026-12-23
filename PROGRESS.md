# Progress

Built one milestone at a time. Every milestone is tested in the real app before it's pushed.

## Done

- **Phases 0 and 1:** the app itself, writing, saving, backups, crash recovery and PDF export
- **Milestone A: screenplay formatting**
  - Every element in its standard place, measured from the edge of the paper
  - Bold scene headings, and new Fade In, Subheader and Intercut elements
  - Quotes in italics inside a thin box, on the page and in the PDF
  - (V.O.), (O.S.), (O.C.) and (CONT'D) after a name: type them, or use **Format → After a Name**
  - **Scene → Lock Pages** keeps page numbers fixed. Extra pages become 2A, 2B and so on.
  - Automatic (MORE) and (CONT'D), and no stranded headings or names
  - A white page on a grey canvas
- **Milestone B: icon toolbar**
  - One row of line icons. The one for the line you're on is lit, and each shows its shortcut.
- **Milestone C: layout**
  - A slim ribbon with Home, Insert, Layout, Review and View tabs
  - Panels you can drag, resize, stack as tabs, fold and close
  - Writing, Planning and Review workspaces, plus any you save yourself. The app reopens the way you left it.
  - A neutral dark grey window, with a light one under **View**
- **Milestone D: title page, credits, export and watermark**
  - A Title Page window with a live preview: plain Courier, any font on your Mac, or a PNG or SVG logo
  - Credits that join up by themselves, such as "Written and Directed by". You can reword any line.
  - Contact details, date with a calendar and Today button, draft note and copyright
  - Watermark, header and footer on the script pages, never on the title page
  - Coloured revisions with dates, stars in the margin and coloured pages
  - **File → Import** and **Export** for Final Draft (.fdx) and Fountain
- **Milestone E: scene tools**
  - The Scenes panel shows each scene's number, heading and page. Click to jump, drag to reorder.
  - Your own tags, plus VO and Flashback noticed from the script, with status, label and tag filters
  - A Tracker panel: pages, scenes, words, and where every character and location appears
- **Milestone F: Cleanup and shot list**
  - **Cleanup** sorts rough notes into dialogue, voiceover, shots, notes and so on, without changing your words
  - It asks when it isn't sure. Every question can be skipped, and missing names wait under **Needs info**.
  - Before and after, side by side, with a tick for every line. A backup is saved first, and one Undo reverses it all.
  - **Format → Restore Original Text** brings back what a line said before
  - A Shot List panel built only from shots you've written. Anything you didn't write stays blank.
  - Your own edits are never replaced without asking
- **Milestone G: node board**
  - Every scene is a node linked to its scene in the script. Click one to jump there.
  - Drag from the dot on a node to connect it to another. Connections can have a label, colour and direction.
  - Ideas, shots, characters, notes and pictures as nodes, and an idea can become a real scene
  - Titled groups, colours, search, zoom, a small map and several boards
  - **Apply Board Order** shows the new order first, and asks if the connections split or go in a circle
- **Windows download**, made and tested alongside the Mac one

## In progress

- Nothing at the moment

## Next

- **Compare drafts:** see what changed between two versions
- **Locked scene numbers:** so a new scene between 12 and 13 becomes 12A
- **Breakdown:** tag props, wardrobe, sound and so on, with a list for each
- **Shot list export:** as a PDF or spreadsheet. For now it stays in the app.

## Known issues

- Final Draft and Fountain have no Audio, On-screen Text or Subheader element of their own. The words are kept, but audio and on-screen text come back as Action.
- The reference images mentioned in the plan aren't in this repository, so the formatting follows the written measurements
- Titled boxes do the job of both groups and frames on the node board
- The app isn't signed with a paid certificate, so macOS and Windows ask before opening it the first time. The README has the steps.

# Scripter: Build Prompt

"Scripter" is a placeholder name. Keep the app name in one config value so it can be changed everywhere at once.

---

## 1. Your job

Build **Scripter**, a professional screenwriting and pre-production app that installs on a Mac as a normal downloaded app.

It covers one simple path:

**Write → Clean up → Plan → Shot list → Export**

### Who it's for

- Me: Josh, a filmmaker making short films, voiceover pieces and microfilms
- I'm a beginner developer, so:
  - explain things in plain English
  - make sensible technical decisions yourself and tell me what you chose
  - give me exact steps whenever I need to do something

### How to work

- Build in the phases in section 15, **one phase at a time**
- At the end of each phase:
  - run the tests and open the app to check it
  - commit to GitHub
  - tell me what works, what doesn't yet, and how to try it
  - stop and wait for my go-ahead
- Never leave fake buttons. If something isn't built yet, hide it.
- If a requirement here is impossible or a bad idea, say so and suggest the closest option.

---

## 2. Rules that can't be broken

1. **Never invent creative content.**
   - The app can sort, label, format and lay out my words
   - It can't write, rewrite, summarise, suggest, complete a sentence or fill in a missing detail
   - If something is missing, leave it blank or ask me
2. **No AI in the app.** Cleanup and the shot lister use written rules that run on my computer.
3. **Works fully offline.** No account, subscription, tracking or internet needed.
4. **Never lose my writing.** Autosave, backups and undo come before fancy features.
5. **Everything automatic can be previewed, edited and undone.**
6. **Original look and code.**
   - Trelby, Final Draft, StudioBinder, Premiere Pro and DaVinci Resolve are references for features and workflow only
   - Don't copy their code, logos, icons, names or exact screens
   - Trelby is GPL-2.0: don't copy its code into this project

---

## 3. Technology

Use these unless you find a serious problem, and tell me if you change one.

| Part | Choice | Why |
|---|---|---|
| App shell | Electron | Includes its own Chromium engine. Safari runs badly on my Mac, so **don't use Tauri or anything else that relies on WebKit/WKWebView** |
| Interface | React, TypeScript, Vite | Common and well documented |
| Script editor | ProseMirror or TipTap | Structured script elements |
| Panels | Dockview or similar | Drag, split, tab and save layouts |
| Node canvas | React Flow | Connected node boards |
| PDF | pdf-lib with an embedded Courier Prime font | Exact control over pages and watermarks |
| Packaging | electron-builder | Makes the Mac download |
| Builds | GitHub Actions | Builds the app and adds it to GitHub Releases |
| Tests | Vitest and Playwright | Checks logic and the real app |

- Check each library's licence and current documentation before using it
- Bundle all fonts and files so nothing loads from the internet
- Security:
  - context isolation on
  - Node integration off in the window
  - sandbox on
  - a small, typed bridge for file access

---

## 4. Installing it from GitHub

### What I want

1. Open the repo's **Releases** page on my Mac
2. Download a `.dmg`
3. Drag Scripter into Applications
4. Open it like any other app

### Build requirements

- GitHub Actions builds a release when a version tag such as `v0.1.0` is pushed
- Each release has:
  - a Mac `.dmg` for Apple silicon
  - a Mac `.dmg` for Intel
  - a Windows installer, as I also use a PC
  - short plain-English release notes
- Name the files so it's obvious which one to download
- Apply an ad-hoc signature to the Mac builds, as I don't have an Apple Developer account
- Keep the setup ready for proper signing and notarisation later
- Test that a downloaded copy opens on a different Mac from the one that built it, or tell me clearly that this hasn't been tested

### Be honest about the Mac warning

- Without a paid Apple Developer account, macOS will probably warn me the first time I open it
- In the README, link to Apple's instructions for **System Settings → Privacy & Security → Open Anyway**
- My Mac is owned by my school. If it blocks the app, the README should say to ask school IT.
- Don't add commands or tricks that get around school or macOS security

### Updates

- Automatic Mac updates need a properly signed app, so don't build them yet
- Add **Help → Check for Updates**, which opens the Releases page in my browser
- Installing a new version must never touch my projects

**Do a tiny test release first (Phase 0), so we know it opens on my Mac before building everything else.**

---

## 5. Look and feel

**Professional, compact and quiet.** It should feel like serious creative software.

### Default layout

```
┌───────────────────────────────────────────────────────────┐
│ Menu      Write | Plan | Breakdown | Shots     Export     │
├─────────────┬─────────────────────────────┬───────────────┤
│ SCENES      │                             │ DETAILS       │
│ 1 INT. ROOM │        SCRIPT PAGE          │ Synopsis      │
│ 2 EXT. PARK │                             │ Label         │
│ 3 INT. CAR  │                             │ Tags          │
│             │                             │ Notes         │
├─────────────┴─────────────────────────────┴───────────────┤
│ Page 3 of 7     Scene 2     Blue draft     Saved 5:42 pm  │
└───────────────────────────────────────────────────────────┘
```

### Style

- Charcoal and neutral grey panels, with thin dividers
- One quiet accent colour, used only for selection and main actions
- Stronger colour only where it means something: scene labels, tags and revisions
- Small, clear interface text in a clean system font
- Courier Prime for the script
- Dark theme by default, plus a light theme
- White script page by default, with an optional dark page
- No gradients, glows, oversized rounded cards, emoji or decorative animation

### Usability

- Every main action is in a menu and has a tooltip
- Full keyboard control with visible focus
- Good contrast, and never colour alone to show meaning
- Empty panels say what they're for and offer one useful action

---

## 6. Modular workspaces

Work like the panels in Premiere Pro.

- Every tool is a panel:
  - Script, Scenes, Details, Nodes, Shot List, Breakdown, Notes, Characters, Page Preview
- Panels can be:
  - dragged, split, resized, stacked as tabs, closed and reopened
- Built-in workspaces:

| Workspace | Layout |
|---|---|
| Write | Scenes, Script, Details |
| Plan | Nodes in a top corner, Script in the middle, Notes |
| Breakdown | Scenes, Script, Breakdown |
| Shots | Script beside Shot List |
| Focus | Script only |

- I can save, rename, duplicate, delete and reset workspaces
- The app reopens with my last layout

### Everything is connected

- Scenes, nodes, script and shots all use the **same project data**, not copies
- Click a node, scene or shot → the script jumps to it
- Move the cursor in the script → the matching scene, node and shots highlight
- Rename or reorder a scene once → it updates everywhere

---

## 7. Script editor

### Elements

- Scene Heading, Action, Character, Parenthetical, Dialogue, Transition
- Shot, Voiceover, Audio/SFX, On-screen Text, Quote, Note, General

Voiceover is stored as a character with a V.O. marker and displayed as `NAME (V.O.)`.

### Typing

- **Enter** moves to the most likely next element
- **Tab** changes the current element
- Shortcuts and a small menu choose any element directly
- Autocomplete only suggests names, locations and times **already in this project**, plus standard terms such as INT., EXT., DAY and NIGHT

### Features

- Title page
- Automatic scene numbers, with renumbering
- Dual dialogue
- `(MORE)` and `(CONT'D)` across page breaks
- Find and replace
- Spellcheck in Australian English
- Bold, italic and underline
- Page view and continuous view
- Focus and typewriter modes
- Word, page and scene counts
- Formatting check for things like empty elements or a character name without dialogue
- Unlimited undo during a session

### Page format

- A4 by default, with US Letter as an option
- 12 pt Courier Prime
- Margins: 1.5 inches left, and 1 inch on the other sides
- Standard screenplay positions for each element
- **Use one pagination engine** for the editor, preview and PDF, so page breaks always match

---

## 8. Scenes and labels

Each scene has:

- number, heading, synopsis and page length in eighths
- colour label and custom label name
- status: Idea, Draft, Revised or Final
- characters, tags, notes and linked shots

The Scenes panel can:

- drag to reorder, which moves the real script content
- search and filter by character, location, label or status
- duplicate, omit and restore scenes

---

## 9. Cleanup button

This turns rough, mixed notes into proper script elements **without changing my words**.

### Where it works

- Selected text, the current scene or the whole script

### Step 1: Detect

Go through each line using clear rules, and give it a type and a confidence: **Sure**, **Likely** or **Unsure**.

| Type | Clues |
|---|---|
| Scene Heading | Starts with INT., EXT. or INT./EXT. |
| Voiceover | `VO`, `V.O.`, `voiceover`, `narrator:` or `NAME (V.O.)` |
| Dialogue | Follows a character name, or `NAME: words` |
| Character | Short capitalised line before speech, or a known character |
| Shot | `shot:`, `close up`, `CU`, `wide`, `medium shot`, `POV`, `drone`, `pan`, `insert` |
| On-screen Text | `text:`, `title:`, `super:`, `text on screen` |
| Audio/SFX | `SFX`, `sound:`, `audio:`, `music:` |
| Note | `note:`, `idea:`, `maybe`, `todo`, or text in `[[ ]]` |
| Quote | Text in quotation marks with no clear speaker |
| Action | Present-tense description with no other clue |

Also:

- Handle bullets, numbering, different capitals and missing punctuation
- Use nearby lines as clues
- If two types fit, mark the line **Unsure** instead of guessing
- Keep the rules in one readable file, with tests for each one

### Step 2: Ask only what's needed

Show one compact box at a time, with the line highlighted in the script.

**When the speaker is missing**

```
Who's speaking?
"I kept waiting for the knock."

[ Choose or type a name    ▾ ]   [ ] Narrator

Use for:  (•) This line
          ( ) All 4 unnamed VO lines
          ( ) Let me choose lines...

[ Skip ]   [ Skip all ]                  [ Apply ]
```

**When the type is unclear**

```
What is this?
"rain on the window"

[ Action ] [ Shot ] [ Audio ] [ Note ]    [ Skip ]
```

**When a shot has missing details**

```
Anything to add to this shot?
"Quote, gold text on black"

Size      [            ]
Angle     [            ]
Movement  [            ]
Audio     [            ]

[ Skip ]                                 [ Apply ]
```

- Every question can be skipped, and every field is optional
- Skipped details stay blank and can be filled in later from **Needs info**
- Group similar questions so I'm not asked the same thing again
- Different named characters stay separate
- If unnamed VO might belong to different people, ask. Don't assume.
- Remember character names I confirm in this project

### Step 3: Preview

- Show **Before** and **After** side by side
- Mark each change as Sure, Likely or Unsure
- I can change a type, untick a line, accept one change or accept all
- Nothing in the script changes until I press **Apply**

### Step 4: Apply safely

- Save a snapshot first
- Undo reverses the whole cleanup in one step
- Keep the original text with each cleaned line, so I can restore it
- Running cleanup again must not double up labels or change finished lines

### What cleanup can change

- **Allowed:**
  - element type and layout
  - removing a label once it becomes formatting, such as `VO -`
  - capitals in character names and scene headings
  - extra spaces and blank lines
- **Not allowed:**
  - changing, adding, deleting or reordering any other words
  - fixing spelling or grammar unless I use spellcheck

### Example to use as a test

**My rough notes**

```
shot: quote, gold text on black
VO - I kept waiting for the knock.
note: maybe rain here
SAM: You came back.
VO - And then it came.
```

**What should happen**

1. Shot, VO, Note and Dialogue are detected
2. It asks who the two VO lines belong to, and I can answer once for both
3. It offers the optional shot details, and I can skip them
4. If I answer "Narrator", the result is:

```
[SHOT]  quote, gold text on black

                NARRATOR (V.O.)
        I kept waiting for the knock.

[NOTE]  maybe rain here

                SAM
        You came back.

                NARRATOR (V.O.)
        And then it came.
```

If I skip the name, show `UNASSIGNED (V.O.)` in the app and list both lines under **Needs info**.

---

## 10. Automatic shot list

**Create Shot List** gathers the shots and shot ideas already in my script into an editable table.

### Rules

- Only use shots I wrote or marked as a Shot
- **Never invent a shot** for a scene that has none
- Copy my description exactly
- Only fill Size, Angle or Movement if I wrote it
- Leave everything unknown blank

### Example

From `quote, gold text on black`:

| Shot | Scene | Description | Size | Angle | Movement | Audio | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | quote, gold text on black | | | | | |

### Editing

- Edit cells directly, like a spreadsheet
- Add a shot above, below or between others
- Drag to reorder, with automatic renumbering or locked numbers
- Duplicate and delete shots
- Show, hide, resize and reorder columns
- Optional columns: lens, equipment, location, cast, estimated time, shot status and reference image
- Tick off shots while filming

### Updating it

- Each shot stays linked to its line in the script
- If the script changes, show **Update available** with a comparison
- Never overwrite an edited cell without asking
- Shots I add by hand are kept, and marked as not linked to the script

---

## 11. Node board

An endless canvas for connecting ideas, with the clear, connected feel of node-based editing.

- Node types: Scene, Idea, Shot, Character, Note, Image
- Drag from one node to another to connect them
- Connections can have a label, colour and direction
- Create nodes by double-clicking, or by dragging a scene onto the board
- Turn an Idea into a real scene when I'm ready
- Groups, frames, colour labels, mini-map, zoom, snapping and search
- Allow several boards in one project
- Clicking a linked node jumps to its place in the script
- Double-clicking edits it
- Moving nodes **doesn't** reorder the script by itself
- **Apply board order to script** follows the connections, shows a preview, and asks if there's a branch or loop

---

## 12. Drafts, revisions and breakdown

### Revisions

- Colours in order: White, Blue, Pink, Yellow, Green, Goldenrod, Buff, Salmon, Cherry
- Start a new revision with a name, date and colour
- Changed lines get a mark in the margin
- Compare any two drafts side by side
- Restore an old draft as a copy
- Lock scene numbers, so new scenes become 12A or 12B

### Tags and breakdown

- Highlight words to tag them:
  - Cast, Extras, Props, Wardrobe, Makeup, Set, Vehicles, Sound, Music, Visual Effects, Equipment
- Custom tag types with their own colours
- Each scene gets a breakdown sheet built from its tags
- Reports for scenes, characters, locations and tagged items

---

## 13. Import and export

### Import

- **FDX** (Final Draft), **Fountain**, plain text, Word `.docx` and text-based PDF
- **Paste as script**, which sends pasted text to the Cleanup preview
- I have a script made in an Adobe app, and I don't yet know the file type. PDF, Word and pasted text are the ways to bring it in.
- For PDFs:
  - use text position to work out the elements
  - show a preview, and mark uncertain lines
  - if it's a scan with no selectable text, say so clearly
- Always say what couldn't be imported

### Export

| Item | Formats |
|---|---|
| Script | PDF, FDX, Fountain, text |
| Shot list | A4 PDF, CSV |
| Breakdown and reports | A4 PDF, CSV |
| Node board | PNG, PDF |

- FDX files must import into StudioBinder and Final Draft with scenes and elements intact. Tell me if you can't test this yourself.
- PDF options:
  - all pages, chosen scenes or one character's scenes
  - title page, scene numbers, notes, revision marks and colours
  - custom header and footer
- Shot lists export as clean A4 tables:
  - portrait or landscape
  - headings repeated on each page
  - no cut-off text or rows split across pages
- Always show a live preview before exporting

### Watermarks

- Text, opacity, size, angle, colour and position
- Single or repeated across the page
- Text must stay readable underneath
- **One PDF per person:**
  - enter or paste a list of names
  - each person's name appears on their copy
  - files are named automatically, such as `My Film - Sam.pdf`
- Save watermark presets

---

## 14. Saving and project data

- Each project is one `.scripter` file that I can move, copy or back up
- It holds the script, scenes, shots, nodes, tags, notes, drafts and images
- Include a file version number so older projects can always be upgraded
- Autosave shortly after I stop typing
- Write to a temporary file first, then replace the old one, so a crash can't damage it
- Keep rolling backups in a separate folder, with **File → Restore Backup**
- After a crash, offer to recover unsaved work
- Keep projects small, as my Mac's storage is limited. Shrink large images on import, and let me set a backup limit.
- No syncing in this version. I may add it later, so keep saving separate from the interface code.

### Core data

- **Project:** title, settings, characters, locations, scenes, drafts, boards, shots
- **Script line:** permanent ID, type, text, character, V.O. marker, scene, tags, original text, confidence
- **Scene:** permanent ID, number, heading, synopsis, label, status
- **Shot:** permanent ID, linked script line, scene, order, all table fields, which fields I edited
- **Node:** permanent ID, type, linked item, position, colour
- **Connection:** from, to, label, colour

Use permanent IDs for every link, so nothing breaks when text or order changes.

---

## 15. Build phases

### Phase 0: Install test
- A simple Scripter window, app icon and GitHub release
- **Done when:** I've downloaded it from GitHub and opened it on my Mac

### Phase 1: Write and save
- Editor, all elements, scenes panel, A4 pages, saving, backups, PDF export
- **Done when:** I can write a 7-page short film, close it, reopen it and export a correct PDF

### Phase 2: Cleanup and import
- Cleanup button, questions, preview, undo, Needs info and all import formats
- **Done when:** the section 9 example works exactly, and my Adobe script can come in by at least one route

### Phase 3: Shot list
- Automatic shot list, editing, script links and A4 PDF
- **Done when:** the section 10 example leaves every unknown cell blank

### Phase 4: Watermarks and sharing
- Watermarks, one PDF per person, FDX and Fountain export
- **Done when:** a list of five names makes five correct PDFs

### Phase 5: Workspaces and nodes
- Movable panels, saved workspaces and connected node board
- **Done when:** clicking a node in the corner jumps to its scene in the middle panel

### Phase 6: Revisions and breakdown
- Draft colours, comparison, tags, breakdown sheets and reports
- **Done when:** I can start a Blue draft, change a scene, and see and export only what changed

### Phase 7: Polish
- Speed, accessibility, light theme, shortcuts list and a short built-in guide
- **Done when:** typing stays smooth in a 120-page script

---

## 16. Tests that matter most

- Cleanup never adds or changes words outside the allowed list
- Skipping every question still works
- Different characters are never merged
- Unknown shot details stay blank
- Undo fully reverses Cleanup
- A crash during saving doesn't damage the project
- Editor, preview and PDF have the same page breaks
- Exporting and re-importing FDX and Fountain keeps scenes, characters and dialogue
- The app works with the internet turned off

---

## 17. Not in this version

- AI writing or suggestions
- Accounts, cloud syncing or live collaboration
- Call sheets, budgets and scheduling
- Phone or iPad apps

Leave room for these later, but don't build them now.

---

## 18. Start here

1. Read this whole prompt
2. Tell me, briefly:
   - anything unclear or risky
   - any technology you'd change, and why
   - what you'll do in Phase 0
3. Ask me **no more than three** questions, only if you can't continue without the answers
4. Then build **Phase 0 only**, and stop

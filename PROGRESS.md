# Progress

## Version 0.3

Every idea from the 0.3 plan is on this list, in order. Each one says **Done**, **Partly done**, **Not started** or **Not possible**, with a note when there's something to know.

<!-- table -->
| Stage | Done | Still to do |
|---|---|---|
| Stage 1: Autosave and everyday basics | 14 of 14 | Nothing |
| Stage 2: Set up the website version | 7 of 7 | Nothing |
| Stage 3: Settings | 26 of 26 | Nothing |
| Stage 4: Home screen and film pages | 15 of 15 | Nothing |
| Stage 5: The Inspector and smart formatting | 32 of 32 | Nothing |
| Stage 6: Elements | 13 of 13 | Nothing |
| Stage 7: Shot list, storyboard and script markings | 30 of 30 | Nothing |
| Added along the way: Auto Tag | 3 of 3 | Nothing |
| Stage 8: Characters and locations | 24 of 24 | Nothing |
| Stage 9: Node board, beats and outline | 27 of 27 | Nothing |
| Stage 10: Side by side, comparing and PDF import | 16 of 16 | Nothing |
| Stage 11: Notes and markup around the page | 13 of 13 | Nothing |
| Stage 12: Exporting and watermarks | 20 of 20 | Nothing |
| Stage 13: Google Drive | 14 of 14 | Nothing |
| Stage 14: Finish the website | 12 of 12 | Nothing |
| Stage 15: Updates | 9 of 9 | Nothing |
| Stage 16: Goals and stats | 6 of 6 | Nothing |
| Stage 17: Final clean-up | 5 of 5 | Nothing |
| The big test | 12 of 12 | Nothing |
<!-- /table -->

## Decisions for Josh

Things I chose while you were asleep. Any of them can be changed.

**Saving**

- New films go straight into a Scripter folder inside your Documents. Your Mac may ask once if that's OK. A film you never write anything in is tidied away again when you leave it.
- Clicking a film's name in the top bar renames it, and its file too.
- After a crash, the film you were in opens again by itself. If opening it ever goes wrong, it waits on the first screen instead, so you're never stuck.
- If your folder can't be written to, the top bar says "Couldn't save" with a button to choose somewhere else. A safety copy is kept meanwhile.
- Films saved by 0.3 need 0.3 or newer. Version 0.2 says so instead of opening them. Films from 0.1 and 0.2 open in 0.3 with everything in them.
- A film you hadn't saved in 0.2 waits for you on the first screen. Open it, and it has a file of its own like the rest.

**Top bar**

- The tabs of icons are now one row that you choose yourself. **All Tools** at the end of the row has every tool, with a search. The pin adds or removes one, and you can drag them in, along and out.
- The Back button is always in the top left corner of the window.
- Text size moved from the bottom of the window into the top bar.
- `Cmd+K` (`Ctrl+K` on Windows) opens the list of elements right where you're typing.

**Autocomplete**

- Suggestions only come from your film, so the built-in list of INT., EXT., DAY and NIGHT is gone. Typing "(" after a name still offers (V.O.) and the others, as those are formatting.
- Enter on a name or a time uses it and moves to the next line, because that's what you'd press next anyway. Undo gives back exactly what you typed.

**Characters, tone and locations**

- The tone box opens when you click in a speech, and goes as soon as you type. It stays away in Focus. If it's ever in the way, Settings → Writing turns it off, and **Tone…** is still in the Format menu and the right-click menu.
- A tone note goes right above or below its words when there's room. When there isn't, it goes beside the row, with a small mark at the word it's about.
- **Voice Only** hides just the Description box. Everything else, such as personality and notes, still makes sense for a voice.
- Two characters have one connection between them, and its label can say as much as you like. Scripter never adds connections by itself.
- Characters and locations belong to the film, so every script in it shares them. Somebody you've written about or connected stays listed, even if their lines are cut.
- Anyone in Elements under Cast opens their character page, and what you write in either place is the same.
- The Planning workspace now has Characters and Elements beside the node board and shot list. If you've changed that workspace, **Reset Workspace** brings them in.

**Side by side, comparing and importing**

- There's one **Import…** for every kind of file. Scripter works out what it is, and only asks when there's a choice.
- A PDF you open for reference is kept inside your film's file, just as it is. A big one makes the file bigger.
- Turning a PDF or a Word document into a script goes by where the words are on the page, with no AI. It shows you every line first, with the ones it isn't sure about at the top, and never changes a word.
- Page numbers, "(CONTINUED)", watermarks and anything else that only belongs to the page are left out.
- Old Word files (`.doc`), Pages and OpenDocument files can't be read. Scripter says how to save one as a Word document or a PDF instead.
- A PDF with a password has to be saved without one first.
- Compare Changes starts with the draft you kept before this revision. Until there is one, it asks what to compare with.
- After you import something that's mostly the same as a script in your film, Scripter offers to compare the two.
- A speech comes back whole, with the name above it. A scene comes back where it was.
- Closing Side by Side or Compare Changes puts your panels back the way they were.

**Website**

- It isn't online yet, because that part's yours. `WEBSITE-SETUP.md` has every click. Vercel's own build tool made it here without a problem.
- Every change is tested in the engines inside Chrome, Edge and Safari. I tried Firefox too, and fixed the one thing it did differently, which was splitting words such as "and/or" over two rows.
- Browsers keep a few shortcuts for themselves, so on the website New Film is `Cmd+Option+N` (`Ctrl+Alt+N` on Windows) and Add Scene is `Cmd+Shift+Enter` (`Ctrl+Shift+Enter`). They're the same as before in the desktop app.
- A film can be open in one tab at a time, so two tabs can never save over each other.
- The first screen looks again when you come back to it, so films from another tab are already there. In the desktop app, so are any you've put in the folder yourself.
- If you open a file and the website already has that film with newer changes, it asks which one you'd like. Neither is lost.
- The website suggests downloading a copy after a week of changes, or a day for a film you've never downloaded. **Not Now** leaves it for three days.
- The browser's Back button goes back one step inside Scripter. It only leaves the website from the first screen.
- When there's a newer version, it asks with **Update Now**. It never refreshes by itself while a film's open. With no film open, it changes over while you're looking at something else. Otherwise, you'll have it the next time you open the website.
- The Google button is only on the website's real address. Vercel also makes a private copy of each branch, and those never have it.
- Nothing counts visits or watches what you do. Vercel offers that, and it's off.

**iPad and phone**

- I couldn't try a real one, so the engines inside Chrome and Safari pretended to be them. A real iPad with a Pencil is the first thing I'd try.
- A narrow window counts as a phone, even on a computer. So does a phone on its side.
- 100% means as big as fits, so the whole width of the page is there on any screen.
- An iPad folds panels to the edge when there isn't room for them beside the script. Panels along the bottom open a bit taller, so there's room for your fingers.
- One finger moves around a board, and **Select Several** picks more than one card.
- Dragging beside the page with a finger scrolls, so a new sticky note comes from **Add Sticky Note** instead.
- On a phone, shots and elements are lists. Tap one, and the Inspector has the rest of it.
- On a phone, there's no strip of acts and beats beside the script, and tones aren't suggested by themselves. Both would cover your words.

**Google Drive**

- It's all built, but hidden until you've made an ID with Google. `GOOGLE-SETUP.md` has every click. I tested it with a pretend Google, so the first real sign-in will be yours.
- Google asks who you are again each time you come back to the website, or after about an hour. It's one click. The way that lasts longer needs a server, and you wanted a website without one. There's a quieter way inside Google's own code, but it isn't in any of their guides, so I didn't use it.
- Once you're signed in, films in your projects folder go to Google Drive by themselves. Anything you keep somewhere else, such as on an SSD, stays there until you turn on **Keep in Google Drive** for it.
- Changes go up about 10 seconds after you stop writing. Films with lots of pictures wait a little longer, to go easy on your internet.
- If a newer version of the film you're in arrives from another computer, it waits until you pause, then takes its place. The one you had goes to Backups.
- If a film's deleted from Google Drive, Scripter asks before it does anything on your computer. If you delete one while you're signed out, it comes back when you sign in. That seemed like the safer way round.
- Signing out only forgets you on that device. Your other devices stay signed in.
- **Save As** makes a separate film now, so the two never get mixed up.
- Scripter can't see films you drag into the folder yourself, because it only has the smallest permission. Open them in Scripter instead, and they go there by themselves.

**Updates**

- Version 0.2.1 can't update itself, so you install 0.3.0 by hand once more. After that, it tells you.
- It looks about once a day, a few seconds after you open it, and it's on to start with. All GitHub sees is that somebody asked. The switch is in **Settings → Updates**.
- When there's something new, a card on the first screen says so once. **Not Now** puts it away until the version after, but it's still in Settings.
- Nothing downloads until you press **Download**. The file is checked against the one on GitHub, and one that's different in any way is deleted.
- Windows and Mac still show their own warning about an app they don't know. Scripter could dodge that by leaving out a mark that browsers add to downloads, but that would be getting around your computer's security, so it adds the mark too.
- If a film can't be copied into the backup, such as one that's only in iCloud, it names the film and asks before going any further.
- Scripter keeps the last three backups from before updates, and the last two from before bringing one back.
- **Bring Back** only offers films that are different now. A film you've deleted since can come back too.
- The website changes over by itself when nothing's open and you're looking at something else. It makes a backup first, and **Not Now** leaves it until the next time you open the website.
- When you publish a version, a check that trips gets one more go, because GitHub's computers can be slow. Everyday checks don't get one, so a real fault still shows.

**Goals and stats**

- The Tracker panel is called **Stats** now, because it does more. Everything it had is still in there.
- Only words you type count. Ones you paste or bring in don't, and neither do notes inside the script. Cutting or undoing never takes any away.
- A day runs from 4 am to 4 am, so writing past midnight still counts for the day you started. Weeks start on Monday.
- Minutes leave out any pause longer than two minutes. Planning counts too, such as moving cards on the node board.
- Goals add up every film together. The chart can show just the film you're in.
- When you reach a goal, one line says so, once. Nothing ever mentions a day you missed, or how much is left.
- The app and the website each keep their own count, because it never leaves the place you wrote it.

**Long scripts**

- While you're typing, the page itself keeps up with every key. The panels beside it catch up as soon as you pause for a moment, or click anything. That's what keeps a 120-page script feeling light.

**Without a mouse**

- `Shift+F10` opens the same menu as a right-click, on a Mac as well. Computers other than Macs have a Menu key that does it too.
- These keys are listed at the end of **Settings → Shortcuts**. They can't be changed, because most of them are what other apps use as well.
- A right-click on the node board is about the card you clicked, even when you've picked others.
- With a dark page, the title page is dark too. It used to stay white. It still prints black on white, with your logo as it is.

**How it all matches**

- Every panel's Export button is now in the same place, the top corner of the panel. In Elements it starts with the list you're looking at, such as packing for one scene.
- When a panel has several tabs and gets narrow, its "fill the window" and "close" icons step aside so the names fit. Both are still in the tab's right-click menu.
- Bigger text in Settings makes boxes, table columns and tick boxes bigger too, so words don't get cut off.
- Little arrows, crosses and pluses on buttons are all drawn in the same style now. A button with a menu stays lit while its menu's open, and clicking it again closes it.
- Finished shots are greyer instead of see-through, so they're easier to read.
- On an iPad, the shot list's headings don't have a × any more, because it covered the words. Tap a heading and choose **Remove Column**.
- If you change a revision's colour, its name changes too, such as "Pink Revision" to "Goldenrod Revision". A name you typed yourself is left alone.
- Spelling knows words such as VO, SFX, POV and logline, so they don't get a red line any more.

**Settings**

- Everything looks the way it did until you change something: Graphite, the same dark greys, the same blue.
- Choosing a theme brings its own accent and desk colours with it. You can pick others afterwards.
- If you pick a colour that would be hard to read, Scripter nudges the words lighter or darker until they aren't. The colour you picked stays as close as it can.
- Bold scene headings are on, as before. Curly quotes are off, because most scripts use straight ones.
- Changing your projects folder only changes where new films go. The ones you've made stay where they are, so nothing gets lost in a move.
- Autosave starts at "straight away". If you choose a longer time, a safety copy is still kept every second, so a crash can't cost you more. The website always saves straight away.
- Backups stay in Scripter's own folder. Settings opens it for you, and it can't be moved, so an automatic clean-up never touches a folder of yours.
- **Reset** in each section has a **Put Mine Back** button beside it, for as long as Settings is open.
- Settings I added: stronger contrast, labels on or off, what the bottom bar shows, lighting up the line you're on, fading the other lines in Focus, Australian, British or American spelling, curly quotes, opening your last film by itself, and what new scripts start with.

**Home screen and film pages**

- **New Film** makes a film with one blank script in it. **New Script** adds another script to the film you're in.
- Clicking a film shows its page. **Continue Writing**, and opening again after a crash, go straight to the script instead.
- Pinning and archiving are remembered on this computer. They never touch the film's file, so archived films stay exactly where they are.
- **Delete** moves the film's file to the Bin. On the website, its last version stays in Backups.
- The first screen lists every film in your films folder and the folders inside it, and any you've opened from somewhere else.
- Starting a new revision keeps a copy of the draft you've just finished, so you can read it again later. Revisions from before 0.3 are listed, but there's no copy of them to open.
- Reference scripts can only be read, so nothing in them changes by accident. Imported ones are kept inside the film's file. Ones from your other films are always the latest version.
- Opening two things side by side hides your other panels for a while. Closing it puts them all back.
- Deleting a script from a film keeps a backup first, and offers Undo.
- What you write about a film, such as its logline and crew, is never printed or exported.

**Inspector and smart formatting**

- The Details panel is now the Inspector, made of sections you can fold. It follows your line until you click something else, and **Back to Your Line** brings it back. Clicking the desk beside the page shows the whole script.
- The Formatting panel is now called Checks.
- Pasting shows the preview only when there's something to sort. There's a switch for it in Settings, and **Edit > Paste Without Formatting** always leaves your words as they are.
- An automatic change is its own step to undo, so Undo takes back the change and keeps what you typed.
- Typing "(" after a speech starts a direction inside it. Pressing Enter twice puts it at the far left.
- Moving `(pause)` out of the middle of a speech repeats the character's name for the words after it, because a script needs to say who's still talking. Moving it back joins the speech up again.
- Choosing a **Shot Type** with a right-click makes the line a Shot and fills in its Size, Angle or Movement box.
- Sizes use the usual short names: ECU, CU, MCU, MS, MWS, WS, EWS, LS, FS, 2S, EST and INS.
- "No, It's a Name" is remembered for the whole film, so "Ms Jones" is only asked about once.
- Checks you ignore are saved with the film. Checks you turn off stay off on this computer.
- A speech counts as long from 12 lines on the page, and action from 7. "Used only once" stays quiet until something else is used more than once.

**Elements**

- Elements is a panel like the others, and **Fill the Window** gives it (or any panel) all the room. That way it works the same on the website, where a second window isn't always allowed.
- Kinds of line are called **Line Type** in the menus now, so "elements" always means the things your film needs.
- Everyone who speaks is listed under Cast by themselves. You never have to tag them.
- Choosing another category for words you've already tagged moves that element there, wherever it's tagged.
- Two elements with the same name in one category become one. **Same thing as…** in the Inspector joins two with different names.
- Elements belong to the film, so every script in it shares them, and your categories too.
- The tag colours are never printed or exported.
- The packing checklist leaves out people: Cast and Extras.
- Costs are added up when they're numbers. Anything else you write there, such as "ask Mum", is kept and left out of the total.

**Auto Tag**

- It finds things with word lists and rules on your computer, with no AI. It'll miss a few, and now and then it'll offer something you don't need, so you can see the list before anything's tagged.
- **Tag as I write** is off to start with, so your script only gets coloured in when you ask. The switch is right there in the Inspector.
- It looks at lines that say what's there, such as action, shots and sounds. It leaves dialogue alone, because talking about a boat doesn't mean you need one.
- Weather is a new category. You can rename, recolour or delete it like the others, and Auto Tag only looks for categories you've kept.
- "A red umbrella" and "the umbrella" a line later are one element. If there's a blue one in the scene too, it's kept apart instead of guessed.
- Rain in the action goes under Weather, and rain in a sound line goes under Sound.
- Anything you leave out, untag or delete isn't offered again, until you choose **Bring Them Back**.

**Shot list, storyboard and markers**

- Shots written in the script are placed beside their own line by themselves. Ones you add start beside the line you last clicked.
- The list follows the script's order until you drag something. **Use Script Order** goes back to it.
- Colours are chosen for you, always different from the shots around them. A shot keeps its colour when others come and go, and you can pick another in the Inspector.
- Removing one of Scripter's columns only hides it, so nothing you typed is lost. Deleting a column of your own can be undone.
- What was "Est. time" is now **Filming Time**, beside Setup Time and Total Time.
- Words you add to a drop-down with **Custom…** are remembered in your settings, so every film has them. For columns you made yourself, they stay with the script.
- Choosing a different scene for a shot you added moves it there in the script too.
- Markers sit in the empty left edge of the page. They never print, and never move a page break.
- Copying dialogue doesn't copy its link to a shot, because it's being said another time. Cutting and pasting keeps it.
- Deleting a shot's line in the script takes it off the list, unless you'd filled something in for it.
- The check for dialogue that isn't in a shot only speaks up in scenes where you've started matching dialogue to shots.
- In the sketch pad, Escape keeps your drawing. **Cancel** is the way to throw it away.
- One frame shape is used for the whole film.
- Shots in scenes you've omitted stay on the list, but aren't counted in the total time.
- **Continue Writing** goes back to the exact line you were on, even if you've only clicked somewhere since your last change.

**Node board, beats and outline**

- There's one story order. Beats, acts and scenes all sit in it, so the board, the beats list, the outline and the lines beside your script always agree.
- Beats have a board of their own, which is always there. A new beat goes at the end of the story, unless you add it after another one.
- A beat and its scene are the same thing once it's in the script. The scene's notes, label and storylines are the beat's, so changing one changes both. The beat keeps its own title, picture and page goal.
- A beat you send becomes a scene whose heading starts as the beat's title. Nothing else is written for you.
- Deleting a beat never deletes its scene.
- Dragging a beat or an act moves it straight away. Dragging a scene, or an act with scenes in it, is only shown until you press **Change the Script**.
- A beat with no page goal is drawn a page long with a dashed, faded edge, and is left out of every total.
- The lanes in the outline are your storylines. You can name, colour and reorder them.
- A film opens again on the board you had open last, unless you've turned off **Open scripts where I left off**.
- The outline isn't open to start with. It has its own icon in the top bar, and a workspace called **Outline**.
- The structure lines sit beside the page, to the left. They never print or move a word, and only turn up once you've planned something.
- Following a storyline fades the other scenes in the script, but never the one you're writing in.
- Titled boxes from 0.2 are areas now, with everything still in them.

**Notes and highlights**

- Dragging beside the page makes a note. A single click there still shows the whole script in the Inspector.
- There are six colours, shared by notes and highlights. The one you used last is ready for the next.
- Shortcuts are Option+Cmd+M for a note and Shift+Cmd+H for a highlight (Ctrl+Alt+M and Ctrl+Shift+H on Windows). Both have an icon in the top bar. To make room, Lock Pages and Page View moved out of it, and are in **All Tools**.
- A note goes with the first thing it points at. With no arrow, it goes with the line beside it.
- Two notes never cover each other. The lower one moves down on screen until there's room.
- Cutting and pasting words takes their arrow along. A copy doesn't get one, because an arrow points at one place.
- If words come back, with Undo or by pasting, their arrow does too.
- A note you haven't written in yet is kept, in case you're about to.
- **Notes and Highlights** in the View menu hides both. Focus hides the notes, and leaves the highlights.
- Notes and highlights never change your words, so **Mark What I Change** ignores them.
- In a text box, Undo now takes back what you typed there first, and then whatever you did before that. Searches have steps of their own.

**Exporting and watermarks**

- One window makes every PDF. **Export Elements**, and the Export button at the top right of each panel, open it ready for that part.
- It starts with only the script ticked, and without your notes. After that it opens the way you left it, until you close the film.
- With notes, the script's page prints at about three quarters of its size. Your notes beside it are always 8 pt. Ones you've marked as done are left out unless you tick them.
- Notes that don't fit go on a page straight after, with a number where each one belongs. The script's own page numbers don't change.
- A big node board uses the fewest pages that keep its words readable. Each page has a tiny map showing which part it is, so you can lay them out side by side.
- A watermark always goes behind the words. There's a limit on how strong it can be, which depends on its colour, so the script stays easy to read.
- It's on the script's pages. There's a tick for the title page, and one for everything else you export.
- The six looks (**Diagonal**, **Typewriter** and so on) only change how your words are set out. Until you write some or add a logo, there's nothing to print.
- Watermarks you save are kept on your computer for every film. The one a script is using is saved with the film.
- Everyone's name goes on a line of its own under your watermark, and you choose its size.
- On the website, several PDFs arrive as one zip, because browsers ask before each extra file.
- **Fixed along the way:** a few letters could go missing from lists saved as PDFs, because of a fault in a library Scripter uses. Scripts were fine. In 0.2.1 it could only have touched a title in one of your computer's own fonts. Every letter of every font is now checked by a test.

## Checklist for 0.3

### Stage 1: Autosave and everyday basics

**Autosave**

- [x] **Done** · Autosave while I write, including new scripts I haven't named yet
- [x] **Done** · A clear status: Saving, Saved at 5:42 pm, or Couldn't save
- [x] **Done** · New projects are saved into my projects folder straight away, so I never have to remember to save
- [x] **Done** · Recover my work after a crash or flat battery. Test this by force-quitting mid-sentence.
  - _Tested by force-quitting in the middle of a sentence. It loses about a second of typing at most._

**Top bar**

- [x] **Done** · When I hover over an icon, a neat label pops up quickly with its name, what it does and its shortcut
- [x] **Done** · I can choose which icons are in my top bar, such as the ones I use often
- [x] **Done** · Drag to reorder them, and reset to the default
- [x] **Done** · All the icons live together in one spot, not spread around
- [x] **Done** · Add a text size control
  - It changes the size on screen only. Exported scripts stay at the standard 12 pt.
- [x] **Done** · Keep the back button easy to find on every screen. I missed it at first.
- [x] **Done** · Keep Dark Page and Focus mode as they are. I like both.

**Typing**

- [x] **Done** · Autocomplete character names and locations, so typing "nar" offers NARRATOR
- [x] **Done** · Enter or Tab accepts it, and Escape ignores it
- [x] **Done** · Only suggest names and places already in the project

### Stage 2: Set up the website version

- [x] **Done** · One shared codebase for the desktop app and website, never two separate apps
  - _`src/renderer` and `src/shared` are used by both. Each version only adds how it saves and opens files._
- [x] **Done** · Put saving, files, menus and updates behind one interface, with a desktop version and a browser version
- [x] **Done** · The website opens, writes, autosaves and exports, with everything already in 0.2.1
  - _Run `npm run dev:website` to try it. The same tests run on both versions._
- [x] **Done** · Autosave in the browser, plus Open and Download for `.scripter` files
  - Say clearly that work is only on that device until Google Drive is connected
  - Suggest downloading a copy now and then, as clearing browser data can delete it
- [x] **Done** · The same `.scripter` file opens in both versions
- [x] **Done** · Add a website build and tests in Chrome and Safari's engine (WebKit)
  - _Chrome runs here and on GitHub. Safari’s engine runs on GitHub._
- [x] **Done** · The desktop app must stay as fast and reliable as it is now. If the two ever clash, the desktop app comes first.
  - _The desktop app is built without any of the website’s parts._

### Stage 3: Settings

**Appearance**

- [x] **Done** · Dark mode with a darkness slider, all the way to completely black
- [x] **Done** · Light mode with a lightness slider
- [x] **Done** · Match my computer **(extra)**
- [x] **Done** · A set of tasteful themes
  - _Eight: Graphite, Noir, Midnight, Lagoon, Forest, Sand, Ember and Plum_
- [x] **Done** · Choose the accent colour
- [x] **Done** · Choose the colour of the area around the page. It doesn't have to be grey.
- [x] **Done** · Interface size and text size
- [x] **Done** · Text always stays readable, whatever I choose
  - _Tested for every theme, at every brightness, with every accent colour_

**Page and writing**

- [x] **Done** · A4 or US Letter
- [x] **Done** · Default scene numbers, bold headings and page view
- [x] **Done** · Spellcheck, my dictionary and autocomplete
- [x] **Done** · How much Scripter detects by itself: Off, Ask me, or Automatic when sure

**Files and saving**

- [x] **Done** · Main projects folder ("root directory"): choose, change and open it
- [x] **Done** · Autosave timing
- [x] **Done** · Backups: how many, how much space, where they are, and restore one
- [x] **Done** · Default export folder and file names **(extra)**

**Everything else**

- [x] **Done** · Top bar icons and workspaces
- [x] **Done** · Keyboard shortcuts: search, change, warn about clashes, reset
- [x] **Done** · Shot list, element and watermark defaults
- [x] **Done** · Account: Google Drive sign-in and sync (Stage 13)
- [x] **Done** · Updates (Stage 15)
- [x] **Done** · Goals and stats (Stage 16)
  - _In **Settings → Goals & Stats**._
- [x] **Done** · About: version, licences and help **(extra)**
- [x] **Done** · Search inside Settings **(extra)**
- [x] **Done** · Changes apply instantly, each section can be reset, and it's clear whether a setting is for the app or just this project
- [x] **Done** · Add other settings a professional writing app would have, for how it works as well as how it looks. Every setting must really do something.

### Stage 4: Home screen and film pages

**Scripter home screen**

- [x] **Done** · A real home screen with the Scripter name and version
- [x] **Done** · All my projects, as cards or a list, with title, picture, last edited and page count
- [x] **Done** · Search, sort, pin, rename, duplicate and archive
  - _Delete is there too._
- [x] **Done** · New Film, Open, Import and Settings
- [x] **Done** · Continue Writing, which opens my latest script where I left off **(extra)**
- [x] **Done** · Anything else useful on a home screen, without clutter
  - _Your backups, the films folder, the guide, and a note of any file that couldn't be read._

**A page for each film**

- [x] **Done** · Title, picture, synopsis, description and notes
- [x] **Done** · Other handy details: logline, genre, length, deadline, status and crew **(extra)**
- [x] **Done** · All the scripts I've made for that film
- [x] **Done** · Pin scripts to the top
- [x] **Done** · All my revisions, with colour, name and date
- [x] **Done** · Open any two scripts or revisions side by side from here
  - _Stage 10 adds more to this, such as scrolling together._
- [x] **Done** · A tidy drop-down for reference scripts, holding:
  - scripts I've imported
  - other scripts I've made in Scripter
- [x] **Done** · Quick links to the shot list, characters, elements and node board
- [x] **Done** · A clear Back button: script → film page → home

### Stage 5: The Inspector and smart formatting

**Paste plain text and it formats itself**

- [x] **Done** · When I paste flat text, Scripter works out what each part is and formats it
- [x] **Done** · It shows a preview, using the existing Cleanup window
- [x] **Done** · It works on text that's already in the script too
- [x] **Done** · I can fix any line with one click, and undo the lot in one go

**Recognise voiceover and dialogue**

- [x] **Done** · Example 1 from the plan: two linked sentences about a memory, with no label, are recognised as spoken words and not action
- [x] **Done** · Example 2 from the plan: a memory told to someone as “you” is recognised as voiceover too
- [x] **Done** · Clues can include: I, we, you and my; past tense; a reflective sentence; and voiceover lines nearby
- [x] **Done** · Group neighbouring lines, so I'm asked once and not for every sentence
- [x] **Done** · If it's unsure whether it's VO, dialogue or action, ask. If the speaker isn't clear, ask who it is.

**Pauses and directions**

- [x] **Done** · Recognise bracketed directions such as `(pause)`
- [x] **Done** · **Default:** inside someone's speech it's a parenthetical, and on its own between sections it's an action line at the far left
- [x] **Done** · One click switches between the two

**Recognise shots**

- [x] **Done** · Notice movement, such as "slow pan", and offer to fill in Movement
- [x] **Done** · Turn "mid shot", "mid-shot" or "medium shot" into **MS** in the Size box
  - Do the same for the other standard sizes
  - The words in my script don't change
- [x] **Done** · If MS might mean something else, such as "Ms Jones", show a small pop-up asking if it's a shot type
- [x] **Done** · Select a word and right-click for **Shot Type** and **Tag Element**

**What the Inspector shows**

- [x] **Done** · **Line:** its type, what Scripter thinks it is and why, plus quick fixes
- [x] **Done** · **Scene:** synopsis, status, tags, characters, location, elements, shots, page length and estimated time
- [x] **Done** · **Shot:** every shot detail, with its picture and linked dialogue
- [x] **Done** · **Character:** details and picture, with lines in this scene
- [x] **Done** · **Element, note, node or connection:** its own details
- [x] **Done** · **Nothing selected:** an overview of the script

**Checks**

- [x] **Done** · Spellcheck, with corrections and Add to Dictionary
- [x] **Done** · Formatting problems, with a one-click fix
- [x] **Done** · Missing information, such as a voiceover with no speaker
- [x] **Done** · Names that might be the same person, such as SAM and SAMM. Ask, and never merge them by itself. **(extra)**
- [x] **Done** · Characters or locations used only once, in case it's a typo **(extra)**
- [x] **Done** · Shots or dialogue that aren't linked to anything **(extra)**
  - _Dialogue is only mentioned in scenes where you’ve started matching it to shots_
- [x] **Done** · Time of day jumping between linked scenes **(extra)**
- [x] **Done** · Long speeches or action blocks, as a gentle heads-up **(extra)**
- [x] **Done** · Every check can be ignored once, ignored always or turned off
- [x] **Done** · Friendly wording. It's there to help, not to mark my writing.

### Stage 6: Elements

- [x] **Done** · Select words, right-click and choose **Tag Element**
- [x] **Done** · Categories: Props, Wardrobe, Makeup, Set Dressing, Cast, Extras, Vehicles, Animals, Sound, Music, Effects, Equipment
- [x] **Done** · Add my own categories and colours
- [x] **Done** · Tagged words get a subtle colour in the script, which I can hide
- [x] **Done** · A separate **Elements** window with everything I need for the script
  - _It's a panel that can fill the window, so it works the same on the website._
- [x] **Done** · Group by category or scene, and search and filter
- [x] **Done** · Each element has: picture, description, quantity, notes and scenes. Clicking a scene jumps to it.
- [x] **Done** · Status: Need, Have, Packed or Returned **(extra)**
- [x] **Done** · Who's bringing it, where it's from and what it costs **(extra)**
- [x] **Done** · After I tag something once, offer to tag the others **(extra)**
- [x] **Done** · A packing checklist for chosen scenes **(extra)**
- [x] **Done** · Breakdown sheet for each scene **(extra)**
- [x] **Done** · Export as an A4 PDF or CSV

### Stage 7: Shot list, storyboard and script markings

**A table I can fully customise**

- [x] **Done** · A small **+** button to add a column, and an easy way to remove one
  - _Removing one of Scripter’s columns hides it, so nothing you typed is lost_
- [x] **Done** · Rename, reorder, resize and hide columns
- [x] **Done** · Add my own custom columns: text, number, drop-down, tick box, time or picture
- [x] **Done** · Left-click to edit. Right-click for add, duplicate, move and delete.
- [x] **Done** · Add shots above, below or between others
- [x] **Done** · Save a column layout to use again **(extra)**
  - _Settings can start every new script with one of them_

**Details for every shot**

- [x] **Done** · Scene, description, size, angle, movement, audio, notes, lens, equipment, location, cast, time, status and reference
- [x] **Done** · Which camera: A, B, C, D or my own
- [x] **Done** · Setup time, filming time and total time, added up automatically
  - _You can write “45 min”, “1 h 30” or “1:30”. Anything else is kept and left out of the total._
- [x] **Done** · More choices I can switch on: shot type, camera support, frame rate, lighting, crew such as 1st AC, props, take count and priority

**Drop-downs**

- [x] **Done** · Size, angle and movement are drop-downs
- [x] **Done** · So are camera, equipment and status, where it helps
- [x] **Done** · **Every drop-down has Custom**, and remembers what I add
  - _Cleanup’s questions and the right-click menu have it too_
- [x] **Done** · Audio and notes are plain text

**Shots shown in the script**

- [x] **Done** · When I add a shot to the shot list, I can place it where it happens in the script
  - It starts beside the line I last clicked, and I can drag it
  - If I haven't placed it yet, list it under **Not placed**
- [x] **Done** · A coloured marker beside the script shows exactly which lines the shot covers
- [x] **Done** · Drag either end of the marker to cover more or fewer lines
  - _The arrow keys do it too_
- [x] **Done** · Overlapping shots sit neatly side by side
- [x] **Done** · Click a marker to open the shot, or a shot to jump to the script
- [x] **Done** · The markings don't change the text or page breaks

**Shots and dialogue grouped together**

- [x] **Done** · A **Dialogue** box on each shot
- [x] **Done** · Link a shot with one or more pieces of dialogue, to show they happen **at the same time**
- [x] **Done** · Select words in the script and choose **Link to Shot**, or drag them onto a shot
- [x] **Done** · The shot and its dialogue share a colour in the script and shot list
- [x] **Done** · One line can be covered by several shots, and one shot can cover several lines
- [x] **Done** · It's a live link, so if I edit the dialogue in the script it updates in the shot list

**Storyboard**

- [x] **Done** · A Storyboard view with a card for each shot
- [x] **Done** · Add a storyboard picture, photo or sketch to any shot
- [x] **Done** · A simple sketch pad: pen, eraser, colours, undo and frame shape
- [x] **Done** · Choose the frame shape, such as 16:9, 2.39:1 or 9:16 **(extra)**
  - _One shape for the whole film_

### Added along the way: Auto Tag

- [x] **Done** · An auto tagger, as part of the Inspector
  - _**Scene → Auto Tag…** opens it too, and so does the Elements panel._
- [x] **Done** · It detects props, costumes, set design, weather and things like that
  - _Animals, vehicles, extras, makeup, sounds, music and effects as well._
- [x] **Done** · It tags them automatically, all through the script
  - _**Tag Them All** does it in one click, and **Tag as I write** does it as you go._

### Stage 8: Characters and locations

**Character view**

- [x] **Done** · A small button that shows the characters in this scene
  - _It's under the script, beside the page count._
- [x] **Done** · Click one to open their page
  - _It opens in the Inspector, right beside your script._
- [x] **Done** · Picture, description, age, personality, ideas and notes
- [x] **Done** · Actor and voice actor
- [x] **Done** · Story arc, goal, fear and relationships
- [x] **Done** · Every scene and line they have. Click one to jump to it.
- [x] **Done** · Add my own fields
  - _**Add a Box** puts it on every character's page._
- [x] **Done** · Characters can be added to the node board, with everything linked

**Voiceover characters**

- [x] **Done** · A voice such as `NARRATOR (V.O.)` counts as a proper character
- [x] **Done** · Marking someone as voice-only hides the physical description, and shows voice, tone, accent, pace, volume and recording notes
  - Hidden details are kept, in case I switch back
- [x] **Done** · Someone who appears on screen and in voiceover can have both

**Tone through the script**

- [x] **Done** · Click a character's name or speech to open a small box for changing the tone at that moment
- [x] **Done** · It appears as a **tiny light grey bracket**, with a few words about how it changes
  - Smaller than the script text, but still comfortable to read
- [x] **Done** · I can put it **above or below** the line it's about, or use both
  - For example, one above for how it starts and one below for how it changes
- [x] **Done** · It can go beside any part of a speech, not just the start, so the tone can shift partway through
- [x] **Done** · It looks the same in the PDF: tiny, light grey and in brackets. Make sure it still prints clearly.
- [x] **Done** · When exporting, I can also choose normal parentheticals or no tone notes
- [x] **Done** · Final Draft and Fountain can't hold tiny grey text, so use normal parentheticals there
- [x] **Done** · Tone notes don't change the page breaks. If there isn't room, tuck them neatly into the space beside the line.
- [x] **Done** · See how a character's tone changes across the whole script
  - _It's on their page, as **Tone Through the Script**._

**Character map**

- [x] **Done** · A visual map of the characters and how they're connected
  - _It's in the Characters panel, under **Map**._
- [x] **Done** · Label each relationship, such as “sisters” or “old neighbours”

**Locations**

- [x] **Done** · A page for each location, with photos, address, notes and scenes
- [x] **Done** · Interior or exterior, plus power, sound, light and permission notes **(extra)**

### Stage 9: Node board, beats and outline

**Node board**

- [x] **Done** · Make it really easy to add several nodes in a row. It took me a while to work out how to add more than one.
  - _Choose what to add and it stays on, so each click adds another. Tab adds the next one, already joined up. Every kind has a letter too, such as I for an idea._
  - A clear Add button that stays on, a hint on an empty board, and quick keys
- [x] **Done** · Add pictures to ideas and other nodes
  - _Any card can have one. You can also drop pictures on the board, or paste them._
- [x] **Done** · Make it nicer to look at: clean cards, clear types and good spacing
- [x] **Done** · Several connections can go into one node, and several can leave it
- [x] **Done** · Shot → idea → shot → idea should be quick to build
  - _Type, press Tab, type, press Tab. The kinds take turns by themselves._

**Connections that go around things**

- [x] **Done** · Lines never run through nodes. They find a path around and in.
- [x] **Done** · Where two lines have to cross, show a small break or bridge in the lower one, so it's clear which passes over
- [x] **Done** · Lines update smoothly while I drag

**Tidy button**

- [x] **Done** · A small button in the corner that fixes anything making lines clash
- [x] **Done** · Move nodes only slightly, and as few as possible
- [x] **Done** · Don't move anything clearly placed on purpose, such as nodes inside an area or ones I've locked
- [x] **Done** · One Undo puts it all back

**Areas**

- [x] **Done** · Big coloured areas, such as one around everything in Scene 1
- [x] **Done** · Drag to make a rectangle or circle
- [x] **Done** · Draw my own shape, and it snaps into a clean, smooth vector
- [x] **Done** · Name, colour, resize and reshape areas
- [x] **Done** · Moving an area moves what's inside
- [x] **Done** · The Tidy button never changes anything inside an area

**Beat board**

- [x] **Done** · Beat cards with a title, description, colour, picture and page goal
- [x] **Done** · Send a beat to the script as a new scene, with my notes attached
- [x] **Done** · See the same cards as connected nodes or a list

**Storylines**

- [x] **Done** · Give each storyline a colour, such as one for each main character
- [x] **Done** · Follow it across the node board, outline and script
  - _In your Scenes list and beside the page too._

**Outline editor and structure lines**

- [x] **Done** · An outline above the script, showing acts, scenes and beats by length
- [x] **Done** · Several lanes, which I can name and colour
  - _Each lane is a storyline._
- [x] **Done** · Drag to rearrange, with a preview before the script order changes
- [x] **Done** · Structure lines beside the page, to follow the story arcs as I write

### Stage 10: Side by side, comparing and PDF import

**Side by side**

- [x] **Done** · Two scripts next to each other, such as mine and one I'm using for inspiration or formatting
- [x] **Done** · Use another Scripter script, an older revision or an imported file
- [x] **Done** · Reference scripts are read-only, so I can't change one by accident
- [x] **Done** · Scroll separately or together
  - _**Scroll Together** starts from wherever each side is, so you can line them up first._
- [x] **Done** · Save it as a workspace
- [x] **Done** · Swap sides and resize

**Compare changes**

- [x] **Done** · Like GitHub: added lines in green, deleted lines in red, and changed words highlighted
- [x] **Done** · Use + and − signs too, not only colour
- [x] **Done** · Compare revisions, such as Blue and Gold, and recognise them as the same script
  - _Imported drafts are matched by what they say, so it doesn't matter which app they came from._
- [x] **Done** · Jump to the next or previous change
  - _F7 and Shift+F7 work too._
- [x] **Done** · Show moved scenes as moved, not deleted and added again **(extra)**
- [x] **Done** · Bring back an old line or scene **(extra)**

**Import a PDF**

- [x] **Done** · **Open for reference:** shows the real pages, ideal for side by side
- [x] **Done** · **Turn into a script:** works out the elements, with a Cleanup preview
- [x] **Done** · If a PDF is only scanned pictures, say so, and offer reference mode
- [x] **Done** · Also import Word documents and plain text

### Stage 11: Notes and markup around the page

**Sticky notes**

- [x] **Done** · Drag an area in the space around the page to make a sticky note
  - _Or add one from the keyboard, the Scene menu or a right-click._
- [x] **Done** · They should look really nice: clean, readable and a few good colours
  - _Six colours, checked for easy reading on light and dark pages._
- [x] **Done** · Move, resize, recolour, fold and delete them
- [x] **Done** · They stay beside the right part of the script as the text moves

**Highlights**

- [x] **Done** · Highlight parts of the script in different colours

**Arrows**

- [x] **Done** · Draw arrows from a note to the script. One note can have several.
- [x] **Done** · While dragging the tip:
  - close to a word: a small blue box shows the exact word
  - a little further out: it selects the whole line instead
- [x] **Done** · Let go, and it snaps neatly into place
  - _Arrows find their own way round words and other notes._
- [x] **Done** · Choose how many lines to include, shown with a tidy square bracket
  - _Drag either end of the bracket, or use + and − in the Inspector._
- [x] **Done** · The arrow stays on the same words when the script changes
- [x] **Done** · If those words are deleted, keep the note and mark it as unattached
  - _It says what it was about, and Undo joins it up again._

**Managing notes**

- [x] **Done** · A list of all notes. Click one to jump to it.
  - _In the Notes panel._
- [x] **Done** · Mark a note as done, and hide or show them all **(extra)**

### Stage 12: Exporting and watermarks

**One export window**

- [x] **Done** · Choose any of these, together or as separate files:
  - script, shot list, storyboard, characters, locations, elements, node board, outline and notes
  - _They're all in **File → Export**, and each panel has an Export button of its own._
- [x] **Done** · Everything is made to print: A4 or US Letter, with a live preview
- [x] **Done** · The node board prints on white, without the solid black background, and splits across pages if it's big
  - _Each page has a tiny map showing which part of the board it is._
- [x] **Done** · Shot list tables stay readable, with repeated headings and nothing cut off
  - _You choose the columns. With a lot of them, the page turns sideways by itself._
- [x] **Done** · Keep Final Draft and Fountain export

**With or without notes**

- [x] **Done** · Choose to include notes or leave them out
- [x] **Done** · With notes, shrink the script page slightly to make space around it
- [x] **Done** · Fit each note to **its words, not its size on screen**. A giant note with only a couple of words in it becomes a small one.
- [x] **Done** · Arrows still point to the same words, lines or brackets
- [x] **Done** · If the notes don't fit, continue them on an extra page with matching numbers
- [x] **Done** · Never cut a note off, or make it too small to read

**Watermarks**

- [x] **Done** · Several lines, such as a company name with one word above the other
- [x] **Done** · A different size for each line, so the first word can be bigger than the second
  - _Each line can have its own font too._
- [x] **Done** · Font, weight, colour, opacity, angle, spacing and position
  - _Five fonts, which look the same on every computer._
- [x] **Done** · Single or repeated across the page
- [x] **Done** · Use my logo **(extra)**
  - _A PNG or an SVG, or the one from your title page._
- [x] **Done** · One PDF per person, with their name on it
- [x] **Done** · Save presets
- [x] **Done** · The script underneath always stays easy to read
  - _Whatever colour you choose, it can't get too strong._
- [x] **Done** · What I see in the preview is exactly what I get
  - _A test draws the finished PDF and compares every page with the preview._

### Stage 13: Google Drive

- [x] **Done** · **Sign in with Google**, using my normal web browser
  - _It waits for an ID from Google. `GOOGLE-SETUP.md` has every click. The website uses Google's own window._
- [x] **Done** · Save my films to a Scripter folder in my own Google Drive
  - _New ones go there by themselves. A switch in **Settings → Account** changes that._
- [x] **Done** · The same films open on my Mac, PC and the website
  - _Tested between the desktop app, the website and a second computer, with a pretend Google._
- [x] **Done** · Ask Google only for access to files Scripter makes or I choose (`drive.file`)
  - _It can't see anything else in your Google Drive._
- [x] **Done** · Always keep a full copy on my computer, so everything works offline
- [x] **Done** · Show: Synced, Syncing, Offline or Needs attention
  - _A small cloud on the first screen, on each film and beside its name. Click it for more._
- [x] **Done** · Account settings: who's signed in, sync now, last synced, sign out
- [x] **Done** · Signing out never deletes a film
  - _It only forgets you on that device._
- [x] **Done** · If a film changed in both places, back up both, show them side by side and let me choose, or keep both
  - _Both go to Backups before it asks, and every difference is picked out._
- [x] **Done** · Films can also just live in a normal folder or on an SSD
  - _Those stay put until you turn on **Keep in Google Drive** for one._

**Building it before there is a Google sign-in ID**

- [x] **Done** · I haven't made a Google sign-in ID yet. Build it with a stand-in for testing, and keep the button hidden until an ID is added.
  - _Without an ID, nothing in Scripter mentions Google._
- [x] **Done** · Use Google's current sign-in method for each version: desktop apps (with PKCE) and websites
- [x] **Done** · On the desktop, keep sign-in tokens in the computer's secure storage. On the website, use the safest option Google recommends. Never put them in the repo or a film file.
  - _Google's longest-lasting way for websites needs a server, so this is its way for sites without one. Nothing's kept once you close the tab._
- [x] **Done** · Write a beginner's guide called `GOOGLE-SETUP.md`, with every click I need to make
  - _The steps come from Google's own guides, so a button's name here or there might be different._

### Stage 14: Finish the website

- [x] **Done** · Go through every feature and check it matches the desktop app
  - _The same tests run on both, and I compared every menu and setting. Anything a browser can't do is in the list below._
- [x] **Done** · **iPad:** the full app, with touch-sized controls, Apple Pencil for sketches, and keyboard shortcuts
  - _Everything's there, with bigger buttons. Tested on a pretend iPad, so a real one is worth a try._
- [x] **Done** · **Phone:** one panel at a time, for reading, quick edits, notes and ticking off shots
  - _Tabs along the bottom go between the script, scenes, notes and shots. **More** has the rest._
- [x] **Done** · Works offline after the first visit, and can be added to the Home Screen
  - _**Settings → About** says when it's ready._
- [x] **Done** · With Google Drive connected, films sync with the desktop app
  - _Tested with a pretend Google. The button appears once you've added your ID._
- [x] **Done** · The website updates itself, without ever refreshing while I'm writing
  - _It fetches the new version quietly, then asks._
- [x] **Done** · Scripts stay on my device and in my own Google Drive. They're never sent to or stored on the website's server.
  - _The website is only files, so there's no server to send them to. A test makes sure it contacts nowhere else, unless you sign in to Google._
- [x] **Done** · A plain list of anything a browser can't do, such as using every font on my computer, and what it does instead
  - _It's in **Help → What's Different in a Browser**, in Settings, and in the README._

**Getting it onto Vercel for free**

- [x] **Done** · Set it up for Vercel's free Hobby plan, as a simple website with no paid extras, database or server
  - _It's all in `vercel.json`, so there's hardly anything to choose._
- [x] **Done** · Test the finished website build on your side first
  - _Built with Vercel's own tool. Every test passed on that build in the engine inside Chrome. In Safari's, the Google Drive ones ran on my own build instead, because my pretend Google can't work beside the offline copy there._
- [x] **Done** · Write `WEBSITE-SETUP.md`, a beginner's guide with every click for:
  1. connecting the Scripter repo to Vercel
  2. choosing the right settings
  3. adding the web address to the Google sign-in setup
  - _It has what to do if something isn't right, too. The steps come from Vercel's own guides, so a button's name here or there might be different._
- [x] **Done** · Don't deploy it yourself. I'll connect it in the morning.
  - _It's ready when you are._

### Stage 15: Updates

- [x] **Done** · An Updates section in Settings, showing **Update available** when there's a new version
  - _It's also on the first screen, so you don't have to go looking._
- [x] **Done** · Show what's new in plain English
  - _It's the notes from the Releases page, for every version since yours._
- [x] **Done** · Make a backup of my films and settings before updating
  - _It's made even if you put a new version in by hand._
- [x] **Done** · After updating, carry on where I left off
  - _The same film opens, in the same place._
- [x] **Done** · An easy way to bring back that backup if something goes wrong
  - _**Settings → Updates → Bring Back**. Choose which films, and one Undo reverses it._
- [x] **Done** · Windows: update inside the app if it can be done safely
  - _One button. Windows still asks **Run anyway**, because skipping that would mean getting around its security._
- [x] **Done** · Mac: the app isn't signed with a paid Apple certificate, so automatic installing won't work. Download the right file, make the backup and show me how to finish.
  - _The steps are in the app and in the README, because Scripter has to close for the last few._
- [x] **Done** · Never update without asking, or get around computer security
  - _A download gets the same "from the internet" mark your browser gives it, so the computer checks it as usual._
- [x] **Done** · Checking uses my public GitHub Releases, and can be turned off
  - _About once a day, and nothing about you is sent. The switch is in **Settings → Updates**._

### Stage 16: Goals and stats

- [x] **Done** · Goals for words, pages or minutes, each day or week
  - _In **Settings → Goals & Stats**. They fill up along the bottom while you write, and a goal you leave blank is never mentioned._
- [x] **Done** · Choose which stats I want to see
  - _In the same place, or with **Choose Stats…** in the panel. The chart remembers what you last looked at._
- [x] **Done** · Charts for the week, month, 6 months and year
  - _In the **Stats** panel, for words, pages or minutes. Arrows go further back, it can be only this film, and it's there as a list too._
- [x] **Done** · Scene, dialogue, character and location stats
  - _The Tracker panel is now called **Stats**, and still lists every scene each character and location is in._
- [x] **Done** · Kept on my computer
  - _They have a small file of their own, so they're never in a film or in Google Drive. They're copied with your settings before an update. One switch stops the counting, and one button forgets it all._
- [x] **Done** · Encouraging, with no guilt if I miss a day. No broken-streak messages.
  - _A day off is only a blank space. Nothing counts streaks, averages or what's left to do, and what you've written never goes down._

### Stage 17: Final clean-up

- [x] **Done** · Check spacing, icons, panels, menus and pop-ups all match
  - _Every panel, window, menu and Inspector page was photographed and compared. Buttons that open a menu work the same way everywhere, every symbol is a drawn icon, and joined buttons, tick boxes, colours and fold-away parts are the same thing wherever they turn up._
- [x] **Done** · Try every screen at small and large sizes, in black, dark and light
  - _About 110 screens in each look: dark, light and black, a very small window, a very large one, bigger text, and an iPad and a phone on their side and upright. Nothing gets cut off, and all the words are readable. A real iPad or phone is still worth a try._
- [x] **Done** · Long scripts stay fast: 120 pages, 300 shots and 200 nodes
  - _Tried with a made-up film of 121 pages, 300 shots, 200 cards on the node board, 75 sticky notes and 150 scenes. Typing doesn't stutter, and the Shot List opens about three times faster than before. A test keeps an eye on it from now on._
- [x] **Done** · Everything can be reached with a keyboard
  - _**F6** goes round the panels, and **Shift+F10** opens the menu for whatever you're on. Panels, cards, areas, notes, beats and columns can all be moved and sized with the arrow keys. They're listed in **Settings → Shortcuts**, and tried in Chrome's and Safari's engines and the desktop app._
- [x] **Done** · Get the release notes and Mac and Windows downloads ready, but don't publish
  - _The notes are in `release-notes/v0.3.0.md`, and Scripter shows them too. GitHub makes both downloads with every change, then opens and tries them on a clean Mac and PC. Nothing's published. The steps for that are in the README, under **Publish a new version**._

### The big test

- [x] **Done** · Paste messy plain text with voiceover, `(pause)`, a mid shot and a slow pan
- [x] **Done** · Let Scripter format it, and answer its questions
  - _It asked who's speaking twice, and one Undo went back to the rough notes._
- [x] **Done** · Fill in the narrator, and change the tone partway through
- [x] **Done** · Tag two props
- [x] **Done** · Add a shot, place it in the script and link it with dialogue
- [x] **Done** · Add a sketch to that shot
- [x] **Done** · Connect five nodes and an area, then press Tidy
- [x] **Done** · Add a sticky note with an arrow to one word, and another with a bracket around three lines
- [x] **Done** · Make Blue and Gold revisions, and compare them
  - _Gold is **Goldenrod** in the list, its name in the film industry._
- [x] **Done** · Export everything with notes and a two-line watermark
  - _Nine pages: the script with its notes, then a part for everything else, with both lines of the watermark on each one._
- [x] **Done** · Force-quit, reopen, and check it's all there
  - _Everything was there, and the PDF came out the same as before._
- [x] **Done** · Open the same film in the website version, and check it all matches
  - _Every panel showed the same things, and the two PDFs matched on all nine pages. Safari shows a website in its own way, so the whole test was done in its engine too. From now on, all of this is tried automatically with every change._

---

## Before 0.3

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

## Maybe later

- **Locked scene numbers:** so a new scene between 12 and 13 becomes 12A. This was on the list before 0.3 and isn't part of it.

## Known issues

- Final Draft and Fountain have no Audio, On-screen Text or Subheader element of their own. The words are kept, but audio and on-screen text come back as Action.
- The reference images mentioned in the plan aren't in this repository, so the formatting follows the written measurements
- The app isn't signed with a paid certificate, so macOS and Windows ask before opening it the first time. The README has the steps.

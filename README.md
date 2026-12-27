# Scripter

Screenwriting and pre-production for short films.

**Write → Clean up → Plan → Shot list → Export**

- Works offline, and you never need an account
- No AI, and no tracking
- It only ever formats what you write. It never adds or rewrites your words.
- [PROGRESS.md](PROGRESS.md) lists what's done and what's next

---

## Install it on a Mac

Made for Macs with an Apple chip (M1 or newer), on the latest macOS.

1. **Download it**
   - Open the [Releases page](https://github.com/penguinator128/Scripter/releases)
   - Under the newest version, click the file ending in `Mac-Apple-silicon.dmg`
   - Ignore the two "Source code" files
2. **Install it**
   - Open the file you downloaded
   - Drag Scripter onto the Applications folder
3. **Open it the first time**
   - In your Applications folder, **right-click Scripter and choose Open**
   - If your Mac offers an **Open** button, click it and you're done
   - Newer versions of macOS stop it here instead, so follow the next section
4. **Tidy up** to save storage
   - Eject the Scripter disk
   - Move the `.dmg` file to the Bin

### If your Mac says "Scripter" Not Opened

That's expected. Apple only checks apps from developers with a paid Apple account, and this project doesn't have one yet.

1. Click **Done**, not **Move to Bin** (or **Move to Trash**)
2. Open **System Settings → Privacy & Security**
3. Scroll down to **Security**
   - Find the line that says "Scripter" was blocked to protect your Mac
   - Click **Open Anyway**. The button is there for about an hour after you try to open the app.
4. If your Mac asks again, choose **Open Anyway**, then enter your password

Expect to do this once for each new version. Apple explains it here: [Safely open apps on your Mac](https://support.apple.com/en-us/102445).

### If your Mac belongs to a school or workplace

- It might ask for an administrator's password, or not offer **Open Anyway** at all
- If that happens, stop there and ask the IT team to approve it. It's their setting to change.
- These details may help them:
  - App ID: `io.github.penguinator128.scripter`
  - Signature: ad-hoc, and not notarised by Apple
  - Internet: about once a day it asks `api.github.com` if there's a newer version, and sends nothing about you. You can turn that off in **Settings → Updates**. A new version is only downloaded when you ask, from `github.com`, which keeps its downloads on `githubusercontent.com`. If you sign in to Google Drive, it connects to Google too.

---

## Install it on Windows

You need Windows 10 or 11.

1. Open the [Releases page](https://github.com/penguinator128/Scripter/releases)
2. Under the newest version, download the file ending in `Windows-Setup.exe`, then open it
3. If Windows says it protected your PC, choose **More info**, then **Run anyway**
   - It says this because the installer isn't signed with a paid certificate
   - If the PC belongs to a school or workplace and won't allow it, ask the IT team

---

## Use it in a web browser

The website is the same Scripter, in a browser on your computer, iPad or phone. Films move between the two as `.scripter` files, or through Google Drive.

> It isn't online yet. [WEBSITE-SETUP.md](WEBSITE-SETUP.md) has every click for putting it there, for free.

- **It works without the internet** after your first visit. **Settings → About** says when it's ready.
- **Add it to your Home Screen,** and it opens like an app
  - iPad or iPhone: in Safari, tap **Share**, then **Add to Home Screen**
  - Android: in Chrome, tap **⋮**, then **Add to Home screen**
  - Mac: in Safari, choose **File → Add to Dock**
- **It updates itself,** but never while you're writing. With a film open, it asks first. With none open, it changes over while you're looking at something else. Your films are backed up first either way.
- **Your films never go to the website.** They stay on your device, and in your own Google Drive if you sign in.
- It's tested in the engines inside Chrome, Edge and Safari, and it works in Firefox too

### On an iPad

- Everything's there, with bigger buttons. When there isn't room beside the script, panels fold to the edge. Tap one to open it.
- **Touch and hold** for the menu you'd get from a right-click
- **Pinch** to zoom the page, the node board or the outline. One finger moves around a board, and **Select Several** picks more than one card.
- **Sketch with an Apple Pencil.** Press harder for a thicker line. Your hand can rest on the screen.
- With a keyboard, the shortcuts are the same as on a Mac

### On a phone

- It shows one panel at a time, for reading, quick changes, notes and ticking off shots
- **The tabs along the bottom** go between the script, scenes, notes and shots. **More** has everything else.
- **In Shots,** tick each one off as you film it
- **While you're typing,** a row above the keyboard changes what the line is

### What's different in a browser

Everything else works the way it does in the desktop app. This list is in the website too, under **Help**.

| | What a browser can't do | What happens instead |
|---|---|---|
| **Your films** | A browser can't keep them in a folder you choose, or on an SSD. | They're inside the browser, on the device you're using. **File → Download a Copy** makes a file you can put anywhere. |
| **Clearing the browser's data** | That takes your films with it, and so does closing a private window. Safari may also clear a website you haven't opened for a week or so. | Adding it to your Home Screen or Dock should stop Safari doing that, and you're reminded to download copies. |
| **Exports** | A browser can't save to a folder you choose, or save several files at once. | They go in your Downloads, with several in one zip file. From an iPad or iPhone's Home Screen, you choose where each time. |
| **Fonts on your computer** | Only Chrome and Edge can list them, once you allow it. | Anywhere else, type a font's name for your title. The ones that came with your device should work, and a logo always does. |
| **Opening a film's file** | Double-clicking one can't open the website. | Choose **File → Open**, or drag the file on to the page. |
| **Keyboard shortcuts** | Browsers keep a few for themselves. | New Film and Add Scene have different ones here. The menus show them all, and you can change them in Settings. |
| **Paste in the Edit menu** | Some browsers ask you first, or only allow it from the keyboard. | Cmd+V always works, or Ctrl+V on Windows. |
| **Deleted films** | A browser can't put them in the Bin. | The last version is in **File → Restore Backup**. |
| **More than one tab** | A film can't be open in two at once, so they never save over each other. | Side by Side shows you two things together. |
| **Signing in to Google** | A website without a server can't stay signed in. | Google asks again when you come back, or after about an hour. It's one click. |
| **Syncing** | It can't carry on while the website's closed. | Your films catch up the next time you open it and sign in. |

---

## Write your first script

1. Choose **New Film**, then **Start Writing**
   - Type `int.` or `ext.` to start a scene heading
   - **Enter** moves on to what usually comes next
   - **Tab** changes what the line is, such as Action to Character
   - The icons along the top do the same. The lit one shows what your line is now.
2. It saves by itself, a moment after you stop typing
   - Your films are kept in **Documents → Scripter**, and **File → Save As** puts one somewhere else
3. Choose **Export** to see the finished pages, then **Save PDF**

| To do this | Mac | Windows |
|---|---|---|
| Choose what the line is | ⌘K | Ctrl+K |
| Tag something your film needs | ⇧⌘E | Ctrl+Shift+E |
| Add a shot beside this line | ⌥⌘S | Ctrl+Alt+S |
| Link dialogue to a shot | ⌥⌘K | Ctrl+Alt+K |
| Say how a line is said | ⌥⌘T | Ctrl+Alt+T |
| Add a sticky note beside this line | ⌥⌘M | Ctrl+Alt+M |
| Highlight | ⇧⌘H | Ctrl+Shift+H |
| Scene heading, action, character | ⌘1, ⌘2, ⌘3 | Ctrl+1, Ctrl+2, Ctrl+3 |
| Voiceover | ⌘8, or type `(V.O.)` after the name | Ctrl+8, or the same |
| New row in the same line | Shift+Enter | Shift+Enter |
| Two people speaking at once | ⌘D | Ctrl+D |
| Cleanup | ⇧⌘L | Ctrl+Shift+L |
| Export and print | ⌘E | Ctrl+E |
| Move a scene | ⌥⌘↑ or ⌥⌘↓, or drag it | Ctrl+Alt+↑ or Ctrl+Alt+↓, or drag it |
| Move between the script and the panels | F6 | F6 |

Hover over any icon to see its shortcut.

## Find your way around

- **Panels**
  - Drag a tab to move a panel, or drag the line between two to resize them
  - Open and close them from **View → Panels**
- **Workspaces**, at the top right
  - **Writing** for the script, **Planning** for the node board and shot list, **Outline** for your story by length, and **Review** for checking
  - Save your own layout with **Save Workspace**

### Without a mouse

Everything you can drag or right-click has a way to do it with the keyboard too. Only drawing a sketch needs a mouse, a finger or a Pencil.

| To do this | Mac | Windows |
|---|---|---|
| Open the menu for what you're on, like a right-click | ⇧F10 | Shift+F10, or the Menu key |
| Move to the next panel, or the one before | F6, ⇧F6 | F6, Shift+F6 |
| Resize panels | Tab to the line between them, then ← → | The same |
| Move a panel | Its tab's menu, then **Move** | The same |
| Go to another card on the node board | ⌥ and an arrow | Alt and an arrow |
| Move a card | ← → ↑ ↓ | The same |
| Join two cards | The card's menu, then **Connect To** | The same |
| Add a card | Its letter, such as I for an idea, then Enter | The same |

- **Hold Shift** with the arrows to move something only a little
- **Settings → Shortcuts** lists every shortcut, with these at the end

### Clean up rough notes

1. Type or paste your notes, such as `VO - I kept waiting` or `shot: gold text on black`
2. Click **Cleanup** and choose how much to sort
3. Answer what you like and skip the rest
   - Names you skip wait under **Missing Details** in the Checks panel
4. Check the before and after, untick anything you don't want, then click **Apply**
   - A backup is saved first, and one Undo puts it all back

### Plan your story

- **Scenes** lists every scene. Click one to go there, drag to reorder, and filter by tag, status, storyline or character.
- **Stats** shows how long your scenes are, how much is dialogue, and where each character and location appears

**Node Board** is for ideas, beats, shots, scenes, characters, notes and pictures

1. Choose what to add, such as **Idea**, then click as many times as you like
   - Or press its letter, such as **I** for an idea, **B** for a beat or **S** for a shot. **Escape** stops.
   - **Tab** adds the next one, already joined up, so shot → idea → shot → idea takes a few seconds
2. Drag from the dot on a card's right to join it to another. The lines find their own way around things.
3. Drag a **Rectangle** or **Circle** around things to group them in a coloured area, or **Draw** any shape you like
   - Moving an area moves everything in it
4. If the lines get tangled, press **Tidy** in the corner
   - It moves as little as it can, and leaves areas and locked cards alone
5. Moving cards doesn't change your script. **Apply Board Order** does, after showing you the new order.

**Beats** are the things that happen in your story, before they're written

- They have a board of their own, as cards or a **List**. Each one has a title, what happens, a colour, a picture and a page goal.
- **Send to Script** turns one into a scene, with your notes attached

**Outline** shows your whole story by length: acts, scenes and beats, with a lane for each storyline

- Click an empty space under a scene to add a beat or start an act, or to put that scene in a storyline
- Drag a scene to try it somewhere else. Your script only changes if you choose **Change the Script**.
- Drag the end of a beat you haven't written yet to change its page goal

**Storylines** are the threads of your story, such as one for each main character

- Click a storyline's name in the outline to follow it. Everything else fades, on the board, in your scenes and in the script.
- Your acts, beats and storylines run down the side of the page while you write. **View → Structure Lines** hides them.

### Plan your shots

1. Open **View → Panels → Shot List**
   - It fills itself in from the lines you've marked as a Shot. Anything you haven't written stays blank.
   - **Add Shot** adds one of your own, beside the line you last clicked
   - Click any box to edit it. Every drop-down has **Custom…**, and remembers what you add.
2. Make the table yours
   - **+** at the end of the headings adds a column, including your own: text, numbers, a drop-down, a tick box, times or pictures
   - Drag a heading to move it, or its edge to resize it. Right-click it to rename, hide or remove it.
   - Setup and filming times add themselves up
3. See your shots beside the script
   - Each shot has a coloured marker showing which lines it covers. Drag either end to cover more or fewer.
   - Shots that aren't anywhere yet wait under **Not placed**. Drag them on to the page.
   - Markers never print or move your page breaks. **View → Shot Markers** hides them.
4. Match dialogue to a shot, to show they happen at the same time
   - Select some words in the script, right-click, then choose **Link to Shot**. You can also drag them on to a shot.
   - They share a colour, and if you change the words in the script, the shot list changes too
5. Open **Storyboard** for a card for each shot
   - Add a picture, or **Sketch** one
   - Choose the frame's shape, such as 16:9 or 9:16

### Characters and locations

- **Characters** lists everyone who speaks, and anyone you add yourself
  - Click one for their page: picture, actor, description, story, notes, and every line they have
  - **Add a Box** makes a box of your own, on every character's page
  - The button with two people, under the script, shows who's in the scene you're on
- **Voices** such as `NARRATOR (V.O.)` are characters too
  - **Voice Only** swaps their description for tone, accent, pace, volume and recording notes. **Both** shows everything.
- **Map** shows how everyone's connected
  - Drag the dot on somebody's card to somebody else, then say how
- **Locations** has a page for each place in your scene headings
  - Add photos, the address, and notes about power, sound, light and permission
- Change a name on any of these pages and it changes everywhere. One Undo puts it back.

### How a line is said

1. Click what somebody says, or their name. A small box opens beside it.
   - Select a few words first if it's only about those
2. Write a few words under **Above**, **Below** or both
   - They turn up tiny, grey and in brackets, in space that's already empty, so your pages never move
3. Click a note to change it or take it out
   - **Tone Through the Script**, on a character's page, shows how they change from start to finish
   - **Export** can print them tiny, print them as ordinary parentheticals, or leave them out
   - If you'd rather the box didn't open by itself, turn it off in **Settings → Writing**

### Mark up your script

1. Drag out a box in the space beside the page, then write in it
   - Or press ⌥⌘M (Ctrl+Alt+M on Windows) for one beside your line. If you select some words first, it already points at them.
2. Drag from the round handle on its edge to show what it's about
   - **Close to a word**, a blue box shows the exact word
   - **A little further out**, it takes the whole line, with a bracket beside it. Drag the ends of the bracket to cover more lines.
   - One note can have as many arrows as you like
3. Carry on writing. Notes move with the script, and arrows stay on the same words.
   - If those words are deleted, the note stays and says what it was about

- Click a note for its colours, and to fold it, tick it off or delete it
- **Highlight** colours in the words you've selected, in any of six colours
- The **Notes** panel lists every note. Click one to go to it.
- **View → Notes and Highlights** hides them all while you write

### Everything your film needs

- **Tag it in the script:** select a few words, right-click, then choose **Tag Element** and what it is, such as Props or Wardrobe
  - If those words turn up anywhere else, it offers to tag them too
  - The colours are only on screen. **View → Tag Colours** hides them.
- **Auto Tag**, in the Inspector, finds the props, costumes, set dressing, weather, animals, vehicles and sounds your script mentions
  - **See Them First** lists them. Click one to go to it, **+** tags it everywhere, and **×** leaves it out.
  - **Tag Them All** does the lot, and one Undo takes it all back
  - **Tag as I write** does it by itself, a line at a time. It's off until you turn it on.
  - It works from word lists on your computer, so it won't catch everything
- **Elements** lists everything in one place, along with everyone who speaks
  - Add a picture, how many you need, who's bringing it, where it's from and what it costs
  - Group it by scene, category, status or person, and click a scene's number to go there
  - **Fill the Window**, at the top right of any panel, gives it all the room
- **Packing**, inside Elements, is a checklist for the scenes you're filming
- **File → Export Elements** makes a list, a packing checklist, or a breakdown sheet for each scene, as a PDF or a spreadsheet

### Title page and revisions

- **Title Page** has the title, credits, contact details, date and draft note, with a live preview. Anything blank stays hidden.
- **Revisions** marks what you change with a colour, a date and a star in the margin
  - Starting a new one keeps the draft you had, so you can read it again or compare the two

### Read two scripts side by side

1. Click **Side by Side** on your film's page, or in the File menu
2. Choose what goes on each side: your script, an older draft, another film, or something you've imported
3. Write in one while you read the other. Anything that isn't yours to write in says **Read only**.

- **Swap Sides**, or drag the line between them to resize
- **Scroll Together** keeps them moving in step, from wherever each one is now
- **Save Workspace** keeps the layout, ready for next time

### See what's changed between drafts

1. Open **File → Compare Changes**. It starts with the draft you had before this revision.
2. Look for `+` and green for new lines, `−` and red for ones that are gone. Words that changed are picked out.
   - A scene that's only been moved says so
3. Press `F7` for the next change, or `Shift+F7` for the one before
4. Point at an old line and click **Bring Back** if you'd like it again. One Undo takes it out.

You can compare anything you can read: two drafts from another app, or a PDF with your own script.

### Export and print

1. Choose **File → Export** (⌘E, or Ctrl+E on Windows)
2. Tick what you'd like: the script, shot list, storyboard, characters, locations, elements, node board, outline or notes
   - Open one with its arrow to choose what's in it
   - The pages beside them are exactly what you'll get, on A4 or US Letter
3. Click **Save PDF**. If you'd rather have separate files, choose **A PDF for Each** first.

- **Sticky notes and arrows**, in the script's choices, prints your notes beside a slightly smaller page
  - If there isn't room for them all, the rest go on a page straight after it, with matching numbers
- **Watermark**, at the top of the window, puts your own words or logo behind the script
  - Write as many lines as you like, each its own size, then choose the font, colour, strength, angle and position
  - **Save This One to Use Again** keeps it for other films, and **Settings → Writing** can put it on every new script
  - **A PDF for each person** makes a copy for every name you write, with their name on it
- Each panel has an Export button at its top right, which opens the same window ready for that part

### Goals and stats

1. Open **Settings → Goals & Stats**, and fill in any box you like: words, pages or minutes, each day or each week
2. Write. Your goal fills up along the bottom of the window.
3. Click it to see your charts, or choose **View → Panels → Stats**

- **Your Writing** goes back over a week, a month, 6 months or a year. A day off is only a blank space.
- **The rest is about your script:** its scenes, dialogue, characters and locations
- **Choose Stats** picks what's shown
- Only what you type counts. Pasting doesn't, and cutting never takes anything away.
- It's kept on your computer, never in a film or in Google Drive. You can switch it off, or forget it all, in the same place.

### Moving scripts between apps

- **File → Import** opens a PDF, a Word document, plain text, Final Draft (`.fdx`) or Fountain. The original file is never touched.
  - **Open for Reference** keeps a PDF's real pages with your film, to read beside your script
  - **Turn into a Script** works out what every line is, and shows you before anything's made
  - A PDF that's only pictures of pages can be read, but there are no words in it to turn into a script
  - Rough notes open in Cleanup, ready to sort
- Save one with **File → Export Final Draft** or **Export Fountain**
- These formats don't have everything Scripter does. Audio and on-screen text keep their words but come back as Action, and the node board, outline and shot list stay in your `.scripter` file.

### The same films on every computer

You can keep your films in your own Google Drive, so the same ones open on your Mac, your PC and the website.

> The app needs an ID from Google before you'll see this. [GOOGLE-SETUP.md](GOOGLE-SETUP.md) has every click. Until then, nothing in Scripter mentions Google.

1. On the first screen, click **Sign in with Google**. Your web browser opens, and Google asks who you are.
2. Go back to Scripter. Your films go into a **Scripter** folder in your Google Drive.
3. Sign in on your other computer, or on the website, with the same account. Your films turn up there too.

- **A small cloud** at the top says how it's going: **Synced**, **Syncing**, **Offline** or **Needs attention**. Click it for more.
- **There's always a full copy on your computer,** so everything works without the internet and catches up by itself later
- **If you change a film in two places** before they've synced, Scripter backs up both, shows them side by side, and lets you choose one or keep both
- **If you delete a film,** it asks whether you mean only here or everywhere
- **A film you keep somewhere else,** such as on an SSD, stays there until you click its cloud and turn on **Keep in Google Drive**
- **Scripter only sees the files it makes itself.** To add a film from somewhere else, open it in Scripter rather than dragging it into the folder.
- **Signing out never deletes a film.** It's in **Settings → Account**, along with who's signed in and when it last synced.

### Where your work is kept

- **Your project** is one `.scripter` file, wherever you saved it. You can move it, copy it or back it up like any other file.
- **Backups** are kept by the app as you work. Get one back with **File → Restore Backup**, where you can also limit how much space they use.
- **Before each update,** every film and your settings are copied too. Those are in **Settings → Updates**.
- **If the app stops suddenly**, it offers your unsaved work back the next time you open it
- The same `.scripter` file opens on a Mac, on Windows and on the website
- **On the website,** films and backups are kept in your browser. **File → Download a Copy** makes a file from one.
- **Films can live in any folder, or on an SSD.** Use **File → Save As** for one film, or choose where new ones go in **Settings → Files & Saving**.
- Backups are in `~/Library/Application Support/scripter` on a Mac, and `%APPDATA%\scripter` on Windows. Deleting that folder deletes the backups, but not your projects.

---

## Update it

About once a day, Scripter asks GitHub if there's a newer version. When there is, **Update available** turns up on the first screen and in **Settings → Updates**, with what's new in plain English.

**Nothing's downloaded or installed until you say.** To look right now, choose **Help → Check for Updates**.

> **Moving up from 0.2.1?** It can't do this yet. Save your film and close Scripter, then get 0.3.0 from the [Releases page](https://github.com/penguinator128/Scripter/releases) and install it over the top. The films you had open lately are waiting on the first screen. If one's missing, choose **Open…** once and it stays there.

### On Windows

1. In **Settings → Updates**, press **Download**
2. Press **Back Up and Install**. Everything you've written is saved and backed up first.
3. When Windows says it doesn't know Scripter, choose **More info**, then **Run anyway**
4. It installs by itself and opens again, right where you left off

### On a Mac

Apple only lets apps from paid developer accounts update themselves, so you do the last few steps.

1. In **Settings → Updates**, press **Download**
2. Press **Back Up and Quit**. Everything you've written is saved and backed up, and the download opens.
3. In the window that opens, drag Scripter onto **Applications**, and choose **Replace**
4. Open Scripter. When your Mac says it can't check it, choose **Done**.
5. Go to **System Settings → Privacy & Security**, scroll down, and choose **Open Anyway** beside Scripter
6. You'll be right where you left off

If your Mac belongs to a school or workplace and won't open it, stop there and ask the IT team.

### If something isn't right afterwards

Installing a new version only replaces the app itself, so your films stay where they are. There's also a full copy of every film and your settings from just before.

1. Open **Settings → Updates**
2. Under **Backups from before each update**, find the right one and press **Bring Back**
3. Tick the films you'd like as they were, and your settings if you want those too
   - Films that haven't changed since are greyed out
   - Whatever's there now is backed up first, so one **Undo** puts it all back

**To go back to an older Scripter,** get it from the [Releases page](https://github.com/penguinator128/Scripter/releases) and install it over the top. If it says a film was saved by a newer version, press **Show in Folder** beside the backup before you do this. The films in there are ordinary `.scripter` files that the older one can open.

**On the website,** the newest version is always the one you get. The backups are in the same place.

---

## Working on the code

You need [Node.js](https://nodejs.org) 22.12 or newer. The first time, run:

```bash
npm install
```

| Command | What it does |
|---|---|
| `npm run dev` | Opens the desktop app and updates it as the code changes |
| `npm run dev:website` | Does the same for the website, in your browser |
| `npm test` | Checks the code and its logic |
| `npm run test:app` | Opens the real app, writes a 7-page script in it and checks the PDF |
| `npm run test:website` | Runs the same tests on the website. The first time, run `npx playwright install chromium webkit` |

The desktop app and the website are the same code:

- `src/renderer` and `src/shared` are everything you see and use, shared by both
- `src/main` and `src/preload` are only for the desktop app: its window, menus and files
- `src/website` is only for the website: saving in the browser, opening files and downloading them

### Change the app's name

- Change `productName` in `package.json`. The app, menus, downloads and releases all follow.
- This README and the release notes mention the name too, so update those by hand
- Leave the lower-case `name` in `package.json` and the `appId` in `scripts/package.mjs` as they are. They're how a computer knows a new version replaces the old one.

### Publish a new version

1. Change `version` in `package.json`, such as `0.3.1`
2. Add release notes in `release-notes`, named after the version, such as `v0.3.1.md`
   - Scripter shows them to people before they update, so plain English is best
   - It leaves out the sections about downloading, opening it the first time and testing
3. Commit both to GitHub
4. On GitHub, open [a new release](https://github.com/penguinator128/Scripter/releases/new?prerelease=1) and fill in:
   - **Tag:** the version, such as `v0.3.1`, then choose to create it
   - **Target:** the branch with your changes
   - **Set as a pre-release:** ticked, because the downloads aren't there yet
5. Click **Publish release**

GitHub then makes the Mac and Windows downloads, opens each one on a computer that didn't build it, and adds them to that page with your release notes. If any check fails, nothing is added and the page stays a pre-release.

That takes about 15 minutes. If the page still says **Pre-release** long after that:

1. Open [Actions](https://github.com/penguinator128/Scripter/actions) and click the newest run
2. At the top right, choose **Re-run jobs**, then **Re-run failed jobs**

GitHub can be short of Macs for a while, and trying again usually fixes it.

Nobody's told about the new version until that's finished, because Scripter leaves out pre-releases when it checks for updates.

If you use Git in a terminal, pushing a `v0.3.1` tag does the same job as steps 4 and 5.

### What it's built with

| Library | What it does | Licence |
|---|---|---|
| Electron | Runs the app, with its own copy of Chromium | MIT |
| React | Draws the interface | MIT |
| ProseMirror | The script page: typing, undo and selections | MIT |
| pdf-lib, with its fontkit | Makes the PDFs | MIT |
| fflate | Zips each project into one file | MIT |
| nspell | Checks spelling, on your computer | MIT |
| dictionary-en-au, dictionary-en-gb, dictionary-en | The Australian, British and American word lists | MIT and BSD |
| Courier Prime | The script font | SIL Open Font License |
| Inter, Oswald, EB Garamond and Cinzel | The other fonts in your PDFs | SIL Open Font License |
| TypeScript | Catches mistakes in the code | Apache 2.0 |
| Vite and electron-vite | Turn the code into a working app | MIT |
| electron-builder | Makes the Mac and Windows downloads | MIT |
| Vitest | Tests the logic | MIT |
| Playwright | Tests the real app | Apache 2.0 |
| PDF.js | Shows the PDFs you bring in, and checks the ones Scripter makes | Apache 2.0 |
| @napi-rs/canvas | Draws those pages in the tests, to compare them with the preview | MIT |

**Help → Open-Source Licences** shows the full licence of everything inside the app. The build collects them by itself.

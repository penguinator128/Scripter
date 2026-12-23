# Scripter

Screenwriting and pre-production for short films.

**Write → Clean up → Plan → Shot list → Export**

- Works offline, with no account
- No AI, and no tracking
- **Where it's up to:** Phase 0, the install test. It opens a small window that shows the install worked. There's nothing to write in yet.

---

## Install it on a Mac

You need macOS 13 (Ventura) or newer.

1. **Check which Mac you have**
   - Open the Apple menu and choose **About This Mac**
   - If it says **Chip** and then Apple M1, M2 or similar, you have Apple silicon
   - If it says **Processor** and then Intel, you have an Intel Mac
2. **Download Scripter**
   - Open the [Releases page](https://github.com/penguinator128/Scripter/releases)
   - Under the newest version, click the file for your Mac:

     | Your Mac | File name ends with |
     |---|---|
     | Apple silicon | `Mac-Apple-silicon.dmg` |
     | Intel | `Mac-Intel.dmg` |

   - Ignore the two "Source code" files
3. **Install it**
   - Open the file you downloaded
   - Drag Scripter onto the Applications folder
4. **Open it** from your Applications folder
   - Your Mac will stop it the first time, and the next section explains what to do
5. **Tidy up** to save storage
   - Eject the Scripter disk
   - Move the `.dmg` file to the Bin

### The first time you open it

Your Mac will say **"Scripter" Not Opened**, and that Apple could not verify it's free of malware. That's expected: Apple only checks apps from developers with a paid Apple account, and this project doesn't have one yet.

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
  - Internet: the app makes no connections of its own. **Help → Check for Updates** opens a page in your browser.

---

## Install it on Windows

You need Windows 10 or 11.

1. Open the [Releases page](https://github.com/penguinator128/Scripter/releases)
2. Download the file ending in `Windows-Setup.exe`, then open it
3. If Windows says it protected your PC, choose **More info**, then **Run anyway**
   - It says this because the installer isn't signed with a paid certificate

---

## Update it

1. In Scripter, choose **Help → Check for Updates**. This opens the Releases page.
2. Download the newest version and install it the same way
3. On a Mac, choose **Replace** when it asks

Installing a new version only replaces the app itself.

---

## Working on the code

You need [Node.js](https://nodejs.org) 22.12 or newer. The first time, run:

```bash
npm install
```

| Command | What it does |
|---|---|
| `npm run dev` | Opens the app and updates it as the code changes |
| `npm test` | Checks the code and its logic |
| `npm run test:app` | Opens the real app and checks that it works |

### Change the app's name

- Change `productName` in `package.json`. The app, menus, downloads and releases all follow.
- This README and the release notes mention the name too, so update those by hand
- Leave the lower-case `name` in `package.json` and the `appId` in `scripts/package.mjs` as they are. They're how a computer knows a new version replaces the old one.

### Publish a new version

1. Change `version` in `package.json`, such as `0.1.0`
2. Add release notes in `release-notes`, named after the version, such as `v0.1.0.md`
3. Commit both to GitHub
4. On GitHub, open [a new release](https://github.com/penguinator128/Scripter/releases/new?prerelease=1) and fill in:
   - **Tag:** the version, such as `v0.1.0`, then choose to create it
   - **Target:** the branch with your changes
   - **Set as a pre-release:** ticked, because the downloads aren't there yet
5. Click **Publish release**

GitHub then makes the three downloads, opens each one on a computer that didn't build it, and adds them to that page with your release notes. If any check fails, no downloads are added and the page stays a pre-release.

If you use Git in a terminal, pushing a `v0.1.0` tag does the same job as steps 4 and 5.

### What it's built with

| Library | What it does | Licence |
|---|---|---|
| Electron | Runs the app, with its own copy of Chromium | MIT |
| React | Draws the interface | MIT |
| TypeScript | Catches mistakes in the code | Apache 2.0 |
| Vite and electron-vite | Turn the code into a working app | MIT |
| electron-builder | Makes the Mac and Windows downloads | MIT |
| Vitest | Tests the logic | MIT |
| Playwright | Tests the real app | Apache 2.0 |

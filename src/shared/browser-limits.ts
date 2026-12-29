/** What a browser can't do, and what the website does instead. The README has the same list, and a test keeps the two alike. */
export const browserLimits: { about: string; cannot: string; instead: string; isAboutDrive?: boolean }[] = [
  {
    about: 'Your films',
    cannot: 'A browser can’t keep them in a folder you choose, or on an SSD.',
    instead: 'They’re inside the browser, on the device you’re using. File › Download a Copy makes a file you can put anywhere.',
  },
  {
    about: 'Clearing the browser’s data',
    cannot: 'That takes your films with it, and so does closing a private window. Safari may also clear a website you haven’t opened for a week or so.',
    instead: 'Adding it to your Home Screen or Dock should stop Safari doing that, and you’re reminded to download copies.',
  },
  {
    about: 'Exports',
    cannot: 'A browser can’t save to a folder you choose, or save several files at once.',
    instead: 'They go in your Downloads, with several in one zip file. From an iPad or iPhone’s Home Screen, you choose where each time.',
  },
  {
    about: 'Fonts on your computer',
    cannot: 'Only Chrome and Edge can list them, once you allow it.',
    instead: 'Anywhere else, type a font’s name for your title. The ones that came with your device should work, and a logo always does.',
  },
  {
    about: 'Opening a film’s file',
    cannot: 'Double-clicking one can’t open the website.',
    instead: 'Choose File › Open, or drag the file on to the page.',
  },
  {
    about: 'Keyboard shortcuts',
    cannot: 'Browsers keep a few for themselves.',
    instead: 'New Film and Add Scene have different ones here. The menus show them all, and you can change them in Settings.',
  },
  {
    about: 'Paste in the Edit menu',
    cannot: 'Some browsers ask you first, or only allow it from the keyboard.',
    instead: 'Cmd+V always works, or Ctrl+V on Windows.',
  },
  {
    about: 'Deleted films',
    cannot: 'A browser can’t put them in the Bin.',
    instead: 'The last version is in File › Restore Backup.',
  },
  {
    about: 'More than one tab',
    cannot: 'A film can’t be open in two at once, so they never save over each other.',
    instead: 'Side by Side shows you two things together.',
  },
  {
    about: 'Signing in to Google',
    cannot: 'A website without a server can’t stay signed in.',
    instead: 'Google asks again when you come back, or after about an hour. It’s one click.',
    isAboutDrive: true,
  },
  {
    about: 'Syncing',
    cannot: 'It can’t carry on while the website’s closed.',
    instead: 'Your films catch up the next time you open it and sign in.',
    isAboutDrive: true,
  },
];

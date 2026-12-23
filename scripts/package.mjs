// Makes one of the downloads and puts it in the dist folder.
// GitHub runs this for every release. To run it by hand: npm run package -- mac-intel
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Arch, build, Platform } from 'electron-builder';

const { productName } = JSON.parse(await readFile('package.json', 'utf8'));

const downloads = {
  'mac-apple-silicon': {
    target: Platform.MAC.createTarget('dmg', Arch.arm64),
    fileName: 'Mac-Apple-silicon',
  },
  'mac-intel': {
    target: Platform.MAC.createTarget('dmg', Arch.x64),
    fileName: 'Mac-Intel',
  },
  windows: {
    target: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    fileName: 'Windows-Setup',
  },
};

const download = downloads[process.argv[2]];
if (!download) {
  console.error(`Say which download to make: ${Object.keys(downloads).join(', ')}`);
  process.exit(1);
}

// Without an Apple Developer account, the Mac app gets an ad-hoc signature, written as "-".
// Once a certificate is added to GitHub, CSC_LINK is set and this switches to proper signing
// and notarisation. See .github/workflows/build.yml for what to add.
const hasAppleCertificate = Boolean(process.env.CSC_LINK);
// GitHub passes a missing secret along as blank text, which would be mistaken for a certificate.
if (!hasAppleCertificate) delete process.env.CSC_LINK;

// Mac icons need an empty margin, but Windows icons should fill the space. This trims the margin off.
const icon = await readFile('build/icon.svg', 'utf8');
await mkdir('dist', { recursive: true });
await writeFile('dist/icon-windows.svg', icon.replace(/viewBox=".*?"/, 'viewBox="100 100 824 824"'));

await build({
  targets: download.target,
  publish: 'never',
  config: {
    // Never change this. It's how a computer knows a new version replaces the old one.
    appId: 'io.github.penguinator128.scripter',
    artifactName: `\${productName}-\${version}-${download.fileName}.\${ext}`,
    files: ['out/**'],
    // Kept as an ordinary file, so it opens in a text editor.
    asarUnpack: ['out/licences.txt'],
    fileAssociations: [
      { ext: 'scripter', name: `${productName} project`, role: 'Editor', mimeType: 'application/x-scripter' },
    ],
    // Leaves out about 50 languages the app doesn't use, to save storage.
    electronLanguages: ['en', 'en-GB'],
    mac: {
      icon: 'build/icon.svg',
      category: 'public.app-category.productivity',
      identity: hasAppleCertificate ? undefined : '-',
      hardenedRuntime: hasAppleCertificate,
      notarize: hasAppleCertificate,
    },
    win: {
      icon: 'dist/icon-windows.svg',
    },
  },
});

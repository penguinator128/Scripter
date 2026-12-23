// Makes the Mac download, for Apple silicon only, and puts it in the dist folder.
// GitHub runs this for every release. To run it by hand on a Mac: npm run package
import { readFile } from 'node:fs/promises';
import { Arch, build, Platform } from 'electron-builder';

const { productName } = JSON.parse(await readFile('package.json', 'utf8'));

// Without an Apple Developer account, the Mac app gets an ad-hoc signature, written as "-".
// Once a certificate is added to GitHub, CSC_LINK is set and this switches to proper signing
// and notarisation. See .github/workflows/build.yml for what to add.
const hasAppleCertificate = Boolean(process.env.CSC_LINK);
// GitHub passes a missing secret along as blank text, which would be mistaken for a certificate.
if (!hasAppleCertificate) delete process.env.CSC_LINK;

await build({
  targets: Platform.MAC.createTarget('dmg', Arch.arm64),
  publish: 'never',
  config: {
    // Never change this. It's how a computer knows a new version replaces the old one.
    appId: 'io.github.penguinator128.scripter',
    artifactName: '${productName}-${version}-Mac-Apple-silicon.${ext}',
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
  },
});

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import app from './package.json' with { type: 'json' };
import { collectLicences } from './scripts/licences.mts';
import vercel from './vercel.json' with { type: 'json' };

// The website version. It's the same app as src/renderer, with src/website in place of src/main.
const build = new Date().toISOString();

/**
 * What the page is allowed to use. That's only files from its own website, and Google's sign-in and
 * Google Drive once there's an ID for them. Anything else on the internet is refused.
 */
function rulesFor(hasGoogle: boolean): string {
  const signIn = 'https://accounts.google.com/gsi/';
  const google = (...addresses: string[]) => (hasGoogle ? addresses : []);
  const rules: Record<string, string[]> = {
    'default-src': ["'none'"],
    'script-src': ["'self'", ...google(`${signIn}client`)],
    'worker-src': ["'self'"],
    'style-src': ["'self'", ...google(`${signIn}style`)],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...google('https://www.googleapis.com', signIn)],
    'manifest-src': ["'self'"],
    'frame-src': google(signIn),
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  };
  return Object.entries(rules)
    .filter(([, allowed]) => allowed.length > 0)
    .map(([kind, allowed]) => [kind, ...allowed].join(' '))
    .join('; ');
}

/** What it's called and how it looks once you've added it to a Home Screen. scripts/draw-icons.mjs draws the icons. */
const manifest = {
  id: './',
  start_url: './',
  scope: './',
  name: app.productName,
  short_name: app.productName,
  description: app.description,
  lang: 'en-AU',
  display: 'standalone',
  background_color: '#1c1c1c',
  theme_color: '#1c1c1c',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-whole.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

const byNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** What's new in the last few versions, so someone with an older one can read it before changing over. */
const lastNotes = () =>
  readdirSync('release-notes')
    .flatMap((file) => /^v(\d.*)\.md$/.exec(file)?.[1] ?? [])
    .filter((version) => byNumber(version, app.version) <= 0)
    .sort((a, b) => byNumber(b, a))
    .slice(0, 5)
    .map((version) => ({ version, text: readFileSync(`release-notes/v${version}.md`, 'utf8') }));

const page = (hasGoogle: boolean, folder: string): Plugin => ({
  name: 'website-page',
  transformIndexHtml(html, { server }) {
    const rules = { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: rulesFor(hasGoogle) } };
    return {
      html: html.replaceAll('%APP_NAME%', app.productName),
      // Left out during development, because live reloading needs a local connection.
      tags: server
        ? []
        : [
            { ...rules, injectTo: 'head-prepend' as const },
            { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' as const },
          ],
    };
  },
  generateBundle() {
    const add = (fileName: string, contents: object) => this.emitFile({ type: 'asset', fileName, source: JSON.stringify(contents) });
    add('manifest.webmanifest', manifest);
    // What the website compares itself with to see whether there's a newer version.
    add('version.json', { version: app.version, build, notes: lastNotes() });
  },
  // Everything's in the folder by now, so the service worker can be told what to keep.
  closeBundle() {
    const files = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => join(file.parentPath, file.name).slice(folder.length + 1).replaceAll('\\', '/'))
      .filter((name) => !['index.html', 'version.json', 'service-worker.js'].includes(name));
    const path = `${folder}/service-worker.js`;
    const code = readFileSync(path, 'utf8');
    const filled = code.replace(/(["'`])%FILES%\1/, () => JSON.stringify(files.sort()));
    if (filled === code || /\b(import|export)\b/.test(code)) throw new Error('The service worker didn’t come out as it should');
    writeFileSync(path, filled);
  },
});

export default defineConfig(({ mode }) => {
  // Tests of Google Drive have a website of their own, with a pretend ID. The real one is only ever
  // in the settings of whatever builds the website, and never in the code. See GOOGLE-SETUP.md.
  const isForTests = mode === 'tests';
  // Vercel makes a private copy of the website for each branch too. Google only knows the real address, so those have no button.
  const isBranch = (process.env.VERCEL_ENV || 'production') !== 'production';
  const google = isForTests ? 'pretend-website.apps.example' : isBranch ? '' : (process.env.GOOGLE_WEBSITE_ID ?? '').trim();
  const folder = isForTests ? 'out/website-tests' : 'out/website';
  const licences = () => collectLicences({ outputFile: `${folder}/licences.txt`, isWebsite: true });
  return {
    root: 'src/website',
    base: './',
    define: { __WEBSITE__: 'true', __BUILD__: JSON.stringify(build), __GOOGLE_ID__: JSON.stringify(google) },
    build: {
      outDir: `../../${folder}`,
      emptyOutDir: true,
      rolldownOptions: {
        input: { main: 'src/website/index.html', 'service-worker': 'src/website/service-worker.ts' },
        // It has to be beside the page, and always have the same name.
        output: { entryFileNames: ({ name }) => (name === 'service-worker' ? '[name].js' : 'assets/[name]-[hash].js') },
      },
    },
    // The tests get what the real website sends with every file.
    preview: { headers: Object.fromEntries(vercel.headers.find(({ source }) => source === '/(.*)')!.headers.map(({ key, value }) => [key, value])) },
    worker: { format: 'es', plugins: () => [licences()] },
    plugins: [react(), licences(), page(google !== '', folder)],
  };
});

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import app from './package.json' with { type: 'json' };
import { collectLicences } from './scripts/licences.mts';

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
    'frame-src': google(signIn),
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  };
  return Object.entries(rules)
    .filter(([, allowed]) => allowed.length > 0)
    .map(([kind, allowed]) => [kind, ...allowed].join(' '))
    .join('; ');
}

const page = (hasGoogle: boolean): Plugin => ({
  name: 'website-page',
  transformIndexHtml(html, { server }) {
    const rules = { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: rulesFor(hasGoogle) } };
    return {
      html: html.replaceAll('%APP_NAME%', app.productName),
      // Left out during development, because live reloading needs a local connection.
      tags: server ? [] : [{ ...rules, injectTo: 'head-prepend' as const }],
    };
  },
  // Checked by Help > Check for Updates.
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: app.version, build }) });
  },
});

export default defineConfig(({ mode }) => {
  // Tests of Google Drive have a website of their own, with a pretend ID. The real one is only ever
  // in the settings of whatever builds the website, and never in the code. See GOOGLE-SETUP.md.
  const isForTests = mode === 'tests';
  const google = isForTests ? 'pretend-website.apps.example' : (process.env.GOOGLE_WEBSITE_ID ?? '').trim();
  const folder = isForTests ? 'out/website-tests' : 'out/website';
  const licences = () => collectLicences({ outputFile: `${folder}/licences.txt`, isWebsite: true });
  return {
    root: 'src/website',
    base: './',
    define: { __WEBSITE__: 'true', __BUILD__: JSON.stringify(build), __GOOGLE_ID__: JSON.stringify(google) },
    build: { outDir: `../../${folder}`, emptyOutDir: true },
    worker: { format: 'es', plugins: () => [licences()] },
    plugins: [react(), licences(), page(google !== '')],
  };
});

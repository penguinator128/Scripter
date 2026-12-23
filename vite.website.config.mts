import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import app from './package.json' with { type: 'json' };
import { collectLicences } from './scripts/licences.mts';

// The website version. It's the same app as src/renderer, with src/website in place of src/main.
const folder = 'out/website';
const build = new Date().toISOString();

// The page can only use files from its own website. Anything else on the internet is refused.
const onlyItsOwnFiles = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const page: Plugin = {
  name: 'website-page',
  transformIndexHtml(html, { server }) {
    const rules = { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: onlyItsOwnFiles } };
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
};

const licences = () => collectLicences({ outputFile: `${folder}/licences.txt`, isWebsite: true });

export default defineConfig({
  root: 'src/website',
  base: './',
  define: { __WEBSITE__: 'true', __BUILD__: JSON.stringify(build) },
  build: { outDir: `../../${folder}`, emptyOutDir: true },
  worker: { format: 'es', plugins: () => [licences()] },
  plugins: [react(), licences(), page],
});

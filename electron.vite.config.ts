import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { productName } from './package.json';
import { collectLicences } from './scripts/licences';

// The window can only use files that ship inside the app, plus pictures already in your project.
// Anything from the internet is refused.
const onlyBundledFiles =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'";

export default defineConfig({
  main: { plugins: [collectLicences()] },
  preload: {},
  renderer: {
    worker: { format: 'es', plugins: () => [collectLicences()] },
    plugins: [
      react(),
      collectLicences(),
      {
        name: 'window-page',
        transformIndexHtml(html, { server }) {
          return {
            html: html.replaceAll('%APP_NAME%', productName),
            // Left out during development, because live reloading needs a local connection.
            tags: server
              ? []
              : [
                  {
                    tag: 'meta',
                    attrs: { 'http-equiv': 'Content-Security-Policy', content: onlyBundledFiles },
                    injectTo: 'head-prepend',
                  },
                ],
          };
        },
      },
    ],
  },
});

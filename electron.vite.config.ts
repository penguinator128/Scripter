import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { productName } from './package.json';
import { collectLicences } from './scripts/licences.mts';

// The window can only use files that ship inside the app, plus pictures already in your project.
// Anything from the internet is refused.
const onlyBundledFiles =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'";

// Leaves out the parts that are only for the website, such as its menus.
const define = { __WEBSITE__: 'false' };

// Google Drive only appears once there's a sign-in ID. GOOGLE-SETUP.md says how to make one and where
// to put it. It's never kept in this project.
const fromSettings = (name: string) => process.env[name]?.trim() ?? '';
const google = { id: fromSettings('GOOGLE_DESKTOP_ID'), secret: fromSettings('GOOGLE_DESKTOP_SECRET') };

export default defineConfig({
  main: { define: { ...define, __GOOGLE__: JSON.stringify(google) }, plugins: [collectLicences()] },
  preload: { define },
  renderer: {
    define,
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

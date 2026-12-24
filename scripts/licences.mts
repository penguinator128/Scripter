import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Plugin } from 'vite';

const rule = '\n\n' + '='.repeat(80) + '\n\n';
const packageIn = /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/;

/** For the few packages that name this licence without including its text. */
const mitText = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Work by other people that comes inside a package, with a licence of its own. */
const inside: Record<string, string[]> = {
  'pdfjs-dist': [
    ...['JBIG2', 'OPENJPEG', 'QCMS'].flatMap((name) => [`wasm/LICENSE_PDFJS_${name}`, `wasm/LICENSE_${name}`]),
    'standard_fonts/LICENSE_FOXIT',
  ],
};

const used = new Set<string>();

/**
 * Notes every library, font and dictionary that ends up inside the app, and writes their licences
 * to one file. The app shows it from Help > Open-Source Licences.
 */
export function collectLicences({ outputFile = 'out/licences.txt', isWebsite = false } = {}): Plugin {
  return {
    name: 'collect-licences',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        const sources = file.type === 'chunk' ? file.moduleIds : file.originalFileNames;
        for (const source of sources) {
          const name = packageIn.exec(source)?.[1];
          if (name) used.add(name.replaceAll('\\', '/'));
        }
      }
    },
    writeBundle() {
      const introduction = 'This app is built with the free, open-source work below. Thank you to everyone who made it.';
      const aboutElectron =
        'Electron also contains Chromium and Node.js. Their licences come with every Electron release:\nhttps://github.com/electron/electron/releases';
      const parts = [...(isWebsite ? [] : ['electron']), ...[...used].sort()].map(licenceOf);
      const start = isWebsite ? introduction : `${introduction}\n\n${aboutElectron}`;
      writeFileSync(outputFile, [start, ...parts].join(rule) + '\n');
    },
  };
}

function licenceOf(name: string): string {
  const folder = join('node_modules', name);
  const { version, license, author, homepage } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  if (!license || /GPL/.test(license)) throw new Error(`Check whether ${name} (${license}) can be used`);
  const texts = readdirSync(folder)
    .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
    .map((file) => readFileSync(join(folder, file), 'utf8').trim());
  if (texts.length === 0) {
    if (license !== 'MIT') throw new Error(`${name} doesn't include the text of its licence`);
    texts.push(`By ${author?.name ?? author}\n${homepage}`, mitText);
  }
  for (const file of inside[name] ?? []) {
    texts.push(`${name} also contains ${basename(file).replace(/^LICENSE_/, '')}:`, readFileSync(join(folder, file), 'utf8').trim());
  }
  return [`${name} ${version}`, `Licence: ${license}`, ...texts].join('\n\n');
}

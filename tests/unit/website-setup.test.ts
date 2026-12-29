import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import app from '../../package.json' with { type: 'json' };
import { browserLimits } from '../../src/shared/browser-limits';
import vercel from '../../vercel.json' with { type: 'json' };
import { headersFor } from '../helpers/site';

// vercel.json tells Vercel how to put the website online.

test('it goes online as plain files, with no server, database or paid extras', () => {
  expect(Object.keys(vercel).sort()).toEqual(['$schema', 'buildCommand', 'framework', 'headers', 'installCommand', 'outputDirectory']);
  const script = vercel.buildCommand.replace('npm run ', '');
  expect(Object.keys(app.scripts)).toContain(script);
  // Vercel would make a server out of any of these.
  for (const name of ['api', 'middleware.ts', 'middleware.js', 'proxy.ts']) expect(existsSync(name)).toBe(false);
});

test('browsers check the page each time, and keep the files that get a new name when they change', () => {
  for (const path of ['/', '/index.html', '/service-worker.js', '/version.json', '/manifest.webmanifest']) {
    expect(headersFor(path)['cache-control']).toBe('public, max-age=0, must-revalidate');
  }
  expect(headersFor('/assets/main-abc.js')['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('no other website can show it inside a page of its own, and Google’s window can still answer it', () => {
  for (const path of ['/', '/assets/main-abc.js']) {
    expect(headersFor(path)).toMatchObject({ 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff' });
    expect(headersFor(path)).not.toHaveProperty('cross-origin-opener-policy');
  }
});

test('the README lists what a browser can’t do, just as the website does', () => {
  const plain = readFileSync('README.md', 'utf8').replaceAll('**', '').replaceAll('→', '›').replaceAll("'", '’');
  for (const { about, cannot, instead } of browserLimits) expect(plain).toContain(`| ${about} | ${cannot} | ${instead} |`);
});

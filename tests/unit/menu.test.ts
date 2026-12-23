import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, test, vi } from 'vitest';
import { installAdvice } from '../../src/main/install-advice';
import { menuTemplate } from '../../src/main/menu';
import { startingMenu } from '../../src/shared/commands';

type Item = MenuItemConstructorOptions;

function items(isMac: boolean, options = {}): Item[] {
  const flatten = (item: Item): Item[] =>
    Array.isArray(item.submenu) ? item.submenu.flatMap(flatten) : [item];
  return menuTemplate({
    appName: 'Test Name',
    isMac,
    state: { ...startingMenu, recent: ['My Film'] },
    run: () => {},
    checkForUpdates: () => {},
    showLicences: () => {},
    ...options,
  }).flatMap(flatten);
}

describe.each([
  ['Mac', true],
  ['Windows', false],
])('the %s menu', (_name, isMac) => {
  test('has no items that do nothing', () => {
    const doNothing = items(isMac).filter(
      ({ type, role, click }) => type !== 'separator' && !role && !click,
    );
    expect(doNothing).toEqual([]);
  });

  test('never uses the same shortcut twice', () => {
    const shortcuts = items(isMac).flatMap(({ accelerator }) => accelerator ?? []);
    expect(new Set(shortcuts).size).toBe(shortcuts.length);
  });

  test('can check for updates', () => {
    const checkForUpdates = vi.fn();
    const item = items(isMac, { checkForUpdates }).find(({ label }) => label === 'Check for Updates');
    (item!.click as () => void)();
    expect(checkForUpdates).toHaveBeenCalledOnce();
  });

  test('greys out script actions when no script is open', () => {
    const item = items(isMac).find(({ label }) => label === 'Export PDF…');
    expect(item!.enabled).toBe(false);
  });

  test("uses the app's name instead of a fixed one", () => {
    expect(items(isMac).find(({ role }) => role === 'about')?.label).toBe('About Test Name');
  });
});

test('gives advice only when something about the install could be better', () => {
  expect(installAdvice({ isInApplicationsFolder: true, isTranslated: false })).toBeNull();
  expect(installAdvice({ isInApplicationsFolder: null, isTranslated: false })).toBeNull();
  expect(installAdvice({ isInApplicationsFolder: false, isTranslated: true })).toContain('Applications folder');
  expect(installAdvice({ isInApplicationsFolder: true, isTranslated: true })).toContain('Apple silicon');
});

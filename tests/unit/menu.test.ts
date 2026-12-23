import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, test, vi } from 'vitest';
import { menuTemplate } from '../../src/main/menu';

function items(isMac: boolean, checkForUpdates = () => {}): MenuItemConstructorOptions[] {
  return menuTemplate({ appName: 'Test Name', isMac, checkForUpdates }).flatMap(
    (menu) => menu.submenu as MenuItemConstructorOptions[],
  );
}

describe.each([
  ['Mac', true],
  ['Windows', false],
])('the %s menu', (_name, isMac) => {
  test('has no items that do nothing', () => {
    const doNothing = items(isMac).filter(({ type, role, click }) => {
      return type !== 'separator' && !role && !click;
    });
    expect(doNothing).toEqual([]);
  });

  test('can check for updates', () => {
    const checkForUpdates = vi.fn();
    const item = items(isMac, checkForUpdates).find(({ label }) => label === 'Check for Updates');
    (item!.click as () => void)();
    expect(checkForUpdates).toHaveBeenCalledOnce();
  });

  test("uses the app's name instead of a fixed one", () => {
    expect(items(isMac).find(({ role }) => role === 'about')?.label).toBe('About Test Name');
  });
});

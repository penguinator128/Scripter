import { expect, test } from 'vitest';
import { describeInstall } from '../../src/renderer/describe-install';
import type { InstallFacts } from '../../src/shared/bridge';

const goodMacInstall: InstallFacts = {
  version: '1.2.3',
  platform: 'darwin',
  arch: 'arm64',
  osVersion: '26.1',
  isTranslated: false,
  isInApplicationsFolder: true,
};

test('a good Mac install needs no advice', () => {
  expect(describeInstall(goodMacInstall)).toEqual({
    advice: null,
    details: [
      { label: 'Version', value: '1.2.3' },
      { label: 'Made for', value: 'Macs with Apple silicon' },
      { label: 'Running on', value: 'macOS 26.1' },
      { label: 'Opened from', value: 'Applications folder' },
    ],
  });
});

test('says what to do when it was opened without being moved to Applications', () => {
  const { advice, details } = describeInstall({ ...goodMacInstall, isInApplicationsFolder: false });
  expect(advice).toContain('drag the app into your Applications folder');
  expect(details).toContainEqual({ label: 'Opened from', value: 'Outside Applications' });
});

test('mentions the faster download when the Intel version runs on Apple silicon', () => {
  const { advice, details } = describeInstall({ ...goodMacInstall, arch: 'x64', isTranslated: true });
  expect(advice).toContain('Apple silicon download will run faster');
  expect(details).toContainEqual({ label: 'Made for', value: 'Macs with an Intel processor' });
});

test.each([
  ['10.0.19045', 'Windows 10 (build 19045)'],
  ['10.0.26100', 'Windows 11 (build 26100)'],
])('reads Windows version %s as %s', (osVersion, value) => {
  const facts = { ...goodMacInstall, platform: 'win32' as const, arch: 'x64', osVersion };
  const { advice, details } = describeInstall({ ...facts, isInApplicationsFolder: null });
  expect(advice).toBeNull();
  expect(details).toContainEqual({ label: 'Running on', value });
  expect(details.map(({ label }) => label)).not.toContain('Opened from');
});

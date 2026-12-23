import type { InstallFacts } from '../shared/bridge';

interface InstallSummary {
  /** Something worth doing next, or null when everything is as it should be. */
  advice: string | null;
  details: { label: string; value: string }[];
}

/** Turns the facts about this copy into plain English. */
export function describeInstall(facts: InstallFacts): InstallSummary {
  const details = [
    { label: 'Version', value: facts.version },
    { label: 'Made for', value: madeFor(facts) },
    { label: 'Running on', value: runningOn(facts) },
  ];
  if (facts.isInApplicationsFolder !== null) {
    details.push({
      label: 'Opened from',
      value: facts.isInApplicationsFolder ? 'Applications folder' : 'Outside Applications',
    });
  }
  return { advice: adviceFor(facts), details };
}

function adviceFor(facts: InstallFacts): string | null {
  if (facts.isInApplicationsFolder === false) {
    return "One step left: quit, drag the app into your Applications folder, then open it from there.";
  }
  if (facts.isTranslated) {
    return 'This is the Intel version. It works on this Mac, but the Apple silicon download will run faster.';
  }
  return null;
}

function madeFor({ platform, arch }: InstallFacts): string {
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'Macs with Apple silicon' : 'Macs with an Intel processor';
  }
  return platform === 'win32' ? 'Windows' : platform;
}

function runningOn({ platform, osVersion }: InstallFacts): string {
  if (platform === 'darwin') return `macOS ${osVersion}`;
  if (platform !== 'win32') return `${platform} ${osVersion}`;
  // Windows 11 still calls itself version 10. Only the build number tells them apart.
  const build = Number(osVersion.split('.')[2]);
  return `Windows ${build >= 22000 ? 11 : 10} (build ${build})`;
}

/** What the app knows about this copy of itself and the computer it's running on. */
export interface InstallFacts {
  version: string;
  platform: NodeJS.Platform;
  /** The chip this copy was made for, which isn't always the chip it's running on. */
  arch: string;
  osVersion: string;
  /** True when the Intel version is running on an Apple silicon Mac. */
  isTranslated: boolean;
  /** Null where it doesn't apply: on Windows, and while developing. */
  isInApplicationsFolder: boolean | null;
}

/** Everything the window is allowed to ask the app for. Keep this list short. */
export interface Bridge {
  getInstallFacts(): Promise<InstallFacts>;
}

declare global {
  interface Window {
    bridge: Bridge;
  }
}

interface InstallFacts {
  /** Null where it doesn't apply: on Windows, and while developing. */
  isInApplicationsFolder: boolean | null;
  /** True when the Intel version is running on an Apple silicon Mac. */
  isTranslated: boolean;
}

/** Something worth doing about this copy of the app, or null when everything is as it should be. */
export function installAdvice(facts: InstallFacts): string | null {
  if (facts.isInApplicationsFolder === false) {
    return 'One step left: quit, drag the app into your Applications folder, then open it from there.';
  }
  if (facts.isTranslated) {
    return 'This is the Intel version. It works on this Mac, but the Apple silicon download will run faster.';
  }
  return null;
}

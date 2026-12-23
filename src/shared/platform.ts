declare global {
  const __WEBSITE__: boolean | undefined;
  /** Different for every version of the website that's put online. */
  const __BUILD__: string;
}

/** True in the website, and false in the desktop app. Each one is built with only its own side. */
export const isWebsite: boolean = typeof __WEBSITE__ !== 'undefined' && __WEBSITE__;

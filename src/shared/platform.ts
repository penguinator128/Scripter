declare global {
  const __WEBSITE__: boolean | undefined;
  /** Different for every version of the website that's put online. */
  const __BUILD__: string;
}

/** True in the website, and false in the desktop app. Each one is built with only its own side. */
export const isWebsite: boolean = typeof __WEBSITE__ !== 'undefined' && __WEBSITE__;

/** An iPad or an iPhone. iPads say they're Macs, but no Mac has a touch screen. */
export const isAppleTouch: boolean =
  isWebsite && (/iPhone|iPad|iPod/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Where your films are, for sentences about them. */
export const thisDevice = isWebsite ? 'this browser' : 'this computer';
export const onThisDevice = `${isWebsite ? 'in' : 'on'} ${thisDevice}`;

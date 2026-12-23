export interface ShotDetails {
  size: string;
  angle: string;
  movement: string;
}

// Abbreviations only count in capitals. Ordinary words only count in a phrase about the camera.
const sizes =
  /\b(?:(?:extreme|medium)\s+close[\s-]?ups?|close[\s-]?ups?|extreme wide(?: shot)?|(?:wide|medium|long|full|two|establishing|insert)[\s-]shots?)\b|^(?:wide|insert|close)\b(?=\s*(?:$|[:,.–—-]|on\b|of\b))/i;
const sizeLetters = /\b(?:ECU|MCU|CU|MS|WS|EWS|LS)\b/;
const angles =
  /\b(?:(?:low|high|dutch|wide|canted)[\s-]angles?|eye[\s-]level|overhead|top[\s-]down|bird['’]s[\s-]eye(?: view)?|worm['’]s[\s-]eye(?: view)?|over[\s-]the[\s-]shoulder|point of view|aerial)\b/i;
const angleLetters = /\b(?:OTS|POV)\b/;
const movements =
  /\b(?:pan(?:s|ning)?\s+(?:to|across|over|left|right|up|down|from|along|around)|slow pan|whip pan|tilt(?:s|ing)?\s+(?:up|down)|push(?:es|ing)?[\s-]in|pull(?:s|ing)?[\s-](?:out|back)|zoom(?:s|ing)?\s+(?:in|out)|slow zoom|tracking(?: shot)?|dolly(?: shot| in| out)?|crane(?: shot| up| down)|drone(?: shot)?|hand[\s-]?held|steadicam|static(?: shot)?|locked[\s-]off)\b/i;

const first = (text: string, ...patterns: RegExp[]) => {
  for (const pattern of patterns) {
    const found = pattern.exec(text)?.[0];
    if (found) return found;
  }
  return '';
};

/** Finds a size, angle or movement you've already written. Anything you haven't stays blank. */
export const readShot = (text: string): ShotDetails => ({
  size: first(text, sizes, sizeLetters),
  angle: first(text, angles, angleLetters),
  movement: first(text, movements),
});

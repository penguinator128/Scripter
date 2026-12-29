import { isAppleTouch } from '../shared/platform';

/** Asks for a file on this device. Null means you changed your mind. */
export function pickFile(endings: string[]): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    // An iPad or iPhone greys out endings it doesn't know, so there it shows everything.
    if (!isAppleTouch) input.accept = endings.join(',');
    const answer = (file: File | null) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => answer(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => answer(null));
    document.body.append(input);
    input.click();
  });
}

export const readFile = async (file: File) => new Uint8Array(await file.arrayBuffer());

let isWanted = async (_name: string) => true;
/** What asks for a tap before a file's handed over, on an iPad or iPhone's Home Screen. */
export const whenReady = (ask: (name: string) => Promise<boolean>) => void (isWanted = ask);

/**
 * Gives you a file. It goes in your Downloads folder, and isn't sent anywhere. From an iPad or iPhone's
 * Home Screen, downloads can't be relied on, so you choose where it goes: Files, or anywhere else you
 * share things. False means you changed your mind.
 */
export async function giveFile(contents: Uint8Array, name: string, type: string): Promise<boolean> {
  const isOnHomeScreen = isAppleTouch && (navigator as { standalone?: boolean }).standalone === true;
  const files = [new File([contents as Uint8Array<ArrayBuffer>], name, { type })];
  if (!isOnHomeScreen || !navigator.canShare?.({ files })) {
    download(files[0]!, name);
    return true;
  }
  if (!(await isWanted(name))) return false;
  return navigator.share({ files }).then(() => true, () => false);
}

function download(file: File, name: string): void {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

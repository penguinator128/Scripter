/** An iPad or iPhone. Their file picker greys out endings it doesn't know, so it's shown everything. */
const isTouchDevice = /iPhone|iPad|iPod/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Asks for a file on this device. Null means you changed your mind. */
export function pickFile(endings: string[]): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    if (!isTouchDevice) input.accept = endings.join(',');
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

/** Puts a file in your Downloads folder. Nothing is sent anywhere. */
export function download(contents: Uint8Array, name: string, type: string): void {
  const address = URL.createObjectURL(new Blob([contents as Uint8Array<ArrayBuffer>], { type }));
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

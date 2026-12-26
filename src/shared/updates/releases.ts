import { isNewer } from './versions';

/** A file on the Releases page that can be checked once it's here. */
export interface Download {
  name: string;
  address: string;
  size: number;
  /** What GitHub worked out from the file itself. Even one letter's difference in the file would change it. */
  sha256: string;
}

export interface Release {
  version: string;
  /** When it came out. */
  at: number | null;
  notes: string;
  /** Null when there's nothing to download from here, so only the Releases page can help. */
  download: Download | null;
}

/** How the right file for each computer ends. */
const endings: Record<string, string> = { darwin: '-Mac-Apple-silicon.dmg', win32: '-Windows-Setup.exe' };

const longestNotes = 20_000;
const mebibyte = 2 ** 20;

const textIn = (value: unknown): string => (typeof value === 'string' ? value : '');

function readDownload(file: Record<string, unknown>, pages: string): Download | null {
  const { size } = file;
  const [name, address] = [textIn(file.name), textIn(file.browser_download_url)];
  const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(textIn(file.digest))?.[1]?.toLowerCase();
  const isOurs = address.toLowerCase().startsWith(`${pages}/releases/download/`.toLowerCase());
  const isSensible = typeof size === 'number' && size > 0 && size < 1024 * mebibyte && /^[\w.-]+$/.test(name);
  return isOurs && isSensible && sha256 ? { name, address, size, sha256 } : null;
}

/**
 * Reads GitHub's list of releases, with the newest first. Tests of a version, and ones whose file for
 * this computer is still being made, are left out. `pages` is the project's own page.
 */
export function readReleases(found: unknown, computer: string, pages: string): Release[] {
  if (!Array.isArray(found)) return [];
  const releases = found.flatMap((one: Record<string, unknown> | null): Release[] => {
    if (!one || typeof one !== 'object' || one.draft !== false || one.prerelease !== false) return [];
    const version = textIn(one.tag_name).replace(/^v/, '');
    if (!isNewer(version, '0.0.0')) return [];
    const at = Date.parse(textIn(one.published_at)) || null;
    const release = { version, at, notes: textIn(one.body).slice(0, longestNotes), download: null };
    const ending = endings[computer];
    if (!ending) return [release];
    const files = Array.isArray(one.assets) ? (one.assets as Record<string, unknown>[]) : [];
    const file = files.find((file) => textIn(file?.name).endsWith(ending));
    return file ? [{ ...release, download: readDownload(file, pages) }] : [];
  });
  return releases.sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1));
}

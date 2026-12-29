import { readFile, rm } from 'node:fs/promises';
import { safeStorage } from 'electron';
import { safeWrite } from './safe-write';

/** Something only this app, for only this person, should be able to read. */
export interface Secret {
  read(): Promise<string | null>;
  /** False means there's nowhere safe to keep it, so it wasn't kept. */
  keep(text: string): Promise<boolean>;
  forget(): Promise<void>;
}

/**
 * A file that's locked with a key from the computer's own secure storage: the Keychain on a Mac, and
 * your own sign-in on Windows. Copied to another computer, it can't be opened.
 */
export function secretFile(path: string, { isPretend }: { isPretend: boolean }): Secret {
  const canLock = async () => {
    // Without a keyring, Linux only scrambles it. That's fine for a test, but not for anything real.
    const isScrambled = process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';
    return (isPretend || !isScrambled) && (await safeStorage.isAsyncEncryptionAvailable());
  };
  return {
    async read() {
      try {
        const locked = await readFile(path);
        return (await canLock()) ? (await safeStorage.decryptStringAsync(locked)).result : null;
      } catch {
        // It isn't there, or it was locked on another computer. Signing in again makes a new one.
        return null;
      }
    },
    async keep(text) {
      try {
        if (!(await canLock())) return false;
        await safeWrite(path, await safeStorage.encryptStringAsync(text));
        return true;
      } catch {
        return false;
      }
    },
    forget: () => rm(path, { force: true }),
  };
}

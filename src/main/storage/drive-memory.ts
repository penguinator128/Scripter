import { readFileSync } from 'node:fs';
import { type DriveMemory, type MemoryStore, noMemory } from '../../shared/drive/memory';
import { safeWrite } from './safe-write';

/** Many things can change at once, such as the first time your films go up. */
const soon = 250;

/** Keeps what's known about Google Drive in a file. There's nothing in it to sign in with. */
export class DriveMemoryFile implements MemoryStore {
  #memory: DriveMemory;
  #timer: NodeJS.Timeout | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {
    this.#memory = this.#read();
  }

  read(): DriveMemory {
    return this.#memory;
  }

  change(change: (memory: DriveMemory) => void): void {
    // Changes a copy, so whoever has just read it doesn't see it change.
    const memory = structuredClone(this.#memory);
    change(memory);
    this.#memory = memory;
    this.#timer ??= setTimeout(() => void this.finish(), soon);
  }

  /** Waits until it's on the disk. */
  async finish(): Promise<void> {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
      const contents = JSON.stringify(this.#memory);
      // Without it, both places are only compared again from the start.
      this.#queue = this.#queue.then(() => safeWrite(this.path, contents)).catch(() => {});
    }
    await this.#queue;
  }

  #read(): DriveMemory {
    try {
      return { ...noMemory(), ...(JSON.parse(readFileSync(this.path, 'utf8')) as Partial<DriveMemory>) };
    } catch {
      return noMemory();
    }
  }
}

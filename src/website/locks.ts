const held = new Map<string, { count: number; release: () => void }>();

/**
 * Keeps a film to one tab at a time, so two can never save over each other. It gives back a way to
 * let go, or null when another tab has it. The browser lets go by itself when a tab closes.
 */
export async function claimFilm(id: string, patience = 1500): Promise<(() => void) | null> {
  const mine = held.get(id);
  if (!mine && navigator.locks) {
    const release = await claim(`film ${id}`, patience);
    if (!release) return null;
    held.set(id, { count: 0, release });
  }
  const claimed = held.get(id);
  if (!claimed) return () => {};
  claimed.count++;
  let isDone = false;
  return () => {
    if (isDone) return;
    isDone = true;
    if (--claimed.count > 0) return;
    held.delete(id);
    claimed.release();
  };
}

function claim(name: string, patience: number): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    // After a reload, the old page can hold on for a moment, so this waits a little.
    const options = patience > 0 ? { signal: AbortSignal.timeout(patience) } : { ifAvailable: true };
    navigator.locks
      .request(name, options, (lock) => (lock ? new Promise<void>((release) => resolve(release)) : resolve(null)))
      .catch((error) => (['TimeoutError', 'AbortError'].includes(error.name) ? resolve(null) : reject(error)));
  });
}

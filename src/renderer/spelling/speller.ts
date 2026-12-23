import type { Language, Reply, Request } from './worker';

/** Checks words on a separate thread, so typing never waits for it. */
export class Speller {
  #worker: Worker | null = null;
  readonly #results = new Map<string, boolean>();
  readonly #asked = new Set<string>();
  readonly #waiting = new Set<string>();
  readonly #suggestions = new Map<string, (suggestions: string[]) => void>();
  #isScheduled = false;

  constructor(
    private language: Language,
    private readonly onResults: () => void,
  ) {}

  /** Changes to another kind of English, and forgets what the last one said. */
  use(language: Language): void {
    this.language = language;
    this.stop();
    this.#results.clear();
    this.#asked.clear();
  }

  /** False while the answer isn't known yet. It's called again once it is. */
  isWrong(word: string): boolean {
    const result = this.#results.get(word);
    if (result !== undefined) return !result;
    if (!this.#asked.has(word)) {
      this.#asked.add(word);
      this.#waiting.add(word);
      this.#schedule();
    }
    return false;
  }

  suggest(word: string): Promise<string[]> {
    return new Promise((resolve) => {
      this.#suggestions.set(word, resolve);
      this.#send({ kind: 'suggest', word });
    });
  }

  stop(): void {
    this.#worker?.terminate();
    this.#worker = null;
  }

  #schedule(): void {
    if (this.#isScheduled) return;
    this.#isScheduled = true;
    setTimeout(() => {
      this.#isScheduled = false;
      this.#send({ kind: 'check', words: [...this.#waiting] });
      this.#waiting.clear();
    }, 50);
  }

  #send(request: Request): void {
    if (!this.#worker) {
      this.#worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.#worker.onmessage = ({ data }: MessageEvent<Reply>) => this.#receive(data);
      this.#worker.postMessage({ kind: 'use', language: this.language } satisfies Request);
    }
    this.#worker.postMessage(request);
  }

  #receive(reply: Reply): void {
    if (reply.kind === 'suggested') {
      this.#suggestions.get(reply.word)?.(reply.suggestions);
      this.#suggestions.delete(reply.word);
      return;
    }
    for (const [word, isRight] of reply.results) this.#results.set(word, isRight);
    if (reply.results.some(([, isRight]) => !isRight)) this.onResults();
  }
}

/**
 * Chunked batch execution for catalogue-scale work (300k+ rows).
 *
 * Each chunk runs synchronously, then the runner yields to the event loop so
 * React can paint progress and the browser stays interactive. Callers get a
 * single abort signal and a progress callback for every completed chunk.
 */

export class BatchCancelled extends Error {
  constructor() {
    super("Batch cancelled");
    this.name = "BatchCancelled";
  }
}

export type BatchProgress = { done: number; total: number; pct: number };

export type BatchOptions = {
  chunkSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: BatchProgress) => void;
};

export async function runBatches(
  total: number,
  worker: (start: number, end: number) => void | Promise<void>,
  { chunkSize = 2500, signal, onProgress }: BatchOptions = {}
): Promise<number> {
  const size = Math.max(1, Math.floor(chunkSize));
  let done = 0;

  while (done < total) {
    if (signal?.aborted) throw new BatchCancelled();
    const end = Math.min(total, done + size);
    await worker(done, end);
    done = end;
    onProgress?.({
      done,
      total,
      pct: total === 0 ? 100 : Math.round((done / total) * 100),
    });
    if (done < total) {
      // Yield so the UI can paint the progress and accept input.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return done;
}

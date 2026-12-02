import { runBatches, type BatchProgress } from "./batch-jobs";

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const escape = (v: string | number | null | undefined) =>
    '"' + String(v ?? "").replaceAll('"', '""') + '"';

  const lines = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(",")),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds and downloads a CSV in chunks. Unlike downloadCsv, this never holds a
 * 300k-row array of arrays in memory and reports progress between batches.
 */
export async function downloadCsvBatched(
  filename: string,
  headers: string[],
  rowCount: number,
  rowAt: (index: number) => (string | number | null | undefined)[],
  options: {
    chunkSize?: number;
    signal?: AbortSignal;
    onProgress?: (progress: BatchProgress) => void;
  } = {}
): Promise<void> {
  const escape = (v: string | number | null | undefined) =>
    '"' + String(v ?? "").replaceAll('"', '""') + '"';

  const parts: string[] = [headers.map(escape).join(",")];

  await runBatches(
    rowCount,
    (start, end) => {
      const lines: string[] = [];
      for (let index = start; index < end; index += 1) {
        lines.push(rowAt(index).map(escape).join(","));
      }
      parts.push(lines.join("\n"));
    },
    {
      chunkSize: options.chunkSize ?? 5000,
      signal: options.signal,
      onProgress: options.onProgress,
    }
  );

  const blob = new Blob([parts.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

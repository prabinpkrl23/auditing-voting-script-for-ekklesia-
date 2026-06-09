import { readFile } from "node:fs/promises";

function isUrl(value: string): boolean {
  return value.startsWith("http://") || value.startsWith("https://");
}

export async function loadJsonSource(source: string): Promise<unknown> {
  if (isUrl(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Unable to fetch JSON source ${source}: HTTP ${response.status} ${body}`);
    }
    return response.json();
  }

  try {
    return JSON.parse(await readFile(source, "utf8"));
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      throw new Error(
        `Snapshot/map file not found: ${source}. Remove --snapshot/--calidus-map, or pass an existing JSON file or URL.`,
      );
    }
    throw error;
  }
}

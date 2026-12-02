import { readFile } from "node:fs/promises";

export async function readPitchCss(entry: URL): Promise<string> {
  const source = await readFile(entry, "utf8");
  const imports = [...source.matchAll(/^\s*@import\s+["']([^"']+)["'];\s*$/gm)];
  if (imports.length === 0) return source;

  let result = "";
  let offset = 0;
  for (const match of imports) {
    const index = match.index ?? 0;
    result += source.slice(offset, index);
    const imported = new URL(match[1]!, entry);
    result += await readPitchCss(imported);
    offset = index + match[0].length;
  }
  return result + source.slice(offset);
}

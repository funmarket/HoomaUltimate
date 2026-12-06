import { copyFile, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const sourceRoot = join(packageRoot, "src");
const outputRoot = join(packageRoot, "dist");

async function copyStyleAssets(sourceDir, outputDir) {
  const entries = await readdir(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = join(sourceDir, entry.name);
    const outputPath = join(outputDir, entry.name);

    if (entry.isDirectory()) {
      await copyStyleAssets(sourcePath, outputPath);
      continue;
    }

    if (!entry.isFile() || !/\.(css|svg)$/.test(entry.name)) continue;

    await mkdir(dirname(outputPath), { recursive: true });
    await copyFile(sourcePath, outputPath);
  }
}

await copyStyleAssets(sourceRoot, outputRoot);

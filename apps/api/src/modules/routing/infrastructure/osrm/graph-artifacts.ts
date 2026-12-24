import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { pinnedOsrm, servingFiles } from "./pins.js";

type GraphFile = { readonly name: string; readonly bytes: number; readonly sha256: string };
type Selection = { readonly active: string; readonly previous: string | null };

export function isGraphId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}

export async function sha256(path: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  const file = await open(path, "r");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    while (true) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(buffer);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    await file.close();
  }
  return hash.digest("hex");
}

async function inventory(directory: string, signal?: AbortSignal): Promise<GraphFile[]> {
  const files: GraphFile[] = [];
  let bytes = 0;
  for (const name of servingFiles) {
    const path = join(directory, name);
    const stat = await lstat(path);
    bytes += stat.size;
    if (!stat.isFile() || !stat.size || bytes > 1024 ** 3) {
      throw new Error("INVALID_GRAPH_FILE");
    }
    files.push({ name, bytes: stat.size, sha256: await sha256(path, signal) });
  }
  return files;
}

function metadata(id: string, files: GraphFile[]) {
  return {
    schema: 1,
    id,
    osrm: pinnedOsrm.version,
    engineArchiveSha256: pinnedOsrm.archiveSha256,
    algorithm: pinnedOsrm.algorithm,
    profile: pinnedOsrm.profile,
    datasetSha256: pinnedOsrm.datasetSha256,
    datasetTimestamp: pinnedOsrm.datasetTimestamp,
    files,
  };
}

export async function sealGraph(directory: string, id: string) {
  const manifest = metadata(id, await inventory(directory));
  await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest) + "\n", {
    flag: "wx",
  });
}

export async function verifyGraph(volume: string, id: string): Promise<string> {
  if (!isGraphId(id)) throw new Error("INVALID_GRAPH_ID");
  const directory = join(volume, "releases", id);
  if (!(await lstat(directory)).isDirectory()) throw new Error("INVALID_GRAPH_DIRECTORY");
  const names = await readdir(directory);
  if (names.length !== servingFiles.length + 1 || !names.includes("manifest.json")) {
    throw new Error("INVALID_GRAPH_INVENTORY");
  }
  const manifest = join(directory, "manifest.json");
  const stat = await lstat(manifest);
  if (!stat.isFile() || stat.size > 8192) throw new Error("INVALID_GRAPH_MANIFEST");
  const expected =
    JSON.stringify(metadata(id, await inventory(directory, AbortSignal.timeout(20_000)))) + "\n";
  if ((await readFile(manifest, "utf8")) !== expected) throw new Error("GRAPH_MISMATCH");
  return join(directory, "tunisia.osrm");
}

export async function verifyRoutedBinary(executable: string) {
  if ((await sha256(executable)) !== pinnedOsrm.executables["osrm-routed"]) {
    throw new Error("ENGINE_MISMATCH");
  }
}

export async function readSelection(volume: string): Promise<Selection | null> {
  try {
    const raw = await readFile(join(volume, "active.json"), "utf8");
    const state: unknown = JSON.parse(raw);
    if (
      typeof state === "object" &&
      state !== null &&
      "active" in state &&
      isGraphId(state.active) &&
      "previous" in state &&
      (state.previous === null || isGraphId(state.previous)) &&
      state.active !== state.previous
    ) {
      return { active: state.active, previous: state.previous };
    }
    throw new Error("INVALID_SELECTION");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Change the next-start pointer only after the complete candidate passes a real smoke route. */
export async function selectGraph(
  volume: string,
  target: string | "rollback",
  smoke: (graphPath: string) => Promise<void>,
) {
  const lock = join(volume, ".selection-lock");
  await mkdir(lock);
  try {
    const current = await readSelection(volume);
    const candidate = target === "rollback" ? current?.previous : target;
    if (!isGraphId(candidate)) throw new Error("NO_CANDIDATE");
    await smoke(await verifyGraph(volume, candidate));
    if (candidate === current?.active) return current;
    const next = { active: candidate, previous: current?.active ?? null };
    const stage = join(lock, "active.json");
    await writeFile(stage, JSON.stringify(next) + "\n", { flag: "wx", flush: true });
    await rename(stage, join(volume, "active.json"));
    return next;
  } finally {
    // On a failure before rename, only this operation's own temporary file can remain.
    await rm(join(lock, "active.json"), { force: true });
    await rmdir(lock);
  }
}

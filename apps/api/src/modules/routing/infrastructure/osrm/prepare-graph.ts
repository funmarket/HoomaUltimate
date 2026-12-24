import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { isGraphId, sealGraph, sha256 } from "./graph-artifacts.js";
import { pinnedOsrm, servingFiles } from "./pins.js";

const execute = promisify(execFile);

export async function prepareGraph(
  archive: string,
  dataset: string,
  volume: string,
  id: string,
  profile: string,
  scratch = tmpdir(),
) {
  if (!isGraphId(id) || id === "rollback") throw new Error("INVALID_GRAPH_ID");
  if ((await sha256(archive)) !== pinnedOsrm.archiveSha256) throw new Error("ARCHIVE_MISMATCH");
  if ((await sha256(dataset)) !== pinnedOsrm.datasetSha256) throw new Error("DATASET_MISMATCH");
  if ((await sha256(profile)) !== publicProfileSha256) throw new Error("PROFILE_MISMATCH");

  const work = await mkdtemp(join(scratch, "hooma-osrm-build-"));
  try {
    await execute("tar", ["-xzf", resolve(archive), "--no-same-owner", "-C", work], {
      timeout: 60_000,
    });
    const toolchain = join(work, pinnedOsrm.directory);
    for (const [name, checksum] of Object.entries(pinnedOsrm.executables)) {
      if ((await sha256(join(toolchain, name))) !== checksum) throw new Error("ENGINE_MISMATCH");
    }
    const env = { ...process.env, HOOMA_OSRM_LUA_PATH: join(toolchain, "profiles", "?.lua") };
    const input = join(work, "tunisia.osm.pbf");
    const graph = join(work, "tunisia.osrm");
    await copyFile(dataset, input);
    const run = async (tool: string, args: string[]) => {
      await execute(join(toolchain, tool), args, {
        timeout: 300_000,
        env,
        maxBuffer: 4 * 1024 * 1024,
      });
    };
    await run("osrm-extract", [
      "-t",
      "4",
      "-p",
      resolve(profile),
      "-d",
      pinnedOsrm.datasetTimestamp,
      input,
    ]);
    await run("osrm-partition", ["-t", "4", graph]);
    await run("osrm-customize", ["-t", "4", graph]);

    const releases = join(volume, "releases");
    await mkdir(releases, { recursive: true });
    const staged = await mkdtemp(join(releases, ".incoming-"));
    try {
      for (const file of servingFiles) await copyFile(join(work, file), join(staged, file));
      await sealGraph(staged, id);
      await rename(staged, join(releases, id));
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const publicProfileSha256 = "f16f2d5d2749f64651ff1fe9c4a0be0f59df3f02f20509cf8f2538881fe3bda0";

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [archive, dataset, volume, id, profile, scratch] = process.argv.slice(2);
  if (!archive || !dataset || !volume || !id || !profile) {
    process.stderr.write("usage: prepare-graph ARCHIVE PBF VOLUME ID PROFILE [SCRATCH]\n");
    process.exitCode = 1;
  } else {
    try {
      await prepareGraph(archive, dataset, volume, id, profile, scratch);
      process.stdout.write("graph_prepared\n");
    } catch {
      process.stderr.write("graph_preparation_failed\n");
      process.exitCode = 1;
    }
  }
}

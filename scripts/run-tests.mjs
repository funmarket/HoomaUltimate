import { readdir } from "node:fs/promises";
import { spawn } from "node:child_process";

const mode = process.argv[2] ?? "unit";
const entries = await readdir(new URL("../tests/", import.meta.url));
const integration = entries.filter((name) => name.endsWith(".integration.test.ts")).sort();
const unit = entries
  .filter(
    (name) =>
      (name.endsWith(".test.ts") || name.endsWith(".test.mjs")) &&
      !name.endsWith(".integration.test.ts"),
  )
  .sort();
const files = mode === "integration" ? integration : unit;
if (!files.length) process.exit(0);
// Run Node with the tsx loader directly. The tsx CLI opens an IPC socket under /tmp, which
// sandboxed runners refuse (listen EPERM) before any test starts.
const args = [
  "--import",
  "tsx",
  "--test",
  ...(mode === "integration" ? ["--test-concurrency=1"] : []),
  ...files.map((name) => `tests/${name}`),
];
// Unit/component test processes have grown past 13 GB RSS on shared runners (osm-location-picker,
// place-location-form), ending CI jobs with "runner received a shutdown signal". A bounded old
// space makes V8 collect instead of accumulating; an explicit NODE_OPTIONS value wins.
const unitHeapMb = Number(process.env.HOOMA_UNIT_TEST_HEAP_MB ?? 1536);
// Integration tests start the real API; creating a game must never call the public geocoder.
if (mode === "integration") process.env.RIDE_NOMINATIM_BASE_URL ??= "http://127.0.0.1:9";
const env =
  mode === "integration" || process.env.NODE_OPTIONS?.includes("max-old-space-size")
    ? process.env
    : {
        ...process.env,
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=${unitHeapMb}`.trim(),
      };
const child = spawn(process.execPath, args, {
  stdio: "inherit",
  shell: false,
  env,
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});

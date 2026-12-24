import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as pause } from "node:timers/promises";
import { calculateDrivingRoute } from "../../application/calculate-driving-route.js";
import { verifyRoutedBinary } from "./graph-artifacts.js";
import { createOsrmProvider } from "./osrm-provider.js";

const probe = {
  profile: "DRIVING",
  points: [
    { longitude: 10.1478282, latitude: 36.802026 },
    { longitude: 10.1817986, latitude: 36.801245 },
  ],
};

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const reservation = createServer();
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", () => {
      const address = reservation.address();
      reservation.close(() => {
        if (address && typeof address !== "string") resolve(address.port);
        else reject(new Error("NO_LOOPBACK_PORT"));
      });
    });
  });
}

export async function startOsrm(executable: string, graphPath: string, timeoutMs = 20_000) {
  await verifyRoutedBinary(executable);
  const port = await freePort();
  const child = spawn(
    executable,
    [
      "--algorithm",
      "mld",
      "--mmap",
      "--threads",
      "1",
      "--max-viaroute-size",
      "22",
      "--verbosity",
      "NONE",
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      graphPath,
    ],
    { stdio: "ignore", env: { PATH: process.env.PATH, LC_ALL: "C" } },
  );
  let alive = true;
  const stopped = new Promise<void>((resolve) => {
    const markStopped = () => {
      alive = false;
      resolve();
    };
    child.once("error", markStopped);
    child.once("exit", markStopped);
  });
  async function stop() {
    if (alive) {
      child.kill("SIGTERM");
      await Promise.race([stopped, pause(1000, undefined, { ref: false })]);
      if (alive) child.kill("SIGKILL");
    }
    await stopped;
  }

  const provider = createOsrmProvider(port);
  const deadline = performance.now() + timeoutMs;
  while (alive && performance.now() < deadline) {
    const result = await calculateDrivingRoute(provider, probe, {
      timeoutMs: Math.max(1, Math.min(500, Math.floor(deadline - performance.now()))),
    });
    if (alive && result.ok && result.route.distanceMeters > 0 && performance.now() <= deadline) {
      return { provider, isAlive: () => alive, stop };
    }
    if (alive && performance.now() < deadline) await pause(40);
  }
  await stop();
  throw new Error("OSRM_NOT_READY");
}

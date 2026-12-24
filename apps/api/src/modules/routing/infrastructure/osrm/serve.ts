import { once } from "node:events";
import { createOsrmGateway } from "./gateway.js";
import { readSelection, verifyGraph } from "./graph-artifacts.js";
import { startOsrm } from "./engine.js";

const [volume, binary, portArgument] = process.argv.slice(2);
const port = Number(portArgument);
const token = process.env.HOOMA_OSRM_TOKEN ?? "";

try {
  if (!volume || !binary || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("INVALID_ARGS");
  }
  // Validate the credential before graph verification or child startup.
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("INVALID_SERVICE_CREDENTIAL");
  const selection = await readSelection(volume);
  if (!selection) throw new Error("NO_ACTIVE_GRAPH");
  const engine = await startOsrm(binary, await verifyGraph(volume, selection.active));
  const server = createOsrmGateway(engine.provider, engine.isAlive, token);
  const shutdown = async () => {
    server.close();
    server.closeAllConnections();
    await engine.stop();
  };
  try {
    const listening = once(server, "listening");
    server.listen(port, "127.0.0.1");
    await listening;
    process.once("SIGTERM", () => void shutdown());
    process.once("SIGINT", () => void shutdown());
    process.stdout.write("routing_ready\n");
  } catch {
    await shutdown();
    throw new Error("GATEWAY_START_FAILED");
  }
} catch {
  process.stderr.write("routing_start_failed\n");
  process.exitCode = 1;
}

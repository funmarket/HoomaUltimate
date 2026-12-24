import { selectGraph } from "./graph-artifacts.js";
import { startOsrm } from "./engine.js";

const [volume, executable, target] = process.argv.slice(2);
if (!volume || !executable || !target) {
  process.stderr.write("usage: graph-control VOLUME OSRM_ROUTED RELEASE_ID|rollback\n");
  process.exitCode = 1;
} else {
  try {
    await selectGraph(volume, target, async (graphPath) => {
      const engine = await startOsrm(executable, graphPath);
      await engine.stop();
    });
    process.stdout.write("graph_selected_for_next_start\n");
  } catch {
    process.stderr.write("graph_selection_failed\n");
    process.exitCode = 1;
  }
}

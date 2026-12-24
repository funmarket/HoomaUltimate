import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type {
  DrivingRouteRequest,
  RoutingProvider,
} from "../../apps/api/src/modules/routing/application/routing-provider.js";
import { createOsrmGateway } from "../../apps/api/src/modules/routing/infrastructure/osrm/gateway.js";

const token = "local_test_credential_for_consumer_integration";

export async function startGm52RoutingGateway() {
  const requests: DrivingRouteRequest[] = [];
  const provider: RoutingProvider = {
    async calculate(request) {
      requests.push(request);
      return {
        ok: true,
        payload: {
          geometry: {
            type: "LineString",
            coordinates: request.points.map(({ latitude, longitude }) => [longitude, latitude]),
          },
          distanceMeters: 4_500,
          durationSeconds: 420,
        },
      };
    },
  };
  const server = createOsrmGateway(provider, () => true, token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("TEST_GATEWAY_LISTEN_FAILED");

  return {
    url: `http://127.0.0.1:${(address as AddressInfo).port}`,
    token,
    requests,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

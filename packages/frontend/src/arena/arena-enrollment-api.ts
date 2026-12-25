import type { ArenaEnrollment, ArenaEnrollmentUpdate } from "@hooma/contracts/arena";
import { request, type HoomaTransport } from "../http";

const path = "/api/v1/arena/enrollment";

export function createArenaEnrollmentApi(transport: HoomaTransport) {
  return {
    mine: (signal: AbortSignal) =>
      request<ArenaEnrollment>(transport, path, { signal, cache: "no-store" }),
    save: (input: ArenaEnrollmentUpdate) =>
      request<ArenaEnrollment>(transport, path, {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    show: (shown: boolean) =>
      request<ArenaEnrollment>(transport, `${path}/shown`, {
        method: "PUT",
        body: JSON.stringify({ shown }),
      }),
    withdraw: () =>
      request<ArenaEnrollment>(transport, path, {
        method: "DELETE",
      }),
  };
}

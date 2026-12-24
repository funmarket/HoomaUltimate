import type {
  TrainingSession,
  TrainingSessionCreate,
  TrainingSessionPage,
  TrainingSet,
  TrainingSetInput,
  TrainingSetList,
} from "@hooma/contracts/training";
import { request, type HoomaTransport } from "../http";

const base = "/api/v1/training";

export function createTrainingApi(transport: HoomaTransport) {
  const one = (kind: "sets" | "sessions", id: string) =>
    `${base}/${kind}/${encodeURIComponent(id)}`;
  return {
    sets: (signal: AbortSignal) =>
      request<TrainingSetList>(transport, `${base}/sets`, { signal, cache: "no-store" }),
    saveSet: (id: string, input: TrainingSetInput) =>
      request<TrainingSet>(transport, one("sets", id), {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    deleteSet: (id: string) => request(transport, one("sets", id), { method: "DELETE" }),
    sessions: (signal: AbortSignal, cursor?: string) =>
      request<TrainingSessionPage>(
        transport,
        `${base}/sessions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        { signal, cache: "no-store" },
      ),
    saveSession: (input: TrainingSessionCreate) =>
      request<TrainingSession>(transport, `${base}/sessions`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    deleteSession: (id: string) => request(transport, one("sessions", id), { method: "DELETE" }),
  };
}

export type TrainingApi = ReturnType<typeof createTrainingApi>;

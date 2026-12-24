import type { TrainingSessionCreate, TrainingSetInput } from "@hooma/contracts/training";
import { HoomaApiError } from "../http";
import type { TrainingApi } from "./training-api";
import type { TrainingRunState } from "./training-run";

/**
 * What this phone keeps for one athlete: the training in progress, and saves that have not reached
 * HOOMA yet. The account is part of every key, so another account never sees or sends them.
 */
const PREFIX = "hooma-training";
const runKey = (owner: string) => `${PREFIX}:${owner}:run`;
const waitingPrefix = (owner: string) => `${PREFIX}:${owner}:waiting:`;

export type TrainingSave =
  | { readonly kind: "SESSION"; readonly body: TrainingSessionCreate }
  | { readonly kind: "SET"; readonly id: string; readonly body: TrainingSetInput };

export function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Storage is blocked: nothing was kept. */
  }
}

export const readRun = (owner: string) => read<TrainingRunState>(runKey(owner));
export const keepRun = (owner: string, run: TrainingRunState | null) =>
  run ? void write(runKey(owner), run) : remove(runKey(owner));

/** False when this phone cannot store anything. */
export const keepSave = (owner: string, save: TrainingSave): boolean =>
  write(waitingPrefix(owner) + (save.kind === "SET" ? save.id : save.body.idempotencyKey), save);

export function waitingKeys(owner: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(waitingPrefix(owner)));
  } catch {
    return [];
  }
}

export const sendSave = (api: TrainingApi, save: TrainingSave) =>
  save.kind === "SET" ? api.saveSet(save.id, save.body) : api.saveSession(save.body);

const refused = (reason: unknown): reason is HoomaApiError =>
  reason instanceof HoomaApiError &&
  reason.status < 500 &&
  ![401, 408, 425, 429].includes(reason.status);

const sending = new Map<string, Promise<string | null>>();

/**
 * Sends what is waiting. A save HOOMA refuses for good is dropped and its message returned; anything
 * else stays for the next time. Sending twice is safe: every save carries its own key.
 */
export function sendWaiting(owner: string, api: TrainingApi): Promise<string | null> {
  const current = sending.get(owner);
  if (current) return current.then(() => sendWaiting(owner, api));
  const run = (async () => {
    let message: string | null = null;
    for (const key of waitingKeys(owner)) {
      const save = read<TrainingSave>(key);
      try {
        if (save) await sendSave(api, save);
      } catch (reason) {
        if (!refused(reason)) break;
        message = reason.message;
      }
      remove(key);
    }
    return message;
  })().finally(() => sending.delete(owner));
  sending.set(owner, run);
  return run;
}

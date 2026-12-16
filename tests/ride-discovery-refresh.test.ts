import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  isCurrentRideDraftVersion,
  isCurrentRideOperation,
  nextRideDiscoveryRefreshDelay,
  startRideDiscoveryRefresh,
  startRideLifecycleRefresh,
} from "../packages/frontend/src/rides/ride-discovery-refresh.ts";

test("refreshes discovery at the earliest future lifecycle cutoff", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(
    nextRideDiscoveryRefreshDelay(["2026-12-01T00:00:30Z", "2026-12-01T00:02:00Z"], now),
    30_000,
  );
});

test("refreshes overdue records promptly and ignores invalid timestamps", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(nextRideDiscoveryRefreshDelay(["invalid", "2026-11-30T23:59:59Z"], now), 1_000);
  assert.equal(nextRideDiscoveryRefreshDelay(["invalid"], now), null);
});

test("bounds distant lifecycle cutoffs to the browser timer limit", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(nextRideDiscoveryRefreshDelay(["2030-12-01T00:00:00Z"], now), 2_147_000_000);
});

test("obsolete Ride authorization responses cannot replace the current Offer authorization", async () => {
  const current = { resourceId: "offer-1", generation: 2 };
  let authorized = false;
  let resolveOld!: (value: boolean) => void;
  const oldResponse = new Promise<boolean>((resolve) => (resolveOld = resolve));
  const oldIdentity = { resourceId: "offer-1", generation: 1 };
  const oldApply = oldResponse.then((allowed) => {
    if (isCurrentRideOperation(oldIdentity, current)) authorized = allowed;
  });

  resolveOld(true);
  await oldApply;
  assert.equal(authorized, false);
});

test("an obsolete denied response cannot clear authorization from the current refresh", async () => {
  const current = { resourceId: "offer-1", generation: 8 };
  let authorized = true;
  let resolveOld!: (value: boolean) => void;
  const response = new Promise<boolean>((resolve) => (resolveOld = resolve));
  const oldIdentity = { resourceId: "offer-1", generation: 7 };
  const apply = response.then((allowed) => {
    if (isCurrentRideOperation(oldIdentity, current)) authorized = allowed;
  });
  resolveOld(false);
  await apply;
  assert.equal(authorized, true);
});

test("obsolete Offer responses cannot alter another Offer's authorization", async () => {
  const current = { resourceId: "offer-2", generation: 3 };
  let authorizationKey = "offer-2:viewer";
  let resolveOld!: (value: string) => void;
  const response = new Promise<string>((resolve) => (resolveOld = resolve));
  const identity = { resourceId: "offer-1", generation: 2 };
  const apply = response.then((key) => {
    if (isCurrentRideOperation(identity, current)) authorizationKey = key;
  });

  resolveOld("offer-1:driver");
  await apply;
  assert.equal(authorizationKey, "offer-2:viewer");
});

test("a saved meeting-point response clears only the draft version it submitted", () => {
  assert.equal(isCurrentRideDraftVersion(4, 4), true);
  assert.equal(isCurrentRideDraftVersion(4, 5), false);
});

test("an older meeting-point save preserves a newer draft through refresh and later save", async () => {
  let draftVersion = 1;
  let draft = "A";
  let saved: string | null = null;
  let dirty = true;
  let resolveSaveA!: (value: string) => void;
  const saveA = new Promise<string>((resolve) => (resolveSaveA = resolve));
  const submittedVersionA = draftVersion;

  draft = "B";
  draftVersion++;
  resolveSaveA("A");
  saved = await saveA;
  if (isCurrentRideDraftVersion(submittedVersionA, draftVersion)) dirty = false;
  const refreshedSavedLocation = "A";
  if (!dirty && isCurrentRideDraftVersion(draftVersion, draftVersion))
    draft = refreshedSavedLocation;
  assert.equal(saved, "A");
  assert.equal(draft, "B");
  assert.equal(dirty, true);

  const submittedVersionB = draftVersion;
  saved = "B";
  if (isCurrentRideDraftVersion(submittedVersionB, draftVersion)) dirty = false;
  assert.equal(saved, "B");
  assert.equal(draft, "B");
  assert.equal(dirty, false);
});

test("Offer refresh identity is checked before authorization-state mutation and after its private read", async () => {
  const source = await readFile("packages/frontend/src/rides/RideOfferDetailPage.tsx", "utf8");
  const initialGuard = source.indexOf("if (!isCurrentRefresh()) return;");
  const authorizationMutation = source.indexOf("privateAuthorizationKey.current = authKey;");
  const privateRead = source.indexOf(".getMeetingPoint(restoredParticipation.id)");
  const postReadGuard = source.indexOf(
    "privateReadGeneration !== privateOperationGeneration.current",
    privateRead,
  );
  const postReadOfferGuard = source.indexOf("!isCurrentRefresh()", privateRead);
  assert.ok(initialGuard >= 0 && initialGuard < authorizationMutation);
  assert.ok(
    privateRead >= 0 && privateRead < postReadOfferGuard && postReadOfferGuard < postReadGuard,
  );
});

test("discovery pauses hidden polling and coalesces expiry and pagination on one foreground timer", async (t) => {
  let now = Date.parse("2026-12-14T12:00:00Z");
  t.mock.method(Date, "now", () => now);
  const document = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  let timer: { callback: () => void; at: number } | undefined;
  const window = {
    setTimeout(callback: () => void, delay: number) {
      assert.equal(timer, undefined);
      timer = { callback, at: now + delay };
      return 1;
    },
    clearTimeout() {
      timer = undefined;
    },
  };
  const descriptors = ["window", "document"].map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });

  const calls: AbortSignal[] = [];
  const pending: (() => void)[] = [];
  let paginating = false;
  const scheduler = startRideDiscoveryRefresh(
    (signal) => {
      calls.push(signal);
      return new Promise<void>((resolve) => pending.push(resolve));
    },
    () => {},
    () => paginating,
  );
  function visibility(state: string) {
    document.visibilityState = state;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  async function finish() {
    pending.shift()?.();
    await Promise.resolve();
  }

  try {
    scheduler.updateCutoffs([new Date(now + 121_000).toISOString()]);
    assert.equal(timer, undefined);
    now += 120_000;
    assert.equal(calls.length, 0);
    visibility("visible");
    visibility("visible");
    assert.equal(calls.length, 1);
    await finish();

    paginating = true;
    scheduler.reschedule();
    assert.equal(timer, undefined);
    now += 1000;
    paginating = false;
    scheduler.reschedule();
    const expiry = timer;
    assert.ok(expiry);
    assert.equal(expiry.at, now + 1000);
    now = expiry.at;
    timer = undefined;
    expiry.callback();
    assert.equal(calls.length, 2);
    visibility("hidden");
    assert.equal(calls[1]?.aborted, true);
    await finish();
    assert.equal(timer, undefined);
    visibility("visible");
    assert.equal(calls.length, 3);
    scheduler.dispose();
    assert.equal(calls[2]?.aborted, true);
    await finish();
    visibility("visible");
    assert.equal(calls.length, 3);
    assert.equal(timer, undefined);
  } finally {
    scheduler.dispose();
    for (const [index, key] of ["window", "document"].entries()) {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("detail and history lifecycle refresh pauses while hidden and refreshes on return", async () => {
  const document = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  let nextTimer = 1;
  const timers = new Map<number, () => void>();
  const window = {
    setTimeout(callback: () => void) {
      const id = nextTimer++;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id: number) {
      timers.delete(id);
    },
  };
  const descriptors = ["window", "document"].map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });
  let reads = 0;
  const stop = startRideLifecycleRefresh(() => {
    reads++;
  });
  const visibility = (state: string) => {
    document.visibilityState = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  try {
    assert.equal(timers.size, 0);
    visibility("visible");
    await Promise.resolve();
    assert.equal(reads, 1);
    assert.equal(timers.size, 1);

    visibility("hidden");
    assert.equal(timers.size, 0);
    const elapsedWhileHidden = [...timers.values()];
    for (const callback of elapsedWhileHidden) callback();
    await Promise.resolve();
    assert.equal(reads, 1);

    visibility("visible");
    await Promise.resolve();
    assert.equal(reads, 2);
    stop();
    assert.equal(timers.size, 0);
  } finally {
    stop();
    for (const [index, key] of ["window", "document"].entries()) {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("an intervening hidden state clears a queued lifecycle refresh", async () => {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  let nextTimer = 1;
  const timers = new Map<number, () => void>();
  const window = {
    setTimeout(callback: () => void) {
      const id = nextTimer++;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id: number) {
      timers.delete(id);
    },
  };
  const descriptors = ["window", "document"].map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });
  const pending: (() => void)[] = [];
  let reads = 0;
  const stop = startRideLifecycleRefresh(() => {
    reads++;
    return new Promise<void>((resolve) => pending.push(resolve));
  });
  const visibility = (state: string) => {
    document.visibilityState = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  try {
    visibility("visible");
    assert.equal(reads, 1);
    visibility("hidden");
    visibility("visible");
    visibility("hidden");
    pending.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(reads, 1);
    assert.equal(timers.size, 0);

    visibility("visible");
    assert.equal(reads, 2);
    pending.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(reads, 2);
    assert.equal(timers.size, 1);
  } finally {
    stop();
    for (const [index, key] of ["window", "document"].entries()) {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom } from "./helpers/pitch-jsdom.ts";

const item = (id: string) => ({ id });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
type Page = { items: { id: string }[]; nextCursor: string | null };
type Call = {
  view: string;
  cursor?: string;
  placeId: string;
  reply: ReturnType<typeof deferred<Page>>;
};

async function harness() {
  const env = installPitchDom();
  await env.installReact();
  const testing = await import("@testing-library/react");
  const { usePitchReservationLists } =
    await import("../packages/frontend/src/pitch/usePitchReservationLists.ts");
  const calls: Call[] = [];
  const api = {
    listPlaceBookings: (placeId: string, query: { view: string; cursor?: string }) => {
      const reply = deferred<Page>();
      calls.push({ placeId, view: query.view, cursor: query.cursor, reply });
      return reply.promise;
    },
  } as never;
  const protectedError = (_reason: unknown, fallback: string) => fallback;
  const hook = testing.renderHook(
    (props: { placeId: string; epoch: number }) =>
      usePitchReservationLists(api, props.placeId, true, props.epoch, protectedError),
    { initialProps: { placeId: "p1", epoch: 0 } },
  );
  const fresh = (from: number) => calls.slice(from);
  /** Answers the two first-page reads that a refresh issues. */
  const answerRefresh = async (from: number, awaiting: Page, other: Page) => {
    await testing.waitFor(() => assert.equal(calls.length >= from + 2, true));
    for (const call of fresh(from)) {
      if (call.cursor) continue;
      call.reply.resolve(call.view === "awaiting" ? awaiting : other);
    }
  };
  return { env, testing, hook, calls, answerRefresh };
}
const idsOf = (list: readonly { id: string }[]) => list.map((entry) => entry.id).join();

test("a pagination response from before a refresh never appends, even with the same cursor", async () => {
  const h = await harness();
  try {
    await h.answerRefresh(
      0,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.loaded, true));
    void h.hook.result.current.loadMore("awaiting");
    await h.testing.waitFor(() => assert.equal(h.calls.length, 3));
    const stale = h.calls[2]!;
    // A refresh lands first and returns the same cursor again.
    h.hook.rerender({ placeId: "p1", epoch: 1 });
    await h.answerRefresh(
      3,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.loadingMore, null));
    stale.reply.resolve({ items: [item("OLD")], nextCursor: null });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(idsOf(h.hook.result.current.awaiting), "a1");
    assert.equal(h.hook.result.current.awaitingHasMore, true);
  } finally {
    h.testing.cleanup();
    h.env.restore();
  }
});

test("a failure from an obsolete refresh cannot overwrite a newer successful read", async () => {
  const h = await harness();
  try {
    await h.testing.waitFor(() => assert.equal(h.calls.length, 2));
    const obsolete = h.calls.slice(0, 2);
    h.hook.rerender({ placeId: "p1", epoch: 1 });
    await h.answerRefresh(
      2,
      { items: [item("n1")], nextCursor: null },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(idsOf(h.hook.result.current.awaiting), "n1"));
    for (const call of obsolete) call.reply.reject(new Error("late"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(h.hook.result.current.error, "");
    assert.equal(idsOf(h.hook.result.current.awaiting), "n1");
  } finally {
    h.testing.cleanup();
    h.env.restore();
  }
});

test("a failed page keeps the loaded reservations and can be retried", async () => {
  const h = await harness();
  try {
    await h.answerRefresh(
      0,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.loaded, true));
    void h.hook.result.current.loadMore("awaiting");
    await h.testing.waitFor(() => assert.equal(h.calls.length, 3));
    h.calls[2]!.reply.reject(new Error("offline"));
    await h.testing.waitFor(() => assert.ok(h.hook.result.current.moreError));
    assert.equal(h.hook.result.current.error, "", "a page failure is not a load failure");
    assert.equal(idsOf(h.hook.result.current.awaiting), "a1");
    void h.hook.result.current.loadMore("awaiting");
    await h.testing.waitFor(() => assert.equal(h.calls.length, 4));
    assert.equal(h.calls[3]!.cursor, "c1", "the retry asks for the same page");
    h.calls[3]!.reply.resolve({ items: [item("a2")], nextCursor: null });
    await h.testing.waitFor(() => assert.equal(idsOf(h.hook.result.current.awaiting), "a1,a2"));
    assert.equal(h.hook.result.current.moreError, null);
  } finally {
    h.testing.cleanup();
    h.env.restore();
  }
});

test("a page requested for one venue is dropped when the venue changes", async () => {
  const h = await harness();
  try {
    await h.answerRefresh(
      0,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.loaded, true));
    void h.hook.result.current.loadMore("awaiting");
    await h.testing.waitFor(() => assert.equal(h.calls.length, 3));
    h.hook.rerender({ placeId: "p2", epoch: 0 });
    assert.equal(h.hook.result.current.loaded, false);
    await h.answerRefresh(
      3,
      { items: [item("b1")], nextCursor: null },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(idsOf(h.hook.result.current.awaiting), "b1"));
    h.calls[2]!.reply.resolve({ items: [item("p1-late")], nextCursor: null });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(idsOf(h.hook.result.current.awaiting), "b1");
  } finally {
    h.testing.cleanup();
    h.env.restore();
  }
});

test("pagination cannot start against the old list while a refresh is still in progress", async () => {
  const h = await harness();
  try {
    await h.answerRefresh(
      0,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.loaded, true));
    h.hook.rerender({ placeId: "p1", epoch: 1 });
    await h.testing.waitFor(() => assert.equal(h.calls.length, 4));
    await h.hook.result.current.loadMore("awaiting");
    assert.equal(h.calls.length, 4, "no page is requested while the refresh is pending");
    await h.answerRefresh(
      2,
      { items: [item("a1")], nextCursor: "c1" },
      { items: [], nextCursor: null },
    );
    await h.testing.waitFor(() => assert.equal(h.hook.result.current.awaitingHasMore, true));
    void h.hook.result.current.loadMore("awaiting");
    await h.testing.waitFor(() => assert.equal(h.calls.length, 5));
  } finally {
    h.testing.cleanup();
    h.env.restore();
  }
});

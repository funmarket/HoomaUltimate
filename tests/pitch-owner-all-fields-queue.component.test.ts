import assert from "node:assert/strict";
import test, { after } from "node:test";
import { installPitchDom } from "./helpers/pitch-jsdom.ts";

const env = installPitchDom();
after(() => env.restore());

const fieldIds = ["f1", "f2", "f3", "f4", "f5"];
type Call = {
  id: string;
  date: string;
  placeId: string;
  signal: AbortSignal | undefined;
  settle: (outcome: "ok" | "fail") => void;
};

function fakeApi(calls: Call[], dayFor: (id: string, date: string) => unknown) {
  return {
    getOwnerCalendarDay: (placeId: string, id: string, date: string, signal?: AbortSignal) =>
      new Promise((resolve, reject) => {
        calls.push({
          id,
          date,
          placeId,
          signal,
          settle: (outcome) =>
            outcome === "ok" ? resolve(dayFor(id, date)) : reject(new Error("down")),
        });
      }),
  } as never;
}
const dayFor = (id: string, date: string) => ({
  resourceId: id,
  resourceName: id,
  date,
  timeZone: "Africa/Tunis",
  bookable: true,
  unavailableReason: null,
  setupMissing: [],
  slots: [],
});

test("retries share the three-read queue, never duplicate a queued or active field, and a new key drops and aborts everything", async () => {
  const React = await env.installReact();
  const { act, cleanup, render } = await import("@testing-library/react");
  const { usePitchOwnerAllFieldsDay } =
    await import("../packages/frontend/src/pitch/usePitchOwnerAllFieldsDay.ts");
  const calls: Call[] = [];
  const api = fakeApi(calls, dayFor);
  const protectedError = (_reason: unknown, fallback: string) => fallback;
  let latest: ReturnType<typeof usePitchOwnerAllFieldsDay> | null = null;
  function Probe(props: { placeId: string; date: string; ids: readonly string[] }) {
    latest = usePitchOwnerAllFieldsDay(
      api,
      props.placeId,
      props.ids,
      props.date,
      true,
      0,
      protectedError,
    );
    return null;
  }
  const mount = (placeId: string, date: string, ids: readonly string[] = fieldIds) =>
    React.createElement(Probe, { placeId, date, ids });
  const active = () =>
    calls.filter((call) => !call.signal?.aborted && !(call as { done?: boolean }).done);
  const settle = async (call: Call, outcome: "ok" | "fail") => {
    (call as { done?: boolean }).done = true;
    await act(async () => call.settle(outcome));
  };
  const state = (id: string) => latest!.states.find(([key]) => key === id)![1].status;
  try {
    const view = render(mount("p1", "2030-06-15"));
    await act(async () => {});
    assert.deepEqual(
      calls.map((call) => call.id),
      ["f1", "f2", "f3"],
      "three at a time, in order",
    );

    // Two fields fail while f3 is still active; the queue admits f4 then f5.
    await settle(calls[0]!, "fail");
    assert.deepEqual(
      calls.map((call) => call.id),
      ["f1", "f2", "f3", "f4"],
    );
    await settle(calls[1]!, "fail");
    assert.deepEqual(
      calls.map((call) => call.id),
      ["f1", "f2", "f3", "f4", "f5"],
    );
    assert.equal(state("f1"), "failed");

    // f3, f4, f5 are active (3). Retries must wait in the SAME queue, not start immediately.
    await act(async () => {
      latest!.retry("f1");
      latest!.retry("f1");
      latest!.retry("f2");
    });
    assert.equal(calls.length, 5, "retries queue behind the three active reads");
    assert.equal(state("f1"), "loading");
    await act(async () => latest!.retry("f3")); // f3 is active: never duplicated
    assert.equal(calls.length, 5);

    // A freed slot admits exactly one queued retry, in request order, once.
    await settle(calls[2]!, "ok");
    assert.deepEqual(
      calls.slice(5).map((call) => call.id),
      ["f1"],
    );
    await settle(calls[3]!, "ok");
    assert.deepEqual(
      calls.slice(5).map((call) => call.id),
      ["f1", "f2"],
    );
    const inFlight = calls.filter((call) => !(call as { done?: boolean }).done);
    assert.ok(inFlight.length <= 3, `in flight ${inFlight.length} exceeds 3`);

    // Rapid date change: queued work is dropped and active reads are aborted.
    await act(async () => {
      latest!.retry("f3");
    }); // f3 finished OK, so this queues f3 behind 3 active
    const queuedBefore = calls.length;
    view.rerender(mount("p1", "2030-06-16"));
    await act(async () => {});
    assert.ok(
      calls
        .slice(0, queuedBefore)
        .every((call) => call.signal?.aborted || (call as { done?: boolean }).done),
      "every old-date read is aborted or finished",
    );
    assert.ok(
      !calls.slice(0, queuedBefore).some((call) => call.id === "f3" && call.date === "2030-06-16"),
    );
    assert.deepEqual(
      calls.slice(queuedBefore).map((call) => `${call.id}@${call.date}`),
      ["f1@2030-06-16", "f2@2030-06-16", "f3@2030-06-16"],
    );

    // Rapid venue change: same guarantee, and nothing is requested for the old venue afterwards.
    const beforeVenue = calls.length;
    view.rerender(mount("p2", "2030-06-16", ["g1", "g2"]));
    await act(async () => {});
    assert.ok(
      calls
        .slice(0, beforeVenue)
        .every((call) => call.signal?.aborted || (call as { done?: boolean }).done),
    );
    assert.deepEqual(
      calls.slice(beforeVenue).map((call) => `${call.placeId}/${call.id}`),
      ["p2/g1", "p2/g2"],
    );
    // A late settle of an aborted old read changes nothing and starts nothing.
    await act(async () => calls[beforeVenue - 1]!.settle("ok"));
    assert.equal(calls.length, beforeVenue + 2);
    assert.deepEqual(
      active().map((call) => call.id),
      ["g1", "g2"],
      "only the new venue reads remain active",
    );
    await act(async () => {
      calls[beforeVenue]!.settle("fail");
    });
    assert.equal(state("g1"), "failed");
    await act(async () => latest!.retry("g1"));
    assert.equal(calls.length, beforeVenue + 3, "a settled failure can be retried once");
    await settle(calls[beforeVenue + 2]!, "ok");
    assert.equal(
      state("g1"),
      "ready",
      "a retried field ends ready and no longer shows its failure",
    );
  } finally {
    cleanup();
  }
});

test("All fields is a per-venue choice that only applies while two or more fields are active", async () => {
  const React = await env.installReact();
  const { act, cleanup, render } = await import("@testing-library/react");
  const { usePitchOwnerCalendarResources } =
    await import("../packages/frontend/src/pitch/usePitchOwnerCalendarData.ts");
  const field = (id: string, archived = false) =>
    ({ id, name: id, archivedAt: archived ? "2030-01-01T00:00:00.000Z" : null }) as never;
  let latest: ReturnType<typeof usePitchOwnerCalendarResources> | null = null;
  function Probe(props: { placeId: string; resources: readonly unknown[] | null }) {
    latest = usePitchOwnerCalendarResources(props.resources as never, props.placeId);
    return null;
  }
  const mount = (placeId: string, resources: readonly unknown[] | null) =>
    React.createElement(Probe, { placeId, resources });
  try {
    const view = render(mount("a", [field("a1"), field("a2")]));
    assert.equal(latest!.allFields, false, "single-field is the default");
    await act(async () => latest!.setAllFields(true));
    assert.equal(latest!.allFields, true);
    // One field is archived: All no longer applies and the active field is the fallback.
    view.rerender(mount("a", [field("a1"), field("a2", true)]));
    assert.equal(latest!.allFields, false);
    assert.equal(latest!.resourceId, "a1");
    // The choice is remembered for this venue and applies again once two fields are active.
    view.rerender(mount("a", [field("a1"), field("a2")]));
    assert.equal(latest!.allFields, true);
    // Choosing All after selecting an archived field presets block entry to an ACTIVE field.
    await act(async () => latest!.setAllFields(false));
    view.rerender(mount("a", [field("a1"), field("a2"), field("a3", true)]));
    await act(async () => latest!.setResourceId("a3"));
    assert.equal(latest!.resourceId, "a3");
    await act(async () => latest!.setAllFields(true));
    assert.equal(latest!.resourceId, "a1");
    // Another venue never inherits it, nor the other venue's field identity.
    view.rerender(mount("b", null));
    assert.equal(latest!.allFields, false);
    assert.equal(latest!.resourceId, "");
    view.rerender(mount("b", [field("b1"), field("b2")]));
    assert.equal(latest!.allFields, false);
    assert.equal(latest!.resourceId, "b1");
  } finally {
    cleanup();
  }
});

test("an owner day is reported as the contract states it: no schedule, empty date, setup incomplete, unavailable", async () => {
  const React = await env.installReact();
  const { cleanup, render } = await import("@testing-library/react");
  const { PitchAllFieldsDay } =
    await import("../packages/frontend/src/pitch/PitchAllFieldsDay.tsx");
  const resource = (id: string) => ({ id, name: `Field ${id}` }) as never;
  const day = (over: Record<string, unknown>) => ({ ...dayFor("x", "2030-06-15"), ...over });
  const slot = { startsAt: "2030-06-15T12:00:00.000Z", endsAt: "2030-06-15T13:00:00.000Z" };
  const fields = [
    [resource("closed"), { status: "ready", day: day({ slots: [{ status: "CLOSED" }] }) }],
    [resource("empty"), { status: "ready", day: day({ slots: [] }) }],
    [
      resource("nozone"),
      {
        status: "ready",
        day: day({
          bookable: false,
          unavailableReason: "SETUP_INCOMPLETE",
          setupMissing: ["TIMEZONE"],
          slots: [],
        }),
      },
    ],
    [
      resource("past"),
      {
        status: "ready",
        day: day({
          slots: [
            { status: "ELAPSED", ...slot },
            { status: "ELAPSED", ...slot },
          ],
        }),
      },
    ],
    [resource("broken"), { status: "failed", message: "Fields are down" }],
    [
      resource("setup"),
      {
        status: "ready",
        day: day({
          bookable: false,
          unavailableReason: "SETUP_INCOMPLETE",
          setupMissing: ["BASE_RATE"],
          slots: [
            { status: "UNAVAILABLE", ...slot },
            { status: "BLOCKED", blockId: "k", reason: "PHONE_RESERVATION", ...slot },
          ],
        }),
      },
    ],
  ] as never;
  try {
    const view = render(
      React.createElement(PitchAllFieldsDay, {
        date: "2030-06-15",
        today: "2030-06-15",
        fields,
        onDateChange: () => {},
        onPreviousDay: () => {},
        onNextDay: () => {},
        onOpenField: () => {},
        onRetry: () => {},
      }),
    );
    const card = (name: string) => view.getByText(name).closest("li")!.textContent ?? "";
    assert.match(card("Field closed"), /Closed · no opening hours/);
    assert.doesNotMatch(
      card("Field closed"),
      /available/,
      "a field with no schedule shows no counts",
    );
    assert.match(card("Field nozone"), /Hours cannot be shown until booking setup is complete\./);
    assert.doesNotMatch(card("Field nozone"), /No opening hours, reservations/);
    assert.match(card("Field past"), /0 available · 2 elapsed · 0 reserved or blocked/);
    assert.match(card("Field broken"), /could not be loaded: Fields are down/);
    assert.doesNotMatch(
      card("Field broken"),
      /available|Closed|No opening hours/,
      "a failed read is never shown as an empty day",
    );
    assert.equal(
      view.getByRole("button", { name: "Retry Field broken" }).closest("[role=alert]"),
      null,
    );
    assert.doesNotMatch(card("Field empty"), /Closed/);
    assert.match(card("Field empty"), /No opening hours, reservations, or blocks on this date\./);
    assert.match(
      card("Field setup"),
      /Booking setup is incomplete for online bookings: field rate\./,
    );
    assert.match(card("Field setup"), /0 available · 1 unavailable · 1 reserved or blocked/);
    assert.match(card("Field setup"), /Blocked · phone reservation/);
  } finally {
    cleanup();
  }
});

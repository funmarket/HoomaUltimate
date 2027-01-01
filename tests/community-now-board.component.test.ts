import assert from "node:assert/strict";
import test from "node:test";
import type { PlayShareGroup } from "@hooma/contracts/events";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

const kickoff = "2030-12-21T18:00:00Z";
const match = {
  id: "game-1",
  title: "Fixture match",
  startsAt: kickoff,
  timezone: "Africa/Tunis",
  venueLabel: null,
  format: "FIVE_V_FIVE",
  coverUrl: null,
  availability: { kind: "UNCAPPED" },
  joinStatus: "CAN_JOIN",
};
const booking = {
  cardId: "pitch-card",
  placeId: "venue-1",
  placeName: "Fixture Pitch",
  fieldName: "Field 1",
  startsAt: "2030-12-21T17:30:00Z",
  endsAt: "2030-12-21T18:30:00Z",
  timeZone: "Africa/Tunis",
  coverUrl: null,
  format: "FIVE_V_FIVE",
  state: "CONFIRMED",
  playEventId: match.id,
  proposal: null,
};
const ride = {
  id: "ride-1",
  status: "OPEN",
  destinationLabel: "Fixture Ride",
  pickupAreaLabel: "Neighborhood",
  desiredDepartureAt: "2030-12-21T18:15:00Z",
  expiresAt: "2030-12-21T18:10:00Z",
  passengerCount: 2,
};
const community = { kind: "HOOMA", targetId: "group-one" } satisfies PlayShareGroup;
const athletes = { kind: "ATHLETES", targetId: "athletes-one" } satisfies PlayShareGroup;
const sourceFor = (path: string) => {
  if (
    path.startsWith("/api/v1/events/shared-with/") ||
    /^\/api\/v1\/events\/[^/]+\/join$/.test(path)
  )
    return "play";
  if (path.startsWith("/api/v1/pitch/share-targets/")) return "pitch";
  if (path.startsWith("/api/v1/rides/communities/")) return "ride";
  if (path.startsWith("/api/v1/venues/open-matches/group")) return "venues";
  return null;
};

type Respond = (
  source: "play" | "pitch" | "ride",
  path: string,
  init?: RequestInit,
) => Response | Promise<Response>;

async function mount(
  respond: Respond,
  hookProbe = false,
  venueMatches: readonly import("@hooma/contracts/venues").VenueOpenMatchCard[] = [],
) {
  const dom = installPitchDom("http://localhost/");
  const React = await dom.installReact();
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope.tsx");
  const { CommunityNowBoard } =
    await import("../packages/frontend/src/discovery/CommunityNowBoard.tsx");
  const { useCommunityNowSources } =
    await import("../packages/frontend/src/discovery/useCommunityNowSources.ts");
  const calls: { source: "play" | "pitch" | "ride" | "venues"; path: string; method: string }[] =
    [];
  const transport = { baseUrl: "http://localhost" };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname + url.search;
    const source = sourceFor(path);
    if (!source) return jsonResponse({});
    calls.push({ source, path, method: init?.method ?? "GET" });
    if (source === "venues") return jsonResponse({ matches: venueMatches });
    return respond(source, path, init);
  };
  let calendarRefreshes = 0;
  let hook: ReturnType<typeof useCommunityNowSources> | undefined;
  function Probe({ group, isMember }: { group: PlayShareGroup; isMember: boolean }) {
    hook = useCommunityNowSources(group, isMember);
    return null;
  }
  function element(accountId: string | null, group: PlayShareGroup, isMember: boolean) {
    return React.createElement(HoomaFrontendProvider, {
      transport,
      children: React.createElement(HoomaIdentityScope, {
        accountId,
        children: hookProbe
          ? React.createElement(Probe, { group, isMember })
          : React.createElement(CommunityNowBoard, {
              group,
              isMember,
              onCalendarPromoted: () => {
                calendarRefreshes++;
              },
            }),
      }),
    });
  }
  const view = testing.render(element(null, community, false));
  return {
    ...testing,
    view,
    calls,
    show(accountId: string | null, group: PlayShareGroup, isMember = true) {
      view.rerender(element(accountId, group, isMember));
    },
    calendarRefreshes: () => calendarRefreshes,
    state: () => {
      assert.ok(hook);
      return hook;
    },
    close() {
      view.unmount();
      dom.restore();
    },
  };
}

test("requires a signed-in confirmed member and retries only the failed enabled source", async () => {
  let playAttempts = 0;
  const f = await mount((source) => {
    if (source === "play" && ++playAttempts === 1) return jsonResponse({}, 503);
    return jsonResponse({ items: source === "pitch" ? [booking] : [] });
  });
  try {
    f.show(null, athletes);
    f.show("member", athletes, false);
    assert.deepEqual(f.calls, []);
    f.show("member", athletes);
    const retry = await f.view.findByRole("button", { name: "Retry Play matches" });
    assert.ok(f.view.getByRole("link", { name: "View Pitch" }));
    assert.equal(f.view.queryByRole("link", { name: "View Game" }), null);
    assert.equal(f.view.queryByRole("button", { name: "Next" }), null);
    assert.equal(f.view.getByLabelText("Visible activity").textContent, "1 / 1");
    f.fireEvent.click(retry);
    await f.waitFor(() =>
      assert.equal(f.view.queryByRole("button", { name: "Retry Play matches" }), null),
    );
    assert.deepEqual(f.calls.map(({ source }) => source).sort(), [
      "pitch",
      "play",
      "play",
      "ride",
      "venues",
    ]);
    assert.ok(
      f.calls
        .filter(({ source }) => source !== "venues")
        .every(({ path }) => path.includes("?view=board")),
    );
    assert.equal(
      f.calls.find(({ source }) => source === "venues")?.path,
      "/api/v1/venues/open-matches/group?targetType=ATHLETES&targetId=athletes-one",
    );
  } finally {
    f.close();
  }
});

test("keeps empty and populated boards distinct and pairs only an exact returned Play ID", async () => {
  const f = await mount((source, path) =>
    jsonResponse({
      items: path.includes("empty")
        ? []
        : { play: [match], pitch: [booking], ride: [ride] }[source],
    }),
  );
  try {
    f.show("member", { ...community, targetId: "empty" });
    await f.view.findByText("No community activities to show.");
    assert.equal(f.view.queryByRole("list", { name: "Community activities" }), null);
    f.show("member", community);
    await f.view.findByRole("link", { name: "Open Ride" });
    assert.equal(f.view.getByLabelText("Visible activity").textContent, "1 / 2");
    const first = f.view.getAllByRole("listitem")[0];
    assert.ok(first);
    assert.equal(
      f.within(first).getByRole("link", { name: "View Game" }).getAttribute("href"),
      "/events/game-1",
    );
    assert.equal(
      f.within(first).getByRole("link", { name: "View Pitch" }).getAttribute("href"),
      "/pitch/venue-1",
    );
    assert.equal(first.querySelectorAll(".community-now__schedule").length, 1);
    assert.match(
      first.querySelector(".community-now__linked-slot")?.textContent ?? "",
      /Fixture Pitch.*Field 1/,
    );
    assert.deepEqual(
      [...first.querySelectorAll("time")].map((time) => time.dateTime),
      [kickoff, booking.startsAt],
    );
    assert.equal(
      f
        .within(first)
        .getByText(/^Kickoff ·/)
        .closest(".community-now__clock")
        ?.querySelector("time")?.dateTime,
      kickoff,
    );
    assert.equal(
      f
        .within(first)
        .getByText(/^Pitch slot ·/)
        .closest(".community-now__linked-slot")
        ?.querySelector("time")?.dateTime,
      booking.startsAt,
    );
    assert.equal(
      f.view.getByRole("link", { name: "Open Ride" }).getAttribute("href"),
      "/rides/requests/ride-1?community=group-one",
    );
    f.fireEvent.click(f.view.getByRole("button", { name: "Next" }));
    assert.equal(f.view.getByLabelText("Visible activity").textContent, "2 / 2");
    assert.deepEqual(f.calls.map(({ source }) => source).sort(), [
      "pitch",
      "pitch",
      "play",
      "play",
      "ride",
      "ride",
      "venues",
      "venues",
    ]);
  } finally {
    f.close();
  }
});

test("deduplicates pending refresh, keeps transient data, and clears stale replies on scope loss or refusal", async () => {
  let release: ((response: Response) => void) | undefined;
  let heldSignal: AbortSignal | null | undefined;
  let attempts = 0;
  const f = await mount((source, path, init) => {
    if (source === "ride") return jsonResponse({ items: [] });
    if (!path.includes("group-one"))
      return source === "pitch"
        ? jsonResponse({ error: { code: "PITCH_SHARE_TARGET_MEMBER_REQUIRED" } }, 403)
        : jsonResponse({ items: [match] });
    if (source === "pitch") return jsonResponse({ items: [booking] });
    attempts++;
    if (attempts === 2) return jsonResponse({}, 503);
    if (attempts === 3)
      return new Promise((resolve) => {
        release = resolve;
        heldSignal = init?.signal;
      });
    return jsonResponse({ items: [match] });
  }, true);
  try {
    f.show("first", community);
    await f.waitFor(() => assert.equal(f.state().slides[0]?.linkedPitch?.id, booking.cardId));
    await f.act(async () => {
      await f.state().refresh("play");
    });
    assert.equal(f.state().sources.play.stale, true);
    assert.equal(f.state().slides.length, 2);
    assert.ok(f.state().slides.every(({ linkedPitch }) => !linkedPitch));
    let held: Promise<boolean> | undefined;
    f.act(() => {
      held = f.state().refresh("play");
    });
    await f.act(async () => {
      await f.state().refresh("play");
    });
    assert.equal(attempts, 3);
    f.show("second", { ...community, targetId: "revoked" });
    assert.equal(f.state().slides.length, 0);
    assert.equal(heldSignal?.aborted, true);
    await f.waitFor(() => assert.equal(f.state().accessDenied, true));
    await f.act(async () => {
      release?.(jsonResponse({ items: [match] }));
      await held;
    });
    assert.equal(f.state().slides.length, 0);
    assert.equal(f.state().accessDenied, true);
    f.show("second", community, false);
    assert.equal(f.state().slides.length, 0);
    assert.equal(attempts, 3);
  } finally {
    f.close();
  }
});

test("proposal actions preserve the Pitch card ID and keep the active slide and focus during refetch", async () => {
  const proposal = {
    counts: { going: 0, maybe: 0, notGoing: 0 },
    myStatus: null,
    promotedEntryId: null,
    canPromote: true,
  };
  let voted = false;
  let promoted = false;
  const early = {
    ...booking,
    cardId: "earlier",
    playEventId: null,
    placeName: "Earlier Pitch",
    startsAt: "2030-12-21T16:00:00Z",
    endsAt: "2030-12-21T17:00:00Z",
  };
  const f = await mount((source, path, init) => {
    if (source === "play") return jsonResponse({ items: [match] });
    if (init?.method === "PUT") {
      assert.match(path, /bookings\/pitch-card\/rsvp$/);
      assert.deepEqual(JSON.parse(String(init.body)), { status: "GOING" });
      voted = true;
      return new Response(null, { status: 204 });
    }
    if (init?.method === "POST") {
      assert.match(path, /bookings\/pitch-card\/calendar$/);
      promoted = true;
      return jsonResponse({ entryId: "calendar-item" }, 201);
    }
    const item = {
      ...booking,
      proposal: {
        ...proposal,
        myStatus: voted ? "GOING" : null,
        promotedEntryId: promoted ? "calendar-item" : null,
      },
    };
    return jsonResponse({ items: voted ? [early, item] : [item] });
  });
  try {
    f.show("member", athletes);
    const vote = await f.view.findByRole("button", { name: "Going" });
    f.act(() => vote.focus());
    f.fireEvent.click(vote);
    await f.waitFor(() => assert.equal(vote.getAttribute("aria-pressed"), "true"));
    assert.equal(document.activeElement, vote);
    assert.equal(f.view.getByLabelText("Visible activity").textContent, "2 / 2");
    const promote = f.view.getByRole("button", { name: "Add to Calendar" });
    f.act(() => promote.focus());
    f.fireEvent.click(promote);
    await f.view.findByText("On the Calendar. Answer there.");
    assert.equal(f.calendarRefreshes(), 1);
    assert.equal(document.activeElement, f.view.getByRole("heading", { name: "HOOMA NOW" }));
    assert.equal(
      f.calls.filter(({ source, method }) => source === "play" && method === "GET").length,
      1,
    );
    assert.equal(
      f.calls.filter(({ source, method }) => source === "pitch" && method === "GET").length,
      3,
    );
    assert.deepEqual(
      f.calls.filter(({ source }) => source === "ride").map(({ path }) => path),
      ["/api/v1/rides/communities/athletes-one/requests?view=board&kind=ATHLETES"],
    );
  } finally {
    f.close();
  }
});

test("an open HOOMA board drops each source at its own cutoff", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-12-21T17:59:00Z") });
  const laterBooking = { ...booking, startsAt: "2030-12-21T18:05:00Z" };
  const expiredMatch = { ...match, id: "old-game", startsAt: "2030-12-21T17:00:00Z" };
  const expiredBooking = {
    ...booking,
    cardId: "old-pitch",
    startsAt: "2030-12-21T17:00:00Z",
    endsAt: "2030-12-21T18:30:00Z",
  };
  const offer = {
    id: "offer-one",
    originAreaLabel: "Driver area",
    destinationLabel: "Pitch",
    departureAt: "2030-12-21T18:08:00Z",
    availableSeats: 2,
  };
  const f = await mount(
    (source) =>
      jsonResponse({
        ...(source === "ride" ? { offers: [offer] } : {}),
        items:
          source === "play"
            ? [expiredMatch, match]
            : source === "pitch"
              ? [expiredBooking, laterBooking]
              : [ride],
      }),
    true,
  );
  try {
    const timers = new Map<number, { run: () => void; delay: number }>();
    let sequence = 0;
    t.mock.method(window, "setTimeout", (run: () => void, delay: number) => {
      const id = ++sequence;
      timers.set(id, { run, delay });
      return id;
    });
    t.mock.method(window, "clearTimeout", (id: number) => timers.delete(id));
    f.show("member", community);
    await f.waitFor(() =>
      assert.deepEqual(
        f.state().slides.map(({ card }) => card.id),
        [match.id, offer.id, ride.id],
      ),
    );
    assert.equal(f.state().slides[0]?.linkedPitch?.id, booking.cardId);
    async function reachCutoff(instant: string, expectedDelay: number) {
      const timer = [...timers.values()].find(({ delay }) => delay === expectedDelay);
      assert.ok(timer, `missing cutoff timer for ${instant}`);
      await f.act(async () => {
        t.mock.timers.setTime(Date.parse(instant));
        timer.run();
      });
    }

    await reachCutoff(kickoff, 60_000);
    assert.deepEqual(
      f.state().slides.map(({ card }) => card.kind),
      ["PITCH_RENTAL", "RIDE_OFFERED", "RIDE_NEEDED"],
    );
    await reachCutoff(laterBooking.startsAt, 5 * 60_000);
    assert.deepEqual(
      f.state().slides.map(({ card }) => card.kind),
      ["RIDE_OFFERED", "RIDE_NEEDED"],
    );
    await reachCutoff(offer.departureAt, 3 * 60_000);
    assert.deepEqual(
      f.state().slides.map(({ card }) => card.kind),
      ["RIDE_NEEDED"],
    );
    await reachCutoff(ride.expiresAt, 2 * 60_000);
    assert.deepEqual(f.state().slides, []);
  } finally {
    f.close();
  }
});

test("foreground return revalidates the community sources", async () => {
  const f = await mount(() => jsonResponse({ items: [] }));
  try {
    f.show("member", community);
    await f.waitFor(() =>
      assert.deepEqual(f.calls.map(({ source }) => source).sort(), [
        "pitch",
        "play",
        "ride",
        "venues",
      ]),
    );
    const playReads = f.calls.filter(({ source }) => source === "play").length;
    const pitchReads = f.calls.filter(({ source }) => source === "pitch").length;
    const rideReads = f.calls.filter(({ source }) => source === "ride").length;
    const venueReads = f.calls.filter(({ source }) => source === "venues").length;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await f.act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await f.waitFor(() =>
      assert.equal(f.calls.filter(({ source }) => source === "ride").length, rideReads + 1),
    );
    assert.equal(f.calls.filter(({ source }) => source === "play").length, playReads + 1);
    assert.equal(f.calls.filter(({ source }) => source === "pitch").length, pitchReads + 1);
    assert.equal(f.calls.filter(({ source }) => source === "venues").length, venueReads + 1);
  } finally {
    f.close();
  }
});

const seats = (remainingSeats: number) => ({ kind: "LIMITED", remainingSeats });

test("available combined Play serializes rapid taps and only the refreshed read changes seats", async () => {
  let finishJoin!: (response: Response) => void;
  let finishRead!: (response: Response) => void;
  const joinResult = new Promise<Response>((resolve) => {
    finishJoin = resolve;
  });
  const readResult = new Promise<Response>((resolve) => {
    finishRead = resolve;
  });
  let reads = 0;
  const f = await mount((source, path) => {
    if (source === "pitch") return jsonResponse({ items: [booking] });
    if (source === "ride") return jsonResponse({ items: [] });
    if (path.endsWith("/join")) return joinResult;
    if (++reads === 2) return readResult;
    return jsonResponse({ items: [{ ...match, availability: seats(2) }] });
  });
  try {
    f.show("member", athletes);
    const join = await f.view.findByRole("button", { name: "Join Game" });
    await f.view.findByRole("link", { name: "View Pitch" });
    assert.equal(
      f.view.getByRole("link", { name: "View Game" }).getAttribute("href"),
      "/events/game-1",
    );
    f.act(() => {
      join.click();
      join.click();
    });
    assert.equal(f.calls.filter(({ method }) => method === "POST").length, 1);
    assert.equal(
      (f.view.getByRole("button", { name: "Joining…" }) as HTMLButtonElement).disabled,
      true,
    );
    assert.match(f.view.container.textContent ?? "", /Spots left 2/);
    await f.act(async () => finishJoin(jsonResponse({ status: "CONFIRMED" })));
    await f.view.findByText("Joined");
    assert.equal(reads, 2);
    assert.match(f.view.container.textContent ?? "", /Spots left 2/);
    await f.act(async () =>
      finishRead(
        jsonResponse({
          items: [{ ...match, availability: seats(1), joinStatus: "JOINED" }],
        }),
      ),
    );
    assert.match(f.view.container.textContent ?? "", /Spots left 1/);
    assert.equal(f.view.queryByRole("button", { name: "Join Game" }), null);
    assert.deepEqual(
      f.calls.filter(({ method }) => method !== "GET"),
      [{ source: "play", method: "POST", path: "/api/v1/events/game-1/join" }],
    );
  } finally {
    f.close();
  }
});

for (const scenario of [
  {
    projected: "CAN_WAITLIST",
    result: "WAITLISTED",
    status: "WAITLISTED",
    action: "Join waitlist",
    label: "Waitlisted",
    remaining: 0,
  },
  {
    projected: "CAN_JOIN",
    result: "CONFIRMED",
    status: "JOINED",
    action: "Join Game",
    label: "Joined",
    remaining: 2,
  },
]) {
  test(`keeps server ${scenario.label} state when availability refresh fails and retries only the read`, async () => {
    let reads = 0;
    const f = await mount((source, path) => {
      if (source !== "play") return jsonResponse({ items: [] });
      if (path.endsWith("/join")) return jsonResponse({ status: scenario.result });
      reads++;
      if (reads === 2) return jsonResponse({}, 503);
      return jsonResponse({
        items: [
          {
            ...match,
            availability: seats(scenario.remaining),
            joinStatus: reads >= 3 ? scenario.status : scenario.projected,
          },
        ],
      });
    });
    try {
      f.show("member", athletes);
      const join = await f.view.findByRole("button", { name: scenario.action });
      assert.ok(!f.view.queryByText(scenario.label));
      f.fireEvent.click(join);
      await f.view.findByText(scenario.label);
      await f.view.findByText("Availability could not refresh.");
      assert.ok(f.view.getByText(scenario.remaining === 0 ? "Game is full." : /^Spots left/));
      f.fireEvent.click(f.view.getByRole("button", { name: "Retry Play matches" }));
      await f.waitFor(() => assert.ok(!f.view.queryByText("Availability could not refresh.")));
      assert.ok(f.view.getByText(scenario.label));
      assert.equal(reads, 3);
      assert.equal(f.calls.filter(({ method }) => method === "POST").length, 1);
    } finally {
      f.close();
    }
  });
}

test("shows no Join action for prior RSVP, creator, paid games, or full games without waitlist", async () => {
  const cases = [
    ["already joined", "JOINED", 3],
    ["already waitlisted", "WAITLISTED", 0],
    ["creator", "UNAVAILABLE", 3],
    ["paid", "UNAVAILABLE", 3],
    ["full", "UNAVAILABLE", 0],
  ] as const;
  const f = await mount((source) =>
    jsonResponse({
      items:
        source === "play"
          ? cases.map(([title, joinStatus, count]) => ({
              ...match,
              id: title,
              title,
              joinStatus,
              availability: seats(count),
            }))
          : [booking],
    }),
  );
  try {
    f.show("member", athletes);
    await f.view.findByText("Joined");
    assert.ok(f.view.getByText("Waitlisted"));
    assert.equal(f.view.getAllByText("Game is full.").length, 2);
    assert.equal(f.view.getAllByRole("link", { name: "View Game" }).length, cases.length);
    assert.ok(!f.view.queryByRole("button", { name: /join/i }));
    assert.equal(f.calls.filter(({ method }) => method === "POST").length, 0);
  } finally {
    f.close();
  }
});

test("stale, full, network and unexpected RSVP failures keep the projected seat count", async () => {
  let attempt = 0;
  const f = await mount((source, path) => {
    if (source === "pitch") return jsonResponse({ items: [] });
    if (!path.endsWith("/join"))
      return jsonResponse({ items: [{ ...match, availability: seats(2) }] });
    switch (++attempt) {
      case 1:
        return jsonResponse({ error: { code: "EVENT_FULL", message: "Full" } }, 409);
      case 2:
        throw new TypeError("network offline");
      case 3:
        return jsonResponse({ status: "ATTENDED" });
      default:
        return jsonResponse({ error: { code: "EVENT_NOT_FOUND", message: "Closed" } }, 404);
    }
  });
  try {
    f.show("member", athletes);
    await f.view.findByRole("button", { name: "Join Game" });
    for (const message of [
      "Game is full.",
      "Could not join the game. Try again.",
      "Could not join the game. Try again.",
      "This game is no longer open for joining.",
    ]) {
      const before = attempt;
      f.fireEvent.click(f.view.getByRole("button", { name: "Join Game" }));
      await f.waitFor(() => {
        assert.equal(attempt, before + 1);
        assert.equal(f.view.getByRole("alert").textContent, message);
      });
      assert.match(f.view.container.textContent ?? "", /Spots left 2/);
      assert.ok(!f.view.queryByText("Joined"));
    }
    assert.equal(f.view.queryByRole("button", { name: "Join Game" }), null);
    assert.ok(f.view.getByRole("link", { name: "View Game" }));
    assert.equal(
      f.calls.filter(({ source, method }) => source === "play" && method === "GET").length,
      1,
    );
  } finally {
    f.close();
  }
});

test("the earliest card takes the initial position when a slower source returns", async () => {
  let deliverPlay!: (response: Response) => void;
  const playRead = new Promise<Response>((resolve) => {
    deliverPlay = resolve;
  });
  const f = await mount((source) => {
    if (source === "play") return playRead;
    if (source === "pitch")
      return jsonResponse({
        items: [
          {
            ...booking,
            startsAt: "2030-12-21T20:00:00Z",
            endsAt: "2030-12-21T21:00:00Z",
            playEventId: null,
          },
        ],
      });
    return jsonResponse({ items: [] });
  });
  try {
    f.show("member", community);
    await f.view.findByRole("link", { name: "View Pitch" });
    await f.act(async () => deliverPlay(jsonResponse({ items: [match] })));
    const first = f.view.getAllByRole("listitem")[0];
    assert.ok(first);
    assert.equal(first.getAttribute("aria-current"), "true");
    assert.ok(f.within(first).getByRole("link", { name: "View Game" }));
    assert.equal(f.view.getByLabelText("Visible activity").textContent, "1 / 2");
  } finally {
    f.close();
  }
});

test("one community rail renders distinct Ride offer and request actions", async () => {
  const f = await mount((source) =>
    jsonResponse({
      items: source === "ride" ? [ride] : [],
      ...(source === "ride"
        ? {
            offers: [
              {
                id: "offer",
                originAreaLabel: "Driver area",
                destinationLabel: "Pitch",
                departureAt: kickoff,
                availableSeats: 2,
              },
            ],
          }
        : {}),
    }),
  );
  try {
    f.show("member", community);
    await f.view.findByText("Ride offered");
    const rail = document.querySelector(".community-now__rail");
    assert.ok(
      rail?.querySelector(
        '.community-now__card[data-kind="RIDE_OFFERED"] a[href="/rides/offers/offer"]',
      ),
    );
    assert.ok(
      rail?.querySelector(
        `.community-now__card[data-kind="RIDE_NEEDED"] a[href="/rides/requests/${ride.id}?community=${community.targetId}"]`,
      ),
    );
  } finally {
    f.close();
  }
});

test("community Open Match shares use the real Venues projection, not a Play or Pitch fixture", async () => {
  const matchData: import("@hooma/contracts/venues").VenueOpenMatchCard = {
    bookingId: "open-match-1",
    listingId: "padel",
    title: "Padel open match",
    optionName: "90 minutes",
    startsAt: kickoff,
    endsAt: booking.endsAt!,
    currency: "TND",
    totalMinor: 60000,
    reservedQuantity: 4,
    placeName: "Padel club",
    timezone: "Africa/Tunis",
    remaining: 2,
    status: "CONFIRMED",
    open: true,
    participantQuestions: [],
  };
  const f = await mount(() => jsonResponse({ items: [] }), true, [matchData]);
  try {
    f.show("member", community);
    await f.waitFor(() => assert.equal(f.state().slides.length, 1));
    const card = f.state().slides[0]?.card;
    assert.ok(card?.kind === "VENUE_OPEN_MATCH");
    assert.equal(card.viewVenueHref, "/athletes/venues/padel?match=open-match-1");
    assert.equal(card.remaining, 2);
  } finally {
    f.close();
  }
});

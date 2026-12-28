import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const game = (id: string, going = 3) => ({
  id,
  title: `Game ${id}`,
  description: null,
  startsAt: new Date(Date.now() + 86_400_000).toISOString(),
  venueName: "Court",
  address: null,
  place: null,
  capacity: 10,
  waitlistEnabled: false,
  community: null,
  playDetails: { format: "FIVE_V_FIVE" },
  _count: { rsvps: going, checkIns: 0 },
});
const answer = (rsvp: string | null, actions: object = {}) => ({
  rsvp: rsvp ? { status: rsvp } : null,
  actions: { canJoin: !rsvp, isCreator: false, ...actions },
});

async function open(
  matches: ReturnType<typeof game>[],
  state: unknown,
  signedIn = true,
  joined: unknown = { status: "CONFIRMED" },
  from?: { latitude: number; longitude: number },
) {
  const calls: string[] = [];
  const { React, rtl } = await openFlowDom((input, init) => {
    const path = new URL(input).pathname;
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/join")) return joined;
    return state;
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { PlayMatchPopup } = await import("../packages/frontend/src/events/PlayMatchPopup.js");
  const asked: string[] = [];
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaFrontendProvider,
        {
          transport: {
            baseUrl: "http://api.test",
            // A same-page hash: jsdom can follow it.
            authenticationHref: (returnTo: string) => {
              asked.push(returnTo);
              return `#sign-in`;
            },
          },
        },
        React.createElement(PlayMatchPopup, {
          matches: matches as never,
          approximate: false,
          signedIn,
          from,
          onClose: () => undefined,
        }),
      ),
    ),
  );
  return { view, rtl, calls, asked };
}

test("one tap joins, counts the player, and offers the game page", async () => {
  const { view, rtl, calls } = await open([game("a")], answer(null));
  try {
    assert.equal(view.getByRole("link", { name: "Visit game" }).getAttribute("href"), "/events/a");
    rtl.fireEvent.click(await view.findByRole("button", { name: "Join" }));
    await view.findByText("You’re in");
    assert.ok(calls.includes("POST /api/v1/events/a/join"));
    assert.ok(view.getByText("4 / 10 going"));
    assert.equal(view.queryByRole("button", { name: "Join" }), null);
  } finally {
    rtl.cleanup();
  }
});

test("a guest is sent to sign in and back to that game; nothing is asked for them first", async () => {
  const { view, rtl, calls, asked } = await open([game("a")], answer(null), false);
  try {
    rtl.fireEvent.click(view.getByRole("button", { name: "Join" }));
    assert.deepEqual(asked, ["/events/a"]);
    assert.deepEqual(calls, []);
  } finally {
    rtl.cleanup();
  }
});

test("already in, waiting and own games offer no Join; a full game cannot be joined", async () => {
  for (const [matches, state, text] of [
    [[game("a")], answer("CONFIRMED"), "You’re in"],
    [[game("a")], answer("WAITLISTED"), "Added to the waitlist."],
    [[game("a")], answer(null, { canJoin: false, isCreator: true }), "Organizer"],
    [[game("a", 10)], answer(null), "This match is full."],
  ] as const) {
    const { view, rtl } = await open([...matches], state);
    try {
      await view.findByText(text);
      assert.equal(view.queryByRole("button", { name: "Join" }), null);
    } finally {
      rtl.cleanup();
    }
  }
});

test("a refused join says why and leaves Join to try again", async () => {
  const { view, rtl } = await open(
    [game("a")],
    answer(null),
    true,
    Response.json({ error: { message: "Event is full" } }, { status: 409 }),
  );
  try {
    rtl.fireEvent.click(await view.findByRole("button", { name: "Join" }));
    assert.ok(await view.findByRole("alert"));
    assert.ok(view.getByRole("button", { name: "Join" }));
  } finally {
    rtl.cleanup();
  }
});

test("with your location, each game says how far it is", async () => {
  const near = { ...game("a"), mapLocation: { latitude: 36.838, longitude: 10.18 } };
  const { view, rtl } = await open([near], answer(null), true, undefined, {
    latitude: 36.8,
    longitude: 10.18,
  });
  try {
    assert.ok(await view.findByText(/4\.2\s?km away/));
  } finally {
    rtl.cleanup();
  }
});

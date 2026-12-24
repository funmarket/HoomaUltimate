import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach, before } from "node:test";
import { JSDOM } from "jsdom";
import type * as ReactModule from "react";
import type * as TestingLibrary from "@testing-library/react";
import type * as FrontendContext from "../packages/frontend/src/context.js";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
let React: typeof ReactModule;
let rtl: typeof TestingLibrary;
let frontend: typeof FrontendContext;

before(async () => {
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"])
    Object.defineProperty(globalThis, key, {
      value:
        key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
      writable: true,
    });
  React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  rtl = await import("@testing-library/react");
  frontend = await import("../packages/frontend/src/context.js");
});
afterEach(() => rtl.cleanup());

const provide = (child: ReactModule.ReactElement) =>
  React.createElement(
    frontend.HoomaFrontendProvider,
    { transport: { baseUrl: "http://localhost" } },
    child,
  );

async function appointment(props: Record<string, unknown>) {
  const { RefereeAppointment } =
    await import("../packages/frontend/src/officiating/RefereeAppointment.js");
  const calls: string[] = [];
  const view = rtl.render(
    provide(
      React.createElement(RefereeAppointment, {
        api: {
          refereeDirectory: async () => ({
            items: [{ username: "sami", displayName: "Sami R", photoUrl: null }],
            nextCursor: null,
          }),
        },
        assignment: null,
        beforeKickoff: true,
        enabled: true,
        canActivate: true,
        busy: false,
        onToggleBoard: () => void calls.push("toggle"),
        onRemove: () => void calls.push("remove"),
        onOfficiateMyself: () => void calls.push("self"),
        onInvite: async (username: string) => {
          calls.push(`invite ${username}`);
          return "applied" as const;
        },
        ...props,
      }),
    ),
  );
  return { view, calls };
}

test("the organizer taps a listed referee and sends the invitation", async () => {
  const { view, calls } = await appointment({});
  const send = view.getByRole("button", { name: "Send invitation" });
  assert.equal(send.hasAttribute("disabled"), true);
  const listed = await view.findByRole("button", { name: /Sami R/ });
  rtl.fireEvent.click(listed);
  assert.equal(listed.getAttribute("aria-pressed"), "true");
  assert.equal((view.getByLabelText("Referee HOOMA username") as HTMLInputElement).value, "sami");
  rtl.fireEvent.click(send);
  rtl.fireEvent.click(view.getByRole("button", { name: "Officiate this fixture myself" }));
  rtl.fireEvent.click(view.getByRole("button", { name: "Turn Referee Board off" }));
  assert.deepEqual(calls, ["invite sami", "self", "toggle"]);
});

test("an appointed referee leads the card and the invitation form waits behind Change referee", async () => {
  const { view, calls } = await appointment({
    assignment: { id: "a1", status: "PENDING", officialUserId: "u1", officialName: "Sami R" },
  });
  view.getByText("Awaiting acceptance");
  const form = view.getByRole("button", { name: "Send invitation", hidden: true });
  assert.equal(form.closest("details")?.open, false);
  assert.equal(view.queryByRole("button", { name: "Officiate this fixture myself" }), null);
  rtl.fireEvent.click(view.getByRole("button", { name: "Remove referee" }));
  assert.deepEqual(calls, ["remove"]);
});

test("with the Board off the only choice is to assign a referee", async () => {
  const { view, calls } = await appointment({ enabled: false });
  assert.equal(view.queryByRole("button", { name: "Send invitation" }), null);
  rtl.fireEvent.click(view.getByRole("button", { name: "Assign referee" }));
  assert.deepEqual(calls, ["toggle"]);
});

const hire = (id: string, change: Record<string, unknown>) => ({
  id,
  status: "PENDING",
  direction: "RECEIVED",
  other: { username: "omar", displayName: `Person ${id}` },
  note: null,
  createdAt: "2026-06-01T10:00:00.000Z",
  canCreateFixture: false,
  matchCreated: false,
  fixtureId: null,
  ...change,
});

async function desk(entry: string) {
  const { MemoryRouter } = await import("react-router-dom");
  const { RefereeCenterPage } =
    await import("../packages/frontend/src/officiating/RefereeCenterPage.js");
  const posts: unknown[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/officiating/hire") && init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return json(hire("new", { direction: "SENT" }));
    }
    if (url.pathname.endsWith("/officiating/hire"))
      return json({
        items: [
          hire("old", { status: "WITHDRAWN" }),
          hire("todo", { status: "ACCEPTED", canCreateFixture: true }),
          hire("open", {}),
        ],
      });
    if (url.pathname.endsWith("/officiating/center"))
      return json({
        canCreatePrivate: true,
        record: null,
        nextCursor: null,
        items: [
          {
            id: "m1",
            context: { type: "PLAY", eventId: "e1" },
            lifecycle: "INVITED",
            title: "Friday game",
            home: null,
            away: null,
            scheduledAt: "2026-06-02T18:00:00.000Z",
            confirmedAt: null,
            venueLabel: null,
          },
        ],
      });
    return json({});
  }) as typeof fetch;
  const view = rtl.render(
    provide(
      React.createElement(
        MemoryRouter,
        { initialEntries: [entry] },
        React.createElement(RefereeCenterPage, { destination: "desk", signedIn: true }),
      ),
    ),
  );
  await view.findByText("Friday game");
  await view.findByText("Person open");
  return { view, posts };
}

test("the desk shows what needs an answer, then the matches, then the past requests", async () => {
  const { view } = await desk("/referee/center/desk");
  const follows = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  const match = view.getByText("Friday game");
  assert.ok(follows(view.getByText("Person open"), match));
  assert.ok(follows(view.getByRole("link", { name: "Set up private match" }), match));
  const past = view.getByText("Person old");
  assert.ok(follows(match, past));
  assert.equal(past.closest("details")?.open, false);
  // The shell draws the page's one Back arrow.
  assert.equal(view.queryByRole("link", { name: "Back to Profile" }), null);
  assert.equal(
    view.getByRole("link", { name: /Review invitation/ }).getAttribute("href"),
    "/events/e1/referee",
  );
});

test("a person hiring a referee sends one private-match request", async () => {
  const { view, posts } = await desk("/referee/center/desk?hireReferee=sami");
  assert.equal(
    view.getByRole("button", { name: "New private match" }).getAttribute("aria-pressed"),
    "true",
  );
  rtl.fireEvent.change(view.getByLabelText("Match details (optional)"), {
    target: { value: " Sunday 5v5 " },
  });
  rtl.fireEvent.click(view.getByRole("button", { name: "Send request" }));
  await rtl.waitFor(() => assert.equal(posts.length, 1));
  const { commandKey, ...body } = posts[0] as Record<string, unknown>;
  assert.equal(typeof commandKey, "string");
  assert.deepEqual(body, { username: "sami", note: "Sunday 5v5" });
  await rtl.waitFor(() => assert.equal(view.queryByRole("button", { name: "Send request" }), null));
});

test("a Board with nothing to record yet shows no empty events box", async () => {
  const { RefereeBoardCard } =
    await import("../packages/frontend/src/officiating/RefereeBoardCard.js");
  const card = (started: boolean) =>
    React.createElement(RefereeBoardCard, {
      home: { name: "Home", badgeUrl: null, score: 0 },
      away: { name: "Away", badgeUrl: null, score: 0 },
      phaseLabel: "BEFORE KICKOFF",
      live: false,
      started,
      clockLabel: "00:00",
      stoppage: null,
      events: [],
    });
  const view = rtl.render(card(false));
  assert.equal(view.queryByRole("region", { name: "Match events" }), null);
  view.rerender(card(true));
  view.getByRole("region", { name: "Match events" });
});
